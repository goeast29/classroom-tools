// 설정: 서비스별 키 저장, Chrome 비밀번호 관리자 연결
App.register("settings", () => {
  const chromeSave = document.querySelector("[data-chrome-save]"), chromeLoad = document.querySelector("[data-chrome-load]");
  const chromeNote = document.querySelector("[data-chrome-note]");

  const sayChoose = () => sayChrome("Chrome이 띄운 창에서 ‘교실 도구’를 골라 주세요.");
  function sayChrome(message, isError = false) {
    chromeNote.textContent = message;
    chromeNote.classList.toggle("is-error", isError);
  }

  async function saveToChrome() {
    sayChrome("Chrome이 물으면 ‘저장’을 눌러 주세요.");
    if (!await Keys.saveToChrome()) sayChrome("저장 창을 띄우지 못했어요. Chrome의 비밀번호 저장 설정을 확인해 주세요.", true);
  }

  // 서비스 하나의 키 칸
  function keyBox(box, { id, api, service, label, title, placeholder, link, linkText }) {
    box.innerHTML = `
      <div class="saved" data-saved hidden>
        <p><strong data-title></strong><span data-tail></span></p>
        <div class="row">
          <button type="button" class="btn" data-change aria-label="${label} 바꾸기">바꾸기</button>
          <button type="button" class="btn" data-forget aria-label="${label} 지우기">지우기</button>
        </div>
      </div>
      <form class="field" novalidate>
        <div class="key">
          <input id="${id}" class="secret" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="${placeholder}" aria-label="${label}" aria-describedby="${id}-note">
          <button type="button" class="btn" data-show>보기</button>
          <button type="submit" class="btn btn--main">저장</button>
        </div>
        <div class="under">
          <label class="check"><input type="checkbox" data-also checked> Chrome에도 저장</label>
          <a href="${link}" target="_blank" rel="noopener">${linkText}</a>
        </div>
      </form>
      <p class="note" id="${id}-note" aria-live="polite"></p>`;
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
      also.parentElement.hidden = !KeyVault.supported;
      if (!account) return;
      $("title").textContent = title(account);
      $("tail").textContent = `키 끝자리 ${account.key.slice(-4)}`;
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
      let info = {}, unchecked = false, rejected = "";
      try {
        info = await api.check(key);
      } catch (e) {
        if (e.kind === "key") rejected = `${service}에 없는 키예요. 다시 확인해 주세요.`;
        else if (e.kind === "denied") rejected = "이 키로는 구글 AI를 쓸 수 없어요. 새 키를 만들어 주세요.";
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
      if (KeyVault.supported && also.checked) saveToChrome();
    });

    $("forget").addEventListener("click", () => {
      api.forget();
      render();
      say("이 컴퓨터에서 지웠어요.");
      input.focus();
    });
    $("change").addEventListener("click", () => {
      changing = !changing;
      draw();
      say("");
      if (changing) input.focus();
    });
    return { draw, api, reset() { changing = false; say(""); } };
  }

  const boxes = [
    keyBox(document.querySelector("[data-key-short]"), {
      id: "key-short", api: ShortApi, service: "숏.한국", label: "숏.한국 API 키", placeholder: "sk_short_…",
      title: (account) => (account.username ? `숏.한국/${account.username}/` : "확인하지 못한 키"),
      link: "https://xn--0p4b.xn--3e0b707e/", linkText: "숏.한국에서 키 만들기",
    }),
    keyBox(document.querySelector("[data-key-gemini]"), {
      id: "key-gemini", api: GeminiApi, service: "구글", label: "구글 AI 키", placeholder: "키 붙여넣기",
      title: () => "저장됨",
      link: "https://aistudio.google.com/apikey", linkText: "구글에서 키 만들기",
    }),
  ];

  function render() {
    boxes.forEach((b) => b.draw());
    const have = boxes.filter((b) => b.api.account()).length;
    chromeSave.hidden = !KeyVault.supported || !have;
    chromeLoad.hidden = !KeyVault.supported || have === boxes.length;
  }

  chromeSave.addEventListener("click", saveToChrome);
  chromeLoad.addEventListener("click", async () => {
    sayChrome("");
    chromeLoad.disabled = true;
    const found = Object.values(await Keys.restore(sayChoose));
    chromeLoad.disabled = false;
    render();
    if (found.includes("ok")) sayChrome("키를 불러왔어요.");
    else if (found.includes("bad")) sayChrome("Chrome에 저장된 키가 이제 쓸 수 없는 키예요. 새 키를 넣어 주세요.", true);
    else if (found.includes("same")) sayChrome("더 불러올 키가 없어요.");
    else sayChrome("불러온 키가 없어요. 구글 계정이 같은지 확인해 주세요.", true);
  });

  return async () => {
    boxes.forEach((b) => b.reset());
    render();
    Install.refresh();
    const found = Object.values(await Keys.autoRestore(sayChoose));
    if (found.includes("ok")) { render(); sayChrome("키를 불러왔어요."); }
    else sayChrome(KeyVault.supported ? "" : KeyVault.whyNot);
  };
});
