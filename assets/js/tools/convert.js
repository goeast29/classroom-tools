// 파일 변환
App.register("convert", () => {
  const PDF_DPI = 200;
  const LABEL = { jpg: "JPG", png: "PNG", webp: "WebP", pdf: "PDF" };
  let formatTouched = false;
  let format, merge;   // 화면이 만들어진 뒤에 채운다

  const images = (items) => items.filter((i) => i.kind !== "pdf");
  const total = (outputs) => outputs.reduce((sum, o) => sum + o.blob.size, 0);
  const box = document.querySelector("[data-convert]");

  const options = {
    id: "cv",
    action: "변환하기",
    zipName: "변환한 파일",
    formats: "JPG, PNG, WebP, HEIC, GIF, BMP, AVIF, PDF",
    controls: `
      ${App.choiceHtml("cv-format", "바꿀 형식", [["jpg", "JPG"], ["png", "PNG"], ["webp", "WebP"], ["pdf", "PDF"]], "jpg")}
      <label class="check"><input type="checkbox" id="cv-merge" checked> PDF 한 개로 합치기</label>`,
    accepts: () => true,
    ordered: (items) => Boolean(format) && format.value === "pdf" && merge.checked && images(items).length > 1,
    update({ items }) { if (format) merge.parentElement.hidden = format.value !== "pdf" || images(items).length < 2; },
    added(items) { if (!formatTouched) format.value = items.every((i) => i.kind === "jpg") ? "pdf" : "jpg"; },
    cleared() { formatTouched = false; },
    summary: (items, merged) => (merged ? ["PDF 한 개로 합쳤어요", Files.size(merged.blob.size)] : ["다 바꿨어요", Files.size(total(items.flatMap((i) => i.outputs)))]),

    async run(item, { used, step, stopped }) {
      const to = format.value, base = Files.baseName(item.file.name);
      if (item.kind === to) {
        const clean = to === "jpg" ? await Files.cleanJpeg(item.file) : null;
        item.to = (clean || item.file).size;
        item.result = clean ? "이미 JPG라 촬영 위치 같은 정보만 지웠어요" : `이미 ${LABEL[to]}라 그대로예요`;
        return [{ name: Files.unique(used, base, to), blob: clean || item.file }];
      }
      let outputs = [];
      if (to === "pdf") outputs = [{ name: Files.unique(used, base, "pdf"), blob: await Files.imagesToPdf([{ blob: item.file, kind: item.kind }]) }];
      else if (item.kind !== "pdf") outputs = [{ name: Files.unique(used, base, to), blob: await Files.imageTo(item.file, item.kind, to) }];
      else await Files.eachPdfPage(item.file, PDF_DPI, async (canvas, n, count) => {
        stopped();
        const number = String(n).padStart(String(count).length, "0");
        outputs.push({ name: Files.unique(used, count > 1 ? `${base}_${number}` : base, to), blob: await Files.encode(canvas, to) });
        step(`${n}/${count}쪽`);
      });
      item.to = total(outputs);
      item.result = `${LABEL[item.kind] || item.kind.toUpperCase()} → ${LABEL[to]}${outputs.length > 1 ? ` ${outputs.length}장` : ""}`;
      return outputs;
    },

    // 사진 여러 장을 PDF 한 개로
    async together(items, { used, step, fill, stopped }) {
      const group = images(items), rest = items.filter((i) => i.kind === "pdf");
      let current = null;
      try {
        const blob = await Files.imagesToPdf(group.map((i) => ({ blob: i.file, kind: i.kind })), (i) => {
          stopped();
          if (current) { step(current, `${i}쪽에 넣음`); fill(i / items.length); }
          current = group[i];
          step(current, "처리 중…");
        });
        step(current, `${group.length}쪽에 넣음`);
        fill(group.length / items.length);
        return { output: { name: Files.unique(used, `${Files.baseName(group[0].file.name)} 외 ${group.length - 1}장`, "pdf"), blob }, rest };
      } catch (e) {
        if (e instanceof FileTool.Stopped) throw e;
        if (current) { current.error = FileTool.reason(e); step(current, ""); }
        return { output: null, rest };
      }
    },
  };

  FileTool.create(box, options);
  format = App.choice("cv-format");
  merge = document.getElementById("cv-merge");
  format.addEventListener("change", () => { formatTouched = true; });
  options.update({ items: [] });
});
