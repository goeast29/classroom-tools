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
    const raw = await (await fetch("assets/vendor/files.json")).json();
    const list = raw.map((item) => {
      const [file, size] = Array.isArray(item) ? item : [item, 1];
      return { url: new URL(`assets/vendor/${file}`, document.baseURI).href, size: Number(size) || 1 };
    });
    const have = new Set();
    for (const name of await caches.keys()) if (name.startsWith("classroom-tools-")) {
      for (const r of await (await caches.open(name)).keys()) have.add(r.url);
    }
    return list.filter((f) => !have.has(f.url));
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
      // 강력 새로고침 등으로 sw.js 가 이 탭을 맡고 있지 않으면 vendor 저장소에 직접 넣는다.
      let direct = null;
      if (!navigator.serviceWorker.controller) {
        const vendor = (await caches.keys()).find((n) => /^classroom-tools-vendor-\d+$/.test(n));
        if (!vendor) { say("페이지를 새로고침한 뒤 다시 눌러 주세요.", true); clearTimeout(timer); saving = save.disabled = false; return; }
        direct = await caches.open(vendor);
      }
      const files = await missing(), total = files.reduce((n, f) => n + f.size, 0);
      let loaded = 0, shown = -1;
      const showProgress = () => {
        const pct = total ? Math.min(99, Math.floor(loaded / total * 100)) : 100;
        if (pct !== shown) { shown = pct; say(`내려받는 중… ${pct}%`); }
      };
      alive();
      if (files.length) showProgress();
      // controller 가 있으면 받기만 해도 sw.js 가 저장한다. 한 번에 여섯 개씩 받는다.
      await Promise.all(Array.from({ length: 6 }, async () => {
        for (let item; (item = files.shift());) {
          const response = await fetch(item.url, { signal: stop.signal });
          if (!response.ok) throw new Error(`${item.url} ${response.status}`);
          const reader = response.body.getReader(), chunks = direct ? [] : null;
          let got = 0;
          for (let part; !(part = await reader.read()).done;) {
            alive();
            if (chunks) chunks.push(part.value);
            const add = Math.min(part.value.byteLength, Math.max(0, item.size - got));
            got += add;
            loaded += add;
            showProgress();
          }
          if (got < item.size) { loaded += item.size - got; showProgress(); }
          if (direct) await direct.put(item.url, new Response(new Blob(chunks), { status: response.status, statusText: response.statusText, headers: response.headers }));
        }
      }));
      // sw.js 가 큰 파일을 저장소에 다 쓸 때까지 최대 5초 기다린다.
      const deadline = Date.now() + 5000;
      let left = await missing();
      while (!direct && left.length && Date.now() < deadline) {
        await new Promise((resolve) => setTimeout(resolve, 250));
        left = await missing();
      }
      if (left.length) throw new Error("저장되지 않은 파일이 있음");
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
