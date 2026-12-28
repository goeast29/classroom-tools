// PDF 합치기·나누기
App.register("pdf", () => {
  const box = document.querySelector("[data-pdf]");
  const THUMB_DPI = 30;
  let mode, way, tool, items = [], working = false;   // mode, way 는 화면이 만들어진 뒤에 채운다
  let shown = null, drawing = 0;                      // 쪽 그림을 보여주고 있는 파일

  const merging = () => !mode || mode.value === "merge";
  const picking = () => !merging() && way.value === "pick";
  const $ = (name) => box.querySelector(`[data-pd-${name}]`);

  // 파일은 한 번만 연다. 사진은 A4 한 쪽짜리 PDF 로 바꿔 연다.
  const open = (item) => (item.pdf ??= (async () => PdfPages.open(item.kind === "pdf" ? item.file : await Files.imagesToPdf([{ blob: item.file, kind: item.kind }])))());

  function every() {
    const n = Number($("every").value.trim());
    return Number.isInteger(n) && n > 0 ? n : 0;
  }
  // 고른 쪽. 여러 파일이면 쪽수가 가장 많은 파일에 맞춘다.
  const most = () => Math.max(0, ...items.map((i) => i.count || 0));
  const picked = () => PdfPages.parse($("pick").value, most() || 99999);

  function problem() {
    if (!items.length) return "";
    if (merging()) return items.length < 2 ? "파일을 하나 더 넣어 주세요." : "";
    if (way.value === "every") return every() ? "" : "몇 쪽씩 나눌지 숫자로 써 주세요.";
    if (way.value === "pick") {
      const list = picked();
      if (!list) return most() ? `1부터 ${most()}까지 쓸 수 있어요. 예: 1-3, 5` : "쪽 번호를 올바르게 써 주세요. 예: 1-3, 5";
      return list.length ? "" : "남길 쪽을 골라 주세요.";
    }
    return "";
  }

  // ---- 쪽 그림 ----
  function paintPages() {
    const grid = $("pages"), on = new Set(picked() || []);
    grid.querySelectorAll("button").forEach((b, i) => { b.setAttribute("aria-pressed", on.has(i + 1)); b.disabled = working; });
  }

  async function showPages() {
    const only = picking() && items.length === 1 && items[0].kind === "pdf" ? items[0] : null, grid = $("pages");
    grid.hidden = !only;
    if (only === shown) { paintPages(); return; }
    const mine = ++drawing;
    shown = only;
    grid.querySelectorAll("img").forEach((i) => URL.revokeObjectURL(i.src));
    grid.replaceChildren();
    if (!only) return;
    try {
      const { count } = await open(only);
      if (mine !== drawing) return;
      grid.replaceChildren(...Array.from({ length: count }, (_, i) => {
        const b = document.createElement("button");
        b.type = "button";
        b.innerHTML = `<span class="pages__paper"></span><span>${i + 1}<span class="hide">쪽</span></span>`;
        b.addEventListener("click", () => {
          const on = new Set(picked() || []);
          if (!on.delete(i + 1)) on.add(i + 1);
          $("pick").value = PdfPages.write([...on].sort((x, y) => x - y));
          tool.reset();
        });
        return b;
      }));
      paintPages();
      await Files.eachPdfPage(only.file, THUMB_DPI, async (canvas, n) => {
        if (mine !== drawing) return false;
        const img = document.createElement("img");
        img.alt = "";
        img.src = URL.createObjectURL(await Files.encode(canvas, "jpg", 0.8));
        if (mine !== drawing) { URL.revokeObjectURL(img.src); return false; }
        grid.children[n - 1]?.firstElementChild.replaceChildren(img);
      });
    } catch (e) {
      console.warn("쪽 그림을 그리지 못함", e);   // 그림이 없어도 번호로 고를 수 있다
    }
  }

  const options = {
    id: "pd",
    action: () => (merging() ? "합치기" : way.value === "pick" ? "고른 쪽만 떼어 내기" : "나누기"),
    zipName: () => (merging() ? "합친 파일" : items.length === 1 ? `${Files.baseName(items[0].file.name)}_나눔` : "나눈 파일"),
    formats: "PDF, 사진",
    controls: `
      ${App.choiceHtml("pd-mode", "할 일", [["merge", "합치기"], ["split", "나누기"]], "merge")}
      <div class="controls" data-pd-split hidden>
        ${App.choiceHtml("pd-way", "나누는 방법", [["each", "한 쪽씩"], ["every", "여러 쪽씩"], ["pick", "고른 쪽만"]], "each")}
        <div class="field field--row" data-pd-every-box><label for="pd-every">한 파일에 넣을 쪽수</label><input id="pd-every" data-pd-every type="text" inputmode="numeric" autocomplete="off" maxlength="4" value="2"></div>
        <div class="field" data-pd-pick-box><label for="pd-pick">남길 쪽</label><input id="pd-pick" data-pd-pick type="text" autocomplete="off" spellcheck="false" placeholder="예: 1-3, 5"></div>
      </div>`,
    below: `<div class="pages" data-pd-pages role="group" aria-label="남길 쪽 고르기" hidden></div>`,
    accepts: () => true,
    ordered: (list) => merging() && list.length > 1,
    problem,
    added(list) {
      // 쪽수를 알아내 목록에 적는다.
      for (const item of list) if (item.kind === "pdf" && !item.pdf) open(item).then(({ count }) => {
        item.count = count;
        item.about = `${count}쪽`;
        tool.refresh();
      }, () => {});
    },

    update(state) {
      ({ items, working } = state);
      if (!mode) return;
      $("split").hidden = merging();
      $("every-box").hidden = way.value !== "every";
      $("pick-box").hidden = way.value !== "pick";
      showPages();
    },

    // 합치기: 한 개라도 읽지 못하면 합치지 않는다. 빠진 채로 합쳐진 것을 모르고 쓰면 안 된다.
    async together(list, { used, step, fill, stopped }) {
      const parts = [];
      let current = null;
      try {
        for (const [i, item] of list.entries()) {
          current = item;
          stopped();
          step(current, "처리 중…");
          const { doc, count } = await open(current);
          parts.push({ doc, pages: Array.from({ length: count }, (_, n) => n) });
          step(current, "");
          fill((i + 1) / (list.length * 2));
        }
        current = null;
        const blob = await PdfPages.build(parts, (n) => { stopped(); fill(0.5 + (n + 1) / (parts.length * 2)); });
        let from = 1;
        list.forEach((item, i) => {
          const to = from + parts[i].pages.length - 1;
          item.result = from === to ? `${from}쪽` : `${from}-${to}쪽`;
          from = to + 1;
        });
        return { output: { name: Files.unique(used, `${Files.baseName(list[0].file.name)} 외 ${list.length - 1}개`, "pdf"), blob, pages: from - 1 }, rest: [] };
      } catch (e) {
        if (e instanceof FileTool.Stopped) throw e;
        console.error(e);
        if (current) { current.error = FileTool.reason(e); step(current, ""); }
        return { output: null, rest: [] };
      }
    },

    async run(item, { used, step, stopped }) {
      if (item.kind !== "pdf") throw new Files.FileError("사진은 나눌 쪽이 없어요. 빼 주세요.");
      const { doc, count } = await open(item), base = Files.baseName(item.file.name), groups = [];
      if (way.value === "pick") {
        const list = picked().filter((n) => n <= count);
        if (!list.length) throw new Files.FileError(`${count}쪽까지 있어서 고른 쪽이 없어요.`);
        groups.push(list);
      } else {
        const size = way.value === "each" ? 1 : every();
        for (let n = 1; n <= count; n += size) groups.push(Array.from({ length: Math.min(size, count - n + 1) }, (_, i) => n + i));
      }
      const outputs = [], digits = String(count).length;
      for (const [i, list] of groups.entries()) {
        stopped();
        if (groups.length > 1) step(`${i + 1}/${groups.length}개`);
        const pad = (n) => String(n).padStart(digits, "0");
        const short = way.value === "pick" ? PdfPages.write(list, ",") : list.length > 1 ? `${pad(list[0])}-${pad(list.at(-1))}` : pad(list[0]);
        const name = Files.unique(used, `${base}_${short.length > 24 ? "고른 " : short}쪽`, "pdf");
        outputs.push({ name, blob: await PdfPages.build([{ doc, pages: list.map((n) => n - 1) }]) });
        if (i % 5 === 4) await new Promise((resolve) => setTimeout(resolve));   // 멈추기를 누를 틈
      }
      item.result = groups.length > 1 ? `${groups.length}개로 나눔` : way.value === "pick" ? `${groups[0].length}쪽을 떼어 냄` : "한 개뿐이라 그대로예요";
      return outputs;
    },

    summary: (list, merged) => (merged ? [`${merged.pages}쪽으로 합쳤어요`, Files.size(merged.blob.size)]
      : [way.value === "pick" ? "떼어 냈어요" : "다 나눴어요", `PDF ${list.reduce((n, i) => n + i.outputs.length, 0)}개`]),
  };

  tool = FileTool.create(box, options);
  mode = App.choice("pd-mode");
  way = App.choice("pd-way");
  $("pick").addEventListener("input", () => tool.reset());
  $("every").addEventListener("input", () => tool.reset());
  tool.refresh();
});
