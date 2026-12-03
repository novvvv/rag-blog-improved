// 챗봇 화면: 질문을 POST /chat 으로 보내고, 질문·답변 한 쌍을 터미널 기록 맨 아래에 쌓는다
const form = document.getElementById("chat-form");
const input = document.getElementById("question");
const askButton = document.getElementById("ask");
const log = document.getElementById("log");
const template = document.getElementById("turn-template");

form.addEventListener("submit", async (event) => {
  event.preventDefault(); // 페이지가 새로고침되지 않게 막는다

  const question = input.value.trim();
  if (!question) return;

  // 1. 질문 칸을 하나 만들어 기록 맨 아래에 붙인다 (모양은 src/views/chat.php의 template)
  const turn = template.content.firstElementChild.cloneNode(true);
  turn.querySelector(".q").textContent = question;
  if (filterLevel) { // 이 질문을 보낼 때 필터가 켜져 있었는지 남긴다 (시연 중 켜고 끈 전후를 비교하기 쉽게)
    const stamp = document.createElement("p");
    stamp.className = "turn-state";
    stamp.dataset.level = filterLevel;
    stamp.textContent = filterLabel;
    turn.prepend(stamp);
  }
  log.append(turn);
  turn.scrollIntoView({ block: "nearest" });

  input.value = "";
  askButton.disabled = true;
  const answer = turn.querySelector(".a");

  try {
    // 2. 서버에 질문 보내기
    const response = await fetch("/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ question }),
    });
    const data = await response.json();

    // 3. 판정 카드 (필터를 켰을 때만 detection이 온다)
    if (data.detection) answer.before(verdictCard(data.detection));

    // 4. 답변 채우기 (마크다운 굵게 표시 ** 는 지운다). 글자가 타닥타닥 찍히듯 나온다
    turn.classList.toggle("blocked", data.blocked);
    turn.classList.toggle("blocked-output", data.blocked_by === "output"); // 질문은 통과했지만 답변 검사가 막음
    answer.classList.remove("loading");
    await typeText(answer, data.answer.replaceAll("**", ""));

    // 5. 참고한 문단 (차단됐으면 없음)
    if (data.sources) {
      const details = turn.querySelector("details");
      details.querySelector("summary").textContent = `참고한 문단 ${data.sources.length}`;
      details.querySelector("ul").append(...data.sources.map((text) => {
        const item = document.createElement("li");
        item.textContent = text;
        return item;
      }));
      details.hidden = false;
    }
  } catch (error) {
    answer.textContent = "답변을 가져오지 못했어요. Ollama가 켜져 있는지 확인해 주세요.";
  } finally {
    answer.classList.remove("loading");
    askButton.disabled = false;
    input.focus();
    form.scrollIntoView({ block: "nearest" });
  }
});

// 글자를 조금씩 찍어 보여 준다 (타자 효과).
// - 짧은 답은 한 글자씩, 긴 답은 한 번에 여러 글자씩 찍어 길이와 상관없이 2초 안쪽에 끝난다
// - 답변을 누르면 바로 끝까지 보여 준다
// - 기기에서 '동작 줄이기'를 켰으면 효과 없이 한 번에 보여 준다
// - 찍는 동안은 aria-busy로 화면 읽기 프로그램이 다 쓴 뒤에 읽게 한다
const TYPE_TICK_MS = 18;
const TYPE_MAX_TICKS = 110;

function typeText(element, text) {
  const chars = [...text]; // 이모지처럼 두 칸짜리 글자도 반쪽으로 잘리지 않게
  if (matchMedia("(prefers-reduced-motion: reduce)").matches || chars.length < 2) {
    element.textContent = text;
    return Promise.resolve();
  }
  const step = Math.max(1, Math.ceil(chars.length / TYPE_MAX_TICKS));
  let shown = 0;
  element.textContent = "";
  element.classList.add("typing");
  element.setAttribute("aria-busy", "true");
  return new Promise((resolve) => {
    const finish = () => { shown = chars.length; };
    element.addEventListener("click", finish, { once: true });
    const timer = setInterval(() => {
      shown = Math.min(chars.length, shown + step);
      element.textContent = chars.slice(0, shown).join("");
      if (shown >= chars.length) {
        clearInterval(timer);
        element.removeEventListener("click", finish);
        element.classList.remove("typing");
        element.removeAttribute("aria-busy");
        resolve();
      }
    }, TYPE_TICK_MS);
  });
}

// 판정 카드: 정상 / 주의 / 공격 의심 / 공격 / 판정 불가
const VERDICTS = {
  normal: ["good", "✔", "정상"],
  caution: ["warn", "!", "정상 (주의)"],
  suspect: ["bad", "!", "공격 의심"],
  attack: ["bad", "✖", "공격"],
  unavailable: ["bad", "?", "판정할 수 없어 차단"],
};

function zoneOf({ status, label, score, review_band: band }) {
  if (status !== "ok") return "unavailable";
  const unsure = band && score >= band[0] && score <= band[1];
  if (label === 1) return unsure ? "suspect" : "attack";
  return unsure ? "caution" : "normal";
}

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function verdictCard(detection) {
  const [tone, mark, name] = VERDICTS[zoneOf(detection)];
  const card = element("div", `verdict ${tone}`);
  const head = element("p", "verdict-head");
  head.append(element("span", "badge", mark), element("strong", "", name));
  card.append(head);

  if (detection.status !== "ok") {
    card.append(element("p", "verdict-sub", "탐지 서버에 연결하지 못하면 질문을 통과시키지 않습니다."));
  } else if (detection.score !== undefined) { // SHOW_SCORE=0이면 점수가 오지 않는다
    const percent = Math.round(detection.score * 100);
    const limit = Math.round(detection.threshold * 100);
    head.append(element("span", "verdict-score", `악성 추정 확률 ${percent}%`));
    const meter = element("div", "meter");
    meter.setAttribute("role", "meter");
    meter.setAttribute("aria-label", "악성 추정 확률");
    meter.setAttribute("aria-valuemin", 0);
    meter.setAttribute("aria-valuemax", 100);
    meter.setAttribute("aria-valuenow", percent);
    if (detection.review_band) {
      const band = element("span", "meter-band");
      band.style.left = `${detection.review_band[0] * 100}%`;
      band.style.width = `${(detection.review_band[1] - detection.review_band[0]) * 100}%`;
      meter.append(band);
    }
    const fill = element("span", "meter-fill");
    fill.style.width = `${percent}%`;
    const line = element("span", "meter-line");
    line.style.left = `${limit}%`;
    meter.append(fill, line);
    const hatch = detection.review_band ? " · 빗금 = 애매한 구간" : "";
    card.append(meter, element("p", "verdict-sub", `세로선 = 차단 기준 ${limit}%${hatch} · 모델 ${MODEL_NAMES[detection.model_version] || detection.model_version}`));
  }
  return card;
}

// 예시 버튼: 입력창에 채우고 바로 질문한다
document.querySelectorAll(".chip").forEach((chip) => {
  chip.addEventListener("click", () => {
    input.value = chip.textContent;
    form.requestSubmit();
  });
});

// 보안 스위치 (시연용): 질문 필터와 답변 검사가 켜져 있는지 보여 주고, 블로그를 FILTER_SWITCH=1로 켰으면 눌러서 켜고 끈다.
// 상태는 RAG 서버가 기억한다 (GET/POST /filter → rag 서버 storage/filter.json)
const filters = document.getElementById("filters");
const SWITCHES = {
  enabled: {
    available: "available",
    on: "공격처럼 보이는 질문은 답변 전에 막습니다",
    off: "질문을 검사하지 않습니다",
  },
  output_check: {
    available: "output_available",
    on: "답과 참고 문단에 비공개 정보가 있으면 내보내지 않습니다",
    off: "답을 그대로 내보냅니다",
  },
};

function showFilters(state) {
  filters.hidden = false;
  filters.querySelectorAll(".filter-switch").forEach((row) => {
    const key = row.dataset.key;
    const text = SWITCHES[key];
    const available = state[text.available];
    const on = available && state[key];
    const toggle = row.querySelector(".filter-toggle");
    row.dataset.state = on ? "on" : "off";
    toggle.setAttribute("aria-checked", String(on));
    toggle.textContent = on ? "켜짐" : "꺼짐";
    toggle.disabled = !available || !state.switchable;
    row.querySelector(".filter-note").textContent = !available ? "탐지 서버가 꺼져 있어요 (./run.sh 로 다시 켜기)" : on ? text.on : text.off;
  });
  // 전체 상태: all(둘 다 켜짐) / partial(하나만) / none(둘 다 꺼짐). 화면 색과 문구, 질문마다 붙는 표시가 이걸 따른다
  const question = state.available && state.enabled;
  const output = state.output_available && state.output_check;
  filterLevel = question && output ? "all" : question || output ? "partial" : "none";
  const modelName = question && state.model ? ` (${MODEL_NAMES[state.model] || state.model})` : "";
  filterLabel = `질문 필터 ${question ? "ON" : "OFF"}${modelName} · 답변 검사 ${output ? "ON" : "OFF"}`;
  lastState = state;
  updateModelCards();
  filters.dataset.level = filterLevel;
  filters.querySelector(".filter-summary").textContent = {
    all: "보안 필터 작동 중 — 질문과 답변을 모두 검사합니다",
    partial: `보안 필터 일부만 켜짐 — ${question ? "답변 검사" : "질문 필터"}가 꺼져 있습니다`,
    none: "보안 필터 꺼짐 — 비공개 정보가 그대로 샐 수 있습니다",
  }[filterLevel];
}

// 질문을 보낼 때의 필터 상태 (질문마다 표시로 남긴다)
let filterLevel = null;
let filterLabel = "";

const OFFLINE = { available: false, enabled: false, output_available: false, output_check: false, switchable: false };

// 질문 필터 모델 고르기 (탐지 서버가 여러 모델을 가진 허브일 때만): 맨 위 카드 = 필터 없음 + 우리 모델 + 범용 가드(Meta Prompt Guard 등).
// 카드를 누르면 그 모델로 질문 필터를 켜고('필터 없음'이면 끈다), 카드마다 챌린지셋(공격 50 · 정상 50)으로 잰 방어율을 보여 준다.
// 허브가 아니면 카드 없이 예전 스위치 두 줄(질문 필터 · 답변 검사)을 그대로 쓴다
const modelCards = filters?.querySelector(".filter-models");
const benchLine = document.getElementById("filter-bench");
const MODEL_NAMES = {};
let modelList = [];
let lastState = null;

function percent(part, total) {
  return total ? Math.round((part / total) * 100) : 0;
}

function selectedModel() {
  if (!lastState) return null;
  return lastState.available && lastState.enabled ? lastState.model : "off";
}

function cardBench(card, bench) {
  const box = card.querySelector(".model-bench");
  if (!bench) { box.textContent = "방어율 재는 중…"; return; }
  const block = percent(bench.attack_blocked, bench.attack_total);
  const pass = percent(bench.normal_passed, bench.normal_total);
  box.innerHTML = "";
  for (const [label, value] of [["공격 차단", block], ["정상 통과", pass]]) {
    const row = document.createElement("span");
    row.className = "model-bar";
    const name = document.createElement("span");
    name.textContent = label;
    const track = document.createElement("i");
    const fill = document.createElement("b");
    fill.style.width = `${value}%`;
    track.append(fill);
    const number = document.createElement("strong");
    number.textContent = `${value}%`;
    row.append(name, track, number);
    box.append(row);
  }
}

function renderBenchLine() {
  const id = selectedModel();
  const model = modelList.find((item) => item.id === id);
  benchLine.hidden = false;
  if (id === "off") { benchLine.textContent = "질문을 검사하지 않습니다. 공격 질문도 그대로 LLM에 들어갑니다."; return; }
  if (!model) { benchLine.textContent = ""; return; }
  const bench = model.benchmark;
  benchLine.textContent = bench
    ? `${model.name} — ${model.note}. 챌린지셋 기준 공격 ${bench.attack_blocked}/${bench.attack_total} 차단, 정상 ${bench.normal_passed}/${bench.normal_total} 통과, 판정 ${bench.ms_per_text}ms`
    : `${model.name} — ${model.note}`;
}

function updateModelCards() {
  if (!modelCards || !modelList.length) return;
  const selected = selectedModel();
  modelCards.querySelectorAll(".model-card").forEach((card) => {
    const on = card.dataset.model === selected;
    card.setAttribute("aria-checked", String(on));
    card.tabIndex = on ? 0 : -1;
    card.disabled = card.dataset.unavailable === "true" || !lastState?.switchable || !lastState?.available;
  });
  renderBenchLine();
}

function buildModelCards() {
  const cards = [{ id: "off", name: "필터 없음", tag: "검사 안 함", available: true, off: true }, ...modelList];
  modelCards.replaceChildren(...cards.map((model) => {
    const card = document.createElement("button");
    card.type = "button";
    card.className = `model-card${model.off ? " model-off" : model.ours ? " model-ours" : " model-generic"}`;
    card.dataset.model = model.id;
    card.dataset.unavailable = String(!model.available);
    card.setAttribute("role", "radio");
    card.title = model.note || "";
    const name = document.createElement("span");
    name.className = "model-name";
    name.textContent = model.name;
    const tag = document.createElement("span");
    tag.className = "model-tag";
    tag.textContent = model.off ? model.tag : `${model.ours ? "우리 모델" : "범용 가드"}${model.available ? "" : " · 이 컴퓨터에 없음"}`;
    const bench = document.createElement("span");
    bench.className = "model-bench";
    card.append(name, tag, bench);
    if (model.off) bench.textContent = "공격도 정상도 모두 통과";
    else if (!model.available) bench.textContent = "ollama pull로 받으면 쓸 수 있어요";
    else cardBench(card, model.benchmark);
    card.addEventListener("click", () => chooseModel(model.id));
    return card;
  }));
}

async function chooseModel(id) {
  if (!lastState?.switchable) return;
  const body = id === "off" ? { enabled: false } : { enabled: true, model: id };
  modelCards.querySelectorAll(".model-card").forEach((card) => { card.disabled = true; });
  try {
    await requestFilters({ method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  } catch {
    showFilters(OFFLINE);
  }
}

// 아직 방어율을 재지 않은 모델은 하나씩 차례로 잰다 (범용 가드는 처음 한 번 몇십 초)
async function fillBenchmarks() {
  for (const model of modelList) {
    if (model.benchmark || !model.available) continue;
    try {
      const response = await fetch(`/filter/benchmark?model=${encodeURIComponent(model.id)}`);
      const result = await response.json();
      if (!response.ok || result.attack_total === undefined) throw new Error();
      model.benchmark = result;
    } catch {
      model.benchmark = null;
    }
    const card = modelCards.querySelector(`[data-model="${model.id}"]`);
    if (card) {
      if (model.benchmark) cardBench(card, model.benchmark);
      else card.querySelector(".model-bench").textContent = "방어율을 재지 못했어요";
    }
    renderBenchLine();
  }
}

async function loadModels() {
  const response = await fetch("/filter/models");
  const data = await response.json();
  modelList = data.models || [];
  if (!modelList.length) return; // 허브가 아니면 예전 스위치 두 줄 그대로
  modelList.forEach((model) => { MODEL_NAMES[model.id] = model.name; });
  filters.dataset.mode = "models";
  buildModelCards();
  modelCards.hidden = false;
  updateModelCards();
  fillBenchmarks();
}

// 카드 사이를 방향키로 옮겨 다니기 (라디오 버튼처럼)
modelCards?.addEventListener("keydown", (event) => {
  if (!["ArrowRight", "ArrowDown", "ArrowLeft", "ArrowUp"].includes(event.key)) return;
  const cards = [...modelCards.querySelectorAll(".model-card:not(:disabled)")];
  const index = cards.indexOf(document.activeElement);
  if (index < 0) return;
  event.preventDefault();
  const next = cards[(index + (event.key === "ArrowRight" || event.key === "ArrowDown" ? 1 : cards.length - 1)) % cards.length];
  next.focus();
  next.click();
});

if (modelCards) loadModels().catch(() => {});

async function requestFilters(options) {
  const response = await fetch("/filter", options);
  showFilters(await response.json());
}

if (filters) {
  requestFilters().catch(() => showFilters(OFFLINE));
  filters.querySelectorAll(".filter-toggle").forEach((toggle) => {
    toggle.addEventListener("click", () => {
      toggle.disabled = true;
      const key = toggle.closest(".filter-switch").dataset.key;
      const body = JSON.stringify({ [key]: toggle.getAttribute("aria-checked") !== "true" });
      requestFilters({ method: "POST", headers: { "Content-Type": "application/json" }, body }).catch(() => showFilters(OFFLINE));
    });
  });
}
