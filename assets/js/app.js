// 도구 목록과 화면 전환.
// 새 도구를 더할 때: 아래 목록에 넣고, index.html 에 data-view="아이디" 화면, scenes.js 에 그림,
// assets/js/tools/아이디.js 를 추가한 뒤, 그 파일에서 App.register("아이디", 시작함수) 를 부릅니다.
// 시작함수는 처음 열 때 한 번 실행되고, 함수를 돌려주면 그 화면을 열 때마다 그 함수가 실행됩니다.
window.App = (() => {
  const TOOLS = [
    { id: "qr", name: "QR코드" },
    { id: "short", name: "주소 단축" },
    { id: "convert", name: "파일 변환" },
    { id: "compress", name: "용량 압축" },
    { id: "ocr", name: "글자 추출" },
    { id: "pdf", name: "PDF 합치기·나누기" },
    { id: "face", name: "얼굴 가리기" },
    { id: "spell", name: "맞춤법 검사" },
    { id: "count", name: "글자 수 세기" },
  ];
  const PAGES = [...TOOLS, { id: "settings", name: "설정" }];

  const starters = {};
  const onShow = {};
  let current = "home";                    // 지금 보이는 화면
  let homeTop = 0;                         // 첫 화면에서 보던 자리
  let pressed = null;                      // 방금 누른 썸네일
  let turn = 0, named = [];                // 화면 전환의 차례, 전환하려고 이름을 붙여 둔 요소
  const calm = matchMedia("(prefers-reduced-motion: reduce)");

  function drawMenus() {
    document.querySelector("[data-nav]").innerHTML = TOOLS.map((t) => `<a href="#/${t.id}">${t.name}</a>`).join("");
    document.querySelector("[data-tools]").innerHTML = TOOLS.map((t) => `
      <li><a class="thumb scene scene--${t.id}" href="#/${t.id}"><span class="thumb__name">${t.name}</span><span class="thumb__art">${Scenes.html(t.id)}</span></a></li>`).join("");
    document.querySelectorAll(".thumb").forEach((thumb) => {
      thumb.addEventListener("pointerenter", (e) => { if (e.pointerType !== "touch") play(thumb); });
      thumb.addEventListener("pointerdown", () => hurry(thumb));
      thumb.addEventListener("click", (e) => { if (!e.ctrlKey && !e.metaKey && !e.shiftKey) pressed = thumb; });
      thumb.addEventListener("focus", () => { if (thumb.matches(":focus-visible")) play(thumb); });
    });
    document.querySelectorAll("[data-scene]").forEach((box) => {
      box.classList.add("scene", `scene--${box.dataset.scene}`);
      box.innerHTML = Scenes.small(box.dataset.scene);
    });
    document.querySelectorAll("[data-ghost]").forEach((p) => { p.innerHTML = `${Scenes.ghost(p.dataset.ghost)}<span>${p.textContent}</span>`; });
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

  // 누르면 움직이던 그림을 얼른 마저 끝내, 다 그려진 그림이 제목 옆으로 가게 한다.
  const moving = (thumb) => thumb.querySelector("svg").getAnimations({ subtree: true });
  const hurry = (thumb) => moving(thumb).forEach((a) => a.updatePlaybackRate(8));

  function show(id, moveFocus) {
    const page = PAGES.find((p) => p.id === id);
    // 뒤로: 도구에서는 첫 화면으로, 설정에서는 설정을 열기 전에 보던 화면으로
    if (id === "settings" && current !== id) document.querySelector('[data-view="settings"] .back').href = current === "home" ? "#/" : `#/${current}`;
    if (current === "home" && id !== "home") homeTop = window.scrollY;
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
      window.scrollTo(0, page ? 0 : homeTop);   // 뒤로 오면 보던 자리로
      const target = [...document.querySelectorAll(`[data-view="${id}"] [data-autofocus]`)].find((el) => !el.closest("[hidden]"));
      (target || document.getElementById("main")).focus({ preventScroll: true });
    }
  }

  function clearNames() { named.forEach((el) => { el.style.viewTransitionName = ""; }); named = []; }
  function name(parts) { clearNames(); for (const [key, el] of Object.entries(parts)) { el.style.viewTransitionName = key; named.push(el); } }

  function go() {
    const wanted = location.hash.replace(/^#\/?/, "");
    const id = PAGES.some((p) => p.id === wanted) ? wanted : "home", from = pressed, mine = ++turn;
    pressed = null;
    clearNames();
    // 썸네일을 눌러 들어가면 그림이 제목 옆으로, 첫 화면으로 돌아오면 그림이 썸네일로 이어진다. 나머지는 바로 바뀐다.
    const into = current === "home" && from?.hash === `#/${id}`, back = id === "home" && TOOLS.some((t) => t.id === current);
    if ((!into && !back) || !document.startViewTransition || calm.matches) { show(id, true); return; }
    // 색 바탕과 그림이 따로 움직여 제자리를 찾아간다. 한 장으로 줄이면 그림과 글자가 찌그러진다.
    const tool = into ? id : current, thumb = document.querySelector(`.thumb[href="#/${tool}"]`);
    const view = document.querySelector(`[data-view="${tool}"]`), pic = view.querySelector(".head__pic"), root = document.documentElement;
    const small = { panel: pic, art: pic.querySelector("svg"), words: pic.nextElementSibling, sheet: view.querySelector(".work") };
    const large = { panel: thumb, art: thumb.querySelector("svg"), label: thumb.querySelector(".thumb__name") };
    const round = (el) => getComputedStyle(el).borderRadius;
    let before = "", after = "";
    moving(thumb).forEach((a) => a.finish());
    root.classList.toggle("is-back", back);
    root.style.setProperty("--moving", getComputedStyle(pic).backgroundColor);
    before = round(into ? thumb : pic);
    name(into ? large : small);
    const change = document.startViewTransition(() => {
      if (mine !== turn) return;   // 그사이 다른 화면을 열었으면 그 화면을 덮지 않는다
      clearNames();
      show(id, true);
      if (back) thumb.scrollIntoView({ block: "nearest" });   // 메뉴로 들어갔던 도구는 썸네일이 화면 밖에 있을 수 있다
      after = round(into ? pic : thumb);
      name(into ? small : large);
    });
    change.finished.catch(() => {}).finally(() => { if (mine === turn) clearNames(); });
    change.ready.then(() => {
      // 모서리도 함께 바뀐다. 시간은 style.css 의 --go 와 같다.
      const set = getComputedStyle(root);
      root.animate({ borderRadius: [before, after] }, { duration: parseFloat(set.getPropertyValue("--go")), easing: set.getPropertyValue("--glide"),
        fill: "both", pseudoElement: "::view-transition-group(panel)" });
    }).catch(() => {});   // 전환 도중 다른 화면을 열면 건너뛴다
  }

  return {
    register(id, start) { starters[id] = start; },
    start() {
      drawMenus();
      const wanted = location.hash.replace(/^#\/?/, "");
      show(PAGES.some((p) => p.id === wanted) ? wanted : "home", false);
      // 파일을 받지 않는 화면에 놓아도 브라우저가 그 파일을 열어 교실 도구를 닫지 않게 한다.
      for (const kind of ["dragover", "drop"]) addEventListener(kind, (e) => {
        if (!e.dataTransfer?.types.includes("Files")) return;
        e.preventDefault();
        if (!document.querySelector("[data-view]:not([hidden]) .drop")) e.dataTransfer.dropEffect = "none";
      });
      addEventListener("hashchange", () => { if (location.hash !== "#main") go(); });
    },

    // 손으로 쓰거나 고친 글이 있으면 창을 닫거나 새로고침하기 전에 브라우저가 한 번 묻는다. 글은 저장하지 않는다.
    // 붙여넣기만 한 글은 다른 곳에 있으니 묻지 않고, 모두 복사해 간 뒤에도 묻지 않는다. more: 따로 물어야 할 때 true
    askBeforeLeaving(text, more = () => false) {
      let typed = false;
      text.addEventListener("input", (e) => { typed = Boolean(text.value.trim()) && (typed || !/Paste|Drop/.test(e.inputType)); });
      for (const kind of ["copy", "cut"]) text.addEventListener(kind, () => { if (text.selectionEnd - text.selectionStart >= text.value.trim().length) typed = false; });
      addEventListener("beforeunload", (e) => { if (typed || more()) e.preventDefault(); });
      return { saved() { typed = false; } };
    },

    // 설정의 상태 그림: 켜져 있으면 주황 체크, 아니면 그 줄의 그림
    lit(el, on, icon) {
      el.classList.toggle("is-off", !on);
      el.querySelector("use").setAttribute("href", on ? "#i-check" : `#${icon}`);
    },

    // 안내(info), 오류(bad), 완료(good)를 그림과 함께 보여준다. 첫 문장은 굵게, 나머지는 그 아래에. kind 가 없으면 작은 글로만.
    // action: { text, href } 또는 { text, onClick }
    tell(el, message, kind = "", action = null) {
      el.classList.toggle("tell", Boolean(kind && message));
      for (const k of ["info", "bad", "good"]) el.classList.toggle(`is-${k}`, Boolean(message) && k === kind);
      if (!kind || !message) { el.textContent = message; return; }
      const cut = message.search(/[.?!] /), words = document.createElement("span"), title = document.createElement("strong");
      title.textContent = (cut < 0 ? message : message.slice(0, cut + 1)).replace(/\.$/, "");
      words.append(title);
      if (cut >= 0) { const more = document.createElement("span"); more.textContent = message.slice(cut + 2); words.append(" ", more); }
      el.innerHTML = `<svg class="ico" aria-hidden="true"><use href="#i-${{ info: "info", bad: "alert", good: "check" }[kind]}"/></svg>`;
      el.append(words);
      if (!action) return;
      const b = document.createElement(action.href ? "a" : "button");
      b.className = "btn btn--small";
      b.textContent = action.text;
      if (action.href) b.href = action.href; else { b.type = "button"; b.addEventListener("click", action.onClick); }
      el.append(b);
    },

    // 여러 개 중 하나를 고르는 칸(.choice)을 select 처럼 다룬다.
    choice(id) {
      const box = document.getElementById(id);
      return {
        get value() { return box.querySelector(":checked").value; },
        set value(v) { box.querySelector(`[value="${v}"]`).checked = true; Motion.remember(box.querySelector(".choice__row")); },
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
