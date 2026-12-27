// 사진과 PDF 의 용량을 줄인다. 줄어들지 않으면 null 을 돌려준다.
window.Shrink = (() => {
  // side: 긴 쪽의 최대 화소, quality: JPG·WebP 화질
  const LEVELS = {
    low: { image: { side: 3200, quality: 0.85 }, pdf: { side: 2600, quality: 0.8 } },
    mid: { image: { side: 2000, quality: 0.75 }, pdf: { side: 1800, quality: 0.7 } },
    high: { image: { side: 1280, quality: 0.6 }, pdf: { side: 1200, quality: 0.55 } },
  };

  function fit(source, width, height, side, white) {
    const scale = Math.min(1, side / Math.max(width, height));
    const canvas = Files.newCanvas(Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale)), white);
    const ctx = canvas.getContext("2d");
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
    return canvas;
  }

  // 색을 256개로 줄인 PNG. 글자나 그림이 든 화면 갈무리에 알맞다.
  async function smallPng(canvas) {
    const fflate = await Files.loadZip();
    window.pako ??= { deflate: (d) => fflate.zlibSync(d, { level: 9 }), inflate: (d) => fflate.unzlibSync(d) };   // UPNG 이 찾는 압축 함수
    const UPNG = await Files.loadScript("upng/UPNG.js", "UPNG");
    const { data } = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height);
    return new Blob([UPNG.encode([data.buffer], canvas.width, canvas.height, 256)], { type: "image/png" });
  }

  function isOpaque(canvas) {
    const { data } = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height);
    for (let i = 3; i < data.length; i += 4) if (data[i] < 255) return false;
    return true;
  }

  const pause = () => new Promise((resolve) => setTimeout(resolve));   // 화면이 멈추지 않게 틈을 준다

  // 사진은 한 번만 읽고 세 단계를 모두 만든다. 결과: { low, mid, high }, 저마다 { blob, ext } 또는 null
  async function image(file, kind, stopped) {
    const bitmap = await Files.decode(file, kind), results = {}, pngs = {};
    try {
      let opaque = kind === "jpg" || null;
      for (const [level, { image: { side, quality } }] of Object.entries(LEVELS)) {
        await pause();
        stopped();
        const canvas = fit(bitmap, bitmap.width, bitmap.height, side, false), tries = [];
        if (kind === "webp") tries.push({ blob: await Files.encode(canvas, "webp", quality), ext: "webp" });
        else {
          opaque ??= isOpaque(canvas);
          if (opaque) tries.push({ blob: await Files.encode(canvas, "jpg", quality), ext: "jpg" });
          // 색을 줄인 PNG 는 크기가 같으면 결과도 같으므로 다시 만들지 않는다.
          if (kind === "png" || !opaque) tries.push({ blob: pngs[canvas.width] ??= await smallPng(canvas), ext: "png" });
        }
        canvas.width = canvas.height = 0;
        const best = tries.sort((a, b) => a.blob.size - b.blob.size)[0];
        results[level] = best.blob.size < file.size ? best : null;
      }
    } finally { bitmap.close(); }
    return results;
  }

  // ---- PDF: 글자와 그림은 그대로 두고, 안에 든 사진만 다시 압축한다. ----

  // JPG 의 색 채널 수. 모르면 0
  function jpegChannels(b) {
    for (let at = 2; at + 9 < b.length && b[at] === 0xff;) {
      const marker = b[at + 1];
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) return b[at + 9];
      at += 2 + (b[at + 2] << 8 | b[at + 3]);
    }
    return 0;
  }

  // PDF 는 사진 속 회전 정보(EXIF)를 무시하므로, 돌아가지 않게 그 부분을 떼고 읽는다.
  function withoutExif(b) {
    const keep = [b.subarray(0, 2)];
    let at = 2;
    while (at + 4 < b.length && b[at] === 0xff && b[at + 1] !== 0xda) {
      const end = at + 2 + (b[at + 2] << 8 | b[at + 3]);
      if (b[at + 1] !== 0xe1) keep.push(b.subarray(at, end));
      at = end;
    }
    keep.push(b.subarray(at));
    return new Blob(keep, { type: "image/jpeg" });
  }

  // 사진을 글자로 감싼 방식(ASCII85)을 푼다.
  function ascii85(b) {
    const out = new Uint8Array(b.length * 4);   // 'z' 하나가 4바이트가 될 수 있다
    let size = 0, value = 0, n = 0;
    const flush = (count) => { for (let i = 0; i < count; i++) out[size++] = Math.floor(value / 256 ** (3 - i)) & 255; value = n = 0; };
    for (const c of b) {
      if (c === 0x7e) break;                             // ~> 끝
      if (c === 0x7a && n === 0) { flush(4); continue; } // z
      if (c < 0x21 || c > 0x75) continue;                // 줄바꿈 등
      value = value * 85 + (c - 0x21);
      if (++n === 5) flush(4);
    }
    if (n > 1) {
      const count = n - 1;
      for (; n < 5; n++) value = value * 85 + 84;
      flush(count);
    }
    return out.slice(0, size);
  }

  // PNG 방식 예측(predictor 10 이상)을 풀어 원래 화소로 되돌린다.
  function unfilter(data, rowBytes, rows, bpp) {
    const out = new Uint8Array(rowBytes * rows);
    for (let y = 0, from = 0; y < rows; y++) {
      const type = data[from++], row = y * rowBytes;
      for (let x = 0; x < rowBytes; x++) {
        const a = x >= bpp ? out[row + x - bpp] : 0, b = y ? out[row - rowBytes + x] : 0, c = x >= bpp && y ? out[row - rowBytes + x - bpp] : 0;
        let add = 0;
        if (type === 1) add = a;
        else if (type === 2) add = b;
        else if (type === 3) add = (a + b) >> 1;
        else if (type === 4) {
          const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
          add = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
        }
        out[row + x] = data[from++] + add;
      }
    }
    return out;
  }

  async function pdf(file, level, { step, stopped }) {
    const { side, quality } = LEVELS[level].pdf;
    const L = await Files.loadPdfLib(), fflate = await Files.loadZip();
    const { PDFName, PDFNumber, PDFArray, PDFDict, PDFRawStream, PDFRef } = L;
    const N = (s) => PDFName.of(s);

    let doc;
    try {
      doc = await L.PDFDocument.load(await file.arrayBuffer(), { updateMetadata: false });
    } catch (e) {
      throw new Files.FileError(/encrypt/i.test(e?.message) ? "암호가 걸린 PDF예요. 암호를 푼 뒤 다시 넣어 주세요." : "파일이 손상됐거나 읽을 수 없는 PDF예요.");
    }
    if (!doc.catalog || !(doc.catalog.lookup(N("Pages")) instanceof PDFDict)) throw new Files.FileError("파일이 손상됐거나 읽을 수 없는 PDF예요.");
    // 고쳐 쓰면 전자서명이 깨지므로 건드리지 않는다.
    const flags = doc.catalog.lookup(N("AcroForm"));
    if (flags instanceof PDFDict && flags.lookup(N("SigFlags")) instanceof PDFNumber && flags.lookup(N("SigFlags")).asNumber() & 1)
      throw new Files.FileError("전자서명이 있는 PDF라 줄이지 않았어요.");

    const context = doc.context, masks = new Set(), found = [];
    for (const [ref, object] of context.enumerateIndirectObjects()) {
      if (!(object instanceof PDFRawStream) || object.dict.lookup(N("Subtype")) !== N("Image")) continue;
      for (const key of ["SMask", "Mask"]) {
        const mask = object.dict.get(N(key));
        if (mask instanceof PDFRef) masks.add(mask);
      }
      found.push([ref, object]);
    }
    const targets = found.filter(([ref, o]) => !masks.has(ref) && o.contents.length > 20000);

    const number = (dict, key, otherwise) => { const v = dict.lookup(N(key)); return v instanceof PDFNumber ? v.asNumber() : otherwise; };

    // 색 공간의 채널 수. 안전하게 다룰 수 없는 색이면 0
    function channels(dict) {
      let space = dict.lookup(N("ColorSpace"));
      if (space instanceof PDFArray) {
        const name = space.lookup(0);
        if (name === N("ICCBased")) return number(space.lookup(1).dict, "N", 0);
        space = name;
      }
      if (space === N("DeviceRGB") || space === N("CalRGB")) return 3;
      if (space === N("DeviceGray") || space === N("CalGray")) return 1;
      return 0;
    }

    async function recompress(object) {
      const { dict } = object, width = number(dict, "Width", 0), height = number(dict, "Height", 0), count = channels(dict);
      if (!width || !height || width * height > 1e8 || (count !== 1 && count !== 3)) return null;
      if (dict.has(N("Decode")) || dict.lookup(N("Mask")) instanceof PDFArray || dict.has(N("ImageMask"))) return null;
      const soft = dict.lookup(N("SMask"));
      if (soft?.dict?.has(N("Matte"))) return null;

      const filter = dict.lookup(N("Filter"));
      const filters = filter instanceof PDFArray ? filter.asArray() : [filter];
      let parms = dict.lookup(N("DecodeParms"));
      if (parms instanceof PDFArray) parms = parms.lookup(parms.size() - 1);
      parms = parms instanceof PDFDict ? parms : null;

      let bytes = object.contents;
      while (filters.length > 1) {
        if (filters[0] === N("FlateDecode")) bytes = fflate.unzlibSync(bytes);
        else if (filters[0] === N("ASCII85Decode")) bytes = ascii85(bytes);
        else return null;
        filters.shift();
      }

      let canvas;
      if (filters[0] === N("DCTDecode")) {
        if (parms?.has(N("ColorTransform")) || jpegChannels(bytes) !== count) return null;
        const bitmap = await createImageBitmap(withoutExif(bytes), { colorSpaceConversion: "none" });
        canvas = fit(bitmap, bitmap.width, bitmap.height, side, true);
        bitmap.close();
      } else if (filters[0] === N("FlateDecode") && number(dict, "BitsPerComponent", 0) === 8) {
        const predictor = parms ? number(parms, "Predictor", 1) : 1, rowBytes = width * count;
        if (predictor !== 1 && (predictor < 10 || number(parms, "Colors", 1) !== count || number(parms, "Columns", 1) !== width)) return null;
        let raw = fflate.unzlibSync(bytes);
        if (raw.length < (rowBytes + (predictor > 1 ? 1 : 0)) * height) return null;
        if (predictor > 1) raw = unfilter(raw, rowBytes, height, count);
        const pixels = new ImageData(width, height);
        for (let i = 0, p = 0; i < width * height; i++, p += 4) {
          const at = i * count;
          pixels.data[p] = raw[at];
          pixels.data[p + 1] = raw[count === 3 ? at + 1 : at];
          pixels.data[p + 2] = raw[count === 3 ? at + 2 : at];
          pixels.data[p + 3] = 255;
        }
        const full = Files.newCanvas(width, height, false);
        full.getContext("2d").putImageData(pixels, 0, 0);
        canvas = fit(full, width, height, side, true);
        full.width = full.height = 0;
      } else return null;

      const small = new Uint8Array(await (await Files.encode(canvas, "jpg", quality)).arrayBuffer());
      const next = dict.clone(context);
      next.set(N("Width"), PDFNumber.of(canvas.width));
      next.set(N("Height"), PDFNumber.of(canvas.height));
      canvas.width = canvas.height = 0;
      if (small.length > object.contents.length * 0.9) return null;
      next.set(N("BitsPerComponent"), PDFNumber.of(8));
      next.set(N("Filter"), N("DCTDecode"));
      next.delete(N("DecodeParms"));
      if (count === 1) next.set(N("ColorSpace"), N("DeviceRGB"));   // 새 JPG 는 늘 세 채널이다
      return PDFRawStream.of(next, small);
    }

    for (const [i, [ref, object]] of targets.entries()) {
      stopped();
      step(`사진 ${i + 1}/${targets.length}`);
      let next = null;
      try { next = await recompress(object); } catch (e) { console.warn("그대로 둔 사진", e); }
      if (next) context.assign(ref, next);
      if (i % 5 === 4) await pause();
    }
    stopped();
    const blob = new Blob([await doc.save({ updateFieldAppearances: false })], { type: "application/pdf" });
    return blob.size < file.size * 0.98 ? { blob, ext: "pdf" } : null;
  }

  return { image, pdf };
})();
