// 설정: 서비스별 키 저장, Chrome 비밀번호 관리자 연결
App.register("settings", () => {
  const topNote = document.querySelector("[data-chrome-note]");

  // name 이 있으면 그 키 칸 아래에, 없으면 맨 위에 알린다.
  function sayChrome(message, isError = false, name = null) {
    for (const n of [null, ...names]) {
      const note = n ? document.querySelector(`[data-chrome-note-${n}]`) : topNote;
      note.textContent = n === name ? message : "";
      note.classList.toggle("is-error", isError && n === name);
    }
  }

  const names = ["short", "gemini"], account = (name) => Keys.account(name);
  const chooseText = (name) => (name ? `Chrome이 띄운 창에서 ‘${KeyVault.idOf(name)}’를 골라 주세요.` : "Chrome이 띄운 창에서 불러올 API 키를 골라 주세요.");
  const sayChoose = (name) => () => sayChrome(chooseText(name), false, name);

  async function busy(name, message, work) {
    const buttons = document.querySelectorAll("[data-chrome-save], [data-chrome-load]");
    buttons.forEach((b) => { b.disabled = true; });
    sayChrome(message, false, name);
    try { return await work(); } finally { buttons.forEach((b) => { b.disabled = false; }); }
  }

  async function saveToChrome(name) {
    const label = KeyVault.idOf(name), result = await busy(name, "저장하는 중…", () => Keys.saveToChrome(name));
    if (result === "saved") sayChrome(`${label}가 Chrome에 저장돼 있어요.`, false, name);
    else if (result === "asked") sayChrome(`저장 창이 뜨면 ‘저장’을 눌러 주세요. 창이 안 뜨면 ‘저장됐는지 확인’을 눌러 보세요.`, false, name);
    else sayChrome("저장하지 못했어요. Chrome의 비밀번호 저장 설정을 확인해 주세요.", true, name);
  }

  async function checkChrome(name) {
    const label = KeyVault.idOf(name), result = await busy(name, "확인하는 중…", () => Keys.compare(name, sayChoose(name)));
    if (result === "same") sayChrome(`${label}가 Chrome에 저장돼 있어요.`, false, name);
    else if (result === "other") sayChrome(`Chrome에 저장된 ${label}가 지금 쓰는 것과 달라요. 바꾸려면 ‘Chrome에 저장’을 눌러 주세요.`, true, name);
    else if (result === "old") sayChrome(`예전에 묶어서 저장한 ‘교실 도구’예요. ‘Chrome에 저장’을 눌러 따로 저장해 주세요.`, true, name);
    else if (result === "wrong") sayChrome(`다른 API 키를 골랐어요. 목록에 ‘${label}’가 없으면 ‘Chrome에 저장’을 눌러 주세요.`, true, name);
    else sayChrome(`${label}를 확인하지 못했어요. 저장한 적이 없다면 ‘Chrome에 저장’을 눌러 주세요.`, true, name);
  }

  async function loadFromChrome(name) {
    const found = await busy(name, "불러오는 중…", () => Keys.restore(name, sayChoose(name)));
    render();
    if (sayLoaded(found, name)) return;
    const all = Object.values(found), label = KeyVault.idOf(name);
    if (all.includes("bad")) sayChrome("Chrome에 저장된 API 키를 이제 쓸 수 없어요. 새 API 키를 넣어 주세요.", true, name);
    else if (all.includes("same") || all.includes("kept")) sayChrome(`다른 API 키를 골랐어요. 목록에 ‘${label}’가 없으면 저장된 적이 없는 거예요.`, true, name);
    else sayChrome(`${label}를 불러오지 못했어요. 구글 계정이 같은지 확인해 주세요.`, true, name);
  }

  // Chrome 은 키를 한 번에 하나만 건네주므로, 남은 키가 있으면 알려 준다.
  function sayLoaded(found, name = null) {
    const got = names.filter((n) => found[n] === "ok").map((n) => KeyVault.idOf(n));
    if (!got.length) return false;
    const left = names.filter((n) => !account(n)).map((n) => KeyVault.idOf(n));
    sayChrome(`${got.join(", ")}를 불러왔어요.${left.length ? ` ${left.join(", ")}도 저장했다면 이어서 불러와 주세요.` : ""}`, false, name);
    return true;
  }

  // 서비스 하나의 키 칸
  function keyBox(box, { id, name, api, service, label, title, placeholder, link, linkText }) {
    box.innerHTML = `
      <div class="saved" data-saved hidden>
        <p><strong data-title></strong><span data-tail></span></p>
        <div class="saved__do">
          <button type="button" class="btn btn--quiet" data-change aria-label="${label} 바꾸기">바꾸기</button>
          <button type="button" class="btn btn--quiet" data-forget aria-label="${label} 지우기">지우기</button>
        </div>
      </div>
      <form class="field" novalidate>
        <div class="key">
          <input id="${id}" class="secret" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="${placeholder}" aria-label="${label}" aria-describedby="${id}-note">
          <button type="button" class="btn" data-show>보기</button>
          <button type="submit" class="btn btn--make">저장</button>
        </div>
        <div class="under">
          <label class="check"><input type="checkbox" data-also checked> Chrome에도 저장</label>
          <a href="${link}" target="_blank" rel="noopener">${linkText}</a>
        </div>
      </form>
      <p class="note" id="${id}-note" aria-live="polite"></p>
      <div class="do__row" data-chrome>
        <button type="button" class="btn" data-chrome-save aria-label="${label} Chrome에 저장">Chrome에 저장</button>
        <button type="button" class="btn" data-chrome-load></button>
      </div>
      <p class="note" data-chrome-note-${name} role="status"></p>`;
    const $ = (name) => box.querySelector(`[data-${name}]`);
    const form = box.querySelector("form"), input = box.querySelector(".key input"), note = box.querySelector(".note");
    const saveButton = form.querySelector("[type=submit]"), show = $("show"), also = $("also");
    let changing = false;

    function say(message, isError = false) {
      note.textContent = message;
      note.classList.toggle("is-error", isError);
      input.setAttribute("aria-invalid", String(isError));
    }

    function draw() {
      const account = api.account();
      if (!account) changing = false;
      $("saved").hidden = !account;
      form.hidden = Boolean(account) && !changing;
      also.parentElement.hidden = $("chrome").hidden = !KeyVault.supported;
      $("chrome-save").hidden = !account;
      $("chrome-load").textContent = account ? "저장됐는지 확인" : "Chrome에서 불러오기";
      $("chrome-load").setAttribute("aria-label", `${label} ${$("chrome-load").textContent}`);
      if (!account) return;
      $("title").textContent = title(account);
      $("tail").textContent = `API 키 끝자리 ${account.key.slice(-4)}`;
    }

    function setVisible(visible) {
      input.classList.toggle("secret", !visible);
      show.textContent = visible ? "가리기" : "보기";
    }
    show.addEventListener("click", () => setVisible(input.classList.contains("secret")));

    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const key = input.value.trim();
      if (!key) { say("API 키를 넣어 주세요.", true); input.focus(); return; }
      if (!/^[\x21-\x7e]+$/.test(key)) { say("API 키에 빈칸이나 한글이 섞여 있어요.", true); return; }

      saveButton.disabled = true;
      saveButton.textContent = "확인하는 중…";
      say("");
      let info = {}, unchecked = false, rejected = "";
      try {
        info = await api.check(key);
      } catch (e) {
        if (e.kind === "key") rejected = `${service}에 없는 API 키예요. 다시 확인해 주세요.`;
        else if (e.kind === "denied") rejected = "이 API 키로는 구글 AI를 쓸 수 없어요. 새 API 키를 만들어 주세요.";
        else unchecked = true;
      }
      saveButton.disabled = false;
      saveButton.textContent = "저장";

      if (rejected) { say(rejected, true); return; }
      if (!api.save({ key, ...info })) { say("시크릿 창에서는 저장할 수 없어요.", true); return; }
      input.value = "";
      changing = false;
      setVisible(false);
      render();
      say(unchecked ? `저장했지만 ${service}에 연결하지 못해 확인은 못 했어요.` : "저장했어요.");
      if (KeyVault.supported && also.checked) saveToChrome(name);
    });

    $("chrome-save").addEventListener("click", () => saveToChrome(name));
    $("chrome-load").addEventListener("click", () => (api.account() ? checkChrome(name) : loadFromChrome(name)));
    $("forget").addEventListener("click", () => {
      api.forget();
      render();
      say("이 기기에서 지웠어요. Chrome에 저장한 것은 남아 있어요.");
      input.focus();
    });
    $("change").addEventListener("click", () => {
      changing = !changing;
      draw();
      say("");
      if (changing) input.focus();
    });
    return { draw, reset() { changing = false; say(""); } };
  }

  const boxes = [
    keyBox(document.querySelector("[data-key-short]"), {
      id: "key-short", name: "short", api: ShortApi, service: "숏.한국", label: "숏.한국 API 키", placeholder: "sk_short_…",
      title: (account) => (account.username ? `숏.한국/${account.username}/` : "확인하지 못한 API 키"),
      link: "https://xn--0p4b.xn--3e0b707e/", linkText: "숏.한국에서 API 키 만들기",
    }),
    keyBox(document.querySelector("[data-key-gemini]"), {
      id: "key-gemini", name: "gemini", api: GeminiApi, service: "구글", label: "구글 AI API 키", placeholder: "API 키 붙여넣기",
      title: () => "저장됨",
      link: "https://aistudio.google.com/apikey", linkText: "구글에서 API 키 만들기",
    }),
  ];

  if (!KeyVault.supported) document.querySelector("[data-chrome-help]").textContent = KeyVault.whyNot;

  function render() {
    boxes.forEach((b) => b.draw());
  }

  return async () => {
    boxes.forEach((b) => b.reset());
    render();
    Install.refresh();
    const found = await Keys.autoRestore(null, sayChoose());
    render();
    if (!sayLoaded(found)) sayChrome("");
  };
});
