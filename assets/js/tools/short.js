// 단축 URL 만들기 (숏.한국)
App.register("short", () => {
  const $ = (name) => document.querySelector(`[data-short-${name}]`);
  const form = $("form"), submit = form.querySelector("[type=submit]");
  const url = document.getElementById("short-url"), urlNote = document.getElementById("short-url-note");
  const name = document.getElementById("short-name"), nameNote = document.getElementById("short-name-note");
  const expire = document.getElementById("short-expire");
  const problem = $("problem"), result = $("result"), link = $("link"), copyStatus = $("copy-status");
  const panel = QrPanel.create($("panel"), "짧은 주소와 QR코드가 여기에 나타나요", { quiet: true });
  const NAME_HINT = nameNote.textContent;
  let made = "";

  function mark(input, note, message, hint = "") {
    note.textContent = message || hint;
    note.classList.toggle("is-error", Boolean(message));
    input.setAttribute("aria-invalid", String(Boolean(message)));
  }

  function tell(message, linkToSettings = false) {
    problem.textContent = message;
    if (linkToSettings) {
      const a = document.createElement("a");
      a.href = "#/settings";
      a.textContent = "설정 열기";
      problem.append(" ", a);
    }
  }

  // 키가 있으면 본인 주소와 '계속 유지'를, 없으면 임시 주소를 쓴다.
  function render() {
    const account = ShortApi.account();
    $("prefix").textContent = account?.username ? `숏.한국/${account.username}/` : "숏.한국/";
    $("no-key").hidden = Boolean(account);
    const forever = expire.querySelector('[value=""]');
    forever.hidden = forever.disabled = !account;
    if (!account && expire.value === "") expire.value = "1week";
    if (account && !expire.dataset.touched) expire.value = "";
  }
  expire.addEventListener("change", () => { expire.dataset.touched = "1"; });
  url.addEventListener("input", () => mark(url, urlNote, ""));
  name.addEventListener("input", () => mark(name, nameNote, "", NAME_HINT));

  function showResult({ shortUrl, expires }, original) {
    let shown = shortUrl;
    try { shown = decodeURI(shortUrl); } catch { /* 받은 그대로 보여준다 */ }
    shown = shown.replace(/\/$/, "").replace("//xn--0p4b.xn--3e0b707e", "//숏.한국");   // 영문식 주소로 와도 한글로 보여준다
    made = shown;
    link.href = shortUrl;
    link.textContent = shown.replace(/^https:\/\//, "");
    $("from").textContent = `원래 주소: ${original}`;
    const until = new Date(expires);
    const years = (until - Date.now()) / (365 * 24 * 3600 * 1000);
    $("until").textContent = Number.isNaN(years) || years > 10 ? ""
      : `${until.toLocaleString("ko-KR", { month: "long", day: "numeric", hour: "numeric", minute: "2-digit" })}까지 열려요.`;
    copyStatus.textContent = "";
    result.hidden = false;
    panel.set({ value: new URL(shortUrl).href, shown, fileName: link.textContent.replace(/^숏\.한국\//, "") });
  }

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (submit.disabled) return;
    tell("");
    const address = Address.read(url.value);
    const wanted = name.value.trim();
    const urlError = !address ? "줄일 주소를 넣어 주세요."
      : address.error || (address.isUrl ? "" : "웹 주소가 아니에요. 예: https://padlet.com/우리반");
    const nameError = /[\s/?#%\\]/.test(wanted) ? "이름에는 빈칸이나 / ? # % 기호를 쓸 수 없어요." : "";
    mark(url, urlNote, urlError);
    mark(name, nameNote, nameError, NAME_HINT);
    if (urlError || nameError) { (urlError ? url : name).focus(); return; }

    const hadKey = Boolean(ShortApi.account());
    const make = async () => showResult(await ShortApi.shorten({ url: address.value, name: wanted, expire: expire.value }), address.shown);
    submit.disabled = true;
    submit.textContent = "만드는 중…";
    try {
      try {
        await make();
      } catch (e) {
        // 다른 컴퓨터에서 키를 바꿨다면 Chrome 에 새 키가 있을 수 있다. 있으면 그 키로 한 번 더 해 본다.
        if (e.kind !== "key" || (await Keys.restore("short")).short !== "ok") throw e;
        await make();
      }
      result.scrollIntoView({ block: "nearest" });
    } catch (e) {
      if (e.kind === "key") tell("저장된 API 키가 맞지 않아요. API 키를 다시 넣어 주세요.", true);
      else if (e.kind === "limit" && hadKey) tell("만들 수 있는 횟수를 넘었어요. 1분 뒤에 다시 해 보고, 그래도 안 되면 내일 다시 해 주세요.");
      else if (e.kind === "limit") tell("API 키 없이는 24시간에 3개까지만 만들 수 있어요. API 키를 넣으면 더 만들 수 있어요.", true);
      else if (e.kind === "timeout") tell("숏.한국의 응답이 늦어요. 이미 만들어졌을 수도 있으니 다시 누르기 전에 숏.한국 대시보드를 확인해 주세요.");
      else if (e.kind === "network") tell("숏.한국에 연결하지 못했어요. 인터넷 연결을 확인해 주세요. 학교 인터넷에서 막혔을 수도 있어요.");
      else tell(e.message || "숏.한국에서 주소를 만들지 못했어요. 잠시 뒤 다시 해 주세요.");
    } finally {
      submit.disabled = false;
      submit.textContent = "짧은 주소 만들기";
      render();
    }
  });

  $("copy").addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(made);
      copyStatus.textContent = "주소를 복사했어요.";
    } catch {
      copyStatus.textContent = "복사하지 못했어요. 위 주소를 직접 선택해 복사해 주세요.";
    }
  });

  return async () => {
    render();
    const choose = () => { $("no-key").hidden = true; $("loaded").textContent = "Chrome에 저장된 API 키가 있어요. Chrome이 띄운 창에서 ‘숏.한국 API 키’를 골라 주세요."; };
    const found = await Keys.autoRestore("short", choose);
    render();
    if (found.short === "ok") { $("loaded").textContent = "Chrome에 저장된 API 키를 불러왔어요."; }
    else $("loaded").textContent = "";
  };
});
