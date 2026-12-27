// 여러 서비스의 API 키를 한곳에서 맡는다.
// 키는 이 브라우저의 localStorage 에 두고, 사용자가 원하면 Chrome 비밀번호 관리자(KeyVault)에도 키마다 따로 저장한다.
window.Keys = (() => {
  const services = {};   // 이름 → check(키): 맞는지 확인하고 함께 적어 둘 정보를 돌려준다. 틀린 키면 kind 가 "key" 인 오류를 던진다.
  const place = (name) => `classroom-tools.${name}`;
  const paused = (name) => `classroom-tools.${name}.paused`;   // 사용자가 키를 지운 컴퓨터에서는 저절로 불러오지 않는다
  const asked = (name) => `classroom-tools.${name}.asked`;     // 저절로 불러오려다 못 불러온 때. 하루 동안 다시 묻지 않는다
  const DAY = 86400000, tried = new Set();

  function load(name) {
    try { return JSON.parse(localStorage.getItem(place(name))) || null; } catch { return null; }
  }
  // 저장이 막힌 브라우저(일부 시크릿 창)에서는 false
  function store(name, account) {
    try {
      localStorage.setItem(place(name), JSON.stringify(account));
      localStorage.removeItem(paused(name));
      localStorage.removeItem(asked(name));
      return true;
    } catch { return false; }
  }

  function create(name, check) {
    services[name] = check;
    return {
      check,
      account: () => load(name),                  // { key, … } 또는 null
      save: (account) => store(name, account),
      forget() {
        try {
          localStorage.removeItem(place(name));
          localStorage.setItem(paused(name), "1");
        } catch { /* 저장이 막힌 브라우저 */ }
        KeyVault.pause();
      },
    };
  }

  // Chrome 에서 사용자가 고른 키를 가져온다. want 는 바라던 키 이름이다.
  // 결과: { 이름: "ok" | "same"(이미 쓰는 키) | "none" | "bad"(서비스가 거절) | "kept"(바라던 키가 아니어서 쓰던 키를 둠) }
  async function restore(want, onChooser) {
    const found = (await KeyVault.load(onChooser))?.keys || {}, result = {};
    await Promise.all(Object.entries(services).map(async ([name, check]) => {
      const key = found[name];
      if (typeof key !== "string" || !key) { result[name] = "none"; return; }
      if (load(name)?.key === key) { result[name] = "same"; return; }
      if (load(name) && name !== want) { result[name] = "kept"; return; }
      let info = {};
      try { info = await check(key); } catch (e) { if (e.kind === "key") { result[name] = "bad"; return; } }
      store(name, { key, ...info });
      result[name] = "ok";
    }));
    return result;
  }

  // 바라는 키가 없는 컴퓨터에서 화면을 열면 한 번만 저절로 불러온다. want 가 없으면(설정) 키가 하나도 없을 때만.
  async function autoRestore(want, onChooser) {
    const names = want ? [want] : Object.keys(services), mark = want || "any";
    let off = false;
    try { off = names.some((n) => localStorage.getItem(paused(n)) || Date.now() - localStorage.getItem(asked(n)) < DAY); } catch { /* 저장이 막힌 브라우저 */ }
    if (tried.has(mark) || off || names.some(load)) return {};
    tried.add(mark);
    let chosen = false;
    const result = await restore(want, () => { chosen = true; onChooser?.(); });
    // 창을 닫았거나 다른 키를 골랐다. 화면을 열 때마다 창이 뜨지 않게 한다.
    if (want && !load(want) && (chosen || Object.values(result).some((r) => r !== "none"))) {
      try { localStorage.setItem(asked(want), Date.now()); } catch { /* 저장이 막힌 브라우저 */ }
    }
    return result;
  }

  return {
    create,
    restore,
    autoRestore,
    account: load,

    // 도구 화면을 열 때 부른다. 그 도구의 키를 저절로 불러오고 note 에 알린다. noKey 는 키가 없다는 안내.
    async fill(name, note, render, noKey) {
      const label = KeyVault.idOf(name);
      const found = await autoRestore(name, () => {
        if (noKey) noKey.hidden = true;
        App.tell(note, `Chrome에 저장된 API 키가 있어요. Chrome이 띄운 창에서 ‘${label}’를 골라 주세요.`, "info");
      });
      render();
      App.tell(note, found[name] === "ok" ? "Chrome에 저장된 API 키를 불러왔어요." : "", "good");
    },

    // 키 하나를 Chrome 에 저장한다. 결과: "saved" | "asked"(저장됐는지 알 수 없음) | "failed"
    async saveToChrome(name) {
      const key = load(name)?.key;
      if (!key || !await KeyVault.save(name, key)) return "failed";
      await new Promise((resolve) => setTimeout(resolve, 600));   // Chrome 이 저장할 틈
      const found = await KeyVault.peek();
      return found && !found.old && found.keys[name] === key ? "saved" : "asked";
    },

    // Chrome 에 저장된 키가 지금 쓰는 키와 같은지만 본다.
    // 결과: "same" | "other" | "wrong"(다른 서비스의 키를 고름) | "old"(예전 묶음을 고름) | "none"
    async compare(name, onChooser) {
      const found = await KeyVault.load(onChooser);
      if (!found) return "none";
      if (found.old) return "old";
      if (!(name in found.keys)) return "wrong";
      return found.keys[name] === load(name)?.key ? "same" : "other";
    },
  };
})();
