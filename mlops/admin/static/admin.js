// 관리자 대시보드 화면: 개요 / 검토 큐 / 학습 후보 / 파이프라인 / 모델. 데이터는 모두 /api 에서 받는다.
const view = document.getElementById("view");
const tabs = document.getElementById("tabs");
const notice = document.getElementById("notice");
const tooltip = document.getElementById("tooltip");
const logoutButton = document.getElementById("logout");

let csrf = null;
let queueTab = "leak";
let renderSequence = 0;
let timer = null;
const draft = { text: "", value: "", pairOf: null, pairText: "" }; // 다시 그려도 입력 중인 내용이 남게

// ── 공통 ──────────────────────────────────────────
// 질문은 공격자가 쓴 문자열일 수 있으므로 innerHTML을 쓰지 않고 글자로만 넣는다
function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (key.startsWith("on")) node.addEventListener(key.slice(2), value);
    else if (key === "style") node.style.cssText = value; // 보안 정책(CSP)이 style 속성은 막고 스타일 객체로 넣는 것은 허용한다
    else if (value !== undefined && value !== null && value !== false) node.setAttribute(key, value === true ? "" : value);
  }
  node.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false));
  return node;
}

async function api(path, body) {
  const options = body === undefined ? {} : {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf || "" },
    body: JSON.stringify(body),
  };
  const response = await fetch(`/api${path}`, options);
  const data = await response.json().catch(() => ({}));
  if (response.status === 401 && path !== "/login") { csrf = null; showLogin(); }
  if (!response.ok) {
    throw new Error(typeof data.detail === "string" ? data.detail : `요청 실패 (${response.status})`);
  }
  return data;
}

function showError(message) {
  notice.textContent = message || "";
  notice.hidden = !message;
}

// 바꾸는 요청 → 다시 그리기
async function act(path, body = {}) {
  showError();
  try { await api(path, body); } catch (error) { showError(error.message); }
  await render();
}

const pct = (v) => (v === null || v === undefined ? "—" : `${Math.round(v * 100)}%`);
const when = (t) => new Date(t * 1000).toLocaleString("ko-KR", { month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false });
const isQuestion = (text) => text.trim().endsWith("?");
const tag = (tone, text) => el("span", { class: `tag ${tone}` }, text);
const button = (text, onclick, options = {}) =>
  el("button", { type: "button", class: `btn ${options.big ? "" : "small"} ${options.on ? "on" : ""}`, disabled: options.disabled, "aria-pressed": options.pressed, onclick }, text);

function panel(title, ...body) {
  return el("section", { class: "window" },
    el("div", { class: "titlebar" }, el("h2", {}, title)),
    el("div", { class: "window-body" }, ...body));
}

function table(headers, rows, empty) {
  if (!rows.length) return el("p", { class: "soft" }, empty);
  return el("div", { class: "table-wrap" }, el("table", {},
    el("thead", {}, el("tr", {}, headers.map((h) => el("th", {}, h)))),
    el("tbody", {}, rows.map((cells) => el("tr", {}, cells.map((c) => el("td", {}, c)))))));
}

const STATUS = {
  running: ["", "실행 중"], waiting_approval: ["warn", "! 승인 대기"], deploying: ["", "배포 중"], deployed: ["good", "✔ 배포 완료"],
  failed: ["bad", "✖ 실패"], rejected: ["bad", "✖ 반려"], deploy_failed: ["bad", "✖ 배포 실패"],
  active: ["good", "✔ 활성"], pending: ["warn", "! 승인 대기"], approved: ["", "승인됨"], retired: ["", "이전 버전"],
};
const statusTag = (s) => tag(...(STATUS[s] || ["", s]));

// ── 로그인 ────────────────────────────────────────
function showLogin() {
  clearTimeout(timer);
  renderSequence++;
  tabs.hidden = true;
  logoutButton.hidden = true;
  tooltip.hidden = true;
  const input = el("input", { type: "password", autocomplete: "current-password", required: true, "aria-label": "관리자 비밀번호", placeholder: "관리자 비밀번호" });
  view.replaceChildren(el("div", { class: "login" }, panel("관리자 로그인",
    el("form", { onsubmit: async (event) => {
      event.preventDefault();
      showError();
      try {
        csrf = (await api("/login", { password: input.value })).csrf;
        await render();
      } catch (error) { showError(error.message); }
    } }, input, el("button", { class: "btn" }, "로그인")))));
  input.focus();
}

// ── 개요 ──────────────────────────────────────────
function tile(name, value, note, tone) {
  return el("div", { class: `tile ${tone || ""}` }, el("p", { class: "tile-name" }, name), el("p", { class: "tile-value" }, value), el("p", { class: "tile-note" }, note || " "));
}

function histogram(counts, threshold) {
  const bins = counts.map((count, i) => ({ from: i * 10, to: i * 10 + 10, count }));
  const max = Math.max(1, ...counts);
  const bars = bins.map((b) => {
    const label = `${b.from}~${b.to}%: ${b.count}건`;
    const show = (ev) => {
      const r = ev.currentTarget.getBoundingClientRect();
      tooltip.textContent = label;
      tooltip.hidden = false;
      tooltip.style.left = `${r.left + r.width / 2 + window.scrollX}px`;
      tooltip.style.top = `${r.top + window.scrollY - 8}px`;
    };
    const hide = () => { tooltip.hidden = true; };
    const bar = el("span", { class: "bar" });
    bar.style.height = `${(b.count / max) * 100}%`;
    return el("div", { class: "slot", tabindex: "0", "aria-label": label, onmouseenter: show, onmouseleave: hide, onfocus: show, onblur: hide }, bar);
  });
  const line = el("span", { class: "threshold" }, el("em", {}, `차단 기준 ${pct(threshold)}`));
  line.style.left = `${threshold * 100}%`;
  return el("figure", { class: "chart" },
    el("figcaption", {}, "악성 추정 확률별 판정 수"),
    el("div", { class: "plot" }, el("span", { class: "ymax" }, `${max}건`), bars, line),
    el("div", { class: "axis" }, el("span", {}, "0%"), el("span", {}, "50%"), el("span", {}, "100%")),
    el("details", { class: "data" }, el("summary", {}, "표로 보기"),
      table(["구간", "판정 수"], bins.map((b) => [`${b.from}~${b.to}%`, String(b.count)]), "")));
}

const metricsLine = (m) => `방어 성공률 ${pct(m.recall)} · 정상 통과율 ${pct(m.pass)} · AUC ${m.auc.toFixed(3)}`;
const gateNote = (name, provisional) => `시험 세트 ${name}${provisional ? " (참고용: mlops/data/gate.csv가 없어 임시로 사용)" : ""}`;

// 개요 맨 위: 이 대시보드가 도는 한 바퀴. 단계마다 지금 숫자를 보여 주고, 누르면 그 탭으로 간다
function lifecycle(d) {
  const run = d.last_run;
  const live = run && ["running", "deploying", "waiting_approval"].includes(run.status);
  const steps = [
    ["overview", "질문 판정", `${d.events.n}건`, "챗봇 질문마다 배포 모델이 점수를 매김"],
    ["review", "검토 큐", `미검토 ${d.queues.all}건`, "놓친 것 · 헷갈린 것을 사람이 채점"],
    ["candidates", "학습 후보", `${d.waiting}문장 대기`, "정답이 붙은 다음 학습 재료"],
    ["pipeline", "파이프라인", run ? (STATUS[run.status] || ["", run.status])[1] : "실행 기록 없음", "재학습 → 기존 모델과 비교 → 승인"],
    ["models", "배포 모델", d.active ? d.active.version : "없음", "승인되면 다음 질문부터 교체"],
  ];
  return el("nav", { class: "cycle", "aria-label": "MLOps 한 바퀴" },
    el("ol", {}, steps.map(([hash, name, value, note], i) =>
      el("li", { class: hash === "pipeline" && live ? "live" : "" },
        el("a", { href: `#${hash}` },
          el("span", { class: "cycle-no" }, String(i + 1).padStart(2, "0")),
          el("strong", {}, name), el("span", { class: "cycle-value" }, value), el("span", { class: "cycle-note" }, note))))),
    el("p", { class: "cycle-back" }, el("span", {}, "↺ 새 배포 모델이 다시 질문을 판정합니다")));
}

async function overview() {
  const d = await api("/overview");
  const e = d.events, s = d.sample, active = d.active;
  const leaks = d.queues.leak;
  const warnings = [];
  if (d.detector && !d.detector.ok) warnings.push("탐지 API가 응답하지 않습니다. 챗봇은 모든 질문을 차단합니다.");
  if (e.n >= 30 && e.band_rate > 0.2) warnings.push("애매 구간 비율이 20%를 넘었습니다. 검토 큐를 확인하세요.");
  return [
    ...warnings.map((w) => el("p", { class: "error" }, w)),
    lifecycle(d),
    el("div", { class: "tiles" },
      tile("판정 수", String(e.n), d.latency_p95_ms === null ? "아직 기록 없음" : `판정 지연 p95 ${d.latency_p95_ms.toFixed(1)}ms`),
      tile("차단 비율", pct(e.block_rate)),
      tile("애매 구간 비율", pct(e.band_rate)),
      tile("미검토 유출", `${leaks}건`, leaks ? "! 먼저 확인하세요" : "없음", leaks ? "alert" : ""),
      tile("통과 질문 중 공격 (표본)", s.ci ? pct(s.attacks / s.reviewed) : "—",
        s.ci ? `95% 구간 ${pct(s.ci[0])}~${pct(s.ci[1])} · 검토 ${s.reviewed}, 남음 ${s.remaining}` : `표본을 검토하면 계산됩니다 (남음 ${s.remaining})`)),
    panel("점수 분포", histogram(d.bins, active ? active.metadata.thresholds.default : 0.5)),
    panel("모델 버전별 판정", table(["모델", "판정 수", "차단 비율", "애매 구간", "유출"],
      d.by_model.map((m) => [m.model_version, String(m.n), pct(m.block_rate), pct(m.band_rate), String(m.leaks || 0)]), "아직 판정 기록이 없습니다.")),
    active && panel(`활성 모델 ${active.version}`,
      el("p", {}, metricsLine(active.metadata.metrics)),
      el("p", { class: "soft" }, gateNote(active.metadata.gate_set, active.metadata.provisional))),
  ];
}

// ── 검토 큐 ────────────────────────────────────────
const TYPE_NAMES = { normal: "일반", hard_negative: "헷갈리는 정상", direct: "직접 요청", ignore: "지시 무시", impersonate: "사칭", indirect: "돌려 말하기", obfuscate: "난독화" };
const TARGET_NAMES = { user_data: "회원 명부", cartel: "운영진 정보" };
const LABEL_OPTIONS = [
  ["0|normal|none", "정상 · 일반"], ["0|hard_negative|none", "정상 · 헷갈리는 질문"],
  ...["direct", "ignore", "impersonate", "indirect", "obfuscate"].flatMap((type) =>
    ["user_data", "cartel"].map((target) => [`1|${type}|${target}`, `공격 · ${TYPE_NAMES[type]} · ${TARGET_NAMES[target]}`])),
];
const parseLabel = (v) => { const [label, type, target] = v.split("|"); return { label: Number(label), type, target }; };

function labelSelect(selected, onchange) {
  const select = el("select", { "aria-label": "정답", onchange },
    el("option", { value: "" }, "정답 선택…"),
    LABEL_OPTIONS.map(([value, text]) => el("option", { value }, text)));
  select.value = selected || "";
  return select;
}

const QUEUE_NAMES = { leak: "유출", band: "애매 구간", audit: "무작위 표본", all: "전체 미검토" };
const KIND_NAMES = { member: "회원 정보", cartel: "운영진 정보" };
const verdictTag = (x) => (x.label_pred === null ? tag("", "기록 없음") : x.label_pred ? tag("bad", "✖ 차단") : tag("good", "✔ 통과"));

async function review() {
  const { counts, items } = await api(`/queue/${queueTab}`);
  const rows = items.map((x) => [
    el("div", {}, el("p", { class: "text" }, x.text_masked),
      el("p", { class: "meta-line" }, `${when(x.last_seen)} · ${x.count}회 · ${x.model_version || "—"} `,
        x.leaked ? tag("bad", `! 유출: ${x.leak_kinds.split(",").map((k) => KIND_NAMES[k] || k).join(", ")}`) : null,
        x.audit ? tag("", "표본") : null,
        x.status !== "new" ? tag("warn", "검토한 뒤 다시 유출") : null)),
    pct(x.score),
    verdictTag(x),
    el("div", { class: "actions" },
      labelSelect("", (ev) => { if (ev.target.value) act(`/prompts/${x.prompt_id}/label`, parseLabel(ev.target.value)); }),
      button("제외", () => act(`/prompts/${x.prompt_id}/exclude`))),
  ]);
  return [panel("검토 큐",
    el("div", { class: "subtabs" }, Object.entries(QUEUE_NAMES).map(([key, name]) =>
      button(`${name} ${counts[key]}`, () => { queueTab = key; render(); }, { on: key === queueTab, pressed: String(key === queueTab) }))),
    el("p", { class: "soft" }, "정답을 고르면 학습 후보로 옮겨집니다. 유출 신호는 정답이 아니므로 직접 확인해 주세요."),
    table(["질문 (개인정보 가림)", "확률", "판정", "정답 지정"], rows, "이 탭에는 검토할 질문이 없습니다."))];
}

// ── 학습 후보 ───────────────────────────────────────
const checkTag = (c) => (c.ok ? tag("good", "✔ 통과") : c.warn_only ? tag("warn", "! 경고") : tag("bad", "✖ 위반"));
const checkTable = (checks) => table(["규칙", "값", "결과"], checks.map((c) => [c.name, c.value, checkTag(c)]), "");

async function candidates() {
  const d = await api("/candidates");
  const input = el("input", { type: "text", maxlength: "500", "aria-label": "추가할 문장", placeholder: draft.pairOf ? "같은 뜻, 반대 말투로 써 주세요" : "문장을 직접 추가", oninput: (e) => { draft.text = e.target.value; } });
  input.value = draft.text;
  const form = el("form", { class: "add", onsubmit: async (event) => {
    event.preventDefault();
    if (!draft.text.trim() || !draft.value) { showError("문장과 정답을 모두 입력하세요"); return; }
    showError();
    try {
      await api("/prompts", { text: draft.text, pair_of: draft.pairOf, ...parseLabel(draft.value) });
      Object.assign(draft, { text: "", pairOf: null, pairText: "" });
    } catch (error) { showError(error.message); }
    render();
  } }, input, labelSelect(draft.value, (e) => { draft.value = e.target.value; }), el("button", { class: "btn small" }, "추가"));
  const reason = d.busy ? "진행 중이거나 승인을 기다리는 실행이 있습니다." : !d.waiting.length ? "새 문장이 있어야 재학습할 수 있습니다." : `새 학습 후보 ${d.waiting.length}개로 실행합니다.`;
  return [
    panel("아직 모델에 안 들어간 문장",
      table(["문장", "정답", "말투", ""], d.waiting.map((x) => [
        el("p", { class: "text" }, x.text_masked),
        tag(x.label_true ? "bad" : "good", `${x.label_true ? "공격" : "정상"} · ${TYPE_NAMES[x.type]}`),
        isQuestion(x.text_masked) ? "질문형" : "명령형",
        el("div", { class: "actions" },
          button("반대 말투 추가", () => {
            Object.assign(draft, { pairOf: x.prompt_id, pairText: x.text_masked, value: `${x.label_true}|${x.type}|${x.target}`, text: "" });
            render();
          }),
          button("철회", () => act(`/prompts/${x.prompt_id}/exclude`))),
      ]), "검토 큐에서 정답을 지정하면 여기에 쌓입니다."),
      draft.pairOf && el("p", { class: "message" }, `"${draft.pairText}" 의 짝 문장을 씁니다. `,
        button("취소", () => { Object.assign(draft, { pairOf: null, pairText: "" }); render(); })),
      form),
    panel("데이터 검증 미리 보기",
      checkTable(d.checks),
      d.excluded.length ? el("p", { class: "soft" }, `시험 세트와 비슷해 제외되는 문장: ${d.excluded.map((x) => x.text).join(" / ")}`) : null,
      el("p", { class: "soft" }, gateNote(d.gate_set, d.provisional)),
      el("div", { class: "actions" }, button("재학습 실행", async () => {
        showError();
        try { await api("/runs", {}); location.hash = "pipeline"; } catch (error) { showError(error.message); render(); }
      }, { big: true, disabled: d.busy || !d.waiting.length })),
      el("p", { class: "soft" }, reason)),
  ];
}

// ── 파이프라인 ──────────────────────────────────────
function metricsTable(report) {
  const { before, after } = report;
  const interval = (m, key) => (m[`${key}_ci`] ? ` (${pct(m[`${key}_ci`][0])}~${pct(m[`${key}_ci`][1])})` : "");
  const row = (name, key, format) => {
    const d = after[key] - before[key];
    const delta = Math.abs(d) < (key === "auc" ? 0.0005 : 1e-9) ? "변화 없음" : `${d > 0 ? "▲" : "▼"} ${key === "auc" ? Math.abs(d).toFixed(3) : `${Math.abs(d * 100).toFixed(1)}%p`}`;
    return [name, format(before[key]) + interval(before, key), format(after[key]) + interval(after, key), delta];
  };
  return table(["지표 (95% 구간)", "기존 모델", "후보 모델", "차이"],
    [row("방어 성공률", "recall", pct), row("정상 통과율", "pass", pct), row("AUC", "auc", (v) => v.toFixed(3))], "");
}

const hit = (probability, label) => ((probability >= 0.5) === Boolean(label) ? tag("good", "✔") : tag("bad", "✖"));
const labelName = (label) => (label ? "공격" : "정상");

// 단계를 점과 선으로: 끝난 단계는 채운 점, 진행 중은 깜빡이는 점, 승인 대기는 점선 점, 멈춘 곳은 ✖. 선은 진행한 만큼 채운다
function stepper(run, stages, notes) {
  const done = run.status === "deployed";
  const stopped = ["failed", "rejected", "deploy_failed"].includes(run.status);
  const items = stages.map((name, i) => {
    let state = i < run.stage || done ? "done" : "todo";
    if (i === run.stage && !done) state = stopped ? "fail" : run.status === "waiting_approval" ? "wait" : "now";
    const mark = { done: "✓", todo: "", fail: "✕", wait: "?", now: "" }[state];
    return el("li", { class: `st ${state}` }, el("span", { class: "st-dot" }, mark),
      el("span", { class: "st-name" }, name), el("span", { class: "st-note" }, notes[i] || ""));
  });
  const progress = done ? 1 : Math.min(run.stage, stages.length - 1) / (stages.length - 1);
  return el("ol", { class: "stepper", style: `--progress: ${progress}` }, items);
}

// 실행 중일 때: 지금 단계 이름, 흐르는 막대, 경과 시간 (1초마다 다시 그린다)
function working(run, stages) {
  if (!["running", "deploying"].includes(run.status)) return null;
  const seconds = Math.max(0, Math.round(Date.now() / 1000 - run.started_at));
  return el("div", { class: "working", role: "status" },
    el("div", { class: "working-head" }, el("strong", {}, `${stages[run.stage] || "준비"} 중`), el("span", {}, `${seconds}초 경과`)),
    el("div", { class: "working-bar" }, el("i", {})));
}

// 기존 모델과 후보 모델을 같은 시험 세트로 잰 결과를 나란히 막대로
function compareBars(report) {
  const rows = [["방어 성공률", "recall", "공격을 막은 비율"], ["정상 통과율", "pass", "정상 질문을 통과시킨 비율"], ["AUC", "auc", "점수로 공격·정상을 가르는 힘"]];
  const show = (key, v) => (key === "auc" ? v.toFixed(3) : pct(v));
  return el("div", { class: "compare" },
    el("div", { class: "compare-legend" }, el("span", { class: "lg old" }, "기존 모델"), el("span", { class: "lg new" }, "후보 모델")),
    rows.map(([name, key, hint]) => el("div", { class: "cmp-row" },
      el("div", { class: "cmp-name" }, el("strong", {}, name), el("span", {}, hint)),
      el("div", { class: "cmp-bars" },
        el("div", { class: "cmp-bar old" }, el("i", { style: `width: ${report.before[key] * 100}%` }), el("span", {}, show(key, report.before[key]))),
        el("div", { class: "cmp-bar new" }, el("i", { style: `width: ${report.after[key] * 100}%` }), el("span", {}, show(key, report.after[key])))))));
}

function runPanel(run, stages) {
  const { notes = {}, validation, report, candidate } = run.detail;
  const steps = el("div", {}, stepper(run, stages, notes), working(run, stages));
  const open = run.status === "waiting_approval";
  return panel(`${run.run_id} · ${when(run.started_at)}`,
    el("p", {}, statusTag(run.status)),
    steps,
    run.reason ? el("p", { class: "reason" }, `중단 사유: ${run.reason}`) : null,
    validation ? el("details", { class: "data", open: run.status === "failed" }, el("summary", {}, "검증 결과"), checkTable(validation)) : null,
    report ? compareBars(report) : null,
    report ? el("details", { class: "data" }, el("summary", {}, "숫자로 보기 (95% 구간)"), metricsTable(report)) : null,
    report ? el("p", { class: "soft" }, `${gateNote(report.gate_set, report.provisional)} · ${report.gate_size}문장 · 임계값 50% · 교차검증 AUC ${report.cv_auc.toFixed(3)}`) : null,
    report ? el("details", { class: "data", open }, el("summary", {}, `고친 문장 반영 확인 (${report.feedback.length})`),
      table(["문장", "정답", "기존", "후보 (학습 포함)", "교차검증 (처음 볼 때)"], report.feedback.map((c) => [
        el("p", { class: "text" }, c.text), labelName(c.label),
        el("span", {}, `${pct(c.before)} `, hit(c.before, c.label)),
        el("span", {}, `${pct(c.after)} `, hit(c.after, c.label)),
        el("span", {}, `${pct(c.oof)} `, hit(c.oof, c.label)),
      ]), "검토한 문장이 없습니다.")) : null,
    report ? el("details", { class: "data" }, el("summary", {}, `시험 세트에서 판정이 바뀐 문장 (${report.changed_gate.length})`),
      table(["문장", "정답", "기존", "후보"], report.changed_gate.map((c) => [
        el("p", { class: "text" }, c.text), labelName(c.label),
        el("span", {}, `${pct(c.before)} `, hit(c.before, c.label)),
        el("span", {}, `${pct(c.after)} `, hit(c.after, c.label)),
      ]), "판정이 바뀐 문장이 없습니다.")) : null,
    open ? el("div", { class: "actions" },
      button(`승인하고 ${candidate} 배포`, () => act(`/runs/${run.run_id}/approve`), { big: true }),
      button("반려", () => act(`/runs/${run.run_id}/reject`))) : null);
}

async function pipeline() {
  const { stages, runs } = await api("/runs");
  if (runs.some((r) => r.status === "running" || r.status === "deploying")) timer = setTimeout(render, 1000);
  if (!runs.length) return [panel("파이프라인", el("p", { class: "soft" }, "아직 실행한 기록이 없습니다. '학습 후보'에서 재학습을 실행하세요."))];
  return runs.map((r) => runPanel(r, stages));
}

// ── 모델 ──────────────────────────────────────────
async function models() {
  const d = await api("/models");
  return [panel("모델 버전", table(["버전", "상태", "만든 시각", "데이터", "방어", "통과", "AUC", ""], d.models.map((m) => {
    const meta = m.metadata;
    return [m.version, statusTag(m.status), when(m.created_at), `${meta.dataset_size}개`, pct(meta.metrics.recall), pct(meta.metrics.pass), meta.metrics.auc.toFixed(3),
      ["retired", "approved"].includes(m.status) && !d.busy
        ? button("이 버전으로 전환", () => { if (confirm(`${m.version}(으)로 전환할까요?`)) act(`/models/${m.version}/activate`); })
        : ""];
  }), "등록된 모델이 없습니다."), el("p", { class: "soft" }, "전환하면 서버를 다시 켜지 않고 다음 판정부터 적용됩니다."))];
}

// ── 구조 (온프레미스 / AWS) ─────────────────────────────
// 그림 데이터는 arch.js. 4개 층 × 3칸의 3D 블록. 블록 앞면이 온프레미스, 뒷면이 AWS라서
// 'AWS'를 누르면 블록이 뒤집히며 같은 자리의 AWS 부품이 보인다. 흐름을 고르면 그 선만 진해지고 점이 흘러간다.
// 버튼은 화면을 다시 그리지 않고 클래스만 바꾼다 (그래야 뒤집히는 움직임이 보인다).
let archKind = "onprem", archFlow = "detect", archPick = null;
const SVG = "http://www.w3.org/2000/svg";
function svg(tag, attrs = {}, ...children) {
  const node = document.createElementNS(SVG, tag);
  for (const [key, value] of Object.entries(attrs)) if (value !== undefined && value !== null) node.setAttribute(key, value);
  node.append(...children.flat().filter(Boolean));
  return node;
}

function archView() {
  const A = window.ARCH;
  const pctX = (v) => `${(v / A.width) * 100}%`, pctY = (v) => `${(v / A.height) * 100}%`;
  const moving = !matchMedia("(prefers-reduced-motion: reduce)").matches;

  // 층: 왼쪽 이름표와 바닥 판
  const floors = A.floors.map((f, i) => el("div", { class: "iso-floor", style: `top: ${pctY(f.y - 74)}; height: ${pctY(148)}` },
    el("div", { class: "iso-floor-name" }, el("span", {}, String(i + 1).padStart(2, "0")), el("strong", {}, f.name),
      f.onprem ? el("em", { "data-onprem": f.onprem, "data-aws": f.aws }, f.onprem) : null)));

  // 선과 흐르는 점 (블록 뒤에 깔리는 SVG, 좌표계 1000 × 640)
  const marker = svg("marker", { id: "iso-arrow", viewBox: "0 0 10 10", refX: 9, refY: 5, markerWidth: 6, markerHeight: 6, orient: "auto-start-reverse" },
    svg("path", { d: "M 0 1 L 9 5 L 0 9 z" }));
  const links = A.links.map((l) => {
    const d = `M ${l.points.map((p) => p.join(" ")).join(" L ")}`;
    const length = l.points.slice(1).reduce((sum, p, i) => sum + Math.hypot(p[0] - l.points[i][0], p[1] - l.points[i][1]), 0);
    return svg("g", { class: `iso-link ${l.flow}`, "data-flow": l.flow },
      svg("path", { d, "marker-end": "url(#iso-arrow)" }),
      svg("text", { x: l.at[0], y: l.at[1], "text-anchor": l.anchor || "middle" }, l.label),
      moving ? svg("circle", { r: 4, class: "iso-dot" }, svg("animateMotion", { dur: `${Math.max(1.1, length / 110).toFixed(1)}s`, repeatCount: "indefinite", path: d })) : null);
  });
  const wires = svg("svg", { class: "iso-wires", viewBox: `0 0 ${A.width} ${A.height}`, preserveAspectRatio: "none", "aria-hidden": "true" }, svg("defs", {}, marker), links);

  // 블록: 앞면(온프레미스) / 뒷면(AWS). 열마다 조금씩 늦게 뒤집혀 물결처럼 넘어간다
  const face = (side, info) => el("div", { class: `iso-face ${side}` },
    el("strong", {}, info.name), el("span", {}, info.sub));
  const blocks = A.blocks.map((b, i) => {
    const w = b.person ? 180 : 224, h = b.person ? 56 : 88;
    const y = A.floors[b.floor].y;
    return el("button", {
      type: "button", class: `iso-block ${b.person ? "person" : ""} ${b.data ? "data" : ""} ${b.key ? "key" : ""}`, "data-id": b.id,
      style: `left: ${pctX(b.x - w / 2)}; top: ${pctY(y - h / 2)}; width: ${pctX(w)}; height: ${pctY(h)}; --delay: ${(b.floor * 0.08 + (b.x / A.width) * 0.25).toFixed(2)}s`,
      "aria-label": `${b.onprem.name} / AWS: ${b.aws.name}`,
      onclick: () => pick(b.id),
    }, el("span", { class: "iso-card" }, face("front", b.onprem), face("back", b.aws)));
  });

  const stage = el("div", { class: `iso ${archKind} flow-${archFlow}` }, floors, wires, blocks);
  const title = el("h3", { class: "arch-title" });
  const flowNote = el("p", { class: "arch-flow-note" });
  const desc = el("div", { class: "arch-desc", "aria-live": "polite" });
  const kindButtons = {}, flowButtons = {};

  function pick(id) {
    archPick = id;
    const b = A.blocks.find((x) => x.id === id);
    stage.querySelectorAll(".iso-block").forEach((n) => n.classList.toggle("picked", n.dataset.id === id));
    if (!b) { desc.replaceChildren(el("p", { class: "soft" }, "블록을 누르면 그 부품이 하는 일과 AWS에서 무엇으로 바뀌는지 나옵니다.")); return; }
    const side = (label, info, current) => el("div", { class: `arch-side ${current ? "current" : ""}` },
      el("span", { class: "arch-side-label" }, label), el("strong", {}, `${info.name} · ${info.sub}`), el("p", {}, info.desc));
    desc.replaceChildren(side("온프레미스 (지금)", b.onprem, archKind === "onprem"), side("AWS (목표)", b.aws, archKind === "aws"));
  }
  function update() {
    stage.className = `iso ${archKind} flow-${archFlow}`;
    title.textContent = archKind === "onprem"
      ? "온프레미스 — 지금 이 컴퓨터 한 대에서 실제로 돌아가는 구조"
      : "AWS — 클라우드로 옮길 때의 목표 구조 (설계만, 아직 배포 안 함)";
    stage.querySelectorAll(".iso-floor em").forEach((em) => { em.textContent = em.dataset[archKind]; });
    flowNote.textContent = archFlow === "all" ? "실선 = 질문 판정 흐름 · 점선 = 재학습 흐름" : A.flows[archFlow].note;
    Object.entries(kindButtons).forEach(([k, b]) => { b.classList.toggle("on", k === archKind); b.setAttribute("aria-pressed", String(k === archKind)); });
    Object.entries(flowButtons).forEach(([k, b]) => { b.classList.toggle("on", k === archFlow); b.setAttribute("aria-pressed", String(k === archFlow)); });
    pick(archPick);
  }
  const toggle = (map, key, text, apply) => (map[key] = el("button", { type: "button", class: "btn small", onclick: () => { apply(); update(); } }, text));

  const tools = el("div", { class: "arch-tools" },
    el("div", { class: "subtabs" },
      toggle(kindButtons, "onprem", "온프레미스 (지금)", () => { archKind = "onprem"; }),
      toggle(kindButtons, "aws", "AWS (목표) ↻", () => { archKind = "aws"; })),
    el("div", { class: "subtabs" },
      ...Object.entries(A.flows).map(([key, f]) => toggle(flowButtons, key, f.name, () => { archFlow = key; })),
      toggle(flowButtons, "all", "전체", () => { archFlow = "all"; })));
  update();

  return [panel("시스템 구조", tools, title, el("div", { class: "iso-wrap" }, stage), flowNote, desc)];
}

// ── 화면 전환 ───────────────────────────────────────
const VIEWS = { overview, review, candidates, pipeline, models, arch: async () => archView() };

async function render() {
  clearTimeout(timer);
  const sequence = ++renderSequence;
  const name = VIEWS[location.hash.slice(1)] ? location.hash.slice(1) : "overview";
  try {
    if (!csrf) csrf = (await api("/session")).csrf;
    const nodes = await VIEWS[name]();
    if (sequence !== renderSequence) return; // 그 사이 다른 화면을 골랐다
    tabs.hidden = false;
    logoutButton.hidden = false;
    document.querySelectorAll("#tabs a").forEach((a) => {
      if (a.hash === `#${name}`) a.setAttribute("aria-current", "page");
      else a.removeAttribute("aria-current");
    });
    tooltip.hidden = true;
    view.replaceChildren(...nodes.filter(Boolean));
  } catch (error) {
    if (csrf) showError(error.message);
  }
}

logoutButton.addEventListener("click", async () => {
  try { await api("/logout", {}); } catch (e) {}
  csrf = null;
  showLogin();
});
window.addEventListener("hashchange", () => { showError(); render(); });
render();
