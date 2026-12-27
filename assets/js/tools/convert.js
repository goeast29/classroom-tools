// 파일 변환
App.register("convert", () => {
  const $ = (name) => document.querySelector(`[data-cv-${name}]`);
  const view = document.querySelector('[data-view="convert"]');
  const picker = document.getElementById("cv-files"), drop = $("drop"), list = $("list"), tools = $("tools");
  const format = document.getElementById("cv-format"), merge = document.getElementById("cv-merge"), mergeBox = $("merge");
  const go = $("go"), clear = $("clear"), status = $("status");
  const PDF_DPI = 200;
  const LABEL = { jpg: "JPG", png: "PNG", webp: "WebP", pdf: "PDF" };

  let items = [], merged = null, state = "ready";   // ready | working | done
  let stop = false, formatTouched = false;

  const merging = () => format.value === "pdf" && merge.checked && items.filter((i) => i.kind !== "pdf").length > 1;
  const results = () => [...(merged ? [merged] : []), ...items.flatMap((i) => i.outputs)];

  function say(message, isError = false) {
    status.textContent = message;
    status.classList.toggle("is-error", isError);
  }

  const ICON = { up: "M6 15l6-6 6 6", down: "M6 9l6 6 6-6", remove: "M6 6l12 12M18 6L6 18" };
  function iconButton(kind, label, disabled, onClick) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "icon";
    b.dataset.kind = kind;
    b.disabled = disabled;
    b.setAttribute("aria-label", label);
    b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ICON[kind]}"/></svg>`;
    b.addEventListener("click", onClick);
    return b;
  }

  function move(index, by) {
    [items[index], items[index + by]] = [items[index + by], items[index]];
    reset();
    const row = list.children[index + by];
    (row.querySelector(`[data-kind="${by < 0 ? "up" : "down"}"]:not(:disabled)`) || row.querySelector(".icon:not(:disabled)")).focus();
  }

  function describe(item) {
    if (item.error) return item.error;
    if (item.progress) return item.progress;
    if (!item.outputs.length) return Files.size(item.file.size);
    const total = Files.size(item.outputs.reduce((sum, o) => sum + o.blob.size, 0));
    if (item.same) return `이미 ${LABEL[format.value]}라 그대로예요`;
    return item.outputs.length > 1 ? `${LABEL[format.value]} ${item.outputs.length}장, ${total}` : `${LABEL[format.value]}, ${total}`;
  }

  function updateRow(item) {
    item.note.textContent = describe(item);
    item.note.classList.toggle("is-error", Boolean(item.error));
  }

  function render() {
    const working = state === "working", order = merging();
    list.replaceChildren(...items.map((item, i) => {
      const row = document.createElement("li"), text = document.createElement("div"), name = document.createElement("p");
      const buttons = document.createElement("div");
      name.className = "files__name";
      name.textContent = item.file.name;
      item.note = document.createElement("p");
      item.note.className = "files__note";
      updateRow(item);
      text.append(name, item.note);
      buttons.className = "files__do";
      if (order) buttons.append(
        iconButton("up", `${item.file.name} 위로`, working || i === 0, () => move(i, -1)),
        iconButton("down", `${item.file.name} 아래로`, working || i === items.length - 1, () => move(i, 1)));
      if (item.outputs.length && results().length > 1) {
        const get = document.createElement("button");
        get.type = "button";
        get.className = "btn btn--small";
        get.textContent = "받기";
        get.setAttribute("aria-label", `${item.file.name} 결과 받기`);
        get.addEventListener("click", () => download(item.outputs, Files.baseName(item.file.name)));
        buttons.append(get);
      }
      buttons.append(iconButton("remove", `${item.file.name} 빼기`, working, () => {
        items.splice(i, 1);
        if (state === "done" && !merged && items.length) render(); else reset();
        (list.children[Math.min(i, items.length - 1)]?.querySelector('[data-kind="remove"]') || picker).focus();
      }));
      row.append(text, buttons);
      return row;
    }));

    const images = items.filter((i) => i.kind !== "pdf").length, count = results().length;
    tools.hidden = !items.length;
    drop.classList.toggle("is-small", Boolean(items.length));
    mergeBox.hidden = format.value !== "pdf" || images < 2;
    picker.disabled = format.disabled = merge.disabled = clear.disabled = working;
    go.textContent = working ? "멈추기" : state === "done" && count ? (count > 1 ? `모두 받기 (ZIP, ${count}개)` : "받기") : "변환하기";
  }

  // 파일이나 형식이 바뀌면 전에 만든 결과를 버리고 처음 상태로 돌린다.
  function reset() {
    items.forEach((i) => { i.outputs = []; i.error = i.progress = ""; i.same = false; });
    merged = null;
    state = "ready";
    say("");
    render();
  }

  async function add(fileList) {
    if (state === "working") return;
    const files = [...fileList].sort((a, b) => a.name.localeCompare(b.name, "ko", { numeric: true }));
    const refused = [];
    for (const file of files) {
      const kind = await Files.sniff(file).catch(() => null);
      if (kind) items.push({ file, kind, outputs: [] });
      else refused.push(file.name);
    }
    if (!formatTouched && items.length) format.value = items.every((i) => i.kind === "jpg") ? "pdf" : "jpg";
    reset();
    if (refused.length) say(`바꿀 수 없는 파일이라 뺐어요: ${refused.join(", ")}`, true);
  }

  async function convertOne(item, to, used) {
    const base = Files.baseName(item.file.name);
    if (item.kind === to) {
      item.same = true;
      return [{ name: Files.unique(used, base, to), blob: item.file }];
    }
    if (to === "pdf") return [{ name: Files.unique(used, base, "pdf"), blob: await Files.imagesToPdf([{ blob: item.file, kind: item.kind }]) }];
    if (item.kind !== "pdf") return [{ name: Files.unique(used, base, to), blob: await Files.imageTo(item.file, item.kind, to) }];

    const pages = [];
    await Files.eachPdfPage(item.file, PDF_DPI, async (canvas, n, total) => {
      const number = String(n).padStart(String(total).length, "0");
      pages.push({ name: Files.unique(used, total > 1 ? `${base}_${number}` : base, to), blob: await Files.encode(canvas, to) });
      item.progress = `${n}/${total}쪽`;
      updateRow(item);
      return !stop;
    });
    return pages;
  }

  const reason = (e) => (e instanceof Files.FileError ? e.message : "바꾸지 못했어요. 파일이 너무 크거나 손상됐을 수 있어요.");

  async function work() {
    reset();
    state = "working";
    stop = false;
    render();
    const to = format.value, used = new Set(), together = merging();
    let queue = [...items];

    if (together) {
      const images = items.filter((i) => i.kind !== "pdf");
      queue = items.filter((i) => i.kind === "pdf");
      let current = null;
      try {
        const blob = await Files.imagesToPdf(images.map((i) => ({ blob: i.file, kind: i.kind })), (i) => {
          if (stop) throw new Files.FileError("");
          if (current) { current.progress = `${i}쪽에 넣음`; updateRow(current); }
          current = images[i];
          current.progress = "변환 중…";
          updateRow(current);
        });
        current.progress = `${images.length}쪽에 넣음`;
        merged = { name: Files.unique(used, `${Files.baseName(images[0].file.name)} 외 ${images.length - 1}장`, "pdf"), blob };
      } catch (e) {
        if (!stop && current) { current.progress = ""; current.error = reason(e); }
      }
    }

    for (const item of queue) {
      if (stop) break;
      item.progress = "변환 중…";
      updateRow(item);
      try { item.outputs = await convertOne(item, to, used); } catch (e) { console.error(e); item.error = reason(e); }
      item.progress = "";
      updateRow(item);
    }

    if (stop) { reset(); say("변환을 멈췄어요."); return; }
    state = "done";
    render();
    const failed = items.filter((i) => i.error).length;
    if (together && !merged) say("합치지 못했어요. 문제가 있는 파일을 빼고 다시 해 주세요.", true);
    else if (failed) say(`${failed}개는 바꾸지 못했어요.`, true);
    else say(merged ? `PDF 한 개로 합쳤어요. ${Files.size(merged.blob.size)}` : "다 바꿨어요.");
  }

  async function download(outputs, zipName) {
    try {
      if (outputs.length === 1) Files.save(outputs[0].blob, outputs[0].name);
      else Files.save(await Files.zip(outputs), `${zipName}.zip`);
    } catch (e) { say(reason(e), true); }
  }

  go.addEventListener("click", () => {
    if (state === "working") { stop = true; go.textContent = "멈추는 중…"; }
    else if (state === "done" && results().length) download(results(), "변환한 파일");
    else work();
  });
  clear.addEventListener("click", () => { items = []; formatTouched = false; reset(); picker.focus(); });
  picker.addEventListener("change", () => { const files = [...picker.files]; picker.value = ""; add(files); });
  format.addEventListener("change", () => { formatTouched = true; reset(); });
  merge.addEventListener("change", reset);

  // 화면 어디에 놓아도 받는다.
  const hasFiles = (e) => !view.hidden && e.dataTransfer?.types.includes("Files");
  addEventListener("dragover", (e) => { if (hasFiles(e)) { e.preventDefault(); drop.classList.add("is-over"); } });
  addEventListener("dragleave", (e) => { if (!e.relatedTarget) drop.classList.remove("is-over"); });
  addEventListener("drop", (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    drop.classList.remove("is-over");
    add(e.dataTransfer.files);
  });

  render();
});
