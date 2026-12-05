// 글쓰기 편집기 (src/views/studio/editor.php).
// 보이는 그대로 쓰는 편집기(contenteditable) → 저장할 때 '제한된 마크다운'으로 바꿔 API로 보낸다.
// 서버는 그 마크다운을 src/markdown.php로 다시 HTML로 그리므로, 여기서 만든 HTML이 그대로 저장되는 일은 없다.
//
//   임시저장: 버튼 · Ctrl+S · 30초마다 자동 (고친 게 있을 때, 아직 발행하지 않은 글만)
//   발행: 발행 설정 창(카테고리 · 공개 · 태그) → POST/PUT /api/posts → 글 화면으로 이동
//   사진: 도구 막대 · 끌어다 놓기 · 붙여 넣기 → POST /api/uploads → 본문에 넣음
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
  visibility: initial.visibility,
  tags: [...initial.tags],
  dirty: false,
  saving: false,
};

const UPLOAD_SRC = /^\/uploads\/[0-9a-f]{32}\.(?:jpg|png|gif|webp)$/;
const DEMOS = JSON.parse(document.getElementById("demo-names").textContent); // 움직이는 그림: 이름 → 설명 (src/markdown.php)
const MAX_TAGS = 10;
const MAX_TAG_LENGTH = 20;

// ── 시작 ──────────────────────────────────────────────
document.execCommand("defaultParagraphSeparator", false, "p"); // Enter = 새 <p>
document.execCommand("styleWithCSS", false, false);             // 굵게 = <b> (style 속성 대신 태그)
titleInput.value = initial.title;
editor.innerHTML = initial.html || "<p><br></p>";
prepareFigures(editor);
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
  renderTags();
  publishError.textContent = "";
  publishPanel.showModal();
}

$("#publish-open").addEventListener("click", openPublish);
$("#category-chip").addEventListener("click", openPublish);
$("#category").addEventListener("change", (event) => { state.category = event.target.value; showCategory(); markDirty(); });
publishPanel.addEventListener("change", (event) => {
  if (event.target.name === "visibility") { state.visibility = event.target.value; markDirty(); }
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
  editor.focus();
  if (cmd === "quote") {
    document.execCommand("formatBlock", false, closestBlock()?.closest("blockquote") ? "<p>" : "<blockquote>");
  } else if (cmd === "link") {
    insertLink();
  } else if (cmd === "hr") {
    document.execCommand("insertHorizontalRule");
  } else if (cmd === "highlight") {
    toggleHighlight();
  } else {
    document.execCommand(cmd);
  }
  markDirty();
  updateToolbar();
});

$("#block-format").addEventListener("change", (event) => {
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

// ── 형광펜: 고른 글자를 <mark>로 감싼다 (저장은 ==글자==). 이미 칠한 곳에서 누르면 지운다 ──
// 굵게 · 여러 문단에 걸친 선택도 되도록, 선택 안의 글자 조각마다 따로 감싼다
function toggleHighlight() {
  const selection = getSelection();
  if (!selection.rangeCount) return;
  const range = selection.getRangeAt(0);
  if (!editor.contains(range.commonAncestorContainer)) return;
  const pieces = textPiecesIn(range);
  const marks = marksAround(range);
  if (marks.length && pieces.every(({ node }) => node.parentElement.closest("mark"))) {
    marks.forEach((mark) => mark.replaceWith(...mark.childNodes)); // 전부 칠해져 있으면 지우기
  } else {
    const painted = pieces.map(paint).filter(Boolean);
    if (!painted.length) return;
    liftMarks();
    mergeMarks();
    const kept = painted.filter((mark) => mark.isConnected);
    const after = document.createRange();
    after.setStartBefore(kept[0]);
    after.setEndAfter(kept.at(-1));
    selection.removeAllRanges();
    selection.addRange(after);
  }
  editor.normalize();
  markDirty();
  updateToolbar();
}

// 선택 안의 글자 조각들: [글자 노드, 시작, 끝]. 바꾸기 전에 모두 계산해 둔다 (자르면 위치가 바뀌므로)
function textPiecesIn(range) {
  const root = range.commonAncestorContainer.nodeType === Node.TEXT_NODE ? range.commonAncestorContainer.parentNode : range.commonAncestorContainer;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const pieces = [];
  while (walker.nextNode()) {
    const node = walker.currentNode;
    if (!range.intersectsNode(node) || node.parentElement.closest("figure")) continue;
    const start = node === range.startContainer ? range.startOffset : 0;
    const end = node === range.endContainer ? range.endOffset : node.length;
    if (end > start && node.nodeValue.slice(start, end).trim()) pieces.push({ node, start, end });
  }
  return pieces;
}

function paint({ node, start, end }) {
  if (node.parentElement.closest("mark")) return null;
  if (end < node.length) node.splitText(end);
  const target = start > 0 ? node.splitText(start) : node;
  const mark = document.createElement("mark");
  target.replaceWith(mark);
  mark.append(target);
  return mark;
}

function marksAround(range) {
  const found = new Set();
  for (const node of [range.startContainer, range.endContainer]) {
    const mark = (node.nodeType === Node.TEXT_NODE ? node.parentElement : node)?.closest("mark");
    if (mark && editor.contains(mark)) found.add(mark);
  }
  editor.querySelectorAll("mark").forEach((mark) => { if (range.intersectsNode(mark)) found.add(mark); });
  return [...found];
}

// 굵게 · 수식 같은 글자 꾸밈을 통째로 칠했으면 <b><mark>…</mark></b> → <mark><b>…</b></mark> 로 바꿔,
// 앞뒤 형광펜과 이어 붙을 수 있게 한다 (안 그러면 칠한 띠가 꾸밈 경계마다 끊긴다)
const INLINE_TAGS = new Set(["B", "STRONG", "I", "EM", "U", "S", "STRIKE", "DEL", "A", "SPAN"]);
function liftMarks() {
  let moved = true;
  while (moved) {
    moved = false;
    editor.querySelectorAll("mark").forEach((mark) => {
      const parent = mark.parentElement;
      if (!parent || !INLINE_TAGS.has(parent.tagName) || !editor.contains(parent)) return;
      const others = [...parent.childNodes].filter((node) => node !== mark && !(node.nodeType === Node.TEXT_NODE && !node.nodeValue.trim()));
      if (others.length) return;
      parent.replaceWith(mark);
      parent.replaceChildren(...mark.childNodes);
      mark.append(parent);
      moved = true;
    });
  }
}

// 나란히 붙은 <mark> 둘은 하나로 (사이에 공백 글자만 있으면 그 공백까지 넣어서) (저장할 때 ==가====나== 처럼 쪼개지지 않게)
function mergeMarks() {
  editor.querySelectorAll("mark").forEach((mark) => {
    let before = mark.previousSibling;
    const gap = before?.nodeType === Node.TEXT_NODE && !before.nodeValue.trim() ? before : null;
    if (gap) before = gap.previousSibling;
    if (before?.nodeName !== "MARK") return;
    if (gap) before.append(gap);
    before.append(...mark.childNodes);
    mark.remove();
  });
}

// 형광펜 버튼 눌림 표시: 고른 글자가 모두 칠해져 있거나, 커서가 칠한 곳 안에 있을 때
function caretInMark() {
  const selection = getSelection();
  if (!selection.rangeCount || !editor.contains(selection.anchorNode)) return false;
  const pieces = textPiecesIn(selection.getRangeAt(0));
  if (pieces.length) return pieces.every(({ node }) => node.parentElement.closest("mark"));
  const node = selection.anchorNode;
  return Boolean((node.nodeType === Node.TEXT_NODE ? node.parentElement : node)?.closest("mark"));
}

function closestBlock() {
  const selection = getSelection();
  if (!selection.rangeCount) return null;
  let node = selection.anchorNode;
  if (node && node.nodeType === Node.TEXT_NODE) node = node.parentElement;
  return node && editor.contains(node) ? node.closest("p, h2, h3, li, blockquote, div") : null;
}

const STATEFUL = ["bold", "italic", "underline", "strikeThrough", "insertUnorderedList", "insertOrderedList"];
function updateToolbar() {
  const block = closestBlock();
  if (!block) return;
  for (const cmd of STATEFUL) {
    toolbar.querySelector(`[data-cmd="${cmd}"]`).setAttribute("aria-pressed", String(document.queryCommandState(cmd)));
  }
  toolbar.querySelector('[data-cmd="quote"]').setAttribute("aria-pressed", String(Boolean(block.closest("blockquote"))));
  toolbar.querySelector('[data-cmd="highlight"]').setAttribute("aria-pressed", String(caretInMark()));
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
    remove.setAttribute("aria-label", "사진 지우기");
    remove.addEventListener("click", () => { figure.remove(); markDirty(); });
    figure.append(remove);
    figure.querySelector("img")?.addEventListener("click", (event) => {
      const description = prompt("사진 설명 (화면 읽기 프로그램이 읽어 줍니다)", event.target.alt);
      if (description !== null) { event.target.alt = description.trim(); markDirty(); }
    });
  });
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
    case "MARK": return wrap("==", inner);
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
  return text.replace(/ /g, " ").replace(/[​﻿]/g, "").replace(/([\\*~+=[\]])/g, "\\$1");
}

// 줄 맨 앞이 블록 기호처럼 보이면 \ 를 붙여 글자로 남긴다 ("- 이건 목록이 아님" 처럼 쓴 경우)
function lineStart(line) {
  return /^(#|>|-|!|\d+\.)/.test(line) ? `\\${line}` : line;
}

// ── 제목 · 글자 수 · 상태 ─────────────────────────────
titleInput.addEventListener("input", () => { resizeTitle(); markDirty(); });
titleInput.addEventListener("keydown", (event) => {
  if (event.key === "Enter" && !event.isComposing) { event.preventDefault(); editor.focus(); }
});
editor.addEventListener("input", () => {
  if (!editor.firstElementChild) editor.innerHTML = "<p><br></p>";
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
  $("#category-chip").textContent = `${option ? option.textContent : "카테고리"} ▾`;
}

function markDirty() {
  state.dirty = true;
  updateCount();
  setSaveState("");
}

function updateCount() {
  const text = editor.innerText.replace(/×/g, "").replace(/\s+/g, "");
  $("#char-count").textContent = `${text.length.toLocaleString()}자`;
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
  if ((event.metaKey || event.ctrlKey) && event.shiftKey && event.key.toLowerCase() === "h" && editor.contains(document.activeElement)) {
    event.preventDefault();
    toggleHighlight();
  }
});

window.addEventListener("beforeunload", (event) => {
  if (state.dirty) { event.preventDefault(); event.returnValue = ""; }
});
