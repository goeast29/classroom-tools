// 맞춤법 검사: 구글 AI(gemini-api.js)가 고친 글을 원래 글과 견주어(proofread.js) 보여주고, 고른 곳만 바꾼다.
App.register("spell", () => {
  const $ = (name) => document.querySelector(`[data-spell-${name}]`);
  const text = document.getElementById("spell-text"), go = $("go"), status = $("status"), list = $("list"), every = $("every"), more = $("more");
  const LIMIT = 50000;

  let source = "";      // 검사한 글
  let parts = [];       // [{ pieces, done }] 나눠서 보내는 묶음
  let fixes = [];       // Proofread.compare 의 고칠 곳에 applied(바꿨는지), picked(골랐는지)를 더한 것
  let job = null;       // 지금 하는 검사의 AbortController
  let shown = false;    // 결과를 보여주는 중인지

  const el = (tag, className, ...inside) => { const n = document.createElement(tag); n.className = className; n.append(...inside); return n; };
  const result = () => { let out = "", at = 0; for (const f of fixes) { out += source.slice(at, f.start) + (f.applied ? f.after : f.before); at = f.end; } return out + source.slice(at); };

  function say(message, isError = false, settings = false) {
    status.textContent = message;
    status.classList.toggle("is-error", isError);
    if (settings) { const a = el("a", "", "설정 열기"); a.href = "#/settings"; status.append(" ", a); }
  }

  // ---- 글 쓰는 화면 ----
  function render() {
    const size = text.value.length, over = size > LIMIT, account = Boolean(GeminiApi.account());
    $("no-key").hidden = account;
    $("count").textContent = over ? `한 번에 ${LIMIT.toLocaleString()}자까지 검사할 수 있어요. 지금 ${size.toLocaleString()}자예요.` : size ? `${size.toLocaleString()}자` : "";
    $("count").classList.toggle("is-error", over);
    go.disabled = !job && (!account || over || !text.value.trim());
    go.classList.toggle("btn--make", !job);
    go.textContent = job ? "멈추기" : "맞춤법 검사";
    text.readOnly = Boolean(job);
    for (const name of ["write", "do", "empty"]) $(name).hidden = shown;
    for (const name of ["was-top", "was", "now-top", "now", "fixes"]) $(name).hidden = !shown;
    $("work").classList.toggle("is-compare", shown);
  }

  // ---- 결과 화면 ----
  // 글 속의 고칠 곳. 누르면 그 자리에서 바꾸거나 되돌린다.
  function drawText(box, now) {
    const out = document.createDocumentFragment();
    let at = 0;
    fixes.forEach((f, n) => {
      const mark = el("button", `mark${f.applied ? " is-applied" : ""}`, (now && f.applied ? f.after : f.before) || "∨");
      mark.type = "button";
      mark.dataset.n = n;
      mark.setAttribute("aria-pressed", String(f.applied));
      mark.setAttribute("aria-label", `${f.before || "빈 곳"}, ${f.after || "지우기"}로 고치기`);
      if (now && f.applied && !f.after) mark.hidden = true;
      out.append(source.slice(at, f.start), mark);
      at = f.end;
    });
    out.append(source.slice(at));
    box.replaceChildren(out);
  }

  // 고칠 곳의 앞뒤 말을 조금 붙여 보여준다.
  function around(f, tag, word) {
    const line = source.slice(0, f.start).split(/[\r\n]/).pop(), rest = source.slice(f.end).split(/[\r\n]/)[0];
    const before = line.length > 16 ? `…${line.slice(-16).replace(/^\S*\s/, "")}` : line, after = rest.length > 16 ? `${rest.slice(0, 16).replace(/\s\S*$/, "")}…` : rest;
    return [before, el(tag, "", word || " "), after];
  }

  function drawList() {
    list.replaceChildren(...fixes.map((f, n) => {
      const pick = el("input", "");
      pick.type = "checkbox";
      pick.setAttribute("aria-label", `‘${f.before}’ 선택`);
      const why = el("p", "fix__why", el("b", "", f.kind), f.why ? ` ${f.why}` : "");
      if (f.doubt) why.append(el("span", "fix__doubt", "낱말이 바뀌어요. 뜻이 맞는지 확인해 주세요."));
      const button = el("button", "btn btn--small");
      button.type = "button";
      const row = el("li", "fix", el("label", "fix__pick", pick), el("p", "fix__was", ...around(f, "del", f.before)), el("p", "fix__now", ...around(f, "ins", f.after)), why, button);
      row.dataset.n = n;
      row.fix = f;
      return row;
    }));
  }

  function update() {
    [...list.children].forEach((row, n) => {
      const f = fixes[n], pick = row.querySelector("input"), button = row.querySelector("button");
      row.classList.toggle("is-applied", f.applied);
      pick.checked = f.applied || f.picked;
      pick.disabled = f.applied;
      button.textContent = f.applied ? "되돌리기" : "적용";
      button.setAttribute("aria-label", `‘${f.before}’ ${button.textContent}`);
    });
    const waiting = fixes.filter((f) => !f.applied), picked = waiting.filter((f) => f.picked);
    $("left").textContent = waiting.length === fixes.length ? `고칠 곳 ${fixes.length}곳` : waiting.length ? `고칠 곳 ${fixes.length}곳 중 ${fixes.length - waiting.length}곳 적용` : `${fixes.length}곳 모두 적용했어요`;
    $("some").textContent = `선택한 ${picked.length}곳 적용`;
    $("some").disabled = !picked.length;
    $("all").textContent = waiting.length ? "전체 적용" : "전체 되돌리기";
    $("all").classList.toggle("btn--make", waiting.length > 0);
    every.disabled = !waiting.length;
    every.checked = waiting.length > 0 && picked.length === waiting.length;
    every.indeterminate = picked.length > 0 && picked.length < waiting.length;
    $("copied").textContent = "";
    for (const [box, now] of [[$("was"), false], [$("now"), true]]) { const top = box.scrollTop; drawText(box, now); box.scrollTop = top; }
  }

  function apply(some, applied = true) {
    some.forEach((f) => { f.applied = applied; });
    update();
  }

  // 답이 새로 올 때마다 다시 그린다. 누르던 단추와 넘겨 보던 자리는 그대로 둔다.
  function open() {
    const row = list.contains(document.activeElement) && document.activeElement.closest("li"), tag = document.activeElement.tagName, held = row && row.fix;
    shown = true;
    render();
    drawList();
    update();
    if (held) list.children[fixes.indexOf(held)]?.querySelector(tag)?.focus({ preventScroll: true });
  }

  // ---- 검사 ----
  function explain(e) {
    if (e.kind === "stopped") return ["멈췄어요."];
    if (e.kind === "key") return ["구글 AI API 키가 맞지 않아요.", true, true];
    if (!e.kind) console.error(e);
    return [GeminiApi.PROBLEM[e.kind] || `구글 AI가 검사하지 못했어요. 다시 해 주세요.${e.status ? ` (오류 ${e.status})` : ""}`, true];
  }

  // 묶음을 한꺼번에 보내고, 답이 오는 대로 보여준다.
  async function run() {
    const mine = job = new AbortController(), queue = parts.filter((p) => !p.done), began = Date.now(), clock = el("span", "");
    let problem = null;
    clock.setAttribute("aria-hidden", "true");   // 1초마다 바뀌는 숫자는 소리로 읽지 않는다
    const tick = () => { const s = Math.floor((Date.now() - began) / 1000); clock.textContent = s < 2 ? "" : ` ${s}초${s >= 8 ? ". 구글 AI가 붐벼서 늦어지고 있어요" : ""}`; };
    const tell = () => {
      const place = shown ? more.firstElementChild : status, done = parts.filter((p) => p.done).length;
      place.classList.remove("is-error");
      place.textContent = shown ? `나머지를 검사하는 중… ${done}/${parts.length}` : "검사하는 중…";
      place.append(clock);
      more.hidden = !shown;
      more.lastElementChild.hidden = true;
    };
    const ticking = setInterval(tick, 1000);
    render();
    tell();
    await Promise.all(queue.map(async (part) => {
      try {
        // 묶음이 많으면 두 모델에 나눠 보내 1분에 보낼 수 있는 횟수를 넘지 않게 한다.
        const some = await Proofread.check(part.pieces, mine.signal, parts.length > 8 ? parts.indexOf(part) : 0);
        if (job !== mine) return;
        part.done = true;
        if (some.length) {
          fixes = [...fixes, ...some.map((f) => ({ ...f, applied: false, picked: !f.doubt }))].sort((a, b) => a.start - b.start);
          open();
        }
        tell();
      } catch (e) { if (!problem || problem.kind === "stopped") problem = e; }
    }));
    clearInterval(ticking);
    if (job !== mine) return;
    job = null;
    const left = parts.some((p) => !p.done), [message, ...how] = problem ? explain(problem) : [""];
    if (shown) {
      more.hidden = !left;
      more.lastElementChild.hidden = false;
      more.firstElementChild.classList.add("is-error");
      more.firstElementChild.textContent = left ? `글의 일부를 아직 검사하지 못했어요. ${message}` : "";
      say("");
    } else if (problem) say(message, ...how); else say("고칠 곳을 찾지 못했어요.");
    render();
  }

  function start() {
    source = text.value;
    parts = Proofread.split(source).map((pieces) => ({ pieces, done: false }));
    fixes = [];
    if (!parts.length) { say("한글이 없어요. 한글로 쓴 글을 넣어 주세요.", true); return; }
    run();
  }

  go.addEventListener("click", () => (job ? job.abort() : start()));
  text.addEventListener("input", () => { say(""); render(); });
  more.lastElementChild.addEventListener("click", () => run());
  $("back").addEventListener("click", () => {
    const old = job;
    job = null;
    old?.abort();
    shown = false;
    say("");
    render();
    text.focus();
  });
  $("all").addEventListener("click", () => { const waiting = fixes.filter((f) => !f.applied); apply(waiting.length ? waiting : fixes, waiting.length > 0); });
  $("some").addEventListener("click", () => apply(fixes.filter((f) => !f.applied && f.picked)));
  every.addEventListener("change", () => { fixes.forEach((f) => { if (!f.applied) f.picked = every.checked; }); update(); });
  list.addEventListener("change", (e) => { fixes[e.target.closest("li").dataset.n].picked = e.target.checked; update(); });
  list.addEventListener("click", (e) => {
    const button = e.target.closest("button");
    if (button) { const f = fixes[button.closest("li").dataset.n]; apply([f], !f.applied); }
  });
  for (const name of ["was", "now"]) {
    const box = $(name), other = $(name === "was" ? "now" : "was");
    box.addEventListener("click", (e) => {
      const mark = e.target.closest(".mark");
      if (!mark) return;
      const { n } = mark.dataset;
      apply([fixes[n]], !fixes[n].applied);
      box.querySelector(`[data-n="${n}"]`).focus({ preventScroll: true });
    });
    // 두 글을 같은 자리로 맞춰 넘긴다. 가리키고 있는 쪽만 따른다.
    box.addEventListener("scroll", () => {
      if (!box.matches(":hover, :focus, :focus-within")) return;
      other.scrollTop = box.scrollTop / Math.max(1, box.scrollHeight - box.clientHeight) * (other.scrollHeight - other.clientHeight);
    });
  }
  $("copy").addEventListener("click", async () => {
    try { await navigator.clipboard.writeText(result()); $("copied").textContent = "복사했어요."; } catch {
      getSelection().selectAllChildren($("now"));
      $("copied").textContent = "Ctrl+C를 눌러 주세요.";
    }
  });

  return render;
});
