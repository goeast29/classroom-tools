// 파일을 다루는 도구들이 함께 쓰는 부품. 모든 처리는 브라우저 안에서 하고 파일을 어디에도 보내지 않는다.
window.Files = (() => {
  const vendor = (path) => new URL(`assets/vendor/${path}`, document.baseURI).href;
  const scripts = {};

  // 화면에 그대로 보여줄 수 있는 오류
  class FileError extends Error {}

  // 큰 라이브러리는 처음 필요할 때만 불러온다.
  function loadScript(path, globalName) {
    scripts[path] ??= new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = vendor(path);
      s.onload = () => resolve(window[globalName]);
      s.onerror = () => { delete scripts[path]; s.remove(); reject(new FileError("변환 기능을 불러오지 못했어요. 인터넷 연결을 확인해 주세요.")); };
      document.head.append(s);
    });
    return scripts[path];
  }
  const loadPdfLib = () => loadScript("pdf-lib/pdf-lib.min.js", "PDFLib");
  const loadZip = () => loadScript("fflate/fflate.js", "fflate");

  let pdfjs = null;
  async function loadPdfJs() {
    if (location.protocol === "file:") throw new FileError("PDF는 인터넷 주소로 열었을 때만 바꿀 수 있어요.");
    try {
      pdfjs ??= await import(vendor("pdfjs/pdf.min.mjs"));
    } catch { throw new FileError("변환 기능을 불러오지 못했어요. 인터넷 연결을 확인해 주세요."); }
    pdfjs.GlobalWorkerOptions.workerSrc = vendor("pdfjs/pdf.worker.min.mjs");
    return pdfjs;
  }

  // 확장자가 틀린 파일도 있어서 앞부분 내용으로 종류를 알아낸다. 모르면 null
  async function sniff(file) {
    const b = new Uint8Array(await file.slice(0, 1024).arrayBuffer());
    const text = String.fromCharCode(...b);
    if (b[0] === 0xff && b[1] === 0xd8) return "jpg";
    if (text.startsWith("\x89PNG")) return "png";
    if (text.startsWith("GIF8")) return "gif";
    if (text.startsWith("BM")) return "bmp";
    if (text.startsWith("RIFF") && text.slice(8, 12) === "WEBP") return "webp";
    if (text.includes("%PDF-")) return "pdf";
    if (text.slice(4, 8) === "ftyp") {
      const brands = text.slice(8, 64);
      if (/avi[fs]/.test(brands)) return "avif";
      if (/hei[cxms]|hev[cxms]|mif1|msf1/.test(brands)) return "heic";
    }
    return null;
  }

  // 사진을 읽는다. 휴대폰 사진의 회전 정보도 반영된다.
  async function decode(blob, kind) {
    try { return await createImageBitmap(blob); } catch { /* 이 브라우저가 못 읽는 형식 */ }
    if (kind !== "heic") throw new FileError("파일이 손상됐거나 읽을 수 없는 사진이에요.");
    const heicTo = await loadScript("heic-to/heic-to.js", "HeicTo");
    try { return await heicTo({ blob, type: "bitmap" }); } catch { throw new FileError("파일이 손상됐거나 읽을 수 없는 HEIC 사진이에요."); }
  }

  const MIME = { jpg: "image/jpeg", png: "image/png", webp: "image/webp" };

  async function encode(canvas, format, quality = 0.92) {
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, MIME[format], quality));
    if (!blob) throw new FileError("크기가 너무 커서 바꿀 수 없어요.");
    if (blob.type !== MIME[format]) throw new FileError("이 브라우저에서는 이 형식으로 바꿀 수 없어요.");
    return blob;
  }

  function newCanvas(width, height, white) {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    if (white) {
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, width, height);
    }
    return canvas;
  }

  async function imageTo(blob, kind, format) {
    const bitmap = await decode(blob, kind);
    const canvas = newCanvas(bitmap.width, bitmap.height, format === "jpg");   // JPG 는 투명이 없어 흰 바탕을 깐다
    canvas.getContext("2d").drawImage(bitmap, 0, 0);
    bitmap.close();
    try { return await encode(canvas, format); } finally { canvas.width = canvas.height = 0; }
  }

  // JPG 의 회전 정보(EXIF). 1 이면 그대로, 정보가 없어도 1
  function jpegOrientation(bytes) {
    const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    try {
      for (let at = 2; v.getUint8(at) === 0xff;) {
        const marker = v.getUint8(at + 1), size = v.getUint16(at + 2);
        if (marker === 0xda) break;
        if (marker === 0xe1 && v.getUint32(at + 4) === 0x45786966) {
          const tiff = at + 10, little = v.getUint16(tiff) === 0x4949;
          const dir = tiff + v.getUint32(tiff + 4, little);
          for (let i = 0; i < v.getUint16(dir, little); i++) {
            const entry = dir + 2 + i * 12;
            if (v.getUint16(entry, little) === 0x0112) return v.getUint16(entry + 8, little);
          }
        }
        at += 2 + size;
      }
    } catch { /* 정보가 잘렸으면 없는 것으로 본다 */ }
    return 1;
  }

  // JPG 에서 촬영 위치, 날짜, 기종 같은 정보를 뗀다. 화질은 그대로다. 색을 정하는 정보(APP0, ICC, Adobe)만 남긴다.
  // 사진 끝에 덧붙은 것(움직이는 사진, 작은 사진)에도 위치가 들어 있어 함께 버린다. 짜임새를 알 수 없으면 null
  function bareJpeg(b) {
    const keep = [b.subarray(0, 2)];
    for (let at = 2; at + 4 <= b.length;) {
      if (b[at] !== 0xff) return null;
      const marker = b[at + 1];
      if (marker === 0xff) { at++; continue; }   // 채움 바이트
      if (marker === 0xd9) { keep.push(b.subarray(at, at + 2)); return new Blob(keep, { type: MIME.jpg }); }
      let end = at + 2 + (b[at + 2] << 8 | b[at + 3]);
      const icc = marker === 0xe2 && String.fromCharCode(...b.subarray(at + 4, at + 15)) === "ICC_PROFILE";
      if (marker === 0xda) while (end + 1 < b.length && !(b[end] === 0xff && b[end + 1] !== 0 && b[end + 1] !== 0xff && (b[end + 1] < 0xd0 || b[end + 1] > 0xd7))) end++;
      if (marker < 0xe0 || marker === 0xe0 || marker === 0xee || icc) { if (marker !== 0xfe) keep.push(b.subarray(at, end)); }
      if (marker === 0xda && b[end + 1] === 0xd9) { keep.push(b.subarray(end, end + 2)); return new Blob(keep, { type: MIME.jpg }); }
      at = end;
    }
    return null;
  }

  // JPG 에서 촬영 정보만 뗀 것. 사진이 돌아가 보이지 않게 회전 정보는 남긴다. 뗄 것이 없으면 null
  async function cleanJpeg(blob) {
    const bytes = new Uint8Array(await blob.arrayBuffer()), turn = jpegOrientation(bytes), bare = bareJpeg(bytes);
    if (!bare) return imageTo(blob, "jpg", "jpg");   // 짜임새를 알 수 없으면 새로 만든다
    if (bare.size === bytes.length) return null;
    if (turn < 2 || turn > 8) return bare;
    const exif = new Uint8Array([0xff, 0xe1, 0, 34, 0x45, 0x78, 0x69, 0x66, 0, 0, 0x4d, 0x4d, 0, 42, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, turn, 0, 0, 0, 0, 0, 0]);
    return bare.size + exif.length === bytes.length ? null : new Blob([bare.slice(0, 2), exif, bare.slice(2)], { type: MIME.jpg });
  }

  // 사진 여러 장을 A4 한 장에 하나씩 담은 PDF 로 만든다.
  async function imagesToPdf(sources, onStep) {
    const { PDFDocument } = await loadPdfLib();
    const doc = await PDFDocument.create();
    for (const [i, { blob, kind, lossless }] of sources.entries()) {
      onStep?.(i);
      let image = null;
      if (kind === "png" && lossless) image = await doc.embedPng(await blob.arrayBuffer());
      else if (kind === "jpg") {
        const bytes = new Uint8Array(await blob.arrayBuffer());
        // 회전이 없는 JPG 는 화질 손실 없이, 촬영 정보만 떼고 넣는다.
        const bare = jpegOrientation(bytes) === 1 ? bareJpeg(bytes) : null;
        if (bare) image = await doc.embedJpg(await bare.arrayBuffer()).catch(() => null);
      }
      image ??= await doc.embedJpg(await (await imageTo(blob, kind, "jpg")).arrayBuffer());
      const [short, long] = [595.28, 841.89];
      const [w, h] = image.width > image.height ? [long, short] : [short, long];
      const scale = Math.min(w / image.width, h / image.height);
      const page = doc.addPage([w, h]);
      page.drawImage(image, { width: image.width * scale, height: image.height * scale,
        x: (w - image.width * scale) / 2, y: (h - image.height * scale) / 2 });
    }
    return new Blob([await doc.save()], { type: "application/pdf" });
  }

  // PDF 를 열어 쪽마다 캔버스를 넘겨준다. each 가 false 를 돌려주면 멈춘다.
  async function eachPdfPage(blob, dpi, each) {
    const lib = await loadPdfJs();
    const task = lib.getDocument({ data: await blob.arrayBuffer(), cMapUrl: vendor("pdfjs/cmaps/"), cMapPacked: true,
      standardFontDataUrl: vendor("pdfjs/standard_fonts/"), wasmUrl: vendor("pdfjs/wasm/"), iccUrl: vendor("pdfjs/iccs/") });
    try {
      let doc;
      try { doc = await task.promise; } catch (e) {
        throw new FileError(e?.name === "PasswordException" ? "암호가 걸린 PDF예요. 암호를 푼 뒤 다시 넣어 주세요." : "파일이 손상됐거나 읽을 수 없는 PDF예요.");
      }
      for (let n = 1; n <= doc.numPages; n++) {
        const page = await doc.getPage(n);
        const size = page.getViewport({ scale: 1 });
        // 아주 큰 도면도 휴대폰에서 열리도록 1600만 화소를 넘기지 않는다.
        const scale = Math.min(dpi / 72, Math.sqrt(16e6 / (size.width * size.height)));
        const viewport = page.getViewport({ scale });
        const canvas = newCanvas(Math.round(viewport.width), Math.round(viewport.height), true);
        // intent 가 print 여야 다른 탭을 보고 있어도 멈추지 않는다.
        await page.render({ canvas, viewport, intent: "print" }).promise;
        const goOn = await each(canvas, n, doc.numPages);
        canvas.width = canvas.height = 0;
        page.cleanup();
        if (goOn === false) break;
      }
    } finally { task.destroy(); }
  }

  // 목록에 보일 작은 그림의 주소. 만들 수 없으면 null. HEIC 는 푸는 데 오래 걸려 만들지 않는다.
  async function look(blob, kind) {
    const SIDE = 144, small = (source, w, h) => {
      const s = Math.max(SIDE / w, SIDE / h), canvas = newCanvas(SIDE, SIDE, true), ctx = canvas.getContext("2d");
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(source, (SIDE - w * s) / 2, kind === "pdf" ? 0 : (SIDE - h * s) / 2, w * s, h * s);
      return encode(canvas, "jpg", 0.85);
    };
    try {
      let made = null;
      if (kind === "pdf") await eachPdfPage(blob, 40, async (canvas) => { made = await small(canvas, canvas.width, canvas.height); return false; });
      else if (kind !== "heic") { const bitmap = await createImageBitmap(blob); made = await small(bitmap, bitmap.width, bitmap.height); bitmap.close(); }
      return made && URL.createObjectURL(made);
    } catch { return null; }
  }

  async function zip(outputs) {
    const { zipSync } = await loadZip();
    const entries = {};
    for (const { name, blob } of outputs) entries[name] = new Uint8Array(await blob.arrayBuffer());
    return new Blob([zipSync(entries, { level: 0 })], { type: "application/zip" });   // 사진과 PDF 는 이미 압축돼 있다
  }

  function save(blob, name) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  }

  // 붙여넣은 파일. 엑셀 칸처럼 글자와 그림이 함께 복사된 것을 글 쓰는 칸에 붙이면 글자로 들어가게 빈 목록을 준다.
  function pasted(e) {
    const writing = e.target.matches?.("textarea, input[type=text]") && e.clipboardData?.types.includes("text/plain");
    return writing ? [] : [...(e.clipboardData?.files || [])];
  }

  return {
    pasted, FileError, loadScript, loadPdfLib, loadZip, sniff, decode, newCanvas, encode, imageTo, cleanJpeg, imagesToPdf, eachPdfPage, look, zip, save,
    baseName: (name) => name.normalize("NFC").replace(/\.[^.]*$/, "") || "파일",
    size: (n) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))}KB` : `${(n / 1024 / 1024).toFixed(1)}MB`),
    // 같은 이름이 있으면 (2), (3)을 붙인다.
    unique(used, base, ext) {
      let name = `${base}.${ext}`;
      for (let n = 2; used.has(name.toLowerCase()); n++) name = `${base} (${n}).${ext}`;
      used.add(name.toLowerCase());
      return name;
    },
  };
})();
