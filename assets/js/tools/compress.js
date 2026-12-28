// 용량 압축
// 파일을 넣으면 세 단계를 모두 실제로 줄여 보고, 단추마다 줄인 뒤의 용량을 보여준다.
// 한 번 만든 결과는 item.made 에 두었다가 그대로 내준다.
App.register("compress", () => {
  const LEVELS = [["low", "조금 줄이기"], ["mid", "적당히 줄이기"], ["high", "많이 줄이기"]];
  const box = document.querySelector("[data-compress]");
  const sum = (list) => list.reduce((a, b) => a + b, 0);
  let known = [], turn = 0, active = null, wanted = null, paused = false, lastLevel = "";

  // 지금 필요한 작업을 정하고, 돌고 있던 다른 작업은 멈추게 한다. 이미 끝난 것을 찾을 때는 그대로 둔다.
  function want(task) {
    if (task.over) return;
    wanted = task;
    if (active && active !== task) active.aborted = true;
  }

  // 한 단계의 결과. 같은 일을 두 번 하지 않고, 한 번에 하나씩만 압축한다.
  function make(item, level) {
    item.made ??= {};
    item.sizes ??= {};
    const key = item.kind === "pdf" ? level : "all";
    if (!item.made[key] || item.made[key].aborted) {
      const task = { item, key, aborted: false };
      const stopped = () => { if (item.gone || task.aborted) throw new FileTool.Stopped(); };
      const run = async () => {
        try {
          // 돌고 있는 작업이 끝날 때까지 기다린다. 그사이 다른 것을 골랐으면 시작하지 않고 물러난다.
          while (active) await active.done.catch(() => {});
          if (wanted !== task) task.aborted = true;
          stopped();
          active = task;
          return item.kind === "pdf"
            ? await Shrink.pdf(item.file, level, { stopped, step: (text) => { if (item.watch?.level === level) item.watch.step(text); } })
            : await Shrink.image(item.file, item.kind, stopped);
        } finally { task.over = true; if (active === task) active = null; }
      };
      want(task);
      task.done = run();
      item.made[key] = task;
      task.done.catch((e) => {
        if (e instanceof FileTool.Stopped && item.made?.[key] === task) delete item.made[key];
      });
    }
    const task = item.made[key];
    want(task);
    const result = key === "all" ? task.done.then((all) => all[level]) : task.done;
    result.then(
      (small) => { item.sizes[level] = small ? small.blob.size : item.file.size; },
      (e) => { if (!(e instanceof FileTool.Stopped)) item.sizes[level] = null; },
    );
    return { task, result };
  }

  // 단추에 용량을 적는다. 읽지 못한 파일(null)은 빼고 더한다.
  function show() {
    const now = sum(known.map((i) => i.file.size));
    box.querySelector("[data-now]").textContent = known.length ? `지금 ${Files.size(now)}` : "";
    for (const [level] of LEVELS) {
      const place = box.querySelector(`[data-size="${level}"]`), sizes = known.map((i) => i.sizes?.[level]);
      const ready = known.length > 0 && !sizes.includes(undefined), good = known.filter((_, n) => sizes[n]);
      place.hidden = !known.length || (!ready && paused) || (ready && !good.length);
      place.classList.toggle("is-waiting", !ready);
      place.querySelector("b").textContent = ready ? Files.size(sum(good.map((i) => i.sizes[level]))) : "계산 중…";
    }
  }

  // 고른 단계부터 차례로 줄여 본다. 파일이 바뀌거나 '압축하기'를 누르면 그만두고 비켜 준다.
  async function measure() {
    const mine = ++turn, chosen = App.choice("cp-level").value;
    for (const level of [chosen, ...LEVELS.map(([id]) => id).filter((id) => id !== chosen)]) {
      for (const item of [...known]) {
        if (mine !== turn) return;
        await make(item, level).result.catch(() => {});
        if (mine === turn) show();
      }
    }
  }

  // 결과를 기다리되, 멈추기를 누르면 바로 그만 기다린다.
  async function wait(result, stopped) {
    let over = false;
    const end = () => { over = true; };
    result.then(end, end);
    while (!over) {
      stopped();
      await Promise.race([result.catch(() => {}), new Promise((resolve) => setTimeout(resolve, 150))]);
    }
    return result;
  }

  FileTool.create(box, {
    id: "cp",
    action: "압축하기",
    zipName: "압축한 파일",
    formats: "JPG, PNG, WebP, HEIC, BMP, AVIF, PDF",
    controls: App.choiceHtml("cp-level", '줄이는 정도 <span class="choice__now" data-now></span>', LEVELS.map(([id, name]) =>
      [id, `${name}<small class="amount" data-size="${id}" hidden><b></b></small>`]), "mid"),
    accepts: (kind) => kind !== "gif",   // 움직이는 GIF 가 멈춰 버린다
    only: "GIF를 뺀 사진과 PDF만",

    update({ items, working }) {
      const level = App.choice("cp-level").value;
      const same = level === lastLevel && items.length === known.length && items.every((i, n) => i === known[n]);
      lastLevel = level;
      if (!same) paused = false;
      known.filter((i) => !items.includes(i)).forEach((i) => { i.gone = true; i.made = null; });
      known = [...items];
      show();
      if (working || paused) turn++; else measure();
    },

    async run(item, { used, step, stopped }) {
      paused = false;
      const level = App.choice("cp-level").value, base = Files.baseName(item.file.name), before = item.file.size;
      item.watch = { level, step };
      const { task, result } = make(item, level);
      let small;
      try {
        small = await wait(result, () => {
          try { stopped(); } catch (e) { task.aborted = true; paused = true; throw e; }
        });
      } finally { item.watch = null; }
      if (!small) {
        const clean = item.kind === "jpg" ? await Files.cleanJpeg(item.file) : null;
        item.to = (clean || item.file).size;
        item.result = `더 줄일 수 없어 ${clean ? "촬영 위치 같은 정보만 지웠어요" : "그대로예요"}`;
        const ext = item.file.name.match(/\.([^.]+)$/)?.[1] || item.kind;
        return [{ name: Files.unique(used, base, ext), blob: clean || item.file, same: true }];
      }
      const changed = small.ext !== item.kind ? `, ${small.ext.toUpperCase()}로 바뀜` : "";
      item.to = small.blob.size;
      item.shrunk = true;
      item.result = `${Math.round((1 - small.blob.size / before) * 100)}% 줄어듦${changed}`;
      return [{ name: Files.unique(used, `${base}_압축`, small.ext), blob: small.blob }];
    },

    summary(items) {
      const before = sum(items.filter((i) => i.outputs.length).map((i) => i.file.size)), after = sum(items.flatMap((i) => i.outputs.map((o) => o.blob.size)));
      if (after >= before || items.every((i) => !i.outputs.length || i.outputs[0].same)) return ["", "이미 충분히 작아요"];
      return [`${Files.size(before)}에서`, `${Files.size(after)}로 줄었어요`];
    },
  });
});
