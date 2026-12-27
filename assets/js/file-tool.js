// 파일을 여러 개 받아 처리하는 도구(파일 변환, 용량 압축, PDF)가 함께 쓰는 화면.
// FileTool.create(상자, 설정) → { reset 결과를 버리고 다시, refresh 화면만 다시 }. 설정:
//   id, controls(고르는 칸 HTML), action(실행 단추 글), formats(안내 글), accepts(kind)
//   action 과 zipName 은 함수여도 된다    below(목록 아래 HTML)    item.about(목록에 용량 대신 보일 글)
//   problem()  아직 실행할 수 없으면 그 까닭(글), 할 수 있으면 ""
//   run(item, { used, step, stopped }) → [{ name, blob }]    파일 하나 처리. item.result 에 결과 글을 넣을 수 있다.
//   ordered(items)       순서 단추를 보일지          together(items, { used, step, stopped }) → 묶음 결과 또는 null
//   update({ items, working })  고르는 칸 갱신       added(items)   파일이 들어온 뒤       summary(items, merged)  끝난 뒤 글
window.FileTool = (() => {
  const ICON = { up: "M6 15l6-6 6 6", down: "M6 9l6 6 6-6", remove: "M6 6l12 12M18 6L6 18" };
  const LATE = "작업 중에 넣은 파일은 빠졌어요. 다시 넣어 주세요.";
  class Stopped extends Error {}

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

  function create(box, options) {
    box.innerHTML = `
      <div class="pane">
        <div class="drop" data-drop>
          <input id="${options.id}-files" data-autofocus type="file" multiple accept="image/*,.heic,.heif,application/pdf,.pdf">
          <label for="${options.id}-files" class="btn"><svg class="ico" aria-hidden="true"><use href="#i-add"/></svg>파일 고르기</label>
          <p class="drop__or">또는 끌어다 놓기, Ctrl+V</p>
          <p class="drop__kinds">${options.formats}</p>
        </div>
        <div class="controls" data-tools>${options.controls}</div>
        <div class="do">
          <button type="button" class="btn" data-go></button>
          <p class="note" data-status role="status"></p>
        </div>
      </div>
      <div class="pane pane--out">
        <p class="empty" data-empty>고른 파일이 여기에 나타나요</p>
        <div class="out__top" data-top hidden><p data-count></p><button type="button" class="btn btn--quiet" data-clear>모두 빼기</button></div>
        <ul class="files" data-list aria-label="고른 파일" hidden></ul>
        ${options.below || ""}
        <div class="do" data-take-box hidden><button type="button" class="btn btn--take" data-take></button></div>
      </div>`;
    const $ = (name) => box.querySelector(`[data-${name}]`);
    const view = box.closest("[data-view]"), picker = box.querySelector("input[type=file]");
    const drop = $("drop"), list = $("list"), tools = $("tools"), go = $("go"), take = $("take"), clear = $("clear"), status = $("status");
    const controls = [...tools.querySelectorAll("select, input")];

    let items = [], merged = null, state = "ready";   // ready | working | done
    let captured = 0;                 // 붙여넣은 캡처의 수
    let adding = 0, missed = false;   // 지금 들여오는 중인 묶음의 수, 작업 중에 파일을 넣었는지
    let stop = false, hint = false;   // hint: 지금 보이는 글이 problem() 의 글인지
    const value = (v) => (typeof v === "function" ? v() : v);

    const results = () => [...(merged ? [merged] : []), ...items.flatMap((i) => i.outputs)];

    function say(message, isError = false) {
      hint = false;
      status.textContent = message;
      status.classList.toggle("is-error", isError);
    }

    function updateRow(item) {
      item.note.textContent = item.error || item.progress || item.result || item.about || Files.size(item.file.size);
      item.note.classList.toggle("is-error", Boolean(item.error));
    }
    function step(item, text) { item.progress = text; updateRow(item); }

    function move(index, by) {
      [items[index], items[index + by]] = [items[index + by], items[index]];
      reset();
      const row = list.children[index + by];
      (row.querySelector(`[data-kind="${by < 0 ? "up" : "down"}"]:not(:disabled)`) || row.querySelector(".icon:not(:disabled)")).focus();
    }

    function render() {
      const working = state === "working", order = options.ordered?.(items);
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

      const count = results().length, done = state === "done" && count > 0, any = items.length > 0;
      const hadFocus = document.activeElement === go;
      $("empty").hidden = any;
      $("top").hidden = list.hidden = !any;
      $("count").textContent = `파일 ${items.length}개`;
      drop.classList.toggle("is-small", any);
      [picker, clear, ...controls].forEach((c) => { c.disabled = working; });
      options.update?.({ items, working });
      go.textContent = working ? "멈추기" : value(options.action);
      go.classList.toggle("btn--make", !working);
      const problem = state === "ready" ? options.problem?.() || "" : "";
      go.disabled = !any || done || Boolean(problem) || adding > 0;
      if (problem && (hint || !status.textContent)) { say(problem); hint = true; } else if (!problem && hint) say("");
      $("take-box").hidden = !done;
      take.textContent = count > 1 ? `모두 받기 (ZIP, ${count}개)` : "받기";
      if (done && hadFocus) take.focus();
    }

    // 파일이나 고른 값이 바뀌면 전에 만든 결과를 버리고 처음 상태로 돌린다.
    function reset() {
      items.forEach((i) => { i.outputs = []; i.error = i.progress = i.result = ""; });
      merged = null;
      state = "ready";
      say("");
      render();
    }

    async function add(fileList) {
      if (state === "working") { missed = true; say("지금은 넣을 수 없어요. 작업이 끝난 뒤에 다시 넣어 주세요."); return; }
      const files = [...fileList].sort((a, b) => a.name.localeCompare(b.name, "ko", { numeric: true }));
      const refused = [];
      adding++;
      go.disabled = true;   // 다 들어오기 전에 시작하면 늦게 들어온 파일이 빠진다
      for (const file of files) {
        const kind = await Files.sniff(file).catch(() => null);
        if (kind && options.accepts(kind)) items.push({ file, kind, outputs: [] });
        else refused.push(file.name);
      }
      adding--;
      if (items.length) options.added?.(items);
      reset();
      if (refused.length) say(`지원하지 않는 파일이라 뺐어요: ${refused.join(", ")}`, true);
    }

    const reason = (e) => (e instanceof Files.FileError ? e.message : "처리하지 못했어요. 파일이 너무 크거나 손상됐을 수 있어요.");

    async function work() {
      reset();
      state = "working";
      stop = missed = false;
      render();
      const used = new Set(), stopped = () => { if (stop) throw new Stopped(); };
      let queue = [...items], mergeFailed = false;
      try {
        if (options.together && options.ordered?.(items)) {
          const group = await options.together(items, { used, step, stopped });
          merged = group.output;
          mergeFailed = !merged;
          queue = group.rest;
        }
        for (const item of queue) {
          stopped();
          step(item, "처리 중…");
          try { item.outputs = await options.run(item, { used, step: (text) => step(item, text), stopped }); } catch (e) {
            if (e instanceof Stopped) throw e;
            console.error(e);
            item.error = reason(e);
          }
          step(item, "");
        }
        stopped();
      } catch (e) {
        if (!(e instanceof Stopped)) throw e;
        reset();
        say(`멈췄어요.${missed ? ` ${LATE}` : ""}`);
        return;
      }
      state = "done";
      render();
      const failed = items.filter((i) => i.error).length;
      if (mergeFailed) say("합치지 못했어요. 문제가 있는 파일을 빼고 다시 해 주세요.", true);
      else if (failed) say(`${failed}개는 처리하지 못했어요.`, true);
      else say(options.summary(items, merged));
      if (missed) say(`${status.textContent} ${LATE}`, true);
    }

    async function download(outputs, zipName) {
      try {
        if (outputs.length === 1) Files.save(outputs[0].blob, outputs[0].name);
        else Files.save(await Files.zip(outputs), `${zipName}.zip`);
      } catch (e) { say(reason(e), true); }
    }

    go.addEventListener("click", () => {
      if (state === "working") { stop = true; go.textContent = "멈추는 중…"; }
      else work();
    });
    take.addEventListener("click", () => download(results(), value(options.zipName)));
    clear.addEventListener("click", () => { items = []; options.cleared?.(); reset(); picker.focus(); });
    picker.addEventListener("change", () => { const files = [...picker.files]; picker.value = ""; add(files); });
    controls.forEach((c) => c.addEventListener("change", reset));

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

    // 캡처한 사진이나 복사한 파일을 Ctrl+V 로 넣는다. 캡처는 이름이 모두 image.png 라 알아볼 이름을 붙인다.
    addEventListener("paste", (e) => {
      const files = view.hidden ? [] : Files.pasted(e);
      if (!files.length) return;
      e.preventDefault();
      add(files.map((f) => (f.name === "image.png" ? new File([f], `캡처 ${++captured}.png`, { type: f.type }) : f)));
    });

    render();
    return { reset() { if (state !== "working") reset(); }, refresh() { if (state !== "working") render(); } };
  }

  return { create, reason: (e) => (e instanceof Files.FileError ? e.message : "처리하지 못했어요. 파일이 너무 크거나 손상됐을 수 있어요."), Stopped };
})();
