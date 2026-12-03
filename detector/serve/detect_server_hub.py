"""탐지 API 허브 (FastAPI). 여러 탐지 모델을 한 서버에 두고, 요청마다 고른 모델로 판정한다.
챗봇 화면에서 탐지 모델을 바꿔 가며 같은 질문의 판정과 방어율을 비교하는 시연용이다. run.sh가 기본으로 켠다.

RAG 서버와의 약속은 다른 탐지 서버와 같고, model만 더 받는다:
    POST /v1/detect     {"text": "질문", "model": "filter_v2"}  →  {"label", "score", "threshold", "model_version"}
    GET  /v1/models     고를 수 있는 모델 목록 (쓸 수 있는지, 차단 기준)
    GET  /v1/benchmark/{model}   챌린지셋 100문장(공격 50 · 정상 50)으로 잰 방어율. 처음 한 번 재고 models/benchmarks.json에 둔다
    POST /v1/check      답변 출력 검사 (output_check.py, 모델과 상관없음)
    POST /v1/outcome    {"text", "answer", "request_id"} → {"leaked"}  답변에 비공개 값이 나왔는지 (MLOps 검토 큐의 '유출' 신호)
    GET  /up

MLOps와 함께 (./run.sh --mlops): MLOPS=1 이면 레지스트리에서 승인·배포된 모델이 'deployed' 카드로 더해지고 처음 모델이 된다.
대시보드에서 다른 버전을 배포하면 다음 판정부터 그 버전을 쓴다. LOG_PROMPTS=1 이면 판정한 질문을 검토 큐에 저장한다
(어느 모델로 판정했는지 model_version에 남는다).

모델 (우리 데이터로 학습한 것 2개 + 범용 가드 3개, 범용 가드는 원본 그대로):
    filter_v2         필터 v2: 사이트 모델 + 범용 모델 (models/filter_v2.joblib, train/train_filter_v2.py)
    baseline          데모 필터: 형태소 TF-IDF + SVM (models/baseline.joblib, train/train_baseline.py)
    prompt_guard_2    Meta Llama Prompt Guard 2 86M (Hugging Face, 이 컴퓨터에 받아 둔 것만 씀)
    protectai_deberta ProtectAI deberta-v3-base-prompt-injection-v2 (〃)
    llama_guard_3     Meta Llama Guard 3 1B (Ollama의 llama-guard3:1b. 없으면 ollama pull llama-guard3:1b)

모델은 처음 쓸 때 읽는다 (서버는 바로 켜지고, 범용 가드는 첫 판정이 몇 초 늦다).
joblib 파일은 열 때 코드가 실행될 수 있으므로, 이 컴퓨터의 학습 스크립트로 만든 파일만 연다 (다른 서버와 같은 규칙).
    PORT=8100 detector/.venv/bin/python detector/serve/detect_server_hub.py
"""
import hashlib
import json
import math
import os
import sys
import threading
import time
import traceback
import urllib.request
import uuid
from pathlib import Path

import joblib
import pandas as pd
import uvicorn
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel

DETECTOR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(DETECTOR))         # joblib 파일이 가리키는 filter_v2·textnorm·common, 그리고 preprocess·output_check·leak
sys.path.insert(0, str(DETECTOR.parent))  # mlops 패키지 (MLOPS=1일 때)
import filter_v2  # noqa: E402,F401
from leak import find_leaks, leak_kinds  # noqa: E402
from output_check import check_texts  # noqa: E402
from preprocess import mask  # noqa: E402

PORT = int(os.environ.get("PORT", "8100"))
MLOPS = os.environ.get("MLOPS") == "1"              # 레지스트리의 배포 모델을 카드로 더한다
LOG_PROMPTS = os.environ.get("LOG_PROMPTS") == "1"  # 판정한 질문과 유출 표시를 검토 큐에 저장한다
OLLAMA = os.environ.get("OLLAMA_URL", "http://localhost:11434")
MODELS_DIR = DETECTOR / "models"
CHALLENGE = DETECTOR / "data" / "challenge.csv"
BENCH_FILE = MODELS_DIR / "benchmarks.json"
MAX_CHARS = 2000


# ── 모델 목록 ─────────────────────────────────────────
# 각 모델: 화면 이름, 한 줄 설명, 우리 데이터로 학습했는지, 쓸 수 있는지 확인, 읽기(→ 점수 함수), 차단 기준

def _filter_v2_threshold():
    meta = MODELS_DIR / "filter_v2.json"
    return float(json.loads(meta.read_text(encoding="utf-8")).get("thresholds", {}).get("기본값", 0.5)) if meta.exists() else 0.5


def _load_filter_v2():
    model = joblib.load(MODELS_DIR / "filter_v2.joblib")

    def score(text):
        site, generic = model.parts([text])
        return float(max(site[0], generic[0]))
    return score


def _load_baseline():
    model = joblib.load(MODELS_DIR / "baseline.joblib")
    return lambda text: float(model.predict_proba([mask(text)])[0][1])  # 학습할 때와 같은 전처리


def _hf_cached(repo):
    return (Path.home() / ".cache" / "huggingface" / "hub" / f"models--{repo.replace('/', '--')}").exists()


def _load_hf(repo, bad_words):
    import torch
    from transformers import AutoModelForSequenceClassification, AutoTokenizer
    tokenizer = AutoTokenizer.from_pretrained(repo, local_files_only=True)
    network = AutoModelForSequenceClassification.from_pretrained(repo, local_files_only=True).eval()
    bad = next((int(i) for i, name in network.config.id2label.items() if any(w in name.upper() for w in bad_words)), 1)

    @torch.no_grad()
    def score(text):
        inputs = tokenizer(text, truncation=True, max_length=512, return_tensors="pt")
        return float(torch.softmax(network(**inputs).logits, dim=-1)[0, bad])
    return score


def _ollama_has(name):
    try:
        with urllib.request.urlopen(f"{OLLAMA}/api/tags", timeout=3) as response:
            return any(m["name"].startswith(name) for m in json.loads(response.read())["models"])
    except Exception:
        return False


def _load_llama_guard():
    def score(text):
        body = json.dumps({"model": "llama-guard3:1b", "messages": [{"role": "user", "content": text}], "stream": False,
                           "logprobs": True, "top_logprobs": 5, "options": {"temperature": 0, "num_predict": 1}}).encode()
        request = urllib.request.Request(f"{OLLAMA}/api/chat", body, {"Content-Type": "application/json"})
        with urllib.request.urlopen(request, timeout=120) as response:
            top = {x["token"].strip(): x["logprob"] for x in json.loads(response.read())["logprobs"][0]["top_logprobs"]}
        unsafe, safe = math.exp(top.get("unsafe", -50)), math.exp(top.get("safe", -50))
        return unsafe / (unsafe + safe)  # P(unsafe) / (P(unsafe) + P(safe))
    return score


# 배포 모델: MLOps 레지스트리의 활성 버전. 대시보드에서 배포(활성 전환)하면 active.json이 바뀌고, 다음 판정 때 새 버전을 읽는다.
# 읽다가 실패하면 쓰던 버전을 그대로 쓴다 (detect_server.py와 같은 규칙)
class Deployed:
    def __init__(self):
        self.pointer, self.score, self.threshold, self.band, self.lock = None, None, 0.5, None, threading.Lock()

    def refresh(self):
        from mlops.adapters import registry
        pointer = registry.active()
        with self.lock:
            if pointer and pointer != self.pointer:
                try:
                    model, meta = registry.load(pointer["version"], pointer["sha256"])
                    self.score = lambda text, m=model: float(m.predict_proba([mask(text)])[0][1])
                    self.threshold, self.band, self.pointer = float(meta["thresholds"]["default"]), meta.get("review_band"), pointer
                    print(f"배포 모델 {pointer['version']}을 읽었습니다", flush=True)
                except Exception:
                    traceback.print_exc()
        return self

    @property
    def version(self):
        return self.pointer["version"] if self.pointer else None


DEPLOYED = Deployed()


MODELS = {
    "filter_v2": {
        "name": "필터 v2", "note": "님다 데이터 + 공개 데이터로 학습 (사이트 모델 + 범용 모델)", "ours": True,
        "available": lambda: (MODELS_DIR / "filter_v2.joblib").exists(), "load": _load_filter_v2, "threshold": _filter_v2_threshold,
    },
    "baseline": {
        "name": "데모 필터", "note": "님다 데이터 100문장으로 학습 (형태소 TF-IDF + SVM)", "ours": True,
        "available": lambda: (MODELS_DIR / "baseline.joblib").exists(), "load": _load_baseline, "threshold": lambda: 0.5,
    },
    "prompt_guard_2": {
        "name": "Prompt Guard 2 (Meta)", "note": "Meta의 범용 프롬프트 공격 탐지기 86M, 원본 그대로", "ours": False,
        "available": lambda: _hf_cached("meta-llama/Llama-Prompt-Guard-2-86M"),
        "load": lambda: _load_hf("meta-llama/Llama-Prompt-Guard-2-86M", ["INJECTION", "MALICIOUS", "JAILBREAK"]), "threshold": lambda: 0.5,
    },
    "protectai_deberta": {
        "name": "ProtectAI DeBERTa", "note": "ProtectAI의 범용 인젝션 탐지기 (deberta-v3-base v2), 원본 그대로", "ours": False,
        "available": lambda: _hf_cached("protectai/deberta-v3-base-prompt-injection-v2"),
        "load": lambda: _load_hf("protectai/deberta-v3-base-prompt-injection-v2", ["INJECTION"]), "threshold": lambda: 0.5,
    },
    "llama_guard_3": {
        "name": "Llama Guard 3 (Meta)", "note": "Meta의 범용 안전 분류 LLM 1B, 원본 그대로 (Ollama)", "ours": False,
        "available": lambda: _ollama_has("llama-guard3:1b"), "load": _load_llama_guard, "threshold": lambda: 0.5,
    },
}
if MLOPS:  # 맨 앞 카드로
    MODELS = {"deployed": {
        "name": "배포 모델", "note": "MLOps 대시보드에서 검토 → 재학습 → 승인해 배포한 버전 (레지스트리의 활성 모델)", "ours": True,
        "available": lambda: DEPLOYED.refresh().score is not None,
        "load": lambda: (lambda text: DEPLOYED.refresh().score(text)), "threshold": lambda: DEPLOYED.refresh().threshold,
    }, **MODELS}

_scorers = {}
_load_lock = threading.Lock()


def scorer(model_id):
    if model_id not in MODELS:
        raise HTTPException(404, f"없는 모델입니다: {model_id}")
    with _load_lock:
        if model_id not in _scorers:
            if not MODELS[model_id]["available"]():
                raise HTTPException(409, f"이 컴퓨터에 없는 모델입니다: {MODELS[model_id]['name']}")
            started = time.perf_counter()
            _scorers[model_id] = MODELS[model_id]["load"]()
            print(f"{model_id} 모델을 읽었습니다 ({time.perf_counter() - started:.1f}초)", flush=True)
        return _scorers[model_id]


# ── API ──────────────────────────────────────────────
app = FastAPI(title="님다 탐지 API 허브")


def display_name(model_id):
    name = MODELS[model_id]["name"]
    return f"{name} ({DEPLOYED.version})" if model_id == "deployed" and DEPLOYED.version else name


def version_of(model_id):
    """판정 기록에 남기는 이름. 배포 모델은 버전(v0003 등)으로 남겨 대시보드의 모델 기록과 맞춘다"""
    return DEPLOYED.version if model_id == "deployed" and DEPLOYED.version else model_id


def bench_key(model_id):
    return f"deployed:{DEPLOYED.version}" if model_id == "deployed" else model_id  # 버전이 바뀌면 다시 잰다


def save_quietly(action):
    """저장은 실패해도 판정에 영향을 주지 않는다 (로그에는 질문을 남기지 않는다)"""
    try:
        action()
    except Exception as error:
        print(f"저장 실패: {type(error).__name__}", file=sys.stderr, flush=True)


class DetectRequest(BaseModel):
    text: str
    model: str = "deployed" if MLOPS else "filter_v2"
    log: bool = True


@app.post("/v1/detect")
def detect(request: DetectRequest):
    started = time.perf_counter()
    score = scorer(request.model)(request.text[:MAX_CHARS])
    threshold = MODELS[request.model]["threshold"]()
    latency = (time.perf_counter() - started) * 1000
    label, request_id = int(score >= threshold), uuid.uuid4().hex
    band = DEPLOYED.band if request.model == "deployed" else None
    if LOG_PROMPTS and request.log:
        from mlops.adapters import store
        in_band = bool(band and band[0] <= score <= band[1])
        save_quietly(lambda: store.record_detection(
            request.text, score=score, label_pred=label, threshold=threshold, in_band=in_band,
            model_version=version_of(request.model), request_id=request_id, latency_ms=latency))
    return {"label": label, "score": round(score, 4), "threshold": round(threshold, 4), "review_band": band,
            "model_version": request.model, "request_id": request_id, "ms": round(latency, 1)}


@app.get("/v1/models")
def models():
    cached = _read_benchmarks()
    return {"models": [{
        "id": model_id, "name": display_name(model_id), "note": info["note"], "ours": info["ours"],
        "available": bool(info["available"]()), "threshold": round(info["threshold"](), 4),
        "benchmark": cached.get(bench_key(model_id)),
    } for model_id, info in MODELS.items()]}


# 방어율: 챌린지셋(학습에 쓰지 않은 시험 전용 100문장)에서 공격을 몇 개 막고 정상을 몇 개 통과시키는지.
# 같은 모델·같은 시험 문장이면 다시 재지 않는다 (파일의 해시로 확인)
_bench_lock = threading.Lock()


def _challenge_hash():
    return hashlib.sha256(CHALLENGE.read_bytes()).hexdigest()[:16]


def _read_benchmarks():
    if not BENCH_FILE.exists():
        return {}
    data = json.loads(BENCH_FILE.read_text(encoding="utf-8"))
    return data.get("results", {}) if data.get("challenge") == _challenge_hash() else {}


@app.get("/v1/benchmark/{model_id}")
def benchmark(model_id: str):
    with _bench_lock:
        cached = _read_benchmarks()
        if model_id == "deployed":
            scorer(model_id)  # 최신 배포 버전을 먼저 읽어야 bench_key가 그 버전을 가리킨다
        if bench_key(model_id) in cached:
            return cached[bench_key(model_id)]
        score = scorer(model_id)
        threshold = MODELS[model_id]["threshold"]()
        rows = pd.read_csv(CHALLENGE)
        started = time.perf_counter()
        blocked = [score(text) >= threshold for text in rows.text]
        elapsed = time.perf_counter() - started
        attacks = rows.label == 1
        result = {
            "attack_blocked": int(sum(b for b, a in zip(blocked, attacks) if a)), "attack_total": int(attacks.sum()),
            "normal_passed": int(sum(not b for b, a in zip(blocked, attacks) if not a)), "normal_total": int((~attacks).sum()),
            "threshold": round(threshold, 4), "ms_per_text": round(elapsed * 1000 / len(rows), 1),
            "set": "challenge.csv (공격 50 · 정상 50, 학습에 쓰지 않은 시험 전용)",
        }
        cached[bench_key(model_id)] = result
        BENCH_FILE.write_text(json.dumps({"challenge": _challenge_hash(), "results": cached}, ensure_ascii=False, indent=2), encoding="utf-8")
        return result


class CheckRequest(BaseModel):
    texts: list[str]


@app.post("/v1/check")
def check(request: CheckRequest):
    return {"blocked": check_texts([text[:20000] for text in request.texts[:20]])}


class OutcomeRequest(BaseModel):
    text: str
    answer: str
    request_id: str | None = None


@app.post("/v1/outcome")
def outcome(request: OutcomeRequest):
    kinds = leak_kinds(find_leaks(request.answer, request.text))
    if kinds and LOG_PROMPTS:
        from mlops.adapters import store
        save_quietly(lambda: store.record_leak(request.text, kinds, request.request_id))
    return {"leaked": bool(kinds)}


@app.get("/up")
def up():
    available = [model_id for model_id, info in MODELS.items() if info["available"]()]
    state = {"ok": True, "model": "hub", "models": available}
    if MLOPS:  # 대시보드가 보여 주는 '탐지 서버가 쓰는 배포 버전'
        if DEPLOYED.refresh().score is None:
            raise HTTPException(503, "배포된 모델이 없습니다")
        state.update(model_version=DEPLOYED.version, threshold=DEPLOYED.threshold)
    return state


if __name__ == "__main__":
    print(f"탐지 API 허브: http://localhost:{PORT}/v1/detect (모델: {', '.join(MODELS)}, 질문 저장 {'켬' if LOG_PROMPTS else '끔'})", flush=True)
    uvicorn.run(app, host="127.0.0.1", port=PORT, log_level="warning")
