// 저장해 둔 테마를 화면이 그려지기 전에 적용하고, 머리말의 다크/라이트 버튼을 단다 (블로그 파일에 기대지 않는다)
try { document.documentElement.dataset.theme = localStorage.getItem("theme") || "light"; } catch (e) {}
addEventListener("DOMContentLoaded", () => {
  const button = document.getElementById("theme");
  const label = () => { button.textContent = document.documentElement.dataset.theme === "dark" ? "라이트" : "다크"; };
  label();
  button.addEventListener("click", () => {
    const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem("theme", next); } catch (e) {}
    label();
  });
});
