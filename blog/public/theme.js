// 디자인들이 함께 쓰는 스크립트: 라이트 ↔ 다크 버튼, 설정 창(레트로·레코드, 지금은 숨김), 카테고리 목록(미니멀), 메뉴 막대의 시계(레트로).
// 미니멀에는 설정 창이 없다. 없는 것은 건너뛴다
// 고른 값은 쿠키에 저장해서 서버가 다음 화면부터 그 디자인·테마로 그린다 (src/app.php의 design(), theme())
const root = document.documentElement;
const themeButton = document.getElementById("theme");
const dialog = document.getElementById("settings");
const clock = document.getElementById("clock");

function saveCookie(name, value) {
  document.cookie = `${name}=${value}; path=/; max-age=${365 * 24 * 60 * 60}; samesite=lax`;
}

function applyTheme(theme) {
  root.dataset.theme = theme;
  saveCookie("theme", theme);
  // 버튼 글자는 화면 언어를 따른다 (미니멀의 data-light · data-dark · data-label, 없으면 한국어)
  const next = theme === "dark" ? (themeButton.dataset.light || "라이트") : (themeButton.dataset.dark || "다크");
  const label = (themeButton.dataset.label || "%s 모드로 바꾸기").replace("%s", next);
  if (!("icon" in themeButton.dataset)) themeButton.textContent = next; // 미니멀은 글자 대신 해·달 그림 (CSS가 테마에 맞는 쪽만 보인다)
  themeButton.setAttribute("aria-label", label);
  if (themeButton.title) themeButton.title = label;
  const radio = dialog?.querySelector(`input[name="theme"][value="${theme}"]`);
  if (radio) radio.checked = true;
}

if (themeButton) {
  themeButton.addEventListener("click", () => {
    applyTheme(root.dataset.theme === "dark" ? "light" : "dark");
    themeButton.classList.remove("turn");
    void themeButton.offsetWidth; // 연달아 눌러도 그림이 매번 돌게
    themeButton.classList.add("turn");
  });

  // 정적 사이트(Vercel)에서는 서버가 쿠키를 읽지 못하므로, 고른 테마가 있으면 그걸로 다시 맞춘다
  const saved = document.cookie.match(/(?:^|; )theme=(light|dark)(?:;|$)/);
  applyTheme(saved ? saved[1] : root.dataset.theme);
}

if (dialog) {
  // 설정 창: 테마는 바로 적용, 디자인은 고르는 즉시 저장하고 새 디자인으로 다시 그린다
  document.getElementById("open-settings").addEventListener("click", () => dialog.showModal());
  dialog.querySelectorAll("[data-close]").forEach((button) => button.addEventListener("click", () => dialog.close()));
  dialog.addEventListener("click", (event) => { if (event.target === dialog) dialog.close(); }); // 바깥을 누르면 닫기
  dialog.addEventListener("change", (event) => {
    if (event.target.name === "theme") applyTheme(event.target.value);
    if (event.target.name === "design") event.target.form.requestSubmit();
  });
}

// 카테고리 (미니멀): 왼쪽 위 버튼으로 펼치고 접는다. 바깥을 누르거나 Esc를 누르면 접힌다
const index = document.getElementById("index");
const indexButton = document.getElementById("open-index");
if (index && indexButton) {
  const setOpen = (open) => {
    index.classList.toggle("open", open);
    indexButton.setAttribute("aria-expanded", String(open));
  };
  indexButton.addEventListener("click", () => setOpen(!index.classList.contains("open")));
  document.addEventListener("click", (event) => {
    if (index.classList.contains("open") && !index.contains(event.target) && !indexButton.contains(event.target)) setOpen(false);
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && index.classList.contains("open")) {
      setOpen(false);
      indexButton.focus();
    }
  });
}

if (clock) {
  tick();
  setInterval(tick, 30 * 1000);
}

// 글 속 코드 블록 (src/markdown.php의 ```): 10줄이 넘으면 10줄까지만 보이고, 누르면 전체가 펼쳐진다.
// 스크립트가 꺼져 있으면 처음부터 다 보인다
const CODE_LINES = 10;
document.querySelectorAll(".prose pre.code").forEach((pre) => {
  const lines = pre.textContent.split("\n").length;
  if (lines <= CODE_LINES) return;
  const ja = document.documentElement.lang === "ja";
  const button = document.createElement("button");
  button.type = "button";
  button.className = "code-toggle";
  const fold = (folded) => {
    pre.classList.toggle("folded", folded);
    button.setAttribute("aria-expanded", String(!folded));
    button.textContent = folded ? (ja ? `すべて表示 · ${lines}行` : `전체 보기 · ${lines}줄`) : (ja ? "閉じる" : "접기");
  };
  fold(true);
  pre.addEventListener("click", () => { if (pre.classList.contains("folded")) fold(false); });
  button.addEventListener("click", () => {
    const folding = !pre.classList.contains("folded");
    fold(folding);
    if (folding && pre.getBoundingClientRect().top < 0) pre.scrollIntoView({ block: "start" }); // 접으면 코드 첫 줄로
  });
  pre.after(button);
});

// 글 좋아요 (src/likes.php): 누르면 바로 하트를 채우고 수를 바꾼 뒤 서버에 보낸다. 실패하면 되돌린다
document.querySelectorAll("button.like[data-post]").forEach((button) => {
  const count = button.querySelector(".like-count");
  let busy = false;
  const show = (liked, n) => {
    button.classList.toggle("liked", liked);
    button.setAttribute("aria-pressed", String(liked));
    count.textContent = String(n);
  };
  button.addEventListener("click", async () => {
    if (busy) return;
    busy = true;
    const before = { liked: button.classList.contains("liked"), n: Number(count.textContent) };
    const liked = !before.liked;
    show(liked, Math.max(0, before.n + (liked ? 1 : -1)));
    if (liked) {
      button.classList.remove("pop");
      void button.offsetWidth; // 다시 누를 때도 튀는 움직임이 처음부터
      button.classList.add("pop");
    }
    try {
      const response = await fetch(`/posts/${button.dataset.post}/like`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ liked }),
      });
      if (!response.ok) throw new Error(String(response.status));
      const result = await response.json();
      show(result.liked, result.count);
    } catch {
      show(before.liked, before.n);
    } finally {
      busy = false;
    }
  });
});

// 댓글 칸 (show.php의 .cm-box): 쓰는 만큼 늘어난다. CSS field-sizing을 모르는 브라우저(Safari · Firefox)용
if (!CSS.supports("field-sizing", "content")) {
  document.querySelectorAll(".cm-box textarea").forEach((textarea) => {
    const grow = () => {
      textarea.style.height = "auto";
      textarea.style.height = `${textarea.scrollHeight}px`;
    };
    textarea.addEventListener("input", grow);
    grow();
  });
}

// 목차 (show.php의 nav.toc): 같은 목차를 오른쪽에 하나 더 두고 따라다니게 한다. 자리가 나는 넓은 화면에서만 보인다 (minimal.css).
// 위 목차를 지나 내려가면 나타나고 본문이 끝나면 사라진다. 지금 읽는 소제목을 진하게 표시한다.
// 목차를 누르면 그 소제목으로 부드럽게 내려가고, 뒤로 가기 기록은 늘리지 않는다
const toc = document.querySelector("nav.toc");
const tocProse = document.querySelector(".prose.single");
if (toc && tocProse) {
  const side = document.createElement("nav");
  side.className = "toc-side";
  side.setAttribute("aria-hidden", "true"); // 위 목차와 같은 내용이라 화면 읽기 프로그램과 Tab에는 위 목차만
  side.append(toc.querySelector("ol").cloneNode(true));
  side.querySelectorAll("a").forEach((link) => link.setAttribute("tabindex", "-1"));
  document.body.append(side);

  const target = (link) => document.getElementById(decodeURIComponent(link.hash.slice(1)));
  const links = [...side.querySelectorAll("a")];
  const headings = links.map(target);
  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");

  let waiting = false;
  const update = () => {
    waiting = false;
    side.classList.toggle("shown", toc.getBoundingClientRect().bottom < 0 && tocProse.getBoundingClientRect().bottom > innerHeight * 0.35);
    let current = -1; // 화면 위쪽을 지난 마지막 소제목
    headings.forEach((heading, i) => {
      if (heading && heading.getBoundingClientRect().top <= 80) current = i;
    });
    links.forEach((link, i) => link.classList.toggle("on", i === current));
  };
  const schedule = () => {
    if (!waiting) {
      waiting = true;
      requestAnimationFrame(update);
    }
  };
  addEventListener("scroll", schedule, { passive: true });
  addEventListener("resize", schedule);
  update();

  document.querySelectorAll("nav.toc a, nav.toc-side a").forEach((link) => {
    link.addEventListener("click", (event) => {
      const heading = target(link);
      if (!heading) return;
      event.preventDefault();
      heading.scrollIntoView({ behavior: reduceMotion.matches ? "auto" : "smooth" });
      history.replaceState(null, "", link.hash);
    });
  });
}
