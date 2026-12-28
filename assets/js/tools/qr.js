// QR코드: 하나씩 만들기, 여러 개를 A4 종이에 모아 인쇄하기
App.register("qr", () => {
  const $ = (name) => document.querySelector(`[data-qr-${name}]`);
  const input = document.getElementById("qr-input"), note = document.getElementById("qr-note");
  const panel = QrPanel.create($("panel"), "QR코드가 여기에 나타나요");
  $("mode").innerHTML = App.choiceHtml("qr-how", "만들 개수", [["one", "한 개"], ["many", "여러 개"]], "one");
  $("per-box").innerHTML = App.choiceHtml("qr-per", "종이 한 장에", [["4", "4개"], ["6", "6개"], ["12", "12개"]], "6");
  const how = App.choice("qr-how"), per = App.choice("qr-per");

  input.addEventListener("input", (e) => {
    const address = Address.read(input.value);
    let error = address?.error || "";
    const state = panel.set(address && !error ? { ...address, fileName: address.host } : null, /Paste|Drop/.test(e.inputType) || undefined);
    if (state === "too-long") error = "내용이 너무 길어서 QR코드에 담을 수 없어요. 더 짧은 주소를 넣어 주세요.";

    const notes = [];
    if (address && !error) {
      if (address.addedHttps) notes.push("앞에 https://를 붙여서 만들었어요.");
      if (!address.isUrl) notes.push("웹 주소가 아니라서 글자 그대로 담았어요. 찍으면 글자가 보여요.");
      if (state === "dense") notes.push("내용이 길어서 QR코드가 촘촘해요. 멀리서는 잘 안 찍힐 수 있어요.");
    }
    note.textContent = error || notes.join(" ");
    note.classList.toggle("is-error", Boolean(error));
    input.setAttribute("aria-invalid", String(Boolean(error)));
  });

  // ---- 여러 개 ----
  const list = document.getElementById("qr-list"), listNote = $("list-note"), pages = $("pages"), save = $("save"), saved = $("saved");
  const MOST = 120, W = 1984, H = 2806, EDGE = 110;   // A4, 240dpi
  const GRID = { 4: [2, 2], 6: [2, 3], 12: [3, 4] };
  const FONT = '"SUIT Variable", "Malgun Gothic", sans-serif';
  const CLEAR = 5;   // 작은 네모 한 칸이 이보다 작으면(약 0.5mm) 휴대폰으로 잘 안 찍힌다
  let cards = [], ready = false, saving = false, timer = 0, idleTimer = 0;

  // 한 줄에서 이름과 주소를 나눈다. 엑셀에서 두 칸을 복사해 넣어도, 쉼표나 쌍점으로 나눠 써도 된다. 주소가 없으면 null
  function split(line) {
    const words = line.split(/\s+/), last = words.pop(), isUrl = (t) => Address.read(t)?.isUrl;
    let name = words.join(" "), address = last;
    if (!isUrl(last)) {
      const cut = [...last.matchAll(/[,;:|，；：]/g)].find((m) => isUrl(last.slice(m.index + 1)));
      if (!cut) return null;
      name = `${name} ${last.slice(0, cut.index)}`;
      address = last.slice(cut.index + 1);
    }
    if (/https?:\/\//i.test(name)) return null;   // 한 줄에 주소가 둘
    return { name: name.replace(/[\s,;:|，；：]+$/, "").trim(), address: Address.read(address) };
  }

  // 잘못된 줄이 있어도 나머지는 보여준다. 지금 쓰고 있는 줄은 다 쓸 때까지 잘못됐다고 하지 않는다.
  function read(strict = false) {
    const lines = list.value.split(/\r?\n/), bad = [], long = [], dense = [], { side } = layout();
    const writing = !strict && document.activeElement === list ? list.value.slice(0, list.selectionStart).split("\n").length : 0;
    cards = [];
    lines.forEach((line, i) => {
      if (!line.trim()) return;
      const found = split(line.trim()), qr = found && QrPanel.encode(found.address.value);
      if (!found) { bad.push(i + 1); return; }
      if (!qr) { long.push(i + 1); return; }
      if (QrPanel.cell(qr, side) < CLEAR) dense.push(i + 1);
      cards.push({ qr, name: found.name, address: found.address.shown.replace(/^https?:\/\//i, "").replace(/\/$/, "") });
    });
    const where = (rows) => `${rows.slice(0, 5).join(", ")}${rows.length > 5 ? " …" : ""}번째 줄`, told = bad.filter((n) => n !== writing);
    const error = told.length ? `${where(told)}을 확인해 주세요. 한 줄에 이름과 주소를 하나씩, 주소는 끝에 써 주세요.`
      : long.length ? `${where(long)}의 주소가 너무 길어요. 주소 단축으로 줄여 주세요.`
        : cards.length > MOST ? `한 번에 ${MOST}개까지 만들 수 있어요.` : "";
    listNote.textContent = error || (dense.length
      ? `${where(dense)}의 주소가 길어서 휴대폰으로 잘 안 찍힐 수 있어요. 주소 단축으로 줄이${per.value === "4" ? "" : "거나 한 장에 담는 수를 줄이"}면 좋아요.` : "");
    listNote.classList.toggle("is-error", Boolean(error));
    list.setAttribute("aria-invalid", String(Boolean(error)));
    ready = cards.length > 0 && cards.length <= MOST && !bad.length && !long.length;
    // 작성 중인 줄만 오류일 때는 저장 단추를 눌러 바로 오류를 확인할 수 있게 열어 둔다.
    save.disabled = saving || cards.length === 0 || cards.length > MOST || long.length > 0 || told.length > 0;
  }

  // 종이 한 장의 칸 크기와 QR코드 크기
  function layout() {
    const [across, down] = GRID[per.value], cw = (W - EDGE * 2) / across, ch = (H - EDGE * 2) / down, big = cw * 0.1, small = cw * 0.045;
    return { across, cw, ch, big, small, side: Math.min(cw * 0.82, ch - big * 1.5 - small * 2.6) };
  }

  // 칸에 맞게 글자를 줄이고, 그래도 넘치면 뒤를 자른다.
  function write(ctx, text, x, y, wide, size, least, weight) {
    const fits = () => { ctx.font = `${weight} ${size}px ${FONT}`; return ctx.measureText(text).width <= wide; };
    while (!fits() && size > least) size -= 2;
    if (!fits()) { while (text && ctx.measureText(`${text}…`).width > wide) text = text.slice(0, -1); text += "…"; }
    ctx.fillText(text, x, y);
  }

  function drawPage(some) {
    const canvas = Files.newCanvas(W, H, true), ctx = canvas.getContext("2d"), { across, cw, ch, big, small, side } = layout();
    ctx.textAlign = "center";
    ctx.strokeStyle = "#b8c2c9";
    ctx.lineWidth = 2;
    ctx.setLineDash([12, 12]);
    some.forEach((card, i) => {
      const x = EDGE + (i % across) * cw, y = EDGE + Math.floor(i / across) * ch;
      ctx.strokeRect(x, y, cw, ch);   // 자르는 선
      ctx.fillStyle = "#162838";
      const top = y + (ch - side - (card.name ? big * 1.3 : 0) - small * 1.6) / 2;
      if (card.name) write(ctx, card.name, x + cw / 2, top + big, cw * 0.86, big, 30, 750);
      const at = top + (card.name ? big * 1.3 : 0);
      QrPanel.paint(ctx, card.qr, x + (cw - side) / 2, at, side);
      ctx.fillStyle = "#4a5965";
      write(ctx, card.address, x + cw / 2, at + side + small, cw * 0.86, small, 22, 500);
    });
    return canvas;
  }

  const sheets = () => { const n = Number(per.value); return Array.from({ length: Math.ceil(cards.length / n) }, (_, i) => cards.slice(i * n, i * n + n)); };

  async function renderMany(strict = false) {
    read(strict);
    const papers = sheets(), any = cards.length > 0;
    App.tell(saved, "");
    $("many-empty").hidden = any;
    pages.hidden = $("many-do").hidden = !any;
    const release = () => { const old = pages.firstElementChild; if (old) old.width = old.height = 0; };
    if (!any) { release(); pages.replaceChildren(); return; }
    await document.fonts.load(`750 40px ${FONT}`, "가").catch(() => {});
    const canvas = drawPage(papers[0]);
    canvas.className = "paper-page";
    canvas.setAttribute("role", "img");
    canvas.setAttribute("aria-label", "인쇄할 첫 번째 종이");
    release();
    pages.replaceChildren(canvas);
    $("amount").textContent = `QR코드 ${cards.length}개, A4 ${papers.length}장`;
  }
  list.addEventListener("input", () => {
    clearTimeout(timer);
    clearTimeout(idleTimer);
    timer = setTimeout(() => renderMany(false), 250);
    idleTimer = setTimeout(() => read(true), 1500);
  });
  list.addEventListener("blur", () => { clearTimeout(timer); clearTimeout(idleTimer); renderMany(true); });
  document.getElementById("qr-per").addEventListener("change", () => renderMany(true));

  save.addEventListener("click", async () => {
    clearTimeout(timer);
    clearTimeout(idleTimer);
    await renderMany(true);
    if (!ready || saving) return;
    saving = save.disabled = true;
    try {
      const sources = [];
      for (const some of sheets()) {
        const canvas = drawPage(some);
        sources.push({ blob: await Files.encode(canvas, "png"), kind: "png", lossless: true });
        canvas.width = canvas.height = 0;
      }
      Files.save(await Files.imagesToPdf(sources), "QR코드 모음.pdf");
      App.tell(saved, "PDF로 저장했어요. 열어서 인쇄하세요.", "good");
    } catch (e) {
      console.error(e);
      App.tell(saved, "PDF를 만들지 못했어요. 인터넷 연결을 확인하고 다시 해 주세요.", "bad");
    }
    saving = false;
    save.disabled = !ready;
  });

  document.getElementById("qr-how").addEventListener("change", () => {
    const many = how.value === "many";
    $("one-box").hidden = $("panel").hidden = many;
    $("many-box").hidden = $("many").hidden = !many;
    if (many) renderMany(true);
  });
});
