// 설정: 숏.한국 키 저장, Chrome 비밀번호 관리자 연결
App.register("settings", () => {
  const form = document.querySelector("[data-key-form]"), input = document.getElementById("key-input");
  const saveButton = form.querySelector("[type=submit]"), show = document.querySelector("[data-key-show]");
  const note = document.getElementById("key-note"), saved = document.querySelector("[data-key-saved]");

  const chromeSave = document.querySelector("[data-chrome-save]"), chromeLoad = document.querySelector("[data-chrome-load]");
  const chromeNote = document.querySelector("[data-chrome-note]"), also = document.getElementById("key-also");
  const ASK = "Chrome이 저장할지 물으면 ‘저장’을 눌러 주세요. 이미 저장돼 있으면 묻지 않을 수 있어요.";

  const sayChoose = () => sayChrome("Chrome이 띄운 창에서 ‘교실 도구’를 골라 주세요.");
  function sayChrome(message, isError = false) {
    chromeNote.textContent = message;
    chromeNote.classList.toggle("is-error", isError);
  }

  function say(message, isError = false) {
    note.textContent = message;
    note.classList.toggle("is-error", isError);
    input.setAttribute("aria-invalid", String(isError));
  }

  function render() {
    const account = ShortApi.account();
    saved.hidden = !account;
    if (account) {
      saved.querySelector("[data-key-tail]").textContent = `끝자리 ${account.key.slice(-4)}`;
      saved.querySelector("[data-key-code]").textContent = account.username ? `숏.한국/${account.username}/` : "아직 확인하지 못했어요";
    }
    chromeSave.disabled = !KeyVault.supported || !account;
    form.querySelector("label").textContent = account ? "다른 키로 바꾸기" : "API 키";
  }

  function setVisible(visible) {
    input.classList.toggle("secret", !visible);
    show.textContent = visible ? "가리기" : "보기";
  }
  show.addEventListener("click", () => setVisible(input.classList.contains("secret")));

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const key = input.value.trim();
    if (!key) { say("키를 넣어 주세요.", true); input.focus(); return; }
    if (!/^[\x21-\x7e]+$/.test(key)) { say("키에 빈칸이나 한글이 섞여 있어요. 다시 복사해서 붙여넣어 주세요.", true); return; }

    saveButton.disabled = true;
    saveButton.textContent = "확인하는 중…";
    say("");
    let username = "", unchecked = false, rejected = "";
    try {
      username = await ShortApi.check(key);
    } catch (e) {
      if (e.kind === "key") rejected = "숏.한국에서 이 키를 찾지 못했어요. 키를 다시 확인해 주세요. 저장하지 않았어요.";
      else unchecked = true;
    }
    saveButton.disabled = false;
    saveButton.textContent = "저장";

    if (rejected) { say(rejected, true); return; }
    if (!ShortApi.save({ key, username })) {
      say("이 브라우저에서는 키를 저장할 수 없어요. 시크릿 창이라면 일반 창에서 열어 주세요.", true);
      return;
    }
    input.value = "";
    setVisible(false);
    render();
    say(unchecked ? "저장했지만 숏.한국에 연결하지 못해서 키가 맞는지는 확인하지 못했어요." : "저장했어요. 이제 단축 URL에서 쓸 수 있어요.");
    if (KeyVault.supported && also.checked) saveToChrome();
  });

  async function saveToChrome() {
    sayChrome(ASK);
    if (!await KeyVault.save({ short: ShortApi.account().key })) sayChrome("Chrome에 저장 창을 띄우지 못했어요. Chrome 설정에서 비밀번호 저장이 켜져 있는지 확인해 주세요.", true);
  }
  chromeSave.addEventListener("click", saveToChrome);

  chromeLoad.addEventListener("click", async () => {
    sayChrome("");
    chromeLoad.disabled = true;
    const found = await ShortApi.restore(sayChoose);
    chromeLoad.disabled = false;
    render();
    if (found === "ok") sayChrome("Chrome에 저장된 키를 불러왔어요.");
    else if (found === "same") sayChrome("이미 Chrome에 저장된 키를 쓰고 있어요.");
    else if (found === "bad") sayChrome("Chrome에 저장된 키를 숏.한국에서 찾지 못했어요. 새 키를 위에 넣고 다시 저장해 주세요.", true);
    else sayChrome("불러온 키가 없어요. Chrome에 저장한 적이 있는지, 같은 구글 계정으로 로그인했는지 확인해 주세요.", true);
  });

  if (!KeyVault.supported) {
    chromeLoad.disabled = also.disabled = true;
    also.checked = false;
    sayChrome(KeyVault.whyNot);
  }

  document.querySelector("[data-key-forget]").addEventListener("click", () => {
    ShortApi.forget();
    render();
    say("이 컴퓨터에서 키를 지웠어요. Chrome 비밀번호 관리자에 저장했다면 그 안의 키는 남아 있어요.");
    input.focus();
  });

  return async () => {
    render();
    say("");
    const found = await ShortApi.autoRestore(sayChoose);
    if (found === "ok") { render(); sayChrome("Chrome에 저장된 키를 불러왔어요."); }
    else if (KeyVault.supported) sayChrome("");
  };
});
