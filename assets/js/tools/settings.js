// 설정: 숏.한국 키 저장, Chrome 비밀번호 관리자 연결
App.register("settings", () => {
  const form = document.querySelector("[data-key-form]"), input = document.getElementById("key-input");
  const saveButton = form.querySelector("[type=submit]"), show = document.querySelector("[data-key-show]");
  const note = document.getElementById("key-note"), saved = document.querySelector("[data-key-saved]");

  const chromeSave = document.querySelector("[data-chrome-save]"), chromeLoad = document.querySelector("[data-chrome-load]");
  const chromeNote = document.querySelector("[data-chrome-note]"), also = document.getElementById("key-also");
  const ASK = "Chrome이 물으면 ‘저장’을 눌러 주세요.";
  let changing = false;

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
    if (!account) changing = false;
    saved.hidden = !account;
    form.hidden = Boolean(account) && !changing;
    if (account) {
      saved.querySelector("[data-key-code]").textContent = account.username ? `숏.한국/${account.username}/` : "확인하지 못한 키";
      saved.querySelector("[data-key-tail]").textContent = `키 끝자리 ${account.key.slice(-4)}`;
    }
    chromeSave.hidden = !KeyVault.supported || !account;
    chromeLoad.hidden = !KeyVault.supported || Boolean(account);
    also.parentElement.hidden = !KeyVault.supported;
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
    if (!/^[\x21-\x7e]+$/.test(key)) { say("키에 빈칸이나 한글이 섞여 있어요.", true); return; }

    saveButton.disabled = true;
    saveButton.textContent = "확인하는 중…";
    say("");
    let username = "", unchecked = false, rejected = "";
    try {
      username = await ShortApi.check(key);
    } catch (e) {
      if (e.kind === "key") rejected = "숏.한국에 없는 키예요. 다시 확인해 주세요.";
      else unchecked = true;
    }
    saveButton.disabled = false;
    saveButton.textContent = "저장";

    if (rejected) { say(rejected, true); return; }
    if (!ShortApi.save({ key, username })) {
      say("시크릿 창에서는 저장할 수 없어요.", true);
      return;
    }
    input.value = "";
    changing = false;
    setVisible(false);
    render();
    say(unchecked ? "저장했지만 숏.한국에 연결하지 못해 확인은 못 했어요." : "저장했어요.");
    if (KeyVault.supported && also.checked) saveToChrome();
  });

  async function saveToChrome() {
    sayChrome(ASK);
    if (!await KeyVault.save({ short: ShortApi.account().key })) sayChrome("저장 창을 띄우지 못했어요. Chrome의 비밀번호 저장 설정을 확인해 주세요.", true);
  }
  chromeSave.addEventListener("click", saveToChrome);

  chromeLoad.addEventListener("click", async () => {
    sayChrome("");
    chromeLoad.disabled = true;
    const found = await ShortApi.restore(sayChoose);
    chromeLoad.disabled = false;
    render();
    if (found === "ok") sayChrome("키를 불러왔어요.");
    else if (found === "bad") sayChrome("Chrome에 저장된 키가 숏.한국에 없는 키예요. 새 키를 넣어 주세요.", true);
    else sayChrome("불러온 키가 없어요. 구글 계정이 같은지 확인해 주세요.", true);
  });

  if (!KeyVault.supported) {
    sayChrome(KeyVault.whyNot);
  }

  document.querySelector("[data-key-forget]").addEventListener("click", () => {
    ShortApi.forget();
    render();
    say("이 컴퓨터에서 지웠어요.");
    input.focus();
  });
  document.querySelector("[data-key-change]").addEventListener("click", () => {
    changing = !changing;
    render();
    say("");
    if (changing) input.focus();
  });

  return async () => {
    changing = false;
    render();
    say("");
    const found = await ShortApi.autoRestore(sayChoose);
    if (found === "ok") { render(); sayChrome("키를 불러왔어요."); }
    else if (KeyVault.supported) sayChrome("");
  };
});
