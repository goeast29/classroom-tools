// PDF 의 쪽을 떼어 새 PDF 로 묶는다. (pdf-lib)
// 쪽을 그대로 옮기면 목차 링크를 따라 다른 쪽까지 파일 안에 숨어 들어간다.
// 학생별로 나눈 파일에 다른 학생의 쪽이 남지 않도록, 옮기기 전에 다른 쪽을 가리키는 것을 모두 떼어 낸다.
window.PdfPages = (() => {
  async function load(blob) {
    const L = await Files.loadPdfLib();
    let doc;
    try { doc = await L.PDFDocument.load(await blob.arrayBuffer(), { updateMetadata: false }); } catch (e) {
      throw new Files.FileError(/encrypt/i.test(e?.message) ? "암호가 걸린 PDF예요. 암호를 푼 뒤 다시 넣어 주세요." : "파일이 손상됐거나 읽을 수 없는 PDF예요.");
    }
    let count = 0;
    try { count = doc.getPageCount(); } catch { /* 쪽 목록이 깨진 파일 */ }
    if (!count) throw new Files.FileError("파일이 손상됐거나 읽을 수 없는 PDF예요.");
    return doc;
  }

  // 써넣은 글자가 사라지지 않게, 입력 칸은 종이에 찍힌 글자로 바꾼다.
  async function open(blob) {
    let doc = await load(blob);
    const form = doc.catalog.lookup(PDFLib.PDFName.of("AcroForm"));
    if (form) try { doc.getForm().flatten({ updateFieldAppearances: false }); } catch { doc = await load(blob); }
    detach(doc);
    return { doc, count: doc.getPageCount() };
  }

  const N = (s) => PDFLib.PDFName.of(s);

  function annotations(page) {
    const list = page.node.lookup(N("Annots"));
    return list instanceof PDFLib.PDFArray ? list : null;
  }

  // 같은 파일 안의 쪽을 가리키는 링크는 쪽 번호로 바꿔 두고, 새 파일에 그 쪽이 있으면 다시 잇는다.
  function detach(doc) {
    const { PDFDict, PDFArray, PDFRef, PDFNumber } = PDFLib;
    const number = new Map(doc.getPages().map((p, i) => [p.ref, i]));
    for (const page of doc.getPages()) {
      for (const key of ["B", "StructParents", "AA", "Thumb", "PieceInfo"]) page.node.delete(N(key));
      const list = annotations(page);
      for (let i = (list?.size() ?? 0) - 1; i >= 0; i--) {
        const note = list.lookup(i);
        if (!(note instanceof PDFDict)) { list.remove(i); continue; }
        for (const key of ["P", "AA", "StructParent"]) note.delete(N(key));
        const action = note.lookup(N("A"));
        if (action instanceof PDFDict) action.delete(N("Next"));
        const inside = action instanceof PDFDict && action.lookup(N("S")) === N("GoTo");
        const place = inside ? action.lookup(N("D")) : note.lookup(N("Dest"));
        if (place instanceof PDFArray && place.size() && place.get(0) instanceof PDFRef) {
          const to = number.get(place.get(0));
          if (to === undefined) { list.remove(i); continue; }
          const next = place.clone(doc.context);
          next.set(0, PDFNumber.of(to));
          note.set(N("Dest"), next);
          note.delete(N("A"));
        }
      }
    }
  }

  // parts: [{ doc, pages: [0부터 센 쪽 번호] }] 를 차례로 이어 한 PDF 로 만든다.
  async function build(parts, onStep) {
    const { PDFDocument, PDFArray, PDFNumber } = PDFLib;
    const out = await PDFDocument.create();
    for (const [n, { doc, pages }] of parts.entries()) {
      onStep?.(n);
      const copies = await out.copyPages(doc, pages), at = new Map(pages.map((p, i) => [p, copies[i].ref]));
      for (const page of copies) {
        out.addPage(page);
        const list = annotations(page);
        for (let i = (list?.size() ?? 0) - 1; i >= 0; i--) {
          const note = list.lookup(i), place = note.lookup(N("Dest"));
          if (!(place instanceof PDFArray) || !(place.lookup(0) instanceof PDFNumber)) continue;
          const to = at.get(place.lookup(0).asNumber());
          if (to) place.set(0, to); else list.remove(i);
        }
      }
    }
    return new Blob([await out.save()], { type: "application/pdf" });
  }

  // "1-3, 5" 를 [1, 2, 3, 5] 로. 잘못 썼으면 null
  function parse(text, count) {
    const found = new Set();
    for (const part of text.replace(/쪽/g, "").replace(/\s*[-~–]\s*/g, "-").split(/[\s,]+/).filter(Boolean)) {
      const m = part.match(/^(\d{1,5})(?:-(\d{1,5}))?$/);
      if (!m) return null;
      const a = Number(m[1]), b = Number(m[2] ?? m[1]);
      if (Math.min(a, b) < 1 || Math.max(a, b) > count) return null;
      for (let n = Math.min(a, b); n <= Math.max(a, b); n++) found.add(n);
    }
    return [...found].sort((a, b) => a - b);
  }

  // [1, 2, 3, 5] 를 "1-3, 5" 로
  function write(numbers, comma = ", ") {
    const runs = [];
    for (const n of numbers) {
      const last = runs.at(-1);
      if (last && last[1] === n - 1) last[1] = n; else runs.push([n, n]);
    }
    return runs.map(([a, b]) => (a === b ? `${a}` : `${a}-${b}`)).join(comma);
  }

  return { open, build, parse, write };
})();
