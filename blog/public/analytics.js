// 방문 통계(GA4)를 켠다. src/views/_analytics.php가 측정 ID가 있을 때만 불러온다.
// 운영자 본인의 방문은 세지 않는다. GA는 익명이라 쌓인 뒤에는 골라낼 수 없어서, 브라우저에 표시를 남기고 처음부터 보내지 않는다.
// - 글쓰기에 로그인하면 그 브라우저는 자동으로 제외 (로그아웃한 뒤에도)
// - 로그인하지 않는 기기는 주소 뒤에 ?notrack=1 을 붙여 한 번 접속 (되돌리기: ?notrack=0)
(() => {
  const { id, own } = document.currentScript.dataset;
  let excluded = own !== undefined;
  try {
    const choice = new URLSearchParams(location.search).get("notrack");
    if (excluded || choice === "1") localStorage.setItem("notrack", "1");
    else if (choice === "0") localStorage.removeItem("notrack");
    excluded = localStorage.getItem("notrack") === "1";
    if (choice === "1") alert("이 브라우저의 방문은 이제 통계에 잡히지 않습니다.");
    if (choice === "0" && !excluded) alert("이 브라우저의 방문을 다시 통계에 포함합니다.");
  } catch (e) {
    // 저장이 막힌 브라우저에서는 표시를 남길 수 없다. 로그인 중인 화면만 제외된다
  }
  if (excluded) return;

  // 여기부터는 구글이 안내하는 기본 코드와 같다
  window.dataLayer = window.dataLayer || [];
  window.gtag = function () { dataLayer.push(arguments); };
  gtag("js", new Date());
  gtag("config", id);
  const script = document.createElement("script");
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtag/js?id=${id}`;
  document.head.append(script);
})();
