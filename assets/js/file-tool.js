// 파일을 여러 개 받아 처리하는 도구(파일 변환, 용량 압축, PDF)가 함께 쓰는 화면.
// FileTool.create(상자, 설정) → { reset 결과를 버리고 다시, refresh 화면만 다시 }. 설정:
//   id, controls(고르는 칸 HTML), action(실행 단추 글), formats(안내 글), accepts(kind)
//   action 과 zipName 은 함수여도 된다    below(목록 아래 HTML)    item.about(목록에 용량 대신 보일 글)
//   problem()  아직 실행할 수 없으면 그 까닭(글), 할 수 있으면 ""
//   run(item, { used, step, stopped }) → [{ name, blob }]    파일 하나 처리. item.result 에 결과 글, item.to 에 결과 용량, item.shrunk 에 줄었는지
//   ordered(items)       순서 단추를 보일지          together(items, { used, step, stopped }) → 묶음 결과 또는 null
//   update({ items, working })  고르는 칸 갱신       added(items)   파일이 들어온 뒤       summary(items, merged) → [작은 글, 큰 글] 끝난 뒤 받기 단추 위에
//   only(넣을 수 있는 파일을 알리는 글)
window.FileTool = (() => {
  const ICON = { up: "M6 15l6-6 6 6", down: "M6 9l6 6 6-6", remove: "M6 6l12 12M18 6L6 18", get: "M12 4.5v10M7.5 10.500L12 15l4.500-4.500M5 19.500h14" };
  const COUNT = 480;   // 용량이 줄어드는 시간
  const LATE = "작업 중에 넣은 파일은 빠졌어요. 다시 넣어 주세요.";
  class Stopped extends Error {}

  function iconButton(kind, label, disabled, onClick) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "icon";
    b.dataset.kind = kind;
    b.disabled = disabled;
    b.setAttribute("aria-label", label);
    if (kind === "get") b.title = "받기";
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
        <p class="empty" data-empty>${Scenes.ghost("files")}<span>고른 파일이 여기에 나타나요</span></p>
        <div class="out__top" data-top hidden><p data-count></p><button type="button" class="btn btn--quiet" data-clear>모두 빼기</button></div>
        <ul class="files" data-list aria-label="고른 파일" hidden></ul>
        ${options.below || ""}
        <div class="do" data-take-box hidden><p class="total" data-total role="status"><span></span><b></b></p><button type="button" class="btn btn--take" data-take></button></div>
      </div>`;
    const $ = (name) => box.querySelector(`[data-${name}]`);
    const view = box.closest("[data-view]"), picker = box.querySelector("input[type=file]");
    const drop = $("drop"), list = $("list"), tools = $("tools"), go = $("go"), take = $("take"), clear = $("clear"), status = $("status");
    const controls = [...tools.querySelectorAll("select, input")];

    let items = [], merged = null, state = "ready";   // ready | working | done
    let captured = 0;                 // 붙여넣은 캡처의 수
    let adding = 0, missed = false;   // 지금 들여오는 중인 묶음의 수, 작업 중에 파일을 넣었는지
    let finished = 0, message = "";   // 끝난 만큼(0~1), 지금 보이는 글
    let stop = false, hint = false;   // hint: 지금 보이는 글이 problem() 의 글인지
    const value = (v) => (typeof v === "function" ? v() : v);

    const results = () => [...(merged ? [merged] : []), ...items.flatMap((i) => i.outputs)];

    function say(text, isError = false) {
      hint = false;
      message = text;
      App.tell(status, text, isError ? "bad" : "");
    }

    function updateRow(item) {
      item.note.textContent = item.error || item.progress || item.result || item.about || item.kind.toUpperCase();
      item.note.classList.toggle("is-error", Boolean(item.error));
      const passed = item.doneAt ? (performance.now() - item.doneAt) / COUNT : 1, before = item.file.size;
      const settled = item.to === undefined || !item.shrunk || Motion.calm || passed >= 1;
      const now = item.to === undefined ? before : settled ? item.to : before + (item.to - before) * (1 - (1 - Math.max(0, passed)) ** 4);
      item.size.hidden = Boolean(item.error) || (Boolean(item.result) && item.to === undefined);
      item.size.firstElementChild.textContent = Files.size(now);
      item.size.lastElementChild.textContent = item.shrunk ? `${Files.size(before)}에서` : "";
      return settled;
    }
    // 끝난 파일의 용량이 원래 크기에서 줄어들며 멈춘다.
    let counting = false;
    function count() {
      if (counting) return;
      counting = true;
      const tick = () => { if (items.map(updateRow).every(Boolean)) counting = false; else requestAnimationFrame(tick); };
      requestAnimationFrame(tick);
    }

    // 단추가 끝난 만큼 차오른다. 쪽이 여러 개인 파일은 "3/10쪽" 같은 글에서 얼마나 했는지 안다.
    function fill(part) { finished = Math.max(finished, part); go.style.setProperty("--done", finished); }
    function step(item, text) {
      item.progress = text;
      updateRow(item);
      const [, n, all] = text.match(/(\d+)\/(\d+)/) || [0, 0, 1];
      if (state === "working" && text) fill((items.indexOf(item) + n / all) / items.length);
    }

    // 목록의 작은 그림은 하나씩 차례로 만든다. 만들기 전이거나 못 만들면 종류를 나타내는 그림이 보인다.
    let looks = Promise.resolve();
    function look(item, blob, kind) {
      looks = looks.then(async () => {
        if (!items.includes(item) || item.look) return;
        const url = await Files.look(blob, kind);
        if (!url) return;
        if (!items.includes(item)) { URL.revokeObjectURL(url); return; }
        item.look = url;
        item.lookAt = performance.now();
        picture(item);
      });
    }
    function picture(item) {
      if (!item.look) { item.pic.innerHTML = Scenes.file(item.kind === "pdf" ? "pdf" : "image"); return; }
      const img = document.createElement("img");
      img.alt = "";
      img.src = item.look;
      item.pic.replaceChildren(img);
      Motion.move(img, [{ opacity: 0 }, { opacity: 1 }], 240, { start: item.lookAt, easing: "ease-out" });
    }
    const forget = (item) => { if (item.look) URL.revokeObjectURL(item.look); };
    const glide = (change, wait) => Motion.glide(() => items.filter((i) => i.row?.isConnected).map((i) => [i, i.row]), change, wait);

    function move(index, by) {
      glide(() => { [items[index], items[index + by]] = [items[index + by], items[index]]; reset(); });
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
        item.size = document.createElement("p");
        item.size.className = "files__size";
        item.size.append(document.createElement("b"), document.createElement("span"));
        item.pic = document.createElement("div");
        item.pic.className = "files__pic";
        item.row = row;
        picture(item);
        updateRow(item);
        text.className = "files__text";
        text.append(name, item.note);
        const frame = document.createElement("div");
        frame.className = "files__frame";
        frame.append(item.pic);
        if (item.doneAt && !item.error) frame.append(badge(item));
        buttons.className = "files__do";
        if (order) buttons.append(
          iconButton("up", `${item.file.name} 위로`, working || i === 0, () => move(i, -1)),
          iconButton("down", `${item.file.name} 아래로`, working || i === items.length - 1, () => move(i, 1)));
        if (item.outputs.length && results().length > 1) {
          buttons.append(iconButton("get", `${item.file.name} 결과 받기`, false, () => download(item.outputs, Files.baseName(item.file.name))));
        }
        buttons.append(iconButton("remove", `${item.file.name} 빼기`, working, () => {
          const fade = Motion.ghost(row);
          forget(item);
          glide(() => {
            items.splice(i, 1);
            if (state === "done" && !merged && items.length) { render(); total(); } else reset();
          }, 90);
          if (items.length) fade();
          (list.children[Math.min(i, items.length - 1)]?.querySelector('[data-kind="remove"]') || picker).focus();
        }));
        row.append(frame, text, item.size, buttons);
        // 왼쪽에서 넣은 파일이 오른쪽 목록으로 하나씩 건너온다.
        Motion.move(row, [{ opacity: 0, transform: "translateX(-44px)" }, { opacity: 1, offset: 0.4 }, { opacity: 1, transform: "none" }], 460, { start: item.born });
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
      go.classList.toggle("is-filling", working);
      const problem = state === "ready" ? options.problem?.() || "" : "";
      go.disabled = !any || done || Boolean(problem) || adding > 0;
      if (problem && (hint || !message)) { say(problem); hint = true; } else if (!problem && hint) say("");
      $("take-box").hidden = !done;
      take.textContent = count > 1 ? `모두 받기 (ZIP, ${count}개)` : "받기";
      if (done && hadFocus) take.focus();
    }

    function badge(item) {
      const b = document.createElement("span");
      b.className = "files__ok";
      b.innerHTML = '<svg class="ico tick" aria-hidden="true"><use href="#i-check"/></svg>';
      Motion.move(b, [{ opacity: 0, transform: "scale(0.6)" }, { opacity: 1, transform: "none" }], 280, { start: item.doneAt });
      Motion.move(b.firstElementChild, [{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], 360, { start: item.doneAt + 90 });
      return b;
    }

    // 끝난 파일에 체크를 그리고 용량을 줄인다. 한꺼번에 끝나도 위에서부터 차례로 보인다.
    let last = 0;
    function finish(item) {
      item.doneAt = last = Math.max(performance.now(), last + 90);
      updateRow(item);
      item.pic.parentElement.append(badge(item));
      const made = item.outputs[0];
      if (!item.look && made && /^image\//.test(made.blob.type)) look(item, made.blob, "image");
      count();
    }

    function total() {
      const [small, big] = options.summary(items, merged);
      $("total").firstElementChild.textContent = small;
      $("total").lastElementChild.textContent = big;
    }

    // 파일이나 고른 값이 바뀌면 전에 만든 결과를 버리고 처음 상태로 돌린다.
    function reset() {
      items.forEach((i) => { i.outputs = []; i.error = i.progress = i.result = ""; i.to = undefined; i.doneAt = 0; i.shrunk = false; });
      merged = null;
      state = "ready";
      say("");
      render();
    }

    async function add(fileList) {
      if (state === "working") { missed = true; say("지금은 넣을 수 없어요. 작업이 끝난 뒤에 다시 넣어 주세요."); return; }
      const files = [...fileList].sort((a, b) => a.name.localeCompare(b.name, "ko", { numeric: true }));
      const refused = [], fresh = [];
      adding++;
      go.disabled = true;   // 다 들어오기 전에 시작하면 늦게 들어온 파일이 빠진다
      for (const file of files) {
        const kind = await Files.sniff(file).catch(() => null);
        if (kind && options.accepts(kind)) { const item = { file, kind, outputs: [] }; items.push(item); fresh.push(item); }
        else refused.push(file.name);
      }
      adding--;
      if (fresh.length) {
        const now = performance.now();
        fresh.forEach((item, i) => { item.born = now + Math.min(i, 8) * 70; });
        options.added?.(items);
        reset();
        fresh.forEach((item) => look(item, item.file, item.kind));
      } else render();
      if (refused.length) say(`넣지 못한 파일이 있어요. ${refused.join(", ")} (${options.only || "사진과 PDF만"} 넣을 수 있어요)`, true);
    }

    const reason = (e) => (e instanceof Files.FileError ? e.message : "처리하지 못했어요. 파일이 너무 크거나 손상됐을 수 있어요.");

    async function work() {
      reset();
      state = "working";
      stop = missed = false;
      finished = last = 0;
      fill(0.03);
      render();
      const used = new Set(), stopped = () => { if (stop) throw new Stopped(); };
      let queue = [...items], mergeFailed = false;
      try {
        if (options.together && options.ordered?.(items)) {
          const group = await options.together(items, { used, step, fill, stopped });
          merged = group.output;
          mergeFailed = !merged;
          queue = group.rest;
          if (merged) items.filter((i) => !queue.includes(i)).forEach(finish);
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
          if (!item.error) finish(item);
          fill((items.indexOf(item) + 1) / items.length);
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
      total();
      Motion.move($("take-box"), [{ opacity: 0, transform: "translateY(12px)" }, { opacity: 1, transform: "none" }], 360);
      const failed = items.filter((i) => i.error).length;
      if (mergeFailed) say("합치지 못했어요. 문제가 있는 파일을 빼고 다시 해 주세요.", true);
      else if (failed) say(`${failed}개는 처리하지 못했어요.`, true);
      else say("");
      if (missed) say(`${message ? `${message} ` : ""}${LATE}`, true);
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
    clear.addEventListener("click", () => { items.forEach(forget); items = []; options.cleared?.(); reset(); picker.focus(); });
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
