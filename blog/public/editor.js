// 글쓰기 편집기 (src/views/studio/editor.php).
// 보이는 그대로 쓰는 편집기(contenteditable) → 저장할 때 '제한된 마크다운'으로 바꿔 API로 보낸다.
// 서버는 그 마크다운을 src/markdown.php로 다시 HTML로 그리므로, 여기서 만든 HTML이 그대로 저장되는 일은 없다.
//
//   임시저장: 버튼 · Ctrl+S · 30초마다 자동 (고친 게 있을 때, 아직 발행하지 않은 글만)
//   발행: 발행 설정 창(언어 · 카테고리 · 공개 · 태그) → POST/PUT /api/posts → 글 화면으로 이동
//   사진: 도구 막대 · 끌어다 놓기 · 붙여 넣기 → POST /api/uploads → 본문에 넣음
//   코드: 도구 막대 '코드' → 본문 속 코드 칸(textarea). 저장할 때 ``` 줄로 감싼다
// API 명세는 blog/README.md.

const $ = (selector) => document.querySelector(selector);
const initial = JSON.parse($("#initial-post").textContent);
const csrf = document.querySelector('meta[name="csrf-token"]').content;
const editor = $("#editor");
const titleInput = $("#title");

const state = {
  id: initial.id,
  status: initial.status,          // 'draft'(새 글·임시저장) 또는 'published'
  category: initial.category,
  lang: initial.lang,              // 'ko' 한국어판 / 'ja' 일본어판 (목록이 따로)
  visibility: initial.visibility,
  tags: [...initial.tags],
  dirty: false,
  saving: false,
};

const UPLOAD_SRC = /^\/uploads\/[0-9a-f]{32}\.(?:jpg|png|gif|webp)$/;
const DEMOS = JSON.parse(document.getElementById("demo-names").textContent); // 움직이는 그림: 이름 → 설명 (src/markdown.php)
const CODE_LANGS = JSON.parse(document.getElementById("code-langs").textContent); // 코드 칸 언어: 키 → 이름 (src/markdown.php)
const CODE_FOLD_LINES = 10; // 코드 칸을 접을 수 있는 줄 수. 글 화면(public/theme.js)과 같은 기준
const MAX_TAGS = 10;
const MAX_TAG_LENGTH = 20;

// ── 시작 ──────────────────────────────────────────────
document.execCommand("defaultParagraphSeparator", false, "p"); // Enter = 새 <p>
document.execCommand("styleWithCSS", false, false);             // 굵게 = <b> (style 속성 대신 태그)
titleInput.value = initial.title;
editor.innerHTML = initial.html || "<p><br></p>";
prepareCode(editor);
prepareTables(editor);
prepareFigures(editor);
ensureTrailingParagraph();
resizeTitle();
showCategory();
updateCount();

// ── API ──────────────────────────────────────────────
async function api(method, url, body) {
  const headers = { "X-CSRF-Token": csrf };
  const isForm = body instanceof FormData;
  if (body !== undefined && !isForm) headers["Content-Type"] = "application/json";
  const response = await fetch(url, {
    method,
    headers,
    credentials: "same-origin",
    body: body === undefined ? undefined : isForm ? body : JSON.stringify(body),
  });
  const data = response.status === 204 ? {} : await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data.error || `요청이 실패했습니다 (${response.status})`);
    error.field = data.field;
    error.status = response.status;
    throw error;
  }
  return data;
}

function payload(status) {
  return {
    title: titleInput.value,
    body: serialize(editor),
    category: state.category,
    lang: state.lang,
    visibility: state.visibility,
    tags: state.tags,
    status,
  };
}

async function save(status) {
  state.saving = true;
  try {
    const body = payload(status);
    const data = state.id ? await api("PUT", `/api/posts/${state.id}`, body) : await api("POST", "/api/posts", body);
    state.id = data.id;
    state.status = data.status;
    state.dirty = false;
    history.replaceState(null, "", `/posts/${data.id}/edit`); // 새로고침해도 이 글을 다시 연다
    return data;
  } finally {
    state.saving = false;
  }
}

// ── 임시저장 ──────────────────────────────────────────
async function saveDraft(auto) {
  if (state.status === "published" || state.saving) return;
  if (!titleInput.value.trim() && !serialize(editor)) {
    if (!auto) toast("저장할 내용이 없어요");
    return;
  }
  setSaveState("저장 중…");
  try {
    await save("draft");
    setSaveState(`${clock()} 임시저장됨`);
    if (!auto) toast("임시저장했어요");
    refreshDrafts();
  } catch (error) {
    setSaveState("임시저장 실패");
    toast(error.message);
  }
}

setInterval(() => { if (state.dirty) saveDraft(true); }, 30 * 1000);
$("#draft-save")?.addEventListener("click", () => saveDraft(false));

// ── 발행 ──────────────────────────────────────────────
const publishPanel = $("#publish-panel");
const publishError = $("#publish-error");

function openPublish() {
  $("#category").value = state.category;
  publishPanel.querySelectorAll('input[name="visibility"]').forEach((radio) => { radio.checked = radio.value === state.visibility; });
  publishPanel.querySelectorAll('input[name="lang"]').forEach((radio) => { radio.checked = radio.value === state.lang; });
  renderTags();
  publishError.textContent = "";
  publishPanel.showModal();
}

$("#publish-open").addEventListener("click", openPublish);
$("#category-chip").addEventListener("click", openPublish);
$("#category").addEventListener("change", (event) => { state.category = event.target.value; showCategory(); markDirty(); });
publishPanel.addEventListener("change", (event) => {
  if (event.target.name === "visibility") { state.visibility = event.target.value; markDirty(); }
  if (event.target.name === "lang") { state.lang = event.target.value; showCategory(); markDirty(); }
});

$("#publish-now").addEventListener("click", async () => {
  if (state.saving) return;
  addTag($("#tag-entry").value); // 입력하다 만 태그도 넣는다
  publishError.textContent = "";
  const button = $("#publish-now");
  button.disabled = true;
  try {
    const data = await save("published");
    location.href = data.url;
  } catch (error) {
    publishError.textContent = error.message;
    if (error.field === "title" || error.field === "body") {
      publishPanel.close();
      (error.field === "title" ? titleInput : editor).focus();
      toast(error.message);
    }
  } finally {
    button.disabled = false;
  }
});

// 태그: Enter나 쉼표로 추가, 빈 칸에서 Backspace로 마지막 것 지우기
const tagEntry = $("#tag-entry");
function addTag(raw) {
  const tag = raw.replace(/^#+/, "").replace(/[#,]/g, "").replace(/\s+/g, " ").trim();
  tagEntry.value = "";
  if (!tag) return;
  if (tag.length > MAX_TAG_LENGTH) { publishError.textContent = `태그는 ${MAX_TAG_LENGTH}자까지 쓸 수 있어요`; return; }
  if (state.tags.some((t) => t.toLowerCase() === tag.toLowerCase())) return;
  if (state.tags.length >= MAX_TAGS) { publishError.textContent = `태그는 ${MAX_TAGS}개까지 붙일 수 있어요`; return; }
  state.tags.push(tag);
  markDirty();
  renderTags();
}
function renderTags() {
  const list = $("#tag-list");
  list.replaceChildren(...state.tags.map((tag, index) => {
    const item = document.createElement("li");
    item.textContent = `#${tag}`;
    const remove = document.createElement("button");
    remove.type = "button";
    remove.textContent = "×";
    remove.setAttribute("aria-label", `${tag} 태그 지우기`);
    remove.addEventListener("click", () => { state.tags.splice(index, 1); markDirty(); renderTags(); });
    item.append(remove);
    return item;
  }));
}
tagEntry.addEventListener("keydown", (event) => {
  if (event.isComposing) return; // 한글 조합 중 Enter는 글자 확정
  if (event.key === "Enter" || event.key === ",") { event.preventDefault(); addTag(tagEntry.value); }
  if (event.key === "Backspace" && !tagEntry.value && state.tags.length) { state.tags.pop(); markDirty(); renderTags(); }
});

// ── 임시저장 글 목록 ──────────────────────────────────
const draftPanel = $("#draft-panel");
async function refreshDrafts() {
  if (!$("#draft-count")) return [];
  const { drafts } = await api("GET", "/api/drafts");
  $("#draft-count").textContent = drafts.length;
  return drafts;
}
$("#draft-open")?.addEventListener("click", async () => {
  const drafts = await refreshDrafts().catch((error) => { toast(error.message); return []; });
  const list = $("#draft-items");
  list.replaceChildren(...drafts.map((draft) => {
    const item = document.createElement("li");
    const open = document.createElement("a");
    open.href = `/posts/${draft.id}/edit`;
    open.textContent = draft.title || "제목 없음";
    if (draft.id === state.id) open.setAttribute("aria-current", "page");
    const when = document.createElement("time");
    when.textContent = draft.updated_at ? draft.updated_at.slice(0, 16).replace("T", " ") : "";
    const remove = document.createElement("button");
    remove.type = "button";
    remove.textContent = "삭제";
    remove.addEventListener("click", async () => {
      if (!confirm("이 임시저장 글을 지울까요?")) return;
      await api("DELETE", `/api/posts/${draft.id}`).catch((error) => toast(error.message));
      if (draft.id === state.id) { state.dirty = false; location.href = "/write"; return; }
      item.remove();
      refreshDrafts();
    });
    item.append(open, when, remove);
    return item;
  }));
  $("#draft-empty").hidden = drafts.length > 0;
  draftPanel.showModal();
});

document.querySelectorAll("dialog [data-close]").forEach((button) => button.addEventListener("click", () => button.closest("dialog").close()));
document.querySelectorAll("dialog").forEach((dialog) => dialog.addEventListener("click", (event) => { if (event.target === dialog) dialog.close(); }));

// ── 꾸밈 도구 ─────────────────────────────────────────
const toolbar = $(".toolbar");
toolbar.addEventListener("mousedown", (event) => { if (event.target.closest("button")) event.preventDefault(); }); // 누를 때 본문 선택이 풀리지 않게

toolbar.addEventListener("click", (event) => {
  const button = event.target.closest("button[data-cmd]");
  if (!button) return;
  const cmd = button.dataset.cmd;
  if (cmd === "photo") { $("#photo-input").click(); return; }
  const cell = document.activeElement?.closest?.(TABLE_CELL);
  if (cell && ["quote", "insertUnorderedList", "insertOrderedList", "hr"].includes(cmd)) return; // 표 칸 안에는 문장 꾸밈만
  if (cell) cell.focus(); else editor.focus();
  if (cmd === "quote") {
    document.execCommand("formatBlock", false, closestBlock()?.closest("blockquote") ? "<p>" : "<blockquote>");
  } else if (cmd === "link") {
    insertLink();
  } else if (cmd === "ruby") {
    insertRuby();
  } else if (cmd === "hr") {
    document.execCommand("insertHorizontalRule");
  } else if (cmd === "code") {
    insertCode();
  } else if (cmd === "table") {
    insertTable();
  } else {
    document.execCommand(cmd);
  }
  markDirty();
  updateToolbar();
});

$("#block-format").addEventListener("change", (event) => {
  if (document.activeElement?.closest?.(TABLE_CELL)) return; // 표 칸은 제목으로 바꾸지 않는다
  editor.focus();
  document.execCommand("formatBlock", false, `<${event.target.value}>`);
  markDirty();
});

function insertLink() {
  const url = prompt("링크 주소 (https://로 시작)", "https://");
  if (!url || url === "https://") return;
  if (!/^https?:\/\/[^\s()<>]+$/.test(url)) { toast("http:// 또는 https://로 시작하는 주소만 넣을 수 있어요"); return; }
  const selection = getSelection();
  if (selection.isCollapsed) {
    const link = document.createElement("a");
    link.href = url;
    link.textContent = url;
    insertNodeAtCaret(link);
  } else {
    document.execCommand("createLink", false, url);
  }
}

// 후리가나: 한자를 고르고 누르면 읽는 법을 물어 <ruby>로 감싼다. 이미 단 후리가나 안에서 누르면 고치거나(비우면) 뺀다.
// 저장할 때는 {漢字|かんじ} 로 바뀐다 (src/markdown.php)
function insertRuby() {
  const selection = getSelection();
  let anchor = selection.anchorNode;
  if (anchor && anchor.nodeType === Node.TEXT_NODE) anchor = anchor.parentElement;
  const existing = anchor && editor.contains(anchor) ? anchor.closest("ruby") : null;
  if (existing) {
    const rt = existing.querySelector("rt");
    const reading = prompt("읽는 법 (비우면 후리가나를 뺍니다)", rt ? rt.textContent : "");
    if (reading === null) return;
    if (cleanReading(reading)) {
      if (rt) rt.textContent = cleanReading(reading);
    } else {
      existing.replaceWith(document.createTextNode(rubyBase(existing)));
    }
    return;
  }
  const base = selection.toString().trim();
  if (!base || /[\n{}|]/.test(base)) { toast("후리가나를 달 한자를 먼저 선택하세요 (한 줄 안에서)"); return; }
  const reading = cleanReading(prompt(`「${base}」의 읽는 법 (예: かんじ)`, "") || "");
  if (!reading) return;
  const ruby = document.createElement("ruby");
  const open = document.createElement("rp");
  const rt = document.createElement("rt");
  const close = document.createElement("rp");
  open.textContent = "(";
  rt.textContent = reading;
  close.textContent = ")";
  ruby.append(base, open, rt, close);
  insertNodeAtCaret(ruby);
  insertNodeAtCaret(document.createTextNode("\u200B")); // 이어서 치는 글자가 후리가나 안으로 들어가지 않게 (저장할 때 지워진다)
}

function cleanReading(text) {
  return text.replace(/[\n{}|]/g, "").trim();
}

// <ruby> 안의 한자만 (<rt> 읽는 법과 <rp> 괄호는 빼고)
function rubyBase(ruby) {
  return [...ruby.childNodes].filter((node) => !(node.nodeType === Node.ELEMENT_NODE && (node.tagName === "RT" || node.tagName === "RP")))
    .map((node) => node.textContent).join("");
}

function closestBlock() {
  const selection = getSelection();
  if (!selection.rangeCount) return null;
  let node = selection.anchorNode;
  if (node && node.nodeType === Node.TEXT_NODE) node = node.parentElement;
  return node && editor.contains(node) ? node.closest("th, td, p, h2, h3, li, blockquote, div") : null;
}

const STATEFUL = ["bold", "italic", "underline", "strikeThrough", "insertUnorderedList", "insertOrderedList"];
function updateToolbar() {
  const block = closestBlock();
  if (!block) return;
  for (const cmd of STATEFUL) {
    toolbar.querySelector(`[data-cmd="${cmd}"]`).setAttribute("aria-pressed", String(document.queryCommandState(cmd)));
  }
  toolbar.querySelector('[data-cmd="quote"]').setAttribute("aria-pressed", String(Boolean(block.closest("blockquote"))));
  const heading = block.closest("h2, h3");
  $("#block-format").value = heading ? heading.tagName.toLowerCase() : "p";
}
document.addEventListener("selectionchange", updateToolbar);

// ── 사진 ──────────────────────────────────────────────
$("#photo-input").addEventListener("change", (event) => {
  uploadFiles([...event.target.files]);
  event.target.value = "";
});

editor.addEventListener("paste", (event) => {
  if (event.target.closest?.("figure.code")) return; // 코드 칸에는 붙여 넣은 그대로
  const cell = event.target.closest?.(TABLE_CELL);
  if (cell) {
    event.preventDefault();
    pasteIntoTable(cell, event.clipboardData.getData("text/plain"));
    return;
  }
  const files = [...event.clipboardData.files].filter((file) => file.type.startsWith("image/"));
  event.preventDefault();
  if (files.length) { uploadFiles(files); return; }
  // 다른 곳의 서식(글꼴, 색, 숨은 태그)은 가져오지 않고 글자만 붙여 넣는다
  document.execCommand("insertText", false, event.clipboardData.getData("text/plain"));
});

const dropHint = $("#drop-hint");
let dragDepth = 0;
document.addEventListener("dragenter", (event) => {
  if (![...event.dataTransfer.types].includes("Files")) return;
  dragDepth += 1;
  dropHint.hidden = false;
});
document.addEventListener("dragleave", () => { dragDepth = Math.max(0, dragDepth - 1); if (!dragDepth) dropHint.hidden = true; });
document.addEventListener("dragover", (event) => event.preventDefault());
document.addEventListener("drop", (event) => {
  event.preventDefault();
  dragDepth = 0;
  dropHint.hidden = true;
  const files = [...event.dataTransfer.files].filter((file) => file.type.startsWith("image/"));
  if (!files.length) return;
  const range = document.caretRangeFromPoint?.(event.clientX, event.clientY);
  if (range && editor.contains(range.startContainer)) {
    const selection = getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
  }
  uploadFiles(files);
});

async function uploadFiles(files) {
  for (const file of files) {
    if (!file.type.startsWith("image/")) continue;
    const placeholder = document.createElement("figure");
    placeholder.className = "uploading";
    placeholder.contentEditable = "false";
    placeholder.textContent = `사진 올리는 중… ${file.name}`;
    insertBlockAtCaret(placeholder);
    try {
      const form = new FormData();
      form.append("file", file);
      const data = await api("POST", "/api/uploads", form);
      const figure = document.createElement("figure");
      const image = document.createElement("img");
      image.src = data.url;
      image.alt = "";
      figure.append(image);
      placeholder.replaceWith(figure);
      prepareFigures(figure.parentElement);
      markDirty();
    } catch (error) {
      placeholder.remove();
      toast(`${file.name}: ${error.message}`);
    }
  }
}

// 사진 칸: 글자처럼 고쳐지지 않게 막고, × 버튼(지우기)과 클릭(사진 설명 쓰기)을 단다
function prepareFigures(root) {
  root.querySelectorAll("figure").forEach((figure) => {
    if (figure.classList.contains("uploading") || figure.querySelector(".figure-remove")) return;
    figure.contentEditable = "false";
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "figure-remove";
    remove.textContent = "×";
    remove.setAttribute("aria-label", figure.classList.contains("table") ? "표 지우기" : figure.classList.contains("code") ? "코드 칸 지우기" : "사진 지우기");
    remove.addEventListener("click", () => { figure.remove(); markDirty(); });
    figure.append(remove);
    figure.querySelector("img")?.addEventListener("click", (event) => {
      const description = prompt("사진 설명 (화면 읽기 프로그램이 읽어 줍니다)", event.target.alt);
      if (description !== null) { event.target.alt = description.trim(); markDirty(); }
    });
  });
}

// ── 코드 칸 ───────────────────────────────────────────
// 본문 속 코드는 글자처럼 고쳐지는 칸(textarea)이다. 그 안에서는 Enter가 줄바꿈, Tab이 띄어쓰기 4칸이고, 꾸밈 기호가 붙지 않는다.
// 칸 위의 언어를 고르면 글 화면에서 그 언어로 색칠한다 (```java 로 저장). 새 칸은 마지막에 고른 언어로 시작한다.
// 10줄이 넘으면 칸 아래 '접기'로 10줄 높이로 줄일 수 있다 (접힌 칸은 안에서 굴려 본다). 글을 열 때 긴 코드는 접혀 있다.
// 칸의 맨 끝에서 ↓ 를 누르면 아래 문단으로, 맨 앞에서 ↑ 를 누르면 위 문단으로 나간다
// 서버가 그린 <pre class="code">(src/markdown.php)를 열 때 이 칸으로 바꾸고, 저장할 때는 ``` 줄로 감싼다 (blockOf)
function codeBlock(text = "", lang = "") {
  const figure = document.createElement("figure");
  figure.className = "code";
  if (lang) figure.dataset.lang = lang;
  const picker = document.createElement("select");
  picker.className = "code-lang";
  picker.setAttribute("aria-label", "코드 언어 (글 화면의 색칠)");
  picker.append(new Option("언어 없음 · 색 없이", ""));
  for (const [key, name] of Object.entries(CODE_LANGS)) picker.append(new Option(name, key));
  if (lang && !Object.hasOwn(CODE_LANGS, lang)) picker.append(new Option(lang, lang)); // 목록에 없는 이름도 그대로 둔다
  picker.value = lang;
  picker.addEventListener("change", () => {
    if (picker.value) figure.dataset.lang = picker.value; else delete figure.dataset.lang;
    localStorage.setItem("code-lang", picker.value);
    markDirty();
  });
  figure.append(picker);
  const area = document.createElement("textarea");
  area.value = text;
  area.rows = 1;
  area.wrap = "off";
  area.spellcheck = false;
  area.placeholder = "코드";
  area.setAttribute("aria-label", "코드");
  area.addEventListener("input", () => { fitCode(area); updateFold(figure); });
  area.addEventListener("keydown", (event) => {
    if (event.isComposing || event.altKey || event.metaKey || event.ctrlKey) return;
    const atEnd = area.selectionStart === area.value.length && area.selectionEnd === area.value.length;
    if (event.key === "Tab" && !event.shiftKey) {
      event.preventDefault();
      document.execCommand("insertText", false, "    ");
    } else if (event.key === "ArrowDown" && atEnd) {
      event.preventDefault();
      leaveCode(figure, "after");
    } else if (event.key === "ArrowUp" && area.selectionEnd === 0) {
      event.preventDefault();
      leaveCode(figure, "before");
    }
  });
  const fold = document.createElement("button");
  fold.type = "button";
  fold.className = "code-fold";
  fold.addEventListener("click", () => {
    figure.classList.toggle("folded");
    updateFold(figure);
    if (figure.getBoundingClientRect().top < 0) figure.scrollIntoView({ block: "start" }); // 접으면 코드 첫 줄로
  });
  figure.append(area, fold);
  return figure;
}

// 줄 수에 맞춰 '전체 보기 · N줄 / 접기'를 보이거나 숨긴다
function updateFold(figure) {
  const lines = figure.querySelector("textarea").value.split("\n").length;
  const fold = figure.querySelector(".code-fold");
  if (lines <= CODE_FOLD_LINES) figure.classList.remove("folded");
  fold.hidden = lines <= CODE_FOLD_LINES;
  fold.textContent = figure.classList.contains("folded") ? `전체 보기 · ${lines}줄` : "접기";
  fold.setAttribute("aria-expanded", String(!figure.classList.contains("folded")));
}

// 코드 칸 밖 위·아래 문단으로 커서를 옮긴다. 그쪽에 글 쓸 문단이 없으면 빈 문단을 만든다
function leaveCode(figure, side) {
  let target = side === "after" ? figure.nextElementSibling : figure.previousElementSibling;
  if (!target || !["P", "H2", "H3", "BLOCKQUOTE", "UL", "OL"].includes(target.tagName)) {
    target = document.createElement("p");
    target.append(document.createElement("br"));
    if (side === "after") figure.after(target); else figure.before(target);
  }
  editor.focus();
  const range = document.createRange();
  range.selectNodeContents(target);
  range.collapse(side === "after");
  const selection = getSelection();
  selection.removeAllRanges();
  selection.addRange(range);
}

// 본문 맨 끝이 코드 칸·사진·구분선이면 그 아래에 글을 이어 쓸 수 없으므로 빈 문단을 하나 둔다 (빈 문단은 저장되지 않는다)
function ensureTrailingParagraph() {
  const last = editor.lastElementChild;
  if (last && ["FIGURE", "HR"].includes(last.tagName)) {
    const paragraph = document.createElement("p");
    paragraph.append(document.createElement("br"));
    editor.append(paragraph);
  }
}

function fitCode(area) {
  area.style.height = "auto";
  area.style.height = `${area.scrollHeight}px`;
}

function prepareCode(root) {
  root.querySelectorAll("pre.code").forEach((pre) => {
    const figure = codeBlock(pre.textContent, pre.dataset.lang || "");
    figure.classList.add("folded"); // 긴 코드는 접힌 채로 연다 (10줄 이하면 updateFold가 푼다)
    pre.replaceWith(figure);
  });
  root.querySelectorAll("figure.code").forEach((figure) => { fitCode(figure.querySelector("textarea")); updateFold(figure); });
}

// 커서 자리에 빈 코드 칸을 넣는다. 글자를 골라 두었으면 그 글자를 코드로 옮긴다. 빈 문단에 있으면 그 문단을 코드 칸으로 바꾼다
function insertCode() {
  const selection = getSelection();
  let text = "";
  if (selection.rangeCount && !selection.isCollapsed && editor.contains(selection.anchorNode)) {
    text = selection.toString();
    selection.deleteFromDocument();
  }
  const figure = codeBlock(text, localStorage.getItem("code-lang") || "");
  placeBlock(figure);
  const area = figure.querySelector("textarea");
  fitCode(area);
  updateFold(figure);
  area.focus();
}

// 코드 칸·표를 넣는다: 빈 문단에 있으면 그 문단을 바꾸고, 아니면 지금 문단 뒤에
function placeBlock(figure) {
  let block = closestBlock();
  while (block && block.parentElement !== editor) block = block.parentElement;
  if (block?.tagName === "P" && !block.textContent.trim() && !block.querySelector("img")) {
    block.replaceWith(figure);
    if (!figure.nextElementSibling) {
      const paragraph = document.createElement("p");
      paragraph.append(document.createElement("br"));
      figure.after(paragraph);
    }
  } else {
    insertBlockAtCaret(figure);
  }
  prepareFigures(editor);
}

// ── 표 ──────────────────────────────────────────────
// 본문 속 표는 칸마다 글자를 쓰는 상자다. 첫 줄은 머리칸. 칸 안에서는 굵게·링크 같은 문장 꾸밈만 되고 줄은 바꿀 수 없다 (한 줄 표로 저장).
// Tab · Shift+Tab: 다음 · 이전 칸 (마지막 칸에서 Tab이면 줄이 생긴다). Enter · ↓ · ↑: 아래 · 위 칸 (마지막 줄의 Enter는 새 줄).
// 첫 줄에서 ↑, 마지막 줄에서 ↓ 를 누르면 표 밖 위 · 아래 문단으로 나간다. ← · → 는 칸 끝에서 옆 칸으로.
// 표에 커서가 있으면 아래에 '줄 추가 · 칸 추가 · 줄 지우기 · 칸 지우기'가 나온다. 표를 통째로 지우려면 ×.
// 엑셀 · 구글 시트에서 복사한 칸들(탭으로 나뉜 글)을 붙여 넣으면 지금 칸부터 채운다.
// 서버가 그린 <div class="table-wrap"><table>(src/markdown.php)를 열 때 이 상자로 바꾸고, 저장할 때는 | 줄로 쓴다 (tableMarkdown)
const TABLE_CELL = "figure.table th, figure.table td";

function tableBlock(rows) {
  const figure = document.createElement("figure");
  figure.className = "table";
  const table = document.createElement("table");
  const head = table.createTHead();
  const body = table.createTBody();
  rows.forEach((cells, r) => {
    const row = (r === 0 ? head : body).insertRow();
    cells.forEach((html) => row.append(tableCell(r === 0 ? "th" : "td", html)));
  });
  const tools = document.createElement("div");
  tools.className = "table-tools";
  for (const [label, action] of [["줄 추가", addTableRow], ["칸 추가", addTableColumn], ["줄 지우기", removeTableRow], ["칸 지우기", removeTableColumn]]) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = label;
    button.addEventListener("mousedown", (event) => event.preventDefault()); // 칸의 커서를 잃지 않게
    button.addEventListener("click", () => {
      const cell = document.activeElement?.closest?.(TABLE_CELL);
      action(figure, cell && figure.contains(cell) ? cell : figure.querySelector("tr:last-child > :last-child"));
      markDirty();
    });
    tools.append(button);
  }
  figure.append(table, tools);
  return figure;
}

function tableCell(tag, html = "") {
  const cell = document.createElement(tag);
  cell.contentEditable = "true";
  cell.innerHTML = html;
  return cell;
}

function tableRows(figure) {
  return [...figure.querySelectorAll("tr")];
}

function focusCell(cell, atStart = false) {
  if (!cell) return;
  cell.focus();
  const range = document.createRange();
  range.selectNodeContents(cell);
  range.collapse(atStart);
  const selection = getSelection();
  selection.removeAllRanges();
  selection.addRange(range);
}

// 칸 안에서 커서 앞 · 뒤에 글자가 남았는지
function caretAtEdge(cell, end) {
  const selection = getSelection();
  if (!selection.rangeCount || !selection.isCollapsed) return false;
  const range = document.createRange();
  range.selectNodeContents(cell);
  if (end) range.setStart(selection.focusNode, selection.focusOffset);
  else range.setEnd(selection.focusNode, selection.focusOffset);
  return range.toString().length === 0;
}

function cellAt(figure, rowIndex, columnIndex) {
  return tableRows(figure)[rowIndex]?.cells[columnIndex] ?? null;
}

// 지금 줄 아래에 빈 줄을 넣고 그 줄의 column번째 칸으로 간다. 머리 줄에서 누르면 본문 첫 줄로
function addTableRow(figure, cell, column = 0) {
  const width = tableRows(figure)[0].cells.length;
  const row = document.createElement("tr");
  for (let i = 0; i < width; i++) row.append(tableCell("td"));
  const current = cell?.parentElement;
  if (!current || current.parentElement.tagName === "THEAD") figure.querySelector("tbody").prepend(row);
  else current.after(row);
  focusCell(row.cells[Math.min(column, width - 1)], true);
  return row;
}

function addTableColumn(figure, cell) {
  const index = cell ? cell.cellIndex + 1 : tableRows(figure)[0].cells.length;
  tableRows(figure).forEach((row) => {
    const added = tableCell(row.parentElement.tagName === "THEAD" ? "th" : "td");
    row.insertBefore(added, row.cells[index] ?? null);
  });
  focusCell(cell ? cell.parentElement.cells[index] : figure.querySelector("th:last-child"), true);
}

function removeTableRow(figure, cell) {
  const row = cell?.parentElement;
  if (!row || row.parentElement.tagName === "THEAD") { toast("머리 줄은 지울 수 없어요. 표를 지우려면 × 를 누르세요"); return; }
  const rows = tableRows(figure);
  const next = rows[rows.indexOf(row) + 1] ?? rows[rows.indexOf(row) - 1];
  const column = cell.cellIndex;
  row.remove();
  focusCell(next?.cells[column]);
}

function removeTableColumn(figure, cell) {
  const width = tableRows(figure)[0].cells.length;
  if (!cell || width <= 1) { toast("칸이 하나뿐이에요. 표를 지우려면 × 를 누르세요"); return; }
  const index = cell.cellIndex;
  const row = cell.parentElement;
  tableRows(figure).forEach((each) => each.cells[index]?.remove());
  focusCell(row.cells[Math.min(index, row.cells.length - 1)]);
}

editor.addEventListener("keydown", (event) => {
  const cell = event.target.closest?.(TABLE_CELL);
  if (!cell || event.isComposing || event.altKey || event.metaKey || event.ctrlKey) return;
  const figure = cell.closest("figure.table");
  const rows = tableRows(figure);
  const rowIndex = rows.indexOf(cell.parentElement);
  const column = cell.cellIndex;
  const cells = [...figure.querySelectorAll("th, td")];
  const index = cells.indexOf(cell);
  const go = (target, atStart) => { event.preventDefault(); focusCell(target, atStart); };
  if (event.key === "Tab") {
    event.preventDefault();
    if (event.shiftKey) focusCell(cells[index - 1]);
    else if (index < cells.length - 1) focusCell(cells[index + 1]);
    else { addTableRow(figure, cell); markDirty(); }
  } else if (event.key === "Enter") {
    event.preventDefault(); // 칸 안에서는 줄을 바꾸지 않는다
    if (event.shiftKey) return;
    const below = cellAt(figure, rowIndex + 1, column);
    if (below) focusCell(below);
    else { addTableRow(figure, cell, column); markDirty(); }
  } else if (event.key === "ArrowDown" && !event.shiftKey) {
    const below = cellAt(figure, rowIndex + 1, column);
    if (below) go(below);
    else { event.preventDefault(); leaveCode(figure, "after"); }
  } else if (event.key === "ArrowUp" && !event.shiftKey) {
    const above = cellAt(figure, rowIndex - 1, column);
    if (above) go(above);
    else { event.preventDefault(); leaveCode(figure, "before"); }
  } else if (event.key === "ArrowRight" && !event.shiftKey && index < cells.length - 1 && caretAtEdge(cell, true)) {
    go(cells[index + 1], true);
  } else if (event.key === "ArrowLeft" && !event.shiftKey && index > 0 && caretAtEdge(cell, false)) {
    go(cells[index - 1]);
  }
});

// 붙여 넣기: 한 칸짜리 글은 줄바꿈을 띄어쓰기로. 탭 · 줄로 나뉜 글(시트에서 복사한 칸들)은 지금 칸부터 채우고 모자란 줄 · 칸을 늘린다
function pasteIntoTable(cell, text) {
  const grid = text.replace(/\r\n?/g, "\n").replace(/\n+$/, "").split("\n").map((line) => line.split("\t"));
  if (grid.length === 1 && grid[0].length === 1) {
    document.execCommand("insertText", false, grid[0][0]);
    return;
  }
  const figure = cell.closest("figure.table");
  const startRow = tableRows(figure).indexOf(cell.parentElement);
  const startColumn = cell.cellIndex;
  const needColumns = startColumn + Math.max(...grid.map((line) => line.length));
  while (tableRows(figure)[0].cells.length < needColumns) addTableColumn(figure, null);
  let last = cell;
  grid.forEach((line, r) => {
    while (tableRows(figure).length <= startRow + r) addTableRow(figure, tableRows(figure).at(-1).cells[0]);
    line.forEach((value, c) => {
      last = cellAt(figure, startRow + r, startColumn + c);
      last.textContent = value.trim();
    });
  });
  focusCell(last);
  markDirty();
}

// 서버가 그린 표 → 편집 상자. 칸 안의 꾸밈(굵게, 링크 …)은 그대로 가져온다
function prepareTables(root) {
  root.querySelectorAll("div.table-wrap").forEach((wrap) => {
    const table = wrap.querySelector("table");
    if (!table) { wrap.remove(); return; }
    wrap.replaceWith(tableBlock([...table.rows].map((row) => [...row.cells].map((cell) => cell.innerHTML))));
  });
}

// 커서 자리에 3칸 × 3줄(머리 줄 포함) 빈 표를 넣고 첫 머리칸으로 간다
function insertTable() {
  const figure = tableBlock(Array.from({ length: 3 }, () => ["", "", ""]));
  placeBlock(figure);
  focusCell(figure.querySelector("th"));
}

// 표 상자 → | 줄들. 칸 안의 | 는 \| 로, 줄바꿈은 띄어쓰기로. 칸이 모두 비면 저장하지 않는다
function tableMarkdown(figure) {
  const rows = tableRows(figure).map((row) => [...row.cells].map((cell) => inline(cell).replace(/\s*\n+\s*/g, " ").trim().replace(/\|/g, "\\|")));
  if (!rows.length || !rows.some((cells) => cells.some(Boolean))) return null;
  const width = Math.max(...rows.map((cells) => cells.length));
  const line = (cells) => `| ${Array.from({ length: width }, (_, i) => cells[i] ?? "").join(" | ")} |`;
  return [line(rows[0]), `|${" --- |".repeat(width)}`, ...rows.slice(1).map(line)].join("\n");
}

// 지금 커서가 있는 문단 뒤에 블록(사진 등)을 넣는다. 커서가 본문 밖이면 맨 끝에
function insertBlockAtCaret(node) {
  let block = closestBlock();
  while (block && block.parentElement !== editor) block = block.parentElement;
  if (block) block.after(node); else editor.append(node);
  if (!node.nextElementSibling) {
    const paragraph = document.createElement("p");
    paragraph.append(document.createElement("br"));
    node.after(paragraph);
  }
}

function insertNodeAtCaret(node) {
  const selection = getSelection();
  if (!selection.rangeCount || !editor.contains(selection.anchorNode)) { editor.append(node); return; }
  const range = selection.getRangeAt(0);
  range.deleteContents();
  range.insertNode(node);
  range.setStartAfter(node);
  selection.removeAllRanges();
  selection.addRange(range);
}

// ── 본문 → 제한된 마크다운 (src/markdown.php의 render_body와 짝) ──────────
function serialize(root) {
  const blocks = [];
  root.childNodes.forEach((node) => blockOf(node, blocks));
  return blocks.join("\n\n").trim();
}

const BLOCK_TAGS = new Set(["P", "DIV", "H1", "H2", "H3", "H4", "BLOCKQUOTE", "UL", "OL", "HR", "FIGURE", "IMG"]);

function blockOf(node, out) {
  if (node.nodeType === Node.TEXT_NODE) {
    const text = escapeText(node.nodeValue).trim();
    if (text) out.push(lineStart(text));
    return;
  }
  if (node.nodeType !== Node.ELEMENT_NODE || node.classList.contains("uploading")) return;
  const tag = node.tagName;
  if (tag === "H1" || tag === "H2" || tag === "H3" || tag === "H4") {
    const text = inline(node).replace(/\n+/g, " ").trim();
    if (text) out.push(`${tag === "H3" || tag === "H4" ? "###" : "##"} ${text}`);
  } else if (tag === "HR") {
    out.push("---");
  } else if (tag === "FIGURE" && node.classList.contains("code")) {
    // 코드 칸: 글자 그대로 ``` 줄로 감싼다. 코드 안에 ``` 로 시작하는 줄이 있으면 그보다 긴 줄로 감싼다
    const code = (node.querySelector("textarea")?.value ?? "").replace(/\s+$/, "");
    if (code.trim()) {
      const fence = "`".repeat(Math.max(2, ...(code.match(/^`+/gm) || []).map((run) => run.length)) + 1);
      out.push(`${fence}${node.dataset.lang || ""}\n${code}\n${fence}`);
    }
  } else if (tag === "FIGURE" && node.classList.contains("table")) {
    const table = tableMarkdown(node);
    if (table) out.push(table);
  } else if (tag === "FIGURE" && node.dataset.demo) {
    // 움직이는 그림 (src/markdown.php의 DEMOS). 편집기에서는 이름표 상자로 보이고, "::: 이름" 한 줄로 저장한다
    if (/^[a-z0-9-]+$/.test(node.dataset.demo)) out.push(`::: ${node.dataset.demo}`);
  } else if (tag === "FIGURE" || tag === "IMG") {
    const image = tag === "IMG" ? node : node.querySelector("img");
    const src = image?.getAttribute("src") || "";
    if (UPLOAD_SRC.test(src)) out.push(`![${image.alt.replace(/[\[\]\n]/g, " ").trim()}](${src})`);
  } else if (tag === "BLOCKQUOTE") {
    const inner = [];
    node.childNodes.forEach((child) => blockOf(child, inner));
    if (!inner.length) {
      const text = inline(node).trim();
      if (text) inner.push(text);
    }
    if (inner.length) out.push(inner.map((block) => block.split("\n").map((line) => `> ${line}`).join("\n")).join("\n>\n"));
  } else if (tag === "UL" || tag === "OL") {
    const items = [...node.children].filter((child) => child.tagName === "LI")
      .map((item) => inline(item).replace(/\n+/g, " ").trim())
      .filter(Boolean)
      .map((text, index) => (tag === "UL" ? `- ${text}` : `${index + 1}. ${text}`));
    if (items.length) out.push(items.join("\n"));
  } else if ([...node.children].some((child) => BLOCK_TAGS.has(child.tagName))) {
    node.childNodes.forEach((child) => blockOf(child, out)); // 블록이 든 div (붙여 넣기 등)
  } else {
    const text = inline(node).replace(/\n+$/, "").trim();
    if (text) out.push(text.split("\n").map(lineStart).join("\n"));
  }
}

function inline(element) {
  return [...element.childNodes].map(inlineNode).join("");
}

function inlineNode(node) {
  if (node.nodeType === Node.TEXT_NODE) return escapeText(node.nodeValue);
  if (node.nodeType !== Node.ELEMENT_NODE || node.classList.contains("figure-remove")) return "";
  const inner = inline(node);
  switch (node.tagName) {
    case "BR": return "\n";
    case "B": case "STRONG": return wrap("**", inner);
    case "I": case "EM": return wrap("*", inner);
    case "U": return wrap("++", inner);
    case "S": case "STRIKE": case "DEL": return wrap("~~", inner);
    case "RT": case "RP": return "";
    case "RUBY": {
      const base = escapeText(rubyBase(node)).replace(/[\n|]/g, "").trim();
      const reading = escapeText(cleanReading([...node.querySelectorAll("rt")].map((rt) => rt.textContent).join("")));
      return base && reading ? `{${base}|${reading}}` : escapeText(rubyBase(node));
    }
    case "A": {
      const href = node.getAttribute("href") || "";
      return /^https?:\/\/[^\s()<>]+$/.test(href) && inner.trim() ? `[${inner.replace(/\n/g, " ")}](${href})` : inner;
    }
    default: return inner;
  }
}

// 꾸밈 기호는 줄마다, 앞뒤 공백 밖에 단다 ("**굵게 **" 가 되지 않게)
function wrap(mark, text) {
  return text.split("\n").map((part) => {
    const match = part.match(/^(\s*)([\s\S]*?)(\s*)$/);
    return match[2] ? `${match[1]}${mark}${match[2]}${mark}${match[3]}` : part;
  }).join("\n");
}

function escapeText(text) {
  return text.replace(/ /g, " ").replace(/[​﻿]/g, "").replace(/([\\*~+[\]{}])/g, "\\$1");
}

// 줄 맨 앞이 블록 기호처럼 보이면 \ 를 붙여 글자로 남긴다 ("- 이건 목록이 아님" 처럼 쓴 경우)
function lineStart(line) {
  return /^(#|>|-|!|\d+\.|```|\|)/.test(line) ? `\\${line}` : line;
}

// ── 제목 · 글자 수 · 상태 ─────────────────────────────
titleInput.addEventListener("input", () => { resizeTitle(); markDirty(); });
titleInput.addEventListener("keydown", (event) => {
  if (event.key === "Enter" && !event.isComposing) { event.preventDefault(); editor.focus(); }
});
editor.addEventListener("input", () => {
  if (!editor.firstElementChild) editor.innerHTML = "<p><br></p>";
  ensureTrailingParagraph();
  convertDemoLines();
  markDirty();
});

// "::: sigmoid" 처럼 그림 이름만 쓴 문단은 (커서가 떠나면) 그림 상자로 바꾼다
function convertDemoLines() {
  const current = closestBlock();
  [...editor.children].forEach((block) => {
    if (block.tagName !== "P" || block === current || block.contains(current)) return;
    const name = block.textContent.trim().match(/^::: *([a-z0-9-]+)$/)?.[1];
    if (!name || !Object.hasOwn(DEMOS, name)) return;
    const figure = document.createElement("figure");
    figure.className = "demo";
    figure.dataset.demo = name;
    const caption = document.createElement("figcaption");
    caption.textContent = DEMOS[name];
    figure.append(caption);
    block.replaceWith(figure);
    prepareFigures(editor);
  });
}

function resizeTitle() {
  titleInput.style.height = "auto";
  titleInput.style.height = `${titleInput.scrollHeight}px`;
}

function showCategory() {
  const option = [...$("#category").options].find((item) => item.value === state.category);
  const lang = document.querySelector(`#publish-panel input[name="lang"][value="${state.lang}"]`)?.parentElement.textContent.trim(); // 처음 부를 때는 publishPanel이 아직 없다
  $("#category-chip").textContent = `${lang ? `${lang} · ` : ""}${option ? option.textContent : "카테고리"} ▾`;
}

function markDirty() {
  state.dirty = true;
  updateCount();
  setSaveState("");
}

function updateCount() {
  // 코드 칸: 칸 안 글자는 innerText에 안 들어가고, 언어 고르기의 목록 글자는 들어가므로 따로 센다
  const code = [...editor.querySelectorAll("figure.code textarea")].map((area) => area.value).join("");
  const picker = [...editor.querySelectorAll("figure.code select, figure.code .code-fold")].map((element) => element.innerText).join("").replace(/\s+/g, "").length;
  const text = (editor.innerText + code).replace(/×/g, "").replace(/\s+/g, "");
  $("#char-count").textContent = `${(text.length - picker).toLocaleString()}자`;
  editor.classList.toggle("is-empty", !editor.innerText.trim() && !editor.querySelector("figure, hr"));
}

function setSaveState(text) {
  $("#save-state").textContent = text;
}

function clock() {
  return new Date().toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit", hour12: false });
}

let toastTimer;
function toast(message) {
  const box = $("#toast");
  box.textContent = message;
  box.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { box.hidden = true; }, 3200);
}

document.addEventListener("keydown", (event) => {
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "s") {
    event.preventDefault();
    saveDraft(false);
  }
});

window.addEventListener("beforeunload", (event) => {
  if (state.dirty) { event.preventDefault(); event.returnValue = ""; }
});
