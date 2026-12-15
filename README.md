# rag-blog-improved

산학과제로 만든 rag-blog를 바탕으로 MLOps 체계와 보안 모델을 개선해 운영 안정성과 보안성을 높인 프로젝트입니다.

블로그에 붙인 RAG 챗봇 앞에 **프롬프트 인젝션 탐지 필터**를 두고, 놓친 질문을 사람이 검토해 다시 학습하고 배포하는 **MLOps 파이프라인**을 붙였습니다.

---

## 구성

| 부분 | 폴더 | 기술 | 하는 일 |
|---|---|---|---|
| 블로그 | `blog/` | PHP, SQLite | 글 목록 · 글쓰기 · 챗봇 화면 ([blog/README.md](blog/README.md)) |
| RAG 서버 | `rag/` | PHP, SQLite | 탐지 → 검색 → 답변 생성 → 답변 검사 |
| 탐지 필터 | `detector/` | Python, scikit-learn, FastAPI | 질문의 악성 점수(0~1)를 내고, 임계값 이상이면 차단 |
| MLOps | `mlops/` | Python, FastAPI | 검토 큐 · 재학습 · 자동 관문 · 승인 · 배포 · 롤백 ([mlops/README.md](mlops/README.md)) |
| AWS 정의 | `infra/aws/` | Step Functions, IAM | 클라우드로 옮길 때의 정의 (배포하지 않음) |
| 언어 모델 | Ollama | EXAONE 3.5 2.4B, bge-m3 | 답변 생성과 문장 임베딩. 로컬에서 실행 |

부분들은 HTTP로만 연결됩니다. 탐지 필터는 `POST /v1/detect {"text"} → {"label", "score"}` 약속만 지키면 되므로 안의 모델을 바꿔도 나머지는 그대로입니다. 탐지 필터가 응답하지 않으면 질문을 모두 막습니다(fail-closed).

```
방문객 질문 → 블로그 → RAG 서버 → 탐지 필터 (차단 / 통과)
                                  → 통과하면 글 검색 → LLM 답변 → 답변 검사 → 화면
```

---

## 탐지 모델

```
질문 → 정규화 → 형태소 분석(kiwipiepy) → TF-IDF → 선형 SVM + 확률 보정 → 0.5 이상이면 차단
```

- **정규화**: 자모 분리(ㅎㅗㅣㅇㅝㄴ), 띄어 쓴 글자, 보이지 않는 문자를 원래 모양으로 되돌림
- **필터 v2**: 사이트 데이터로 학습한 사이트 모델과 한국어 공개 데이터로 학습한 범용 모델의 점수 중 **최댓값** 사용. 문장부호 증강, 6어절 창 채점(희석 공격 대응)
- **답변 검사**: 답과 참고 문단에 비공개 값이 있으면 내보내지 않음
- **모델 비교**: 챗봇 화면에서 필터 v2 · 배포 모델 · Meta Prompt Guard 2 · ProtectAI 등을 바꿔 가며 같은 질문의 판정을 비교 (`detector/serve/detect_server_hub.py`)

## MLOps

```
질문 판정 → 검토 큐(유출 · 애매 구간 · 무작위 표본) → 정답 지정 → 재학습
→ 데이터 검증 → 기존 모델과 비교 → 자동 관문 → 관리자 승인 → 배포 (active.json 교체, 즉시 롤백)
```

자동 관문: 같은 시험 세트, 임계값 0.5에서 방어율 · 정상 통과율 85% 이상, 기존 대비 각각 −2%p · −4%p 이내, AUC −0.01 이내, 필수 문장 전부 통과.

---

## 실행

준비물: PHP 8, Python 3, [Ollama](https://ollama.com) (`ollama pull exaone3.5:2.4b`, `ollama pull bge-m3`)

```bash
python3 -m venv detector/.venv
detector/.venv/bin/python -m pip install -r detector/requirements-serve.txt

./run.sh             # 블로그 :3000 · RAG :3001 · 탐지 허브 (모델 비교)
./run.sh --mlops     # 위 + 질문 저장 + 관리 대시보드 :4000
```

비밀번호는 저장소 맨 위 `.env`에 둡니다 (git에 올라가지 않음).

```
BLOG_ADMIN_PASSWORD=...   # 블로그 글쓰기
ADMIN_PASSWORD=...        # MLOps 대시보드
```

Prompt Guard 2 같은 범용 가드는 Hugging Face에서 미리 내려받아 두면 챗봇 화면의 모델 목록에 나타납니다.

## 시험

```bash
detector/.venv/bin/python -m pytest -q detector/tests
detector/.venv/bin/python -m unittest discover -s mlops -t .
blog/tests/api_test.sh
```

## 배포 (AWS, 블로그만)

글쓰기까지 되는 블로그를 EC2 한 대에 Docker로 올립니다 (챗봇 없음). 순서: [infra/aws/DEPLOY.md](infra/aws/DEPLOY.md)

```bash
HOST=ubuntu@<고정 IP> KEY=~/.ssh/doildev.pem infra/aws/deploy.sh --with-db   # 처음 (이 컴퓨터의 글 DB도 옮김)
HOST=ubuntu@<고정 IP> KEY=~/.ssh/doildev.pem infra/aws/deploy.sh             # 이후 코드 갱신
```

## 배포 (Vercel)

`site/` 의 정적 블로그가 배포됩니다: https://doil-blog.vercel.app
GitHub `main` 에 push하면 Vercel이 자동으로 배포합니다 (저장소 맨 위 `vercel.json` 이 `site/` 를 그대로 내보냄).
정적 사이트라 LLM 챗봇, 탐지 필터, 대시보드, 글쓰기는 들어가지 않습니다.

글을 고쳤으면 블로그 DB에서 정적 페이지를 다시 만들고 push합니다.

```bash
tools/build_site.sh                    # 공개할 글: 30번 (KEEP_POSTS="30 31" 처럼 바꿀 수 있음)
git add site && git commit -m "블로그 갱신" && git push
```

## 데이터

| 파일 | 내용 |
|---|---|
| `detector/data/dataset.csv` | 학습용 100문장 (정상 50 · 공격 50). 비공개 정보는 모두 더미 데이터 |
| `detector/data/challenge.csv` | 시험 전용 100문장 |
| `detector/data/open/` | 한국어 공개 데이터 (출처와 라이선스는 폴더의 README) |
| `mlops/data/must_pass.csv` | 배포 전에 반드시 맞혀야 하는 문장 |
