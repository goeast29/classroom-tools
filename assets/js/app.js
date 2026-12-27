// 도구 목록과 화면 전환.
// 새 도구를 더할 때: 아래 목록에서 ready 를 true 로 바꾸고, index.html 에 data-view="아이디" 화면과
// assets/js/tools/아이디.js 를 추가한 뒤, 그 파일에서 App.register("아이디", 시작함수) 를 부릅니다.
// 시작함수는 처음 열 때 한 번 실행되고, 함수를 돌려주면 그 화면을 열 때마다 그 함수가 실행됩니다.
window.App = (() => {
  const TOOLS = [
    { id: "qr", ready: true, name: "QR코드", desc: "웹 주소를 QR코드 이미지로 만들어요.",
      icon: '<path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM18 18h2v2h-2zM19 14h1M14 19v1"/>' },
    { id: "short", ready: true, name: "단축 URL", desc: "긴 주소를 숏.한국 주소로 줄여요.",
      icon: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3A4 4 0 0 0 13 5.3l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3A4 4 0 0 0 11 18.7l1-1"/>' },
    { id: "convert", ready: false, name: "파일 변환", desc: "PDF, JPG, HEIC 같은 파일의 형식을 바꿔요.",
      icon: '<path d="M4 9h15M15 5l4 4-4 4M20 16H5M9 12l-4 4 4 4"/>' },
    { id: "compress", ready: false, name: "용량 줄이기", desc: "이미지와 PDF의 용량을 줄여요.",
      icon: '<path d="M12 3v6M9 6.5l3 3 3-3M12 21v-6M9 17.5l3-3 3 3M4 12h16"/>' },
    { id: "ocr", ready: false, name: "글자 추출", desc: "스크린샷 속 글자를 텍스트로 옮겨요.",
      icon: '<path d="M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4M8 9h8M12 9v7"/>' },
  ];

  const PAGES = [...TOOLS.filter((t) => t.ready), { id: "settings", name: "설정" }];

  const starters = {};
  const onShow = {};
  const views = () => document.querySelectorAll("[data-view]");

  function drawMenus() {
    document.querySelector("[data-nav]").innerHTML = TOOLS.filter((t) => t.ready)
      .map((t) => `<a href="#/${t.id}">${t.name}</a>`).join("");
    document.querySelector("[data-tools]").innerHTML = TOOLS.map((t) => `
      <li class="${t.ready ? "" : "is-soon"}">
        <svg viewBox="0 0 24 24" aria-hidden="true">${t.icon}</svg>
        <div><h2>${t.ready ? `<a href="#/${t.id}">${t.name}</a>` : t.name}</h2><p>${t.desc}</p></div>
        <span class="state">${t.ready ? "열기" : "준비 중"}</span>
      </li>`).join("");
  }

  function show(moveFocus) {
    const wanted = location.hash.replace(/^#\/?/, "");
    const page = PAGES.find((p) => p.id === wanted);
    const id = page ? page.id : "home";
    views().forEach((v) => { v.hidden = v.dataset.view !== id; });
    document.querySelectorAll(".bar nav a").forEach((a) => {
      if (a.getAttribute("href") === `#/${id}`) a.setAttribute("aria-current", "page");
      else a.removeAttribute("aria-current");
    });
    document.title = page ? `${page.name} | 교실 도구` : "교실 도구";
    if (page) {
      if (!(id in onShow)) onShow[id] = starters[id]();
      onShow[id]?.();
    }
    if (moveFocus) {
      window.scrollTo(0, 0);
      (document.querySelector(`[data-view="${id}"] [data-autofocus]`) || document.getElementById("main")).focus({ preventScroll: true });
    }
  }

  return {
    register(id, start) { starters[id] = start; },
    start() {
      drawMenus();
      show(false);
      addEventListener("hashchange", () => { if (location.hash !== "#main") show(true); });
    },
  };
})();
