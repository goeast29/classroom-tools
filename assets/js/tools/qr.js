// QR코드: 하나씩 만들기, 여러 개를 A4 종이에 모아 인쇄하기
App.register("qr", () => {
  const $ = (name) => document.querySelector(`[data-qr-${name}]`);
  const input = document.getElementById("qr-input"), note = document.getElementById("qr-note");
  const panel = QrPanel.create($("panel"), "QR코드가 여기에 나타나요");
  $("mode").innerHTML = App.choiceHtml("qr-how", "만들 개수", [["one", "한 개"], ["many", "여러 개"]], "one");
  $("per-box").innerHTML = App.choiceHtml("qr-per", "종이 한 장에", [["4", "4개"], ["6", "6개"], ["12", "12개"]], "6");
  const how = App.choice("qr-how"), per = App.choice("qr-per");

  input.addEventListener("input", () => {
    const address = Address.read(input.value);
    let error = address?.error || "";
    const state = panel.set(address && !error ? { ...address, fileName: address.host } : null);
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
  let cards = [], timer = 0;

  // 한 줄에 하나. 주소 앞에 쓴 말은 이름이 된다. 엑셀에서 두 칸을 복사해 넣어도 된다.
  function read() {
    const lines = list.value.split(/\r?\n/), bad = [];
    cards = [];
    lines.forEach((line, i) => {
      const words = line.trim().split(/\s+/);
      if (!words[0]) return;
      const address = Address.read(words.pop()), qr = address?.isUrl ? QrPanel.encode(address.value) : null;
      if (qr) cards.push({ qr, name: words.join(" "), address: address.shown.replace(/^https?:\/\//i, "").replace(/\/$/, "") });
      else bad.push(i + 1);
    });
    const many = cards.length > MOST;
    listNote.textContent = bad.length ? `${bad.slice(0, 5).join(", ")}${bad.length > 5 ? " …" : ""}번째 줄에서 주소를 찾지 못했어요. 주소를 줄 끝에 써 주세요.` : many ? `한 번에 ${MOST}개까지 만들 수 있어요.` : "";
    listNote.classList.toggle("is-error", Boolean(bad.length || many));
    list.setAttribute("aria-invalid", String(Boolean(bad.length || many)));
    return !bad.length && !many && cards.length > 0;
  }

  // 칸에 맞게 글자를 줄이고, 그래도 넘치면 뒤를 자른다.
  function write(ctx, text, x, y, wide, size, least, weight) {
    const fits = () => { ctx.font = `${weight} ${size}px ${FONT}`; return ctx.measureText(text).width <= wide; };
    while (!fits() && size > least) size -= 2;
    if (!fits()) { while (text && ctx.measureText(`${text}…`).width > wide) text = text.slice(0, -1); text += "…"; }
    ctx.fillText(text, x, y);
  }

  function drawPage(some) {
    const canvas = Files.newCanvas(W, H, true), ctx = canvas.getContext("2d"), [across, down] = GRID[per.value];
    const cw = (W - EDGE * 2) / across, ch = (H - EDGE * 2) / down;
    ctx.textAlign = "center";
    ctx.strokeStyle = "#b8c2c9";
    ctx.lineWidth = 2;
    ctx.setLineDash([12, 12]);
    some.forEach((card, i) => {
      const x = EDGE + (i % across) * cw, y = EDGE + Math.floor(i / across) * ch, big = cw * 0.1, small = cw * 0.045;
      const side = Math.min(cw * 0.82, ch - big * 1.5 - small * 2.6);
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

  const split = () => { const n = Number(per.value); return Array.from({ length: Math.ceil(cards.length / n) }, (_, i) => cards.slice(i * n, i * n + n)); };

  async function renderMany() {
    const good = read(), sheets = good ? split() : [];
    saved.textContent = "";
    $("many-empty").hidden = good;
    pages.hidden = $("many-do").hidden = !good;
    if (!good) { pages.replaceChildren(); return; }
    await document.fonts.load(`750 40px ${FONT}`, "가").catch(() => {});
    const canvas = drawPage(sheets[0]);
    canvas.className = "paper-page";
    canvas.setAttribute("role", "img");
    canvas.setAttribute("aria-label", "인쇄할 첫 번째 종이");
    pages.replaceChildren(canvas);
    $("amount").textContent = `QR코드 ${cards.length}개, A4 ${sheets.length}장`;
  }
  list.addEventListener("input", () => { clearTimeout(timer); timer = setTimeout(renderMany, 250); });
  document.getElementById("qr-per").addEventListener("change", renderMany);

  save.addEventListener("click", async () => {
    clearTimeout(timer);
    await renderMany();
    if (pages.hidden) return;
    save.disabled = true;
    saved.classList.remove("is-error");
    try {
      const sources = [];
      for (const some of split()) {
        const canvas = drawPage(some);
        sources.push({ blob: await Files.encode(canvas, "png"), kind: "png" });
        canvas.width = canvas.height = 0;
      }
      Files.save(await Files.imagesToPdf(sources), "QR코드 모음.pdf");
      saved.textContent = "PDF로 저장했어요. 열어서 인쇄하세요.";
    } catch (e) {
      console.error(e);
      saved.textContent = "PDF를 만들지 못했어요. 인터넷 연결을 확인하고 다시 해 주세요.";
      saved.classList.add("is-error");
    }
    save.disabled = false;
  });

  document.getElementById("qr-how").addEventListener("change", () => {
    const many = how.value === "many";
    $("one-box").hidden = $("panel").hidden = many;
    $("many-box").hidden = $("many").hidden = !many;
    if (many) renderMany();
  });
});
