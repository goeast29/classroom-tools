// 앱으로 설치하기, 인터넷 없이 쓸 준비
window.Install = (() => {
  const $ = (name) => document.querySelector(`[data-${name}]`);
  const canSave = "serviceWorker" in navigator && window.isSecureContext && location.protocol !== "file:";
  const isApp = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
  const isApple = /iPhone|iPad/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  let ask = null;       // 브라우저가 건네준 설치 창
  let saving = false;

  if (canSave) navigator.serviceWorker.register("sw.js").catch((e) => console.warn("저장 기능을 켜지 못했어요", e));

  function draw() {
    document.querySelectorAll("[data-install]").forEach((b) => { b.hidden = !ask; });
    App.lit($("install-on"), isApp(), "i-get");
    $("install-note").textContent = isApp() ? "앱으로 쓰고 있어요."
      : ask ? "바탕 화면이나 작업 표시줄에서 바로 열 수 있어요." : isApple ? "Safari의 공유 버튼을 누르고 ‘홈 화면에 추가’를 골라 주세요."
        : "Chrome이나 Edge로 열면 메뉴에서 설치할 수 있어요.";
  }
  addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); ask = e; draw(); });
  addEventListener("appinstalled", () => { ask = null; draw(); });
  document.querySelectorAll("[data-install]").forEach((b) => b.addEventListener("click", async () => {
    const prompt = ask;
    ask = null;   // 설치 창은 한 번만 띄울 수 있다
    await prompt?.prompt();
    draw();
  }));

  const save = $("offline"), note = $("offline-note");
  function say(message, isError = false) {
    note.textContent = message;
    note.classList.toggle("is-error", isError);
  }

  async function missing() {
    const files = (await (await fetch("assets/vendor/files.json")).json()).map((f) => new URL(`assets/vendor/${f}`, document.baseURI).href);
    const have = new Set();
    for (const name of await caches.keys()) for (const r of await (await caches.open(name)).keys()) have.add(r.url);
    return files.filter((f) => !have.has(f));
  }

  async function check() {
    if (saving) return;
    save.hidden = true;
    if (!canSave) { say("인터넷 주소로 열었을 때만 쓸 수 있어요."); return; }
    try {
      const left = await missing();
      App.lit($("offline-on"), !left.length, "i-plug");
      save.hidden = !left.length;
      say(left.length ? "" : "준비됐어요. 인터넷이 없어도 쓸 수 있어요.");
    } catch { say(""); }
  }

  save.addEventListener("click", async () => {
    saving = save.disabled = true;
    // 30초 동안 아무것도 받지 못하면 멈추고 알린다. 받은 파일은 남아서 다시 누르면 이어진다.
    const stop = new AbortController();
    let timer;
    const alive = () => { clearTimeout(timer); timer = setTimeout(() => stop.abort(), 30000); };
    try {
      say("준비하는 중…");
      navigator.storage?.persist?.().catch(() => {});   // 브라우저가 저절로 지우지 않게 부탁한다
      await navigator.serviceWorker.ready;
      const files = await missing(), total = files.length;
      let done = 0;
      alive();
      // 받기만 하면 sw.js 가 저장한다. 한 번에 여섯 개씩 받는다.
      await Promise.all(Array.from({ length: 6 }, async () => {
        for (let file; (file = files.shift());) {
          const response = await fetch(file, { signal: stop.signal });
          if (!response.ok) throw new Error(`${file} ${response.status}`);
          const reader = response.body.getReader();
          while (!(await reader.read()).done) alive();
          say(`내려받는 중… ${Math.round(++done / total * 100)}%`);
        }
      }));
      await new Promise((resolve) => setTimeout(resolve, 500));   // 마지막 파일이 저장될 틈
      if ((await missing()).length) throw new Error("저장되지 않은 파일이 있음");
      saving = false;
      await check();
    } catch (e) {
      stop.abort();   // 하나가 실패하면 나머지도 멈춘다
      console.error(e);
      say("다 받지 못했어요. 인터넷 연결과 저장 공간을 확인하고 다시 눌러 주세요.", true);
    }
    clearTimeout(timer);
    saving = save.disabled = false;
  });

  draw();
  return { refresh() { draw(); check(); } };
})();
