// 여러 서비스의 API 키를 한곳에서 맡는다.
// 키는 이 브라우저의 localStorage 에 두고, 사용자가 원하면 Chrome 비밀번호 관리자(KeyVault)에도 한 묶음으로 저장한다.
window.Keys = (() => {
  const services = {};   // 이름 → check(키): 맞는지 확인하고 함께 적어 둘 정보를 돌려준다. 틀린 키면 kind 가 "key" 인 오류를 던진다.
  const place = (name) => `classroom-tools.${name}`;
  const paused = (name) => `classroom-tools.${name}.paused`;   // 사용자가 키를 지운 컴퓨터에서는 저절로 불러오지 않는다
  let tried = false;

  function load(name) {
    try { return JSON.parse(localStorage.getItem(place(name))) || null; } catch { return null; }
  }
  // 저장이 막힌 브라우저(일부 시크릿 창)에서는 false
  function store(name, account) {
    try {
      localStorage.setItem(place(name), JSON.stringify(account));
      localStorage.removeItem(paused(name));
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

  // Chrome 에서 키 묶음을 가져온다. 결과: { 이름: "ok" | "same"(이미 쓰는 키) | "none" | "bad"(서비스가 거절) }
  async function restore(onChooser) {
    const found = await KeyVault.load(onChooser) || {}, result = {};
    await Promise.all(Object.entries(services).map(async ([name, check]) => {
      const key = found[name];
      if (typeof key !== "string" || !key) { result[name] = "none"; return; }
      if (load(name)?.key === key) { result[name] = "same"; return; }
      let info = {};
      try { info = await check(key); } catch (e) { if (e.kind === "key") { result[name] = "bad"; return; } }
      store(name, { key, ...info });
      result[name] = "ok";
    }));
    return result;
  }

  return {
    create,
    restore,
    account: load,

    // 키가 하나도 없는 컴퓨터에서 화면을 열면 한 번만 저절로 불러온다.
    async autoRestore(onChooser) {
      const names = Object.keys(services);
      let off = false;
      try { off = names.some((n) => localStorage.getItem(paused(n))); } catch { /* 저장이 막힌 브라우저 */ }
      if (tried || off || names.some(load)) return {};
      tried = true;
      return restore(onChooser);
    },

    // 가진 키를 모두 Chrome 에 저장한다. 여기 없는 키가 Chrome 에 있으면 지워지지 않게 합친다.
    async saveToChrome(onChooser) {
      const mine = {};
      for (const name of Object.keys(services)) if (load(name)) mine[name] = load(name).key;
      const kept = Object.keys(mine).length < Object.keys(services).length ? await KeyVault.load(onChooser) : null;
      return KeyVault.save({ ...kept, ...mine });
    },
  };
})();
