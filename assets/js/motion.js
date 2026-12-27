// 여러 도구가 함께 쓰는 움직임. 하는 일을 알려 주는 곳에만 쓰고, 기기에서 움직임을 줄이면 바로 마지막 모습이 된다.
window.Motion = (() => {
  const EASE = "cubic-bezier(0.16, 1, 0.3, 1)";
  const calm = matchMedia("(prefers-reduced-motion: reduce)");

  // start 부터 움직인다(performance.now 기준). 화면을 다시 그려도 새 요소에 다시 부르면 하던 데서 이어진다.
  function move(el, frames, duration, { start = performance.now(), easing = EASE } = {}) {
    const passed = performance.now() - start;
    if (calm.matches || passed >= duration) return null;
    const a = el.animate(frames, { duration, easing, fill: "backwards" });
    a.currentTime = passed;
    return a;
  }

  // 0 에서 1 까지 draw 를 부른다. 돌려받은 함수를 부르면 바로 끝낸다.
  function run(duration, draw) {
    const start = performance.now();
    let over = false;
    const finish = () => { if (!over) { over = true; draw(1); } };
    const tick = (now) => {
      if (over) return;
      const p = (now - start) / duration;
      if (p >= 1) finish(); else { draw(Math.max(0, p)); requestAnimationFrame(tick); }
    };
    if (calm.matches || document.hidden) finish(); else { draw(0); requestAnimationFrame(tick); }
    return finish;
  }

  // 목록이 바뀐 뒤 남은 줄이 옛자리에서 새 자리로 미끄러진다. rows() 는 [이름표, 요소] 목록
  function glide(rows, change, wait = 0) {
    const top = new Map(rows().map(([key, el]) => [key, el.getBoundingClientRect().top]));
    change();
    for (const [key, el] of rows()) {
      const by = top.has(key) ? top.get(key) - el.getBoundingClientRect().top : 0;
      if (by) move(el, [{ transform: `translateY(${by}px)` }, { transform: "none" }], 320, { start: performance.now() + wait });
    }
  }

  // 뺀 줄은 오른쪽으로 옅어지며 사라진다. 진짜 줄은 이미 없고, 모습만 잠깐 남긴다.
  function ghost(row) {
    const list = row.parentElement, copy = row.cloneNode(true);
    Object.assign(copy.style, { position: "absolute", top: `${row.offsetTop}px`, left: `${row.offsetLeft}px`, width: `${row.offsetWidth}px`, pointerEvents: "none" });
    copy.inert = true;
    copy.setAttribute("aria-hidden", "true");
    return () => {
      const a = move(copy, [{ opacity: 1, transform: "none" }, { opacity: 0, transform: "translateX(28px)" }], 180, { easing: "ease-in" });
      if (!a) return;
      list.append(copy);
      a.finished.catch(() => {}).finally(() => copy.remove());
    };
  }

  // 여러 개 중 하나 고르기: 흰 칸이 앞서 고른 자리에서 새 자리로 미끄러진다.
  const chosen = new WeakMap();
  const remember = (row) => chosen.set(row, row.querySelector(":checked"));
  function slide(row) {
    const to = row.querySelector(":checked"), from = chosen.get(row) || [...row.querySelectorAll("input")].find((i) => i.defaultChecked);
    remember(row);
    if (!from || from === to || !to || !row.offsetParent) return;
    const place = (input) => { const s = input.nextElementSibling, l = s.offsetParent; return { left: `${l.offsetLeft + s.offsetLeft}px`, top: `${l.offsetTop + s.offsetTop}px`, width: `${s.offsetWidth}px`, height: `${s.offsetHeight}px` }; };
    row.querySelector(".choice__slide")?.remove();
    const box = document.createElement("i");
    box.className = "choice__slide";
    const a = move(box, [place(from), place(to)], 320);
    if (!a) return;
    row.append(box);
    row.classList.add("is-sliding");
    a.finished.then(() => { row.classList.remove("is-sliding"); box.remove(); }, () => {});
  }
  document.addEventListener("change", (e) => { const row = e.target.closest?.(".choice__row"); if (row) slide(row); });

  // 복사한 단추가 잠깐 체크로 바뀐다. note 에는 소리로 읽을 글만 남긴다.
  const timers = new WeakMap();
  function copied(button, note, message) {
    note.classList.remove("is-error");
    note.classList.add("hide");
    note.textContent = message;
    if (!button.querySelector(".swap")) {
      const swap = document.createElement("span"), was = document.createElement("span"), now = document.createElement("span");
      swap.className = "swap";
      was.append(...button.childNodes);
      now.innerHTML = '<svg class="ico tick" aria-hidden="true"><use href="#i-check"/></svg>복사했어요';
      now.setAttribute("aria-hidden", "true");
      swap.append(was, now);
      button.append(swap);
    }
    const [was, now] = button.querySelector(".swap").children;
    const out = [{ opacity: 1, transform: "none" }, { opacity: 0, transform: "translateY(-10px)" }], into = [{ opacity: 0, transform: "translateY(10px)" }, { opacity: 1, transform: "none" }];
    const later = (ms) => ({ start: performance.now() + ms });
    const again = button.classList.contains("is-copied");
    clearTimeout(timers.get(button));
    button.classList.add("is-copied");
    if (!again) { move(was, out, 160); move(now, into, 300, later(60)); }
    move(now.querySelector(".tick"), [{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], 380, later(140));
    timers.set(button, setTimeout(() => { button.classList.remove("is-copied"); move(now, out, 160); move(was, into, 300, later(60)); }, 1900));
  }
  function notCopied(note, message) {
    note.classList.remove("hide");
    note.textContent = message;
  }

  return { move, run, glide, ghost, remember, copied, notCopied, get calm() { return calm.matches; } };
})();
