// 두 디자인이 함께 쓰는 스크립트: 라이트 ↔ 다크 버튼, 설정 창, (레트로만) 메뉴 막대의 시계.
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
  themeButton.textContent = next;
  themeButton.setAttribute("aria-label", (themeButton.dataset.label || "%s 모드로 바꾸기").replace("%s", next));
  const radio = dialog.querySelector(`input[name="theme"][value="${theme}"]`);
  if (radio) radio.checked = true;
}

themeButton.addEventListener("click", () => applyTheme(root.dataset.theme === "dark" ? "light" : "dark"));

// 설정 창: 테마는 바로 적용, 디자인은 고르는 즉시 저장하고 새 디자인으로 다시 그린다
document.getElementById("open-settings").addEventListener("click", () => dialog.showModal());
dialog.querySelectorAll("[data-close]").forEach((button) => button.addEventListener("click", () => dialog.close()));
dialog.addEventListener("click", (event) => { if (event.target === dialog) dialog.close(); }); // 바깥을 누르면 닫기
dialog.addEventListener("change", (event) => {
  if (event.target.name === "theme") applyTheme(event.target.value);
  if (event.target.name === "design") event.target.form.requestSubmit();
});

function tick() {
  clock.textContent = new Date().toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit", hour12: false });
}

// 정적 사이트(Vercel)에서는 서버가 쿠키를 읽지 못하므로, 고른 테마가 있으면 그걸로 다시 맞춘다
const saved = document.cookie.match(/(?:^|; )theme=(light|dark)(?:;|$)/);
applyTheme(saved ? saved[1] : root.dataset.theme);
if (clock) {
  tick();
  setInterval(tick, 30 * 1000);
}

