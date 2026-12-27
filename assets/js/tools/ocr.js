// 글자 추출: 컴퓨터 안 인식(ocr-worker.js) 또는 구글 AI(gemini-api.js)
App.register("ocr", () => {
  const $ = (name) => document.querySelector(`[data-ocr-${name}]`);
  const view = document.querySelector('[data-view="ocr"]'), picker = document.getElementById("ocr-file"), text = document.getElementById("ocr-text");
  const drop = $("drop"), preview = $("preview"), go = $("go"), status = $("status"), copy = $("copy"), copied = $("copied"), ways = $("ways"), safe = $("safe");
  const SAFE = safe.textContent, SEND = "누르면 사진이 구글로 전송돼요. 학생 정보가 있는 사진은 넣지 마세요.";

  let picture = null;     // 지금 사진(ImageBitmap)
  let job = null;         // 지금 하는 일 { stop() }
  let worker = null, sleep = 0, ready = false;

  const useGoogle = () => !ways.hidden && ways.querySelector(":checked").value === "google";

  function say(message, isError = false) {
    status.textContent = message;
    status.classList.toggle("is-error", isError);
  }

  function render() {
    safe.textContent = useGoogle() ? SEND : SAFE;
    safe.classList.toggle("is-warning", useGoogle());
    safe.previousElementSibling.firstElementChild.setAttribute("href", useGoogle() ? "#i-send" : "#i-lock");
    go.disabled = !picture;
    go.classList.toggle("btn--make", !job);
    $("empty").hidden = Boolean(picture);
    text.hidden = $("take").hidden = !picture;
    go.textContent = job ? "멈추기" : useGoogle() ? "구글 AI로 글자 추출" : "글자 추출";
    drop.classList.toggle("is-small", Boolean(picture));
    preview.hidden = !picture;
    copy.disabled = !text.value;
  }

  // ---- 컴퓨터 안에서 읽기 ----
  function closeWorker() { worker?.terminate(); worker = null; }

  function readHere() {
    let cancel;
    const done = new Promise((resolve, reject) => {
      cancel = () => { closeWorker(); reject(Object.assign(new Error("stopped"), { kind: "stopped" })); };
      if (location.protocol === "file:") { reject(Object.assign(new Error("file"), { kind: "file" })); return; }
      clearTimeout(sleep);
      worker ??= new Worker(new URL("assets/js/ocr-worker.js", document.baseURI));
      const mine = worker;
      worker.onerror = (e) => { closeWorker(); reject(new Error(e.message || "worker")); };
      worker.onmessage = ({ data }) => {
        if (data.step) say(data.step === "준비하는 중…" && !ready ? "준비하는 중… 처음에는 약 30MB를 내려받아요." : data.step);
        else if (data.error) reject(new Error(data.error));
        else { ready = true; resolve(data.text); }
      };
      createImageBitmap(picture).then((bitmap) => mine.postMessage({ bitmap }, [bitmap]), reject);
    }).finally(() => { clearTimeout(sleep); sleep = setTimeout(closeWorker, 180000); });   // 한동안 안 쓰면 메모리를 돌려준다
    return { done, stop: () => cancel() };
  }

  // ---- 구글 AI로 읽기 ----
  function readByGoogle() {
    const control = new AbortController();
    say("구글 AI가 읽는 중…");
    const clock = document.createElement("span"), began = Date.now();
    clock.setAttribute("aria-hidden", "true");   // 1초마다 바뀌는 숫자는 소리로 읽지 않는다
    status.append(clock);
    const ticking = setInterval(() => { clock.textContent = ` ${Math.floor((Date.now() - began) / 1000)}초`; }, 1000);
    const done = (async () => {
      const scale = Math.min(1, 3000 / Math.max(picture.width, picture.height));
      const canvas = Files.newCanvas(Math.round(picture.width * scale), Math.round(picture.height * scale), true);
      const ctx = canvas.getContext("2d");
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(picture, 0, 0, canvas.width, canvas.height);
      let blob = await Files.encode(canvas, "png");
      if (blob.size > 5e6) blob = await Files.encode(canvas, "jpg", 0.9);
      control.signal.throwIfAborted();
      return GeminiApi.read(blob, control.signal);
    })().finally(() => clearInterval(ticking));
    return { done, stop: () => control.abort(Object.assign(new Error("stopped"), { kind: "stopped" })) };
  }

  const PROBLEM = {
    file: "인터넷 주소로 열었을 때만 쓸 수 있어요.",
    ...GeminiApi.PROBLEM,
    limit: "구글 AI를 무료로 쓸 수 있는 횟수를 넘었어요. 잠시 뒤 다시 하거나 ‘이 기기에서’로 바꿔 주세요.",
  };

  async function read() {
    const google = useGoogle(), mine = google ? readByGoogle() : readHere();
    job = mine;
    copied.textContent = "";
    render();
    try {
      const result = await mine.done;
      if (job !== mine) return;
      text.value = result;
      say(result ? "" : "글자를 찾지 못했어요.");
    } catch (e) {
      if (job !== mine) return;
      if (e.kind === "stopped") say("멈췄어요.");
      else if (e.kind === "key") {
        say("구글 AI API 키가 맞지 않아요.", true);
        const a = document.createElement("a");
        a.href = "#/settings";
        a.textContent = "설정 열기";
        status.append(" ", a);
      } else {
        console.error(e);
        say(PROBLEM[e.kind] || (google ? "구글 AI가 읽지 못했어요. 다시 해 주세요." : "글자를 읽지 못했어요. 인터넷 연결을 확인하고 다시 해 주세요."), true);
      }
    }
    job = null;
    render();
  }

  function stop() { job?.stop(); }

  async function take(file) {
    if (!file) return;
    // 하던 일은 버린다.
    const old = job;
    job = null;
    old?.stop();
    say("");
    let next;
    try {
      const kind = await Files.sniff(file);
      if (kind === "pdf") throw new Files.FileError("PDF는 먼저 ‘파일 변환’에서 JPG로 바꿔 주세요.");
      if (!kind) throw new Files.FileError("사진 파일이 아니에요.");
      next = await Files.decode(file, kind);
    } catch (e) {
      say(e instanceof Files.FileError ? e.message : "사진을 읽지 못했어요.", true);
      render();
      return;
    }
    picture?.close();
    picture = next;
    const scale = Math.min(1, 1200 / Math.max(picture.width, picture.height));
    preview.width = Math.max(1, Math.round(picture.width * scale));
    preview.height = Math.max(1, Math.round(picture.height * scale));
    preview.getContext("2d").drawImage(picture, 0, 0, preview.width, preview.height);
    text.value = "";
    copied.textContent = "";
    render();
    // 구글로 보내는 일은 단추를 눌렀을 때만 한다.
    if (!useGoogle()) read();
  }

  picker.addEventListener("change", () => { const [file] = picker.files; picker.value = ""; take(file); });
  go.addEventListener("click", () => (job ? stop() : read()));
  ways.addEventListener("change", () => { if (job) stop(); render(); });
  text.addEventListener("input", () => { copied.textContent = ""; render(); });
  copy.addEventListener("click", async () => {
    try { await navigator.clipboard.writeText(text.value); copied.textContent = "복사했어요."; } catch {
      text.select();
      copied.textContent = "Ctrl+C를 눌러 복사해 주세요.";
    }
  });

  addEventListener("paste", (e) => {
    if (view.hidden) return;
    const file = [...e.clipboardData.files].find((f) => f.type.startsWith("image/")) || e.clipboardData.files[0];
    if (file) { e.preventDefault(); take(file); }
    else if (e.target !== text) say("복사한 사진이 없어요. 화면을 캡처한 뒤 다시 붙여넣어 주세요.", true);
  });
  const hasFiles = (e) => !view.hidden && e.dataTransfer?.types.includes("Files");
  addEventListener("dragover", (e) => { if (hasFiles(e)) { e.preventDefault(); drop.classList.add("is-over"); } });
  addEventListener("dragleave", (e) => { if (!e.relatedTarget) drop.classList.remove("is-over"); });
  addEventListener("drop", (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    drop.classList.remove("is-over");
    take(e.dataTransfer.files[0]);
  });

  return () => {
    // 구글 AI는 키를 넣은 사람에게만 보인다.
    const update = () => { ways.hidden = !GeminiApi.account(); render(); };
    update();
    Keys.fill("gemini", $("loaded"), update);
  };
});
