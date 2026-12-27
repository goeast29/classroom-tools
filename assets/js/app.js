// 도구 목록과 화면 전환.
// 새 도구를 더할 때: 아래 목록에 넣고, index.html 에 data-view="아이디" 화면, scenes.js 에 그림,
// assets/js/tools/아이디.js 를 추가한 뒤, 그 파일에서 App.register("아이디", 시작함수) 를 부릅니다.
// 시작함수는 처음 열 때 한 번 실행되고, 함수를 돌려주면 그 화면을 열 때마다 그 함수가 실행됩니다.
window.App = (() => {
  const TOOLS = [
    { id: "qr", name: "QR코드" },
    { id: "short", name: "단축 URL" },
    { id: "convert", name: "파일 변환" },
    { id: "compress", name: "용량 줄이기" },
    { id: "ocr", name: "글자 추출" },
  ];
  const PAGES = [...TOOLS, { id: "settings", name: "설정" }];

  const starters = {};
  const onShow = {};
  let current = "home", target = "home";   // 지금 보이는 화면, 마지막으로 열기로 한 화면
  const calm = matchMedia("(prefers-reduced-motion: reduce)");

  function drawMenus() {
    document.querySelector("[data-nav]").innerHTML = TOOLS.map((t) => `<a href="#/${t.id}">${t.name}</a>`).join("");
    document.querySelector("[data-tools]").innerHTML = TOOLS.map((t) => `
      <li><a class="thumb scene scene--${t.id}" href="#/${t.id}"><span class="thumb__name">${t.name}</span>${Scenes.html(t.id)}</a></li>`).join("");
    document.querySelectorAll(".thumb").forEach((thumb) => {
      thumb.addEventListener("pointerenter", (e) => { if (e.pointerType !== "touch") play(thumb); });
      thumb.addEventListener("focus", () => { if (thumb.matches(":focus-visible")) play(thumb); });
    });
    document.querySelectorAll("[data-scene]").forEach((box) => {
      box.classList.add("scene", `scene--${box.dataset.scene}`);
      box.innerHTML = Scenes.html(box.dataset.scene);
    });
    document.querySelectorAll(".head").forEach((head) => {
      head.insertAdjacentHTML("beforebegin", `<a class="btn btn--quiet back" href="#/"><svg class="ico" aria-hidden="true"><use href="#i-back"/></svg>뒤로</a>`);
    });
  }

  // 썸네일을 가리키면 그림을 한 번 끝까지 움직인다. 시간(--play)은 style.css 에서 정한다.
  async function play(thumb) {
    if (calm.matches || thumb.classList.contains("is-playing")) return;
    thumb.classList.add("is-playing");
    await Promise.allSettled(thumb.querySelector("svg").getAnimations({ subtree: true }).map((a) => a.finished));
    thumb.classList.remove("is-playing");
  }

  // 화면이 바뀔 때 이어져 보일 그림: 첫 화면에서는 썸네일, 도구 화면에서는 제목 옆 그림
  const picture = (view, tool) => (view === "home" ? document.querySelector(`.thumb[href="#/${tool}"]`) : document.querySelector(`[data-scene="${view}"]`));

  function show(id, moveFocus) {
    const page = PAGES.find((p) => p.id === id);
    // 뒤로: 도구에서는 첫 화면으로, 설정에서는 설정을 열기 전에 보던 화면으로
    if (id === "settings" && current !== id) document.querySelector('[data-view="settings"] .back').href = current === "home" ? "#/" : `#/${current}`;
    current = id;
    document.querySelectorAll("[data-view]").forEach((v) => { v.hidden = v.dataset.view !== id; });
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

  function go() {
    const wanted = location.hash.replace(/^#\/?/, ""), before = current;
    const id = PAGES.some((p) => p.id === wanted) ? wanted : "home";
    target = id;
    // 첫 화면과 도구 사이를 오갈 때만 그림이 이어진다.
    const from = picture(before, id), linked = (before === "home") !== (id === "home") && from;
    if (!linked || !document.startViewTransition || calm.matches) { show(id, true); return; }
    from.style.viewTransitionName = "scene";
    let to;
    const change = document.startViewTransition(() => {
      from.style.viewTransitionName = "";
      if (target !== id) return;   // 그사이 다른 화면을 열었으면 그 화면을 덮지 않는다
      show(id, true);
      to = picture(id, before);
      if (to) to.style.viewTransitionName = "scene";
    });
    change.finished.catch(() => {}).finally(() => { if (to) to.style.viewTransitionName = ""; });
    change.ready.catch(() => {});   // 전환 도중 다른 화면을 열면 건너뛴다
  }

  return {
    register(id, start) { starters[id] = start; },
    start() {
      drawMenus();
      const wanted = location.hash.replace(/^#\/?/, "");
      show(PAGES.some((p) => p.id === wanted) ? wanted : "home", false);
      addEventListener("hashchange", () => { if (location.hash !== "#main") go(); });
    },

    // 여러 개 중 하나를 고르는 칸(.choice)을 select 처럼 다룬다.
    choice(id) {
      const box = document.getElementById(id);
      return {
        get value() { return box.querySelector(":checked").value; },
        set value(v) { box.querySelector(`[value="${v}"]`).checked = true; },
        addEventListener: (...a) => box.addEventListener(...a),
      };
    },
    choiceHtml: (id, label, options, chosen) => `
      <fieldset class="field choice" id="${id}">
        <legend>${label}</legend>
        <div class="choice__row">${options.map(([value, text]) =>
          `<label><input type="radio" name="${id}" value="${value}"${value === chosen ? " checked" : ""}><span>${text}</span></label>`).join("")}</div>
      </fieldset>`,
  };
})();
