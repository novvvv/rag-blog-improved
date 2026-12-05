// 본문 수식 그리기. src/markdown.php가 $…$ / $$…$$ 를 <span class="math">원문</span> 으로 내보내면 KaTeX로 바꿔 그린다.
// KaTeX(views/_math.php가 CDN에서 불러옴)를 못 불러오면 원문($ 포함)이 그대로 보인다.
(() => {
  if (!window.katex) return;

  const style = document.createElement("style");
  style.textContent = `
    .prose .katex { font-size: 1.08em; }
    .prose .katex-display { margin: 1.1em 0; padding: 2px 0; overflow-x: auto; overflow-y: hidden; text-indent: 0; }
  `;
  document.head.append(style);

  document.querySelectorAll(".prose .math").forEach((element) => {
    const source = element.textContent;
    const display = element.classList.contains("math-display");
    const tex = display ? source.slice(2, -2) : source.slice(1, -1);
    // trust: false (기본값) 라서 \href, \htmlClass 같은 HTML을 만드는 명령은 그려지지 않는다
    katex.render(tex, element, { displayMode: display, throwOnError: false, strict: false });
    element.setAttribute("aria-label", tex);
  });
})();
