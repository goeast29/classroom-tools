// API 키를 Chrome 비밀번호 관리자에 저장하고 불러온다. (Credential Management API, Chrome·Edge 전용)
// 키마다 비밀번호를 따로 만든다. 사용자 이름이 키 이름이고 비밀번호가 키다. Chrome 은 한 번에 하나만 건네준다.
// 쿠키와 사이트 데이터를 지워도 남고, Chrome 동기화를 켜면 다른 컴퓨터로도 옮겨진다.
window.KeyVault = (() => {
  const IDS = { short: "숏.한국 API 키", gemini: "구글 AI API 키" };
  const OLD = "교실 도구";   // 예전에는 { short: "...", gemini: "..." } 를 이 이름 하나로 저장했다. 불러오기만 한다.
  const isFile = location.protocol === "file:";
  const supported = !isFile && window.isSecureContext && "PasswordCredential" in window;
  let loading = null;

  async function read(mediation) {
    try {
      const found = await navigator.credentials.get({ password: true, mediation });
      if (found?.type !== "password") return null;
      const name = Object.keys(IDS).find((n) => IDS[n] === found.id);
      if (name) return { keys: { [name]: found.password }, old: false };
      const keys = found.id === OLD ? JSON.parse(found.password) : null;
      return keys && typeof keys === "object" ? { keys, old: true } : null;
    } catch { return null; }
  }

  return {
    supported,
    idOf: (name) => IDS[name],
    whyNot: supported ? "" : isFile
      ? "인터넷 주소로 열었을 때만 쓸 수 있어요."
      : "Chrome이나 Edge에서만 쓸 수 있어요.",

    // 처음 저장할 때는 Chrome 이 저장 창을 띄우고, 이미 저장돼 있으면 창 없이 바로 바꾼다.
    // 어느 쪽인지, 사용자가 저장을 눌렀는지는 사이트에 알려 주지 않는다.
    async save(name, key) {
      if (!supported) return false;
      try {
        await navigator.credentials.store(new PasswordCredential({ id: IDS[name], name: "교실 도구", password: key }));
        return true;
      } catch { return false; }
    },

    // 창을 띄우지 않고 볼 수 있을 때만 load 와 같은 것을 돌려준다. null 이어도 저장돼 있을 수 있다.
    peek: async () => (supported ? read("silent") : null),

    // 사용자가 고른 { keys: { 이름: 키 }, old: 예전 묶음인지 } 또는 null. 불러오는 중에 또 부르면 같은 결과를 함께 기다린다.
    // 저장된 것이 없으면 바로 끝나므로, 오래 걸리면 Chrome 이 선택 창을 띄운 것이다. 그때 onChooser 를 부른다.
    async load(onChooser) {
      if (!supported) return null;
      loading ??= read("optional").finally(() => { loading = null; });
      const timer = setTimeout(() => onChooser?.(), 700);
      try { return await loading; } finally { clearTimeout(timer); }
    },

    // 다음에 저절로 불러오지 않게 한다. 저장된 비밀번호는 지우지 못한다.
    pause() { if (supported) navigator.credentials.preventSilentAccess().catch(() => {}); },
  };
})();
