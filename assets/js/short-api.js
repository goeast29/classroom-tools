// 숏.한국 API. 문서: https://숏.한국/api-docs
// 키는 숏.한국 말고는 어디에도 보내지 않는다.
window.ShortApi = (() => {
  const URL_BASE = "https://xn--0p4b.xn--3e0b707e/api/v1/shorten";   // 숏.한국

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
    return { username: typeof data.username === "string" ? data.username : "" };
  }

  const keys = Keys.create("short", check);
  return {
    ...keys,

    async shorten({ url, name, expire }) {
      const account = keys.account();
      const payload = { original_url: url };
      if (name) payload.custom_code = name;
      if (expire) payload.expire_duration = expire;
      const data = await request({
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
      }, account?.key);
      if (!/^https:\/\//.test(data.short_url || "")) throw fail("server");
      // 사이트에서 본인 코드를 바꿨을 수 있으니 받은 값으로 맞춘다.
      if (account && data.username && data.username !== account.username) keys.save({ ...account, username: data.username });
      return { shortUrl: data.short_url, expires: data.expiration_date };
    },
  };
})();
