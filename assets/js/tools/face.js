// 얼굴 가리기: 사진 속 얼굴을 찾아(face-worker.js) 모자이크나 그림으로 덮는다.
App.register("face", () => {
  const $ = (name) => document.querySelector(`[data-face-${name}]`);
  const view = document.querySelector('[data-view="face"]'), picker = document.getElementById("face-files");
  const drop = $("drop"), status = $("status"), stage = $("stage"), canvas = $("canvas"), strip = $("strip"), take = $("take"), clear = $("clear");
  $("ways").innerHTML = App.choiceHtml("face-way", "가리는 모양", [["mosaic", "모자이크"], ["smile", "웃는 얼굴"], ["plain", "단색"]], "mosaic");
  const way = App.choice("face-way");
  const VIEW = 1600;            // 화면에 보일 때의 가장 긴 변
  const GROW = 1.5, LIFT = 0.1; // 찾은 얼굴은 이마에서 턱까지라, 머리카락과 귀까지 덮게 넓히고 조금 올린다

  // 사진: { name, kind, blob, width, height, covers: [{ x, y, w, h, on, added }], look(미리보기 그림), state: wait | ready | bad }
  let photos = [], current = null, base = null, turn = 0, saving = false;
  let asked = false;   // 가리지 않은 사진이 있다고 알렸는지. 알린 뒤에 한 번 더 눌러야 받는다
  let worker = null, jobs = new Map(), sleep = 0, helped = true, warmed = false;

  const say = (message, isError = false, kind = "") => App.tell(status, message, isError ? "bad" : kind);

  // ---- 가리기 ----
  function outline(ctx, c, s) {
    ctx.beginPath();
    ctx.ellipse(c.x * s, c.y * s, c.w * s / 2, c.h * s / 2, 0, 0, Math.PI * 2);
  }

  // source(원본 또는 축소본)를 바탕으로 ctx 에 덮는다. s: 원본 좌표에 곱할 배율. fine: 나타나는 동안에만 1보다 크게(칸이 그만큼 잘다)
  function cover(ctx, source, covers, s, shape, fine = 1) {
    for (const c of covers) {
      if (!c.on) continue;
      ctx.save();
      if (shape === "mosaic") {
        // 얼굴 하나를 가로 4~5칸으로 크게 뭉갠다. 원래 화소가 남지 않아 되돌릴 수 없다.
        const cell = Math.max(c.w, c.h) / 6 / fine, nx = Math.max(1, Math.round(c.w / cell)), ny = Math.max(1, Math.round(c.h / cell));
        const left = (c.x - c.w / 2) * s, top = (c.y - c.h / 2) * s, w = c.w * s, h = c.h * s;
        const tiny = average(source, left, top, w, h, nx, ny);
        outline(ctx, c, s);
        ctx.clip();
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(tiny, left, top, w, h);
      } else if (shape === "plain") {
        outline(ctx, c, s);
        ctx.fillStyle = "#23303b";
        ctx.fill();
      } else smile(ctx, c.x * s, c.y * s, Math.max(c.w, c.h) * s / 2);
      ctx.restore();
    }
  }

  // 칸마다 평균 색. 사진 밖으로 나간 부분은 안쪽 색으로 채운다.
  function average(source, left, top, w, h, nx, ny) {
    const x0 = Math.max(0, left), y0 = Math.max(0, top), x1 = Math.min(source.width, left + w), y1 = Math.min(source.height, top + h);
    let from = Files.newCanvas(nx * 16, ny * 16), ctx = from.getContext("2d");
    ctx.imageSmoothingQuality = "high";
    if (x1 > x0 && y1 > y0) ctx.drawImage(source, x0, y0, x1 - x0, y1 - y0, 0, 0, from.width, from.height);
    // 절반씩 줄여야 브라우저마다 고르게 섞인다.
    for (let k = 8; k >= 1; k /= 2) {
      const to = Files.newCanvas(nx * k, ny * k);
      const next = to.getContext("2d");
      next.imageSmoothingQuality = "high";
      next.drawImage(from, 0, 0, to.width, to.height);
      from = to;
    }
    return from;
  }

  function smile(ctx, x, y, r) {
    ctx.fillStyle = "#ff9632";
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = ctx.strokeStyle = "#162838";
    for (const side of [-1, 1]) { ctx.beginPath(); ctx.ellipse(x + side * r * 0.34, y - r * 0.18, r * 0.09, r * 0.14, 0, 0, Math.PI * 2); ctx.fill(); }
    ctx.lineWidth = r * 0.1;
    ctx.lineCap = "round";
    ctx.beginPath(); ctx.arc(x, y + r * 0.04, r * 0.5, Math.PI * 0.15, Math.PI * 0.85); ctx.stroke();
  }

  // ---- 화면 ----
  const covered = (p) => p.covers.filter((c) => c.on).length;

  // 사진을 처음 열 때: 테두리가 얼굴을 찾고, 모자이크 칸이 세 번에 걸쳐 커진다. 왼쪽 얼굴부터 차례로 하되 모두 2초 안에 끝낸다.
  // 받는 사진은 finish() 가 따로 만들므로 움직이는 도중에 받아도 모두 가려져 있다.
  let reveal = 0;
  function paintSlowly() {
    const photo = current, mine = ++reveal, covers = photo.covers.filter((c) => c.on), s = base.width / photo.width, ctx = canvas.getContext("2d");
    if (Motion.calm || document.hidden || !covers.length) { paint(); return; }
    const FIND = 260, STEP = 90, gap = Math.min(160, 1300 / covers.length), start = performance.now(), level = covers.map(() => 0);
    ctx.drawImage(base, 0, 0);
    covers.forEach((c, i) => {
      const aim = document.createElement("i");
      aim.className = "photo__aim";
      Object.assign(aim.style, { left: `${(c.x - c.w / 2) / photo.width * 100}%`, top: `${(c.y - c.h / 2) / photo.height * 100}%`, width: `${c.w / photo.width * 100}%`, height: `${c.h / photo.height * 100}%` });
      stage.append(aim);
      const a = Motion.move(aim, [{ opacity: 0, transform: "scale(1.4)" }, { opacity: 1, transform: "none", offset: 0.4 }, { opacity: 1, offset: 0.8 }, { opacity: 0 }], 700, { start: start + i * gap });
      if (a) a.finished.catch(() => {}).finally(() => aim.remove()); else aim.remove();
    });
    const tick = (now) => {
      if (mine !== reveal) return;
      covers.forEach((c, i) => {
        const want = Math.max(0, Math.min(3, 1 + Math.floor((now - start - i * gap - FIND) / STEP)));
        if (want > level[i]) { level[i] = want; cover(ctx, base, [c], s, way.value, [2.6, 1.6, 1][want - 1]); }
      });
      if (level.every((l) => l === 3)) paint(); else requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  function paint() {
    reveal++;
    if (!base) return;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(base, 0, 0);
    cover(ctx, base, current.covers, base.width / current.width, way.value);
  }

  // 가린 곳마다 단추를 올려, 마우스와 키보드로 풀고 다시 가릴 수 있게 한다.
  function marks(focusAt = -1) {
    stage.querySelectorAll("button").forEach((b) => b.remove());
    if (!base) return;
    current.covers.forEach((c, i) => {
      const b = document.createElement("button");
      b.type = "button";
      b.setAttribute("aria-pressed", c.on);
      b.setAttribute("aria-label", `${c.added ? "더 가린 곳" : "얼굴"} ${i + 1} 가리기`);
      Object.assign(b.style, { left: `${(c.x - c.w / 2) / current.width * 100}%`, top: `${(c.y - c.h / 2) / current.height * 100}%`,
        width: `${c.w / current.width * 100}%`, height: `${c.h / current.height * 100}%` });
      b.addEventListener("click", () => {
        if (saving) return;
        if (c.added) current.covers.splice(i, 1); else c.on = !c.on;   // 직접 더한 곳은 다시 누르면 없앤다
        changed(c.added ? -1 : i);
      });
      stage.append(b);
      if (i === focusAt) b.focus({ preventScroll: true });
    });
  }

  function changed(focusAt) { paint(); marks(focusAt); render(); }

  const uncovered = () => photos.filter((p) => p.state === "ready" && !covered(p));

  function render(keepAsk = false) {
    if (!keepAsk) asked = false;
    const any = photos.length > 0, ready = photos.filter((p) => p.state === "ready"), waiting = photos.some((p) => p.state === "wait");
    $("empty").hidden = any;
    $("top").hidden = !any;
    $("count").textContent = !current ? "" : photos.length > 1 ? `사진 ${photos.length}장` : current.state === "ready" ? `${covered(current)}곳을 가렸어요` : "사진 1장";
    stage.hidden = !any || !base;
    $("help").hidden = stage.hidden;
    drop.classList.toggle("is-small", any);
    strip.hidden = $("drop-one").hidden = photos.length < 2;
    strip.replaceChildren(...photos.map((p, i) => {
      const li = document.createElement("li"), b = document.createElement("button");
      b.type = "button";
      b.setAttribute("aria-current", p === current);
      b.setAttribute("aria-label", `${i + 1}번째 사진 ${p.name}, ${p.state === "wait" ? "얼굴 찾는 중" : p.state === "bad" ? "읽지 못함" : `${covered(p)}곳 가림`}`);
      if (p.look) { const img = document.createElement("img"); img.alt = ""; img.src = p.look; b.append(img); }
      const tag = document.createElement("span");
      tag.textContent = p.state === "wait" ? "…" : p.state === "bad" ? "!" : covered(p);
      tag.classList.toggle("is-none", p.state === "bad" || (p.state === "ready" && !covered(p)));
      b.append(tag);
      b.addEventListener("click", () => { open(p); strip.children[i].firstElementChild.focus(); });
      li.append(b);
      return li;
    }));
    $("take-box").hidden = !ready.length;
    take.disabled = waiting || saving;
    App.tell($("ask"), asked ? (photos.length > 1 ? `가리지 않은 사진이 ${uncovered().length}장 있어요. 그대로 받을까요?` : "가린 곳이 없어요. 그대로 받을까요?") : "", "bad");
    if (!saving) take.textContent = asked ? "그대로 받기" : ready.length > 1 ? `모두 받기 (ZIP, ${ready.length}장)` : "사진 받기";
    picker.disabled = clear.disabled = $("drop-one").disabled = saving;
  }

  async function open(photo) {
    const mine = ++turn;
    current = photo;
    if (photo?.state === "bad") { base = null; say(photo.error, true); render(); return; }
    if (!photo) { base = null; render(); return; }
    let bitmap;
    try { bitmap = await Files.decode(photo.blob, photo.kind); } catch { return; }
    if (mine !== turn) { bitmap.close(); return; }
    const s = Math.min(1, VIEW / Math.max(bitmap.width, bitmap.height));
    base = Files.newCanvas(Math.round(bitmap.width * s), Math.round(bitmap.height * s));
    const ctx = base.getContext("2d");
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(bitmap, 0, 0, base.width, base.height);
    bitmap.close();
    canvas.width = base.width;
    canvas.height = base.height;
    // 숨어 있던 칸을 먼저 보여준 뒤에 그린다.
    marks();
    render();
    if (photo.state === "ready" && !photo.seen) { photo.seen = true; paintSlowly(); } else paint();
    tell();
  }

  // ---- 얼굴 찾기 ----
  function closeWorker() { worker?.terminate(); worker = null; jobs.forEach((j) => j.reject(new Error("closed"))); jobs.clear(); }

  function find(bitmap, id) {
    clearTimeout(sleep);
    return new Promise((resolve, reject) => {
      if (location.protocol === "file:") throw new Error("file");
      if (!worker) {
        worker = new Worker(new URL("assets/js/face-worker.js", document.baseURI));
        worker.onerror = () => closeWorker();
        worker.onmessage = ({ data }) => {
          const job = jobs.get(data.id);
          jobs.delete(data.id);
          if (data.error) job?.reject(new Error(data.error)); else job?.resolve(data.faces);
        };
      }
      jobs.set(id, { resolve, reject });
      worker.postMessage({ id, bitmap }, [bitmap]);
    }).finally(() => { clearTimeout(sleep); if (!jobs.size) sleep = setTimeout(closeWorker, 180000); });
  }

  function tell() {
    const left = photos.filter((p) => p.state === "wait").length;
    if (left) { say(!warmed ? "준비하는 중… 처음에는 약 15MB를 내려받아요." : photos.length > 1 ? `얼굴을 찾는 중… ${photos.length - left}/${photos.length}` : "얼굴을 찾는 중…"); return; }
    if (!current || (current.state === "bad" && photos.length === 1)) return;
    if (!helped) { say("얼굴을 자동으로 찾지 못했어요. 사진에서 가릴 곳을 눌러 주세요.", true); return; }
    const none = photos.filter((p) => p.state === "ready" && !covered(p)).length, bad = photos.filter((p) => p.state === "bad").length;
    if (bad) say(`${bad}장은 읽지 못해 빠져요.`, true);
    else if (none) say(photos.length > 1 ? `얼굴을 찾지 못한 사진이 ${none}장 있어요.` : "얼굴을 찾지 못했어요. 가릴 곳을 눌러 주세요.", true);
    else say("빠진 얼굴이 없는지 꼭 확인해 주세요.", false, "info");
  }

  let line = Promise.resolve(), number = 0;
  async function prepare(photo) {
    if (!photos.includes(photo)) return;
    let bitmap;
    try {
      bitmap = await Files.decode(photo.blob, photo.kind);
    } catch (e) {
      photo.state = "bad";
      photo.error = e instanceof Files.FileError ? e.message : "사진을 읽지 못했어요.";
      return;
    }
    if (!photos.includes(photo)) { bitmap.close(); return; }
    photo.width = bitmap.width;
    photo.height = bitmap.height;
    // HEIC 는 푸는 데 오래 걸려서 한 번 푼 것을 두고 쓴다.
    if (photo.kind === "heic") {
      const full = Files.newCanvas(bitmap.width, bitmap.height, true);
      try {
        full.getContext("2d").drawImage(bitmap, 0, 0);
        photo.blob = await Files.encode(full, "jpg", 0.95);
        photo.kind = "jpg";
      } finally { full.width = full.height = 0; }
      if (!photos.includes(photo)) { bitmap.close(); return; }
    }
    const SIDE = 144, s = Math.max(SIDE / bitmap.width, SIDE / bitmap.height);
    const small = Files.newCanvas(SIDE, SIDE, true), ctx = small.getContext("2d");
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(bitmap, (SIDE - bitmap.width * s) / 2, (SIDE - bitmap.height * s) / 2, bitmap.width * s, bitmap.height * s);
    try { photo.look = URL.createObjectURL(await Files.encode(small, "jpg", 0.85)); } finally { small.width = small.height = 0; }
    if (!photos.includes(photo)) { URL.revokeObjectURL(photo.look); photo.look = null; bitmap.close(); return; }
    try {
      const faces = await find(bitmap, ++number);
      helped = warmed = true;
      photo.covers.unshift(...faces.sort((a, b) => a.x - b.x).map(({ x, y, w, h, lying }) => ({ x, y: lying ? y : y - h * LIFT, w: w * GROW, h: h * GROW, on: true })));
    } catch (e) {
      bitmap.close();
      console.warn("얼굴 찾기 실패", e);
      helped = false;
    }
    photo.state = "ready";
  }

  async function add(fileList) {
    if (saving) return;
    const refused = [];
    const files = [...fileList].sort((a, b) => a.name.localeCompare(b.name, "ko", { numeric: true }));
    for (const file of files) {
      const kind = await Files.sniff(file).catch(() => null);
      if (!kind || kind === "pdf") refused.push(file.name);
      else photos.push({ name: file.name, kind, blob: file, covers: [], state: "wait" });
    }
    const fresh = photos.filter((p) => p.state === "wait" && !p.queued);
    if (fresh.length) {
      if (!current) current = fresh[0];
      render();
      tell();
    }
    for (const photo of fresh) {
      photo.queued = true;
      line = line.then(() => prepare(photo)).catch((e) => { console.error(e); photo.state = "bad"; photo.error = "사진을 읽지 못했어요."; }).then(() => {
        if (!photos.includes(photo)) return;
        if (photo === current || (current?.state === "bad" && photo.state === "ready")) open(photo); else { render(); tell(); }
      });
    }
    if (refused.length) { const text = `넣지 못한 파일이 있어요. ${refused.join(", ")} (사진만 넣을 수 있어요)`; if (fresh.length) line = line.then(() => say(text, true)); else say(text, true); }
  }

  // ---- 직접 가리기: 누르면 얼굴만 한 크기로, 마우스로 끌면 끈 만큼 ----
  const point = (e) => { const r = canvas.getBoundingClientRect(); return { x: (e.clientX - r.left) / r.width * current.width, y: (e.clientY - r.top) / r.height * current.height, scale: current.width / r.width }; };
  const usual = () => {
    const sizes = current.covers.filter((c) => !c.added).map((c) => c.w).sort((a, b) => a - b);
    return sizes.length ? sizes[sizes.length >> 1] : Math.min(current.width, current.height) * 0.16;
  };
  const clamp = (v, most) => Math.max(0, Math.min(most, v));
  let from = null, band = null, finger = false;
  function put(area) {
    current.covers.push({ ...area, on: true, added: true });
    changed();
    tell();
  }
  const around = ({ x, y }) => ({ x, y, w: usual(), h: usual() * 1.2 });
  canvas.addEventListener("pointerdown", (e) => {
    if (e.button || saving || current?.state !== "ready") return;
    finger = e.pointerType === "touch";
    if (finger) return;   // 손가락으로 끄는 것은 화면 넘기기다. 누른 것은 아래 click 에서 받는다
    from = point(e);
    canvas.setPointerCapture(e.pointerId);
    band = document.createElement("i");
    band.className = "photo__band";
  });
  canvas.addEventListener("pointermove", (e) => {
    if (!from || !band) return;
    const to = point(e), W = current.width, H = current.height;
    if (Math.max(Math.abs(to.x - from.x), Math.abs(to.y - from.y)) / from.scale < 6) return;
    if (!band.parentNode) stage.append(band);
    const x0 = clamp(Math.min(from.x, to.x), W), x1 = clamp(Math.max(from.x, to.x), W), y0 = clamp(Math.min(from.y, to.y), H), y1 = clamp(Math.max(from.y, to.y), H);
    Object.assign(band.style, { left: `${x0 / W * 100}%`, top: `${y0 / H * 100}%`, width: `${(x1 - x0) / W * 100}%`, height: `${(y1 - y0) / H * 100}%` });
    band.area = { x: (x0 + x1) / 2, y: (y0 + y1) / 2, w: x1 - x0, h: y1 - y0 };
  });
  canvas.addEventListener("pointerup", (e) => {
    if (!from) return;
    const area = band?.area, start = from;
    band?.remove();
    from = band = null;
    if (!area) put(around(start)); else if (Math.min(area.w, area.h) / start.scale >= 6) put(area);
  });
  // 손을 뗄 때 바로 가리면, 이어서 오는 click 이 새로 생긴 자리에 떨어져 도로 풀린다.
  canvas.addEventListener("click", (e) => { if (finger && !saving && current?.state === "ready") put(around(point(e))); });
  canvas.addEventListener("pointercancel", () => { band?.remove(); from = band = null; });

  // ---- 받기 ----
  async function finish(photo) {
    const bitmap = await Files.decode(photo.blob, photo.kind), format = ["png", "webp"].includes(photo.kind) ? photo.kind : "jpg";
    const full = Files.newCanvas(bitmap.width, bitmap.height, format === "jpg"), ctx = full.getContext("2d");
    ctx.drawImage(bitmap, 0, 0);
    cover(ctx, bitmap, photo.covers, 1, way.value);
    bitmap.close();
    try { return { format, blob: await Files.encode(full, format) }; }
    catch (e) { if (format !== "webp") throw e; return { format: "png", blob: await Files.encode(full, "png") }; }   // WebP 를 못 만드는 브라우저
    finally { full.width = full.height = 0; }
  }

  take.addEventListener("click", async () => {
    // 얼굴이 그대로 나간 것을 모르고 쓰지 않게, 가리지 않은 사진은 먼저 보여주고 묻는다.
    if (!asked && uncovered().length) {
      if (covered(current) || current.state !== "ready") await open(uncovered()[0]);
      asked = true;
      render(true);
      return;
    }
    const ready = photos.filter((p) => p.state === "ready"), used = new Set(), outputs = [];
    saving = true;
    render();
    try {
      for (const [i, photo] of ready.entries()) {
        take.textContent = ready.length > 1 ? `만드는 중… ${i + 1}/${ready.length}` : "만드는 중…";
        const { format, blob } = await finish(photo);
        outputs.push({ name: Files.unique(used, Files.baseName(photo.name) + (covered(photo) ? "_가림" : ""), format), blob });
      }
      if (outputs.length === 1) Files.save(outputs[0].blob, outputs[0].name); else Files.save(await Files.zip(outputs), "얼굴 가린 사진.zip");
    } catch (e) {
      console.error(e);
      say("사진을 만들지 못했어요. 사진이 너무 클 수 있어요.", true);
    }
    saving = false;
    render();
  });

  $("drop-one").addEventListener("click", () => {
    const at = photos.indexOf(current);
    if (current.look) URL.revokeObjectURL(current.look);
    photos.splice(at, 1);
    open(photos[Math.min(at, photos.length - 1)]).then(tell);
  });
  clear.addEventListener("click", () => {
    photos.forEach((p) => p.look && URL.revokeObjectURL(p.look));
    photos = [];
    open(null);
    say("");
    picker.focus();
  });
  document.getElementById("face-way").addEventListener("change", paint);
  picker.addEventListener("change", () => { const files = [...picker.files]; picker.value = ""; add(files); });
  const hasFiles = (e) => !view.hidden && e.dataTransfer?.types.includes("Files");
  addEventListener("dragover", (e) => { if (hasFiles(e)) { e.preventDefault(); drop.classList.add("is-over"); } });
  addEventListener("dragleave", (e) => { if (!e.relatedTarget) drop.classList.remove("is-over"); });
  addEventListener("drop", (e) => { if (!hasFiles(e)) return; e.preventDefault(); drop.classList.remove("is-over"); add(e.dataTransfer.files); });
  addEventListener("paste", (e) => { if (!view.hidden && e.clipboardData?.files.length) { e.preventDefault(); add(e.clipboardData.files); } });

  render();
});
