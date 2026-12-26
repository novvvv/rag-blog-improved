// 글 속 코드 블록 색칠 (src/views/_code.php가 highlight.js와 함께 불러온다. 본문 형식은 src/markdown.php의 ```).
// 편집기에서 언어를 고른 코드(```java)만 그 언어로 색칠한다. 언어를 알아맞히게 하면 자바를 파이썬으로 칠하는 등 틀리는 일이 잦아서,
// 언어가 없는 코드는 색 없이 둔다. 색은 minimal.css의 --code-*
(() => {
  if (!window.hljs) return;
  document.querySelectorAll(".prose pre.code[data-lang] > code").forEach((code) => {
    const lang = code.parentElement.dataset.lang;
    if (!hljs.getLanguage(lang)) return;
    code.classList.add(`language-${lang}`);
    hljs.highlightElement(code); // 글자(textContent)만 읽고, 색칠한 HTML은 스스로 이스케이프한다
  });
})();
