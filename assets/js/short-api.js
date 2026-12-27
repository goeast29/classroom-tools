// 숏.한국 API와 키 보관. 문서: https://숏.한국/api-docs
// 키는 이 브라우저의 localStorage 에 두고, 사용자가 원하면 Chrome 비밀번호 관리자(KeyVault)에도 저장한다.
// 숏.한국 말고는 어디에도 보내지 않는다.
window.ShortApi = (() => {
  const URL_BASE = "https://xn--0p4b.xn--3e0b707e/api/v1/shorten";   // 숏.한국
  const STORE = "classroom-tools.short";
  const PAUSED = "classroom-tools.short.paused";   // 사용자가 키를 지운 컴퓨터에서는 저절로 불러오지 않는다
  let tried = false;

  function load() {
    try { return JSON.parse(localStorage.getItem(STORE)) || null; } catch { return null; }
  }
  // 저장이 막힌 브라우저(일부 시크릿 창)에서는 false
  function store(account) {
    try {
      if (account) {
        localStorage.setItem(STORE, JSON.stringify(account));
        localStorage.removeItem(PAUSED);
      }
      else localStorage.removeItem(STORE);
      return true;
    } catch { return false; }
  }

  // 실패하면 kind 가 붙은 오류를 던진다: key(키가 틀림) | limit(한도 초과) | timeout | network | server
  function fail(kind, message = "") { return Object.assign(new Error(message), { kind }); }

  async function request(options, key) {
    const headers = { ...options.headers };
    if (key) headers.Authorization = `Bearer ${key}`;
    let response, body;
    try {
      response = await fetch(URL_BASE, { ...options, headers, signal: AbortSignal.timeout(15000) });
      body = await response.json().catch(() => null);
    } catch (e) {
      throw fail(e.name === "TimeoutError" ? "timeout" : "network");
    }
    if (response.status === 401) throw fail("key");
    if (response.status === 429) throw fail("limit");
    if (!response.ok || body?.status !== "success") throw fail("server", typeof body?.message === "string" ? body.message : "");
    return body.data || {};
  }

  // 키가 맞는지 확인하고 본인 코드를 돌려준다. 주소는 만들지 않는다.
  async function check(key) {
    const data = await request({ method: "GET" }, key);
    return typeof data.username === "string" ? data.username : "";
  }

  // Chrome 비밀번호 관리자에서 키를 가져온다. 결과: "ok" | "same"(이미 쓰는 키) | "none" | "bad"(숏.한국이 거절)
  async function restore(onChooser) {
    const key = (await KeyVault.load(onChooser))?.short;
    if (typeof key !== "string" || !key) return "none";
    if (load()?.key === key) return "same";
    let username = "";
    try { username = await check(key); } catch (e) { if (e.kind === "key") return "bad"; }
    store({ key, username });
    return "ok";
  }

  return {
    account: load,            // { key, username } 또는 null
    save: store,
    check,
    restore,

    // 키가 없을 때 화면을 열면 한 번만 저절로 불러온다.
    async autoRestore(onChooser) {
      let paused = false;
      try { paused = Boolean(localStorage.getItem(PAUSED)); } catch { /* 저장이 막힌 브라우저 */ }
      if (tried || paused || load()) return "none";
      tried = true;
      return restore(onChooser);
    },

    forget() {
      store(null);
      try { localStorage.setItem(PAUSED, "1"); } catch { /* 저장이 막힌 브라우저 */ }
      KeyVault.pause();
    },

    async shorten({ url, name, expire }) {
      const account = load();
      const payload = { original_url: url };
      if (name) payload.custom_code = name;
      if (expire) payload.expire_duration = expire;
      const data = await request({
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
      }, account?.key);
      if (!/^https:\/\//.test(data.short_url || "")) throw fail("server");
      // 사이트에서 본인 코드를 바꿨을 수 있으니 받은 값으로 맞춘다.
      if (account && data.username && data.username !== account.username) store({ ...account, username: data.username });
      return { shortUrl: data.short_url, expires: data.expiration_date };
    },
  };
})();
