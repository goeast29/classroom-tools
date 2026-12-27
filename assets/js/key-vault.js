// API 키를 Chrome 비밀번호 관리자에 저장하고 불러온다. (Credential Management API, Chrome·Edge 전용)
// 여러 키를 { short: "...", ... } 한 묶음으로 만들어 비밀번호 한 개로 저장한다.
// 쿠키와 사이트 데이터를 지워도 남고, Chrome 동기화를 켜면 다른 컴퓨터로도 옮겨진다.
window.KeyVault = (() => {
  const ID = "교실 도구";
  const isFile = location.protocol === "file:";
  const supported = !isFile && window.isSecureContext && "PasswordCredential" in window;
  let loading = null;

  async function read() {
    try {
      // 저장된 것이 없으면 아무 창도 뜨지 않고 null 이 온다.
      const found = await navigator.credentials.get({ password: true, mediation: "optional" });
      if (found?.type !== "password" || found.id !== ID) return null;
      const keys = JSON.parse(found.password);
      return keys && typeof keys === "object" ? keys : null;
    } catch { return null; }
  }

  return {
    supported,
    whyNot: supported ? "" : isFile
      ? "지금은 컴퓨터에 있는 파일을 바로 열어서 이 기능을 쓸 수 없어요. 인터넷 주소로 열면 쓸 수 있어요."
      : "이 브라우저에서는 쓸 수 없어요. 컴퓨터나 안드로이드의 Chrome 또는 Edge에서 열어 주세요.",

    // Chrome 의 저장 창을 띄운다. 사용자가 실제로 저장을 눌렀는지는 사이트가 알 수 없다.
    async save(keys) {
      if (!supported) return false;
      try {
        await navigator.credentials.store(new PasswordCredential({ id: ID, name: "교실 도구 API 키", password: JSON.stringify(keys) }));
        return true;
      } catch { return false; }
    },

    // 저장된 키 묶음 또는 null. 불러오는 중에 또 부르면 같은 결과를 함께 기다린다.
    // 저장된 것이 없으면 바로 끝나므로, 오래 걸리면 Chrome 이 선택 창을 띄운 것이다. 그때 onChooser 를 부른다.
    async load(onChooser) {
      if (!supported) return null;
      loading ??= read().finally(() => { loading = null; });
      const timer = setTimeout(() => onChooser?.(), 700);
      try { return await loading; } finally { clearTimeout(timer); }
    },

    // 다음에 저절로 불러오지 않게 한다. 저장된 비밀번호는 지우지 못한다.
    pause() { if (supported) navigator.credentials.preventSilentAccess().catch(() => {}); },
  };
})();
