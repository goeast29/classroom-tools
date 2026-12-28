// 글자 수 세기: 글자 수와 바이트. 글은 어디에도 보내거나 저장하지 않는다.
// 바이트는 학교생활기록부 기재요령(2026학년도)의 교육정보시스템 기준: 한글 3, 영문·숫자 1, 엔터 1.
// 기재요령에 없는 기호는 UTF-8 의 크기로 센다.
App.register("count", () => {
  const $ = (name) => document.querySelector(`[data-count-${name}]`);
  const text = document.getElementById("count-text"), copy = $("copy"), copied = $("copied");
  $("limits").innerHTML = App.choiceHtml("count-limit", "글자 수 한도", [["0", "없음"], ["50", "50자"], ["300", "300자"], ["500", "500자"], ["1000", "1,000자"]], "0");
  const limit = App.choice("count-limit"), encoder = new TextEncoder(), number = (n) => n.toLocaleString("ko-KR");
  const letters = (s) => [...s].length;
  const leaving = App.askBeforeLeaving(text);

  function render() {
    const all = text.value.normalize("NFC").replace(/\r\n?/g, "\n");   // 맥에서 온 글은 자음과 모음이 나뉘어 있어 합쳐 센다
    const bytes = encoder.encode(all).length, most = Number(limit.value) * 3, over = most > 0 && bytes > most;
    $("letters").textContent = number(letters(all.replace(/\n/g, "")));
    $("bare").textContent = number(letters(all.replace(/\s/g, "")));
    $("bytes").textContent = number(bytes);
    $("gauge").hidden = !most;
    $("bar").style.width = `${most ? Math.min(100, bytes / most * 100) : 0}%`;
    $("gauge").classList.toggle("is-over", over);
    $("left").textContent = !most ? "" : over ? `${number(bytes - most)}바이트 넘었어요 (한글 ${number(Math.ceil((bytes - most) / 3))}자)`
      : `${number(most)}바이트까지 ${number(most - bytes)}바이트 남았어요 (한글 ${number(Math.floor((most - bytes) / 3))}자)`;
    $("left").classList.toggle("is-error", over);
    copy.disabled = !text.value;
  }

  copy.addEventListener("click", async () => {
    try { await navigator.clipboard.writeText(text.value); leaving.saved(); Motion.copied(copy, copied, "복사했어요."); } catch {
      text.select();
      Motion.notCopied(copied, "Ctrl+C를 눌러 복사해 주세요.");
    }
  });
  text.addEventListener("input", () => { copied.textContent = ""; render(); });
  limit.addEventListener("change", render);
  render();
});
