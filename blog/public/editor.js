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
const FOLD_DEFAULT_TITLE = "더보기"; // 제목을 비운 접은글의 제목
const PHOTO_ROW_MAX = 3; // 한 줄에 나란히 놓는 사진 수 (src/markdown.php와 같게)
const PHOTO_MIN = 15;    // 한 장 사진의 가장 작은 폭 (본문 폭의 %)
const MAX_TAGS = 10;
const MAX_TAG_LENGTH = 20;

// ── 시작 ──────────────────────────────────────────────
document.execCommand("defaultParagraphSeparator", false, "p"); // Enter = 새 <p>
document.execCommand("styleWithCSS", false, false);             // 굵게 = <b> (style 속성 대신 태그)
titleInput.value = initial.title;
editor.innerHTML = initial.html || "<p><br></p>";
prepareFolds(editor);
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
  const cell = document.activeElement?.closest?.(`${TABLE_CELL}, .fold-title`);
  if (cell && ["quote", "insertUnorderedList", "insertOrderedList", "hr", "fold"].includes(cmd)) return; // 표 칸 · 접은글 제목에는 문장 꾸밈만
  focusEditing();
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
  } else if (cmd === "fold") {
    insertFold();
  } else {
    document.execCommand(cmd);
  }
  markDirty();
  updateToolbar();
});

$("#block-format").addEventListener("change", (event) => {
  if (document.activeElement?.closest?.(`${TABLE_CELL}, .fold-title`)) return; // 표 칸 · 접은글 제목은 제목으로 바꾸지 않는다
  focusEditing();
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
  let previous = null; // 여러 장을 한 번에 올리면 고른 순서대로 앞 사진 뒤에 붙인다
  for (const file of files) {
    if (!file.type.startsWith("image/")) continue;
    const placeholder = document.createElement("figure");
    placeholder.className = "uploading";
    placeholder.contentEditable = "false";
    placeholder.textContent = `사진 올리는 중… ${file.name}`;
    if (previous?.isConnected && !photoRow(previous)) previous.after(placeholder); else insertBlockAtCaret(placeholder);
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
      previous = figure;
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
  root.querySelectorAll(".photo-row").forEach((row) => { row.contentEditable = "false"; });
  root.querySelectorAll("figure").forEach((figure) => {
    if (figure.classList.contains("uploading") || figure.querySelector(":scope > .figure-remove")) return;
    figure.contentEditable = "false";
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "figure-remove";
    remove.textContent = "×";
    const fold = figure.classList.contains("fold");
    remove.setAttribute("aria-label", fold ? "접은글 풀기 (안의 글은 남아요)" : figure.classList.contains("table") ? "표 지우기" : figure.classList.contains("code") ? "코드 칸 지우기" : "사진 지우기");
    if (fold) remove.title = "접은글 풀기 (안의 글은 남아요)";
    remove.addEventListener("click", () => {
      if (fold) unwrapFold(figure);
      else {
        const row = photoRow(figure);
        figure.remove();
        if (row) { tidyRows(); if (row.isConnected) evenRow(row); }
        ensureTrailingParagraph();
      }
      markDirty();
    });
    figure.append(remove);
    if (isPhoto(figure)) preparePhoto(figure);
    figure.querySelector(":scope > img")?.addEventListener("click", (event) => {
      if (photoClickBlocked) return; // 끌어서 옮긴 뒤의 클릭
      const description = prompt("사진 설명 (화면 읽기 프로그램이 읽어 줍니다)", event.target.alt);
      if (description !== null) { event.target.alt = description.trim(); markDirty(); }
    });
  });
}

// ── 사진 크기 · 나란히 ─────────────────────────────────
// 사진에 마우스를 올리면 양옆에 손잡이가 생긴다. 끌면 폭이 바뀐다:
//   한 장 — 가운데를 기준으로 본문 폭의 PHOTO_MIN~100%.  나란히 놓은 사진 — 사이 손잡이로 옆 사진과 몫을 나눈다.
//   손잡이를 두 번 누르면 원래대로 (한 장: 본문 폭, 나란히: 사진 비율대로 높이가 같게).
// 사진을 끌어 다른 사진의 왼쪽·오른쪽에 놓으면 한 줄에 나란히 선다 (PHOTO_ROW_MAX장까지). 문단 위·아래에 놓으면 그 자리로 옮긴다.
// 저장은 ![설명](주소){60%}, 나란히는 한 줄에 ![](a){40%} ![](b){60%} (src/markdown.php의 photo_line)
let photoDrag = null;          // 끌고 있는 사진 { figure, x, y, started, drop, guide }
let photoClickBlocked = false; // 끌기를 마친 직후의 클릭은 사진 설명 창을 열지 않는다

function isPhoto(node) {
  return node?.tagName === "FIGURE" && Boolean(node.querySelector(":scope > img")) && !node.classList.contains("uploading");
}

function photoRow(figure) {
  return figure?.parentElement?.classList.contains("photo-row") ? figure.parentElement : null;
}

function photoToken(image, percent) {
  return `![${image.alt.replace(/[\[\]\n]/g, " ").trim()}](${image.getAttribute("src")})${percent ? `{${percent}%}` : ""}`;
}

// 나란히 놓은 사진의 몫: 사진 비율(가로/세로)대로 나누면 높이가 같아 보인다. 아직 안 불린 사진은 1로
function evenRow(row) {
  const figures = [...row.children].filter(isPhoto);
  const ratios = figures.map((figure) => {
    const image = figure.querySelector("img");
    return image.naturalWidth && image.naturalHeight ? image.naturalWidth / image.naturalHeight : 1;
  });
  const sum = ratios.reduce((a, b) => a + b, 0);
  figures.forEach((figure, index) => {
    figure.style.width = "";
    figure.style.flex = `${Math.round((ratios[index] / sum) * 100)} 1 0%`;
  });
}

// 사진이 1장만 남은 줄은 풀고, 빈 줄은 지운다
function tidyRows() {
  editor.querySelectorAll(".photo-row").forEach((row) => {
    const figures = [...row.children].filter(isPhoto);
    if (!figures.length) row.remove();
    else if (figures.length === 1) {
      figures[0].style.flex = "";
      row.replaceWith(figures[0]);
    }
  });
}

function preparePhoto(figure) {
  const image = figure.querySelector(":scope > img");
  image.draggable = false; // 브라우저의 사진 끌기 대신 아래 photoDrag
  image.addEventListener("pointerdown", (event) => {
    if (event.button !== 0 || event.pointerType === "touch") return;
    event.preventDefault();
    unpickBlock();
    photoDrag = { figure, x: event.clientX, y: event.clientY, started: false, drop: null, guide: null };
  });
  for (const side of ["left", "right"]) {
    const handle = document.createElement("span");
    handle.className = `photo-handle ${side}`;
    handle.title = "끌어서 크기 조절 · 두 번 누르면 원래대로";
    handle.addEventListener("pointerdown", (event) => resizePhoto(event, figure, side));
    handle.addEventListener("dblclick", (event) => {
      event.preventDefault();
      const row = photoRow(figure);
      if (row) evenRow(row); else figure.style.width = "";
      markDirty();
    });
    figure.append(handle);
  }
  image.addEventListener("load", () => {
    const row = photoRow(figure);
    if (row && [...row.children].every((each) => !each.style.flexGrow)) evenRow(row);
  });
}

function resizePhoto(event, figure, side) {
  if (event.button !== 0) return;
  event.preventDefault();
  event.stopPropagation();
  unpickBlock();
  const handle = event.currentTarget;
  const row = photoRow(figure);
  const neighbor = row ? (side === "right" ? figure.nextElementSibling : figure.previousElementSibling) : null;
  if (row && !isPhoto(neighbor)) return;
  if (row && [...row.children].some((each) => isPhoto(each) && !each.style.flexGrow)) evenRow(row);
  const [first, second] = side === "right" ? [figure, neighbor] : [neighbor, figure];
  const total = row ? (parseFloat(first.style.flexGrow) || 1) + (parseFloat(second.style.flexGrow) || 1) : 0;
  const badge = document.createElement("span");
  badge.className = "photo-size";
  figure.append(badge);
  figure.classList.add("resizing");
  handle.setPointerCapture(event.pointerId);
  let moved = false;
  const move = (e) => {
    moved = true;
    if (row) {
      const a = first.getBoundingClientRect();
      const b = second.getBoundingClientRect();
      const fraction = Math.min(0.85, Math.max(0.15, (e.clientX - a.left) / (b.right - a.left)));
      const share = Math.round(total * fraction * 10) / 10;
      first.style.flex = `${share} 1 0%`;
      second.style.flex = `${Math.round((total - share) * 10) / 10} 1 0%`;
      badge.textContent = `${Math.round(fraction * 100)} : ${100 - Math.round(fraction * 100)}`;
    } else {
      const box = figure.parentElement;
      const style = getComputedStyle(box);
      const inner = box.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
      const center = box.getBoundingClientRect().left + box.clientLeft + parseFloat(style.paddingLeft) + inner / 2;
      const width = Math.round(Math.min(100, Math.max(PHOTO_MIN, (Math.abs(e.clientX - center) * 2 / inner) * 100)));
      figure.style.width = width >= 100 ? "" : `${width}%`;
      badge.textContent = `${width}%`;
    }
  };
  const done = () => {
    handle.removeEventListener("pointermove", move);
    handle.removeEventListener("pointerup", done);
    handle.removeEventListener("pointercancel", done);
    badge.remove();
    figure.classList.remove("resizing");
    if (moved) markDirty();
  };
  handle.addEventListener("pointermove", move);
  handle.addEventListener("pointerup", done);
  handle.addEventListener("pointercancel", done);
}

// (x, y)에 놓으면 어디로 가는지: 사진 옆 { kind: "side" } 또는 블록 위·아래 { kind: "block" }. 놓을 곳이 없으면 null
function photoDropAt(x, y) {
  const dragged = photoDrag.figure;
  const element = document.elementFromPoint(x, y);
  if (!element || !editor.contains(element) || dragged.contains(element)) return null; // 제자리에 놓으면 그대로
  const figure = element.closest("figure");
  if (isPhoto(figure) && figure !== dragged) {
    const row = photoRow(figure);
    const count = row ? [...row.children].filter(isPhoto).length : 1;
    if ((row && photoRow(dragged) === row) || count < PHOTO_ROW_MAX) {
      const rect = figure.getBoundingClientRect();
      return { kind: "side", target: figure, side: x < rect.left + rect.width / 2 ? "before" : "after" };
    }
  }
  let block = topBlock(element);
  if (!block) { // 블록 사이 빈 곳: 본문에서 가장 가까운 블록
    const blocks = [...editor.children];
    block = blocks.find((each) => each.getBoundingClientRect().bottom > y) ?? blocks.at(-1);
  }
  if (!block || block === dragged) return null;
  const rect = block.getBoundingClientRect();
  return { kind: "block", target: block, side: y < rect.top + rect.height / 2 ? "before" : "after" };
}

function showPhotoGuide(drop) {
  let guide = photoDrag.guide;
  if (!drop) { if (guide) guide.hidden = true; return; }
  if (!guide) {
    guide = photoDrag.guide = document.createElement("div");
    guide.className = "photo-guide";
    document.body.append(guide);
  }
  guide.hidden = false;
  const rect = drop.target.getBoundingClientRect();
  if (drop.kind === "side") {
    Object.assign(guide.style, { left: `${(drop.side === "before" ? rect.left - 6 : rect.right + 4)}px`, top: `${rect.top}px`, width: "2px", height: `${rect.height}px` });
  } else {
    Object.assign(guide.style, { left: `${rect.left}px`, top: `${(drop.side === "before" ? rect.top - 8 : rect.bottom + 6)}px`, width: `${rect.width}px`, height: "2px" });
  }
}

function dropPhoto({ figure, drop }) {
  const oldRow = photoRow(figure);
  if (drop.kind === "side") {
    let row = photoRow(drop.target);
    if (!row) {
      row = document.createElement("div");
      row.className = "photo-row";
      row.contentEditable = "false";
      drop.target.replaceWith(row);
      row.append(drop.target);
      drop.target.style.width = "";
    }
    drop.target[drop.side](figure);
    figure.style.width = "";
    evenRow(row);
  } else {
    drop.target[drop.side](figure);
    figure.style.flex = "";
  }
  if (oldRow?.isConnected && oldRow !== photoRow(figure) && [...oldRow.children].filter(isPhoto).length > 1) evenRow(oldRow);
  tidyRows();
  ensureTrailingParagraph();
  markDirty();
}

function endPhotoDrag(apply) {
  const drag = photoDrag;
  photoDrag = null;
  if (!drag?.started) return;
  drag.figure.classList.remove("dragging");
  document.body.classList.remove("photo-dragging");
  drag.guide?.remove();
  if (apply && drag.drop) dropPhoto(drag);
  photoClickBlocked = true;
  setTimeout(() => { photoClickBlocked = false; }, 0);
}

document.addEventListener("pointermove", (event) => {
  if (!photoDrag) return;
  if (!photoDrag.started) {
    if (Math.hypot(event.clientX - photoDrag.x, event.clientY - photoDrag.y) < 6) return;
    photoDrag.started = true;
    photoDrag.figure.classList.add("dragging");
    document.body.classList.add("photo-dragging");
    getSelection().removeAllRanges();
  }
  event.preventDefault();
  photoDrag.drop = photoDropAt(event.clientX, event.clientY);
  showPhotoGuide(photoDrag.drop);
  if (event.clientY < 60) scrollBy(0, -14); // 화면 끝에 가면 굴린다
  else if (event.clientY > innerHeight - 60) scrollBy(0, 14);
});
document.addEventListener("pointerup", () => endPhotoDrag(true));
document.addEventListener("pointercancel", () => endPhotoDrag(false));
document.addEventListener("keydown", (event) => { if (event.key === "Escape" && photoDrag) endPhotoDrag(false); });

// ── 칸(사진 · 코드 · 표 · 접은글)을 Backspace 한 번에 지우지 않기 ──────────
// 칸 바로 뒤 문단의 맨 앞에서 Backspace(바로 앞 문단의 맨 끝에서 Delete)를 누르면 칸을 지우지 않고 먼저 고른다 (테두리).
// 그 문단이 비어 있었으면 빈 문단만 지운다 (맨 끝 빈 문단은 이어 쓸 자리라 남긴다). 고른 칸은 한 번 더 Backspace · Delete로 지우고, Enter면 그 아래에 새 문단,
// 다른 키나 클릭이면 고르기만 푼다
let pickedBlock = null;

function isAtomic(node) {
  return node?.tagName === "FIGURE" || Boolean(node?.classList?.contains("photo-row"));
}

function pickBlock(block) {
  unpickBlock();
  pickedBlock = block;
  block.classList.add("picked");
}

function unpickBlock() {
  pickedBlock?.classList.remove("picked");
  pickedBlock = null;
}

function emptyParagraph() {
  const paragraph = document.createElement("p");
  paragraph.append(document.createElement("br"));
  return paragraph;
}

// 고른 칸을 지우고, 커서는 그 자리의 아래 문단 맨 앞(없으면 위 문단 맨 끝, 둘 다 칸이면 새 빈 문단)에
function removePicked() {
  const block = pickedBlock;
  unpickBlock();
  const box = block.parentElement;
  const next = block.nextElementSibling;
  const prev = block.previousElementSibling;
  block.remove();
  if (next && !isAtomic(next)) caretInto(box, next, true);
  else if (prev && !isAtomic(prev)) caretInto(box, prev, false);
  else {
    const paragraph = emptyParagraph();
    if (next) next.before(paragraph); else box.append(paragraph);
    caretInto(box, paragraph, true);
  }
  ensureTrailingParagraph();
  markDirty();
}

editor.addEventListener("keydown", (event) => {
  if (event.isComposing) return;
  if (pickedBlock) {
    if (!pickedBlock.isConnected) { unpickBlock(); return; }
    if (["Shift", "Control", "Alt", "Meta", "CapsLock"].includes(event.key)) return;
    if (event.key === "Backspace" || event.key === "Delete") {
      event.preventDefault();
      removePicked();
    } else if (event.key === "Enter") {
      event.preventDefault();
      const paragraph = emptyParagraph();
      pickedBlock.after(paragraph);
      const box = pickedBlock.parentElement;
      unpickBlock();
      caretInto(box, paragraph, true);
      markDirty();
    } else {
      const block = pickedBlock;
      unpickBlock();
      // 빈 문단을 지워 커서가 칸 사이에 있으면, 치는 글자가 들어갈 문단을 칸 아래에 만든다
      const here = closestBlock();
      if (event.key.length === 1 && !event.metaKey && !event.ctrlKey && (!here || here === editor || here.classList.contains("fold-body"))) {
        const paragraph = emptyParagraph();
        block.after(paragraph);
        caretInto(block.parentElement, paragraph, true);
      }
    }
    return;
  }
  if ((event.key !== "Backspace" && event.key !== "Delete") || event.altKey || event.metaKey || event.ctrlKey) return;
  if (event.target !== editor && !event.target.classList?.contains("fold-body")) return; // 표 칸, 접은글 제목, 코드 칸 안은 그대로
  const selection = getSelection();
  if (!selection.rangeCount || !selection.isCollapsed) return;
  const block = topBlock(closestBlock());
  if (!block || isAtomic(block)) return;
  const back = event.key === "Backspace";
  const neighbor = back ? block.previousElementSibling : block.nextElementSibling;
  if (!isAtomic(neighbor) || !caretAtEdge(block, !back)) return;
  event.preventDefault();
  if (!block.textContent.trim() && !block.querySelector("img") && block.nextElementSibling) {
    const box = block.parentElement;
    block.remove();
    const range = document.createRange(); // 커서는 칸 바로 옆 (본문 사이)
    if (back) range.setStartAfter(neighbor); else range.setStartBefore(neighbor);
    range.collapse(true);
    box.focus();
    selection.removeAllRanges();
    selection.addRange(range);
    markDirty();
  }
  pickBlock(neighbor);
});
document.addEventListener("pointerdown", () => unpickBlock());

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
  (target.parentElement.closest(".fold-body") ?? editor).focus();
  const range = document.createRange();
  range.selectNodeContents(target);
  range.collapse(side === "after");
  const selection = getSelection();
  selection.removeAllRanges();
  selection.addRange(range);
}

// 본문 맨 끝이 코드 칸·사진·구분선이면 그 아래에 글을 이어 쓸 수 없으므로 빈 문단을 하나 둔다 (빈 문단은 저장되지 않는다)
function ensureTrailingParagraph() {
  for (const box of [editor, ...editor.querySelectorAll(".fold-body")]) {
    const last = box.lastElementChild;
    if (!last || ["FIGURE", "HR"].includes(last.tagName) || last.classList.contains("photo-row")) {
      const paragraph = document.createElement("p");
      paragraph.append(document.createElement("br"));
      box.append(paragraph);
    }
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
  const block = topBlock(closestBlock());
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

function tableBlock(rows, widths = null) {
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
  const guide = document.createElement("div");
  guide.className = "col-guide";
  guide.hidden = true;
  figure.append(table, tools, guide);
  setTableWidths(figure, widths);
  watchColumnResize(figure);
  return figure;
}

// ── 칸 너비 ── 칸 사이 경계를 끌면 두 칸의 너비가 바뀌고(합은 그대로), 경계를 두 번 누르면 글자에 맞춘 너비로 돌아간다.
// 너비는 <col style="width:%">로 들고 있다가 저장할 때 칸 나눔 줄의 - 개수로 쓴다 (tableMarkdown)
const MIN_COLUMN = 6; // %

function tableWidths(figure) {
  const columns = [...figure.querySelectorAll("col")];
  return columns.length ? columns.map((col) => parseFloat(col.style.width)) : null;
}

function setTableWidths(figure, widths) {
  const table = figure.querySelector("table");
  table.querySelector("colgroup")?.remove();
  table.classList.toggle("sized", Boolean(widths));
  if (!widths) return;
  const total = widths.reduce((a, b) => a + b, 0);
  const group = document.createElement("colgroup");
  widths.forEach((width) => {
    const col = document.createElement("col");
    col.style.width = `${Math.round((width / total) * 1000) / 10}%`;
    group.append(col);
  });
  table.prepend(group);
}

// 지금 보이는 칸 너비(%) — 너비를 정하지 않은 표도 처음 끌 때 여기서 시작한다
function measuredWidths(figure) {
  const table = figure.querySelector("table");
  const total = table.getBoundingClientRect().width;
  return [...tableRows(figure)[0].cells].map((cell) => (cell.getBoundingClientRect().width / total) * 100);
}

// 포인터가 칸 경계(오른쪽 칸과의 사이) 가까이면 그 왼쪽 칸 번호, 아니면 -1
function columnEdgeAt(figure, event) {
  // event.target 대신 좌표로 찾는다: 끄는 동안(포인터 캡처)과 그 뒤 dblclick은 target이 표 전체라서
  const cell = document.elementFromPoint(event.clientX, event.clientY)?.closest?.("th, td");
  if (!cell || !figure.contains(cell)) return -1;
  const box = cell.getBoundingClientRect();
  const last = cell.parentElement.cells.length - 1;
  if (box.right - event.clientX <= 5 && cell.cellIndex < last) return cell.cellIndex;
  if (event.clientX - box.left <= 5 && cell.cellIndex > 0) return cell.cellIndex - 1;
  return -1;
}

function showColumnGuide(figure, edge) {
  const guide = figure.querySelector(".col-guide");
  if (edge < 0) { guide.hidden = true; return; }
  const cell = tableRows(figure)[0].cells[edge];
  const table = figure.querySelector("table").getBoundingClientRect();
  guide.style.left = `${cell.getBoundingClientRect().right - figure.getBoundingClientRect().left}px`;
  guide.style.top = `${table.top - figure.getBoundingClientRect().top}px`;
  guide.style.height = `${table.height}px`;
  guide.hidden = false;
}

function watchColumnResize(figure) {
  const table = figure.querySelector("table");
  let drag = null;
  table.addEventListener("pointermove", (event) => {
    if (drag) {
      const delta = ((event.clientX - drag.x) / drag.total) * 100;
      const pair = drag.start[drag.edge] + drag.start[drag.edge + 1];
      const left = Math.min(Math.max(drag.start[drag.edge] + delta, MIN_COLUMN), pair - MIN_COLUMN);
      const widths = [...drag.start];
      widths[drag.edge] = left;
      widths[drag.edge + 1] = pair - left;
      setTableWidths(figure, widths);
      showColumnGuide(figure, drag.edge);
      drag.moved = true;
      return;
    }
    const edge = columnEdgeAt(figure, event);
    figure.classList.toggle("col-edge", edge >= 0);
    showColumnGuide(figure, edge);
  });
  table.addEventListener("pointerleave", () => {
    if (drag) return;
    figure.classList.remove("col-edge");
    showColumnGuide(figure, -1);
  });
  table.addEventListener("pointerdown", (event) => {
    const edge = columnEdgeAt(figure, event);
    if (edge < 0 || event.button !== 0) return;
    event.preventDefault(); // 칸에 커서를 두거나 글자를 고르지 않게
    table.setPointerCapture(event.pointerId);
    const start = tableWidths(figure) ?? measuredWidths(figure);
    drag = { edge, x: event.clientX, total: table.getBoundingClientRect().width, start, moved: false };
    figure.classList.add("col-resizing");
  });
  const stop = (event) => {
    if (!drag) return;
    if (table.hasPointerCapture(event.pointerId)) table.releasePointerCapture(event.pointerId);
    if (drag.moved) markDirty();
    drag = null;
    figure.classList.remove("col-resizing");
  };
  table.addEventListener("pointerup", stop);
  table.addEventListener("pointercancel", stop);
  table.addEventListener("dblclick", (event) => {
    if (columnEdgeAt(figure, event) < 0 || !tableWidths(figure)) return;
    event.preventDefault();
    setTableWidths(figure, null);
    showColumnGuide(figure, -1);
    markDirty();
  });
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
  const widths = tableWidths(figure);
  if (widths) { // 새 칸은 지금 평균 너비만큼. setTableWidths가 합을 100%로 맞추면서 나머지가 같은 비율로 줄어든다
    widths.splice(index, 0, widths.reduce((a, b) => a + b, 0) / widths.length);
    setTableWidths(figure, widths);
  }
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
  const widths = tableWidths(figure);
  if (widths) { widths.splice(index, 1); setTableWidths(figure, widths); } // 남은 칸이 같은 비율로 나눠 갖는다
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
    const columns = [...table.querySelectorAll("col")].map((col) => parseFloat(col.style.width));
    wrap.replaceWith(tableBlock([...table.rows].map((row) => [...row.cells].map((cell) => cell.innerHTML)), columns.length ? columns : null));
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
  const widths = tableWidths(figure);
  // 너비를 정한 표는 칸마다 - 를 너비(%)만큼 (최소 4개: 모두 --- 인 줄은 '너비 안 정함'이라서)
  const separator = widths && widths.length === width
    ? `|${widths.map((w) => ` ${"-".repeat(Math.max(4, Math.round(w)))} |`).join("")}`
    : `|${" --- |".repeat(width)}`;
  return [line(rows[0]), separator, ...rows.slice(1).map(line)].join("\n");
}

// ── 접은글 ────────────────────────────────────────────
// 제목 한 줄과 안의 글로 된 상자. 글 화면에서는 제목만 보이고 누르면 펼쳐진다 (src/markdown.php의 +++ → <details>).
// 안의 글은 본문과 똑같이 쓴다: 문단, 꾸밈, 목록, 사진, 코드 칸, 표, 접은글까지.
// 「접은글」 버튼: 문단들을 골라 두고 누르면 그 문단들을 접은글로 묶고, 아니면 빈 접은글을 넣는다. 그다음 제목 칸으로 간다.
// 제목에서 Enter · ↓ 는 안의 글로, 안의 글 맨 앞에서 ↑ 는 제목으로, 맨 끝에서 ↓ 는 접은글 아래로 나간다.
// 제목 왼쪽 꺾쇠는 편집기 안에서만 접어 두는 것 (저장과는 상관없음). × 는 접은글을 풀고 안의 글은 본문에 남긴다
function foldBlock(titleHTML = "", children = []) {
  const figure = document.createElement("figure");
  figure.className = "fold";
  const head = document.createElement("div");
  head.className = "fold-head";
  const toggle = document.createElement("button");
  toggle.type = "button";
  toggle.className = "fold-toggle";
  toggle.setAttribute("aria-label", "편집기에서 접기 · 펼치기");
  toggle.setAttribute("aria-expanded", "true");
  toggle.addEventListener("mousedown", (event) => event.preventDefault());
  toggle.addEventListener("click", () => {
    const collapsed = figure.classList.toggle("collapsed");
    toggle.setAttribute("aria-expanded", String(!collapsed));
  });
  const title = document.createElement("div");
  title.className = "fold-title";
  title.contentEditable = "true";
  title.dataset.placeholder = `접은글 제목 (비워 두면 '${FOLD_DEFAULT_TITLE}')`;
  title.innerHTML = titleHTML;
  title.addEventListener("input", () => { if (!title.textContent.trim() && !title.querySelector("img")) title.innerHTML = ""; }); // 비면 안내 글자가 보이게
  head.append(toggle, title);
  const body = document.createElement("div");
  body.className = "fold-body";
  body.contentEditable = "true";
  body.append(...children);
  figure.append(head, body);
  return figure;
}

// 서버가 그린 <details class="fold">(src/markdown.php)를 열 때 이 상자로 바꾼다. 안의 글(코드 칸·표 …)은 그대로 옮긴다
function prepareFolds(root) {
  let details;
  while ((details = root.querySelector("details.fold"))) {
    const summary = details.querySelector(":scope > summary");
    const body = details.querySelector(":scope > .fold-body");
    details.replaceWith(foldBlock(summary?.innerHTML ?? "", body ? [...body.childNodes] : []));
  }
}

function insertFold() {
  const selection = getSelection();
  let moved = [];
  if (selection.rangeCount && !selection.isCollapsed && editor.contains(selection.anchorNode)) {
    const range = selection.getRangeAt(0);
    const element = (node) => (node.nodeType === Node.TEXT_NODE ? node.parentElement : node);
    const first = topBlock(element(range.startContainer));
    const last = topBlock(element(range.endContainer));
    if (first && last && first.parentElement === last.parentElement) {
      for (let node = first; node; node = node.nextSibling) {
        moved.push(node);
        if (node === last) break;
      }
    }
  }
  const figure = foldBlock();
  if (moved.length) {
    moved[0].before(figure);
    figure.querySelector(".fold-body").append(...moved);
  } else {
    placeBlock(figure);
  }
  ensureTrailingParagraph();
  prepareFigures(editor);
  focusCell(figure.querySelector(".fold-title"));
}

// 접은글 풀기: 제목(쓴 경우)과 안의 글을 그 자리에 남기고 상자만 없앤다
function unwrapFold(figure) {
  const nodes = [...figure.querySelector(".fold-body").childNodes]
    .filter((node) => !(node.tagName === "P" && !node.textContent.trim() && !node.querySelector("img")));
  const title = figure.querySelector(".fold-title");
  if (title.textContent.trim()) {
    const paragraph = document.createElement("p");
    paragraph.innerHTML = title.innerHTML;
    nodes.unshift(paragraph);
  }
  figure.replaceWith(...nodes);
  if (!editor.firstElementChild) editor.innerHTML = "<p><br></p>";
  ensureTrailingParagraph();
}

// 상자(host) 안 node의 앞이나 끝에 커서를 둔다
function caretInto(host, node, atStart) {
  host.focus();
  const range = document.createRange();
  range.selectNodeContents(node);
  range.collapse(atStart);
  const selection = getSelection();
  selection.removeAllRanges();
  selection.addRange(range);
}

editor.addEventListener("keydown", (event) => {
  if (event.isComposing || event.altKey || event.metaKey || event.ctrlKey || event.shiftKey) return;
  const target = event.target;
  if (target.classList?.contains("fold-title")) {
    const figure = target.closest("figure.fold");
    const body = figure.querySelector(".fold-body");
    if (event.key === "Enter" || event.key === "ArrowDown") {
      event.preventDefault();
      if (figure.classList.contains("collapsed")) leaveCode(figure, "after");
      else caretInto(body, body.firstElementChild ?? body, true);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      leaveCode(figure, "before");
    }
  } else if (target.classList?.contains("fold-body")) {
    const figure = target.closest("figure.fold");
    if (event.key === "ArrowDown" && caretAtEdge(target, true)) {
      event.preventDefault();
      leaveCode(figure, "after");
    } else if (event.key === "ArrowUp" && caretAtEdge(target, false)) {
      event.preventDefault();
      const title = figure.querySelector(".fold-title");
      caretInto(title, title, false);
    }
  }
});

// 툴바를 누른 뒤: 커서가 있던 곳(본문, 접은글 안, 표 칸)을 그대로 쓰고, 편집기 밖이었으면 본문에 초점을 둔다
function focusEditing() {
  const active = document.activeElement;
  if (active && editor.contains(active) && active.isContentEditable) return;
  editor.focus();
}

// node를 품은 맨 바깥 블록 (본문의 바로 아래, 또는 접은글 안의 바로 아래). 본문 밖이면 null
function topBlock(node) {
  while (node && node.parentElement && node.parentElement !== editor && !node.parentElement.classList.contains("fold-body")) node = node.parentElement;
  return node?.parentElement ? node : null;
}

// 지금 커서가 있는 문단 뒤에 블록(사진 등)을 넣는다. 커서가 본문 밖이면 맨 끝에
function insertBlockAtCaret(node) {
  const block = topBlock(closestBlock());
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
  } else if (tag === "FIGURE" && node.classList.contains("fold")) {
    // 접은글: "+++ 제목" 줄, 안의 글, "+++" 줄. 제목과 안이 모두 비면 저장하지 않는다
    const title = inline(node.querySelector(".fold-title")).replace(/\s*\n+\s*/g, " ").trim();
    const inner = serialize(node.querySelector(".fold-body"));
    if (title || inner) out.push(`+++ ${title || FOLD_DEFAULT_TITLE}\n${inner ? `${inner}\n` : ""}+++`);
  } else if (tag === "FIGURE" && node.dataset.demo) {
    // 움직이는 그림 (src/markdown.php의 DEMOS). 편집기에서는 이름표 상자로 보이고, "::: 이름" 한 줄로 저장한다
    if (/^[a-z0-9-]+$/.test(node.dataset.demo)) out.push(`::: ${node.dataset.demo}`);
  } else if (tag === "DIV" && node.classList.contains("photo-row")) {
    // 나란히 놓은 사진: 한 줄에 ![](a){40%} ![](b){60%}. 몫은 합이 100이 되게
    const figures = [...node.children].filter(isPhoto).filter((figure) => UPLOAD_SRC.test(figure.querySelector("img").getAttribute("src") || ""));
    const shares = figures.map((figure) => parseFloat(figure.style.flexGrow) || 1);
    const sum = shares.reduce((a, b) => a + b, 0);
    const percents = shares.map((share) => Math.max(1, Math.round((share / sum) * 100)));
    const tokens = figures.map((figure, index) => photoToken(figure.querySelector("img"), figures.length > 1 ? percents[index] : null));
    if (tokens.length) out.push(tokens.join(" "));
  } else if (tag === "FIGURE" || tag === "IMG") {
    const image = tag === "IMG" ? node : node.querySelector("img");
    const src = image?.getAttribute("src") || "";
    const width = tag === "FIGURE" ? Math.round(parseFloat(node.style.width)) : NaN;
    if (UPLOAD_SRC.test(src)) out.push(photoToken(image, width >= PHOTO_MIN && width < 100 ? width : null));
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
