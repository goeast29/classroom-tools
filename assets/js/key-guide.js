// 설정: API 키 발급 가이드. 캡처 위에 누를 곳을 테두리로 짚어 준다.
// 캡처의 키 끝자리, 프로젝트 번호, 주소 이름은 모두 지어낸 것이다. 새로 찍을 때도 진짜 키와 이메일이 보이지 않게 한다.
window.KeyGuide = (() => {
  const pct = (n, of) => `${+(n / of * 100).toFixed(2)}%`;
  const place = ({ size: [w, h], at: [x, y, wide, tall] }, end = "") =>
    `--ratio${end}:${w}/${h};--x${end}:${pct(x, w)};--y${end}:${pct(y, h)};--w${end}:${pct(wide, w)};--h${end}:${pct(tall, h)};`;

  // big 은 넓은 화면, small 은 휴대폰에서 보일 그림. size 는 그림 크기, at 은 누를 곳 [왼쪽, 위, 너비, 높이]
  const capture = (alt, big, small) => `
    <picture class="capture" style="${place(big)}${place(small, "-s")}">
      <source media="(min-width: 40.01rem)" srcset="assets/img/guide/${big.file}.webp">
      <img src="assets/img/guide/${small.file}.webp" alt="${alt}" decoding="async"><i></i>
    </picture>`;
  const button = (href, text) => `<a class="btn" href="${href}" target="_blank" rel="noopener">${text}<svg class="ico" aria-hidden="true"><use href="#i-out"/></svg></a>`;
  const down = `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 10l5 5 5-5"/></svg>`;
  const more = (question, body) => `<details class="guide__more"><summary>${question}${down}</summary><div>${body}</div></details>`;
  const keep = (text) => `<span class="keep">${text}</span>`;
  const paste = ["붙여넣고 저장해요", `이 화면으로 돌아와 위쪽 칸에 붙여넣고 ${keep("‘저장’을")} 눌러요.`];

  // [할 일, 설명, 그 아래에 보일 것]
  const STEPS = {
    short: () => [
      ["숏.한국 프로필을 열어요", "구글이나 네이버 계정으로 로그인해요. 처음이면 짧은 주소에 들어갈 이름을 정해요.",
        button("https://xn--0p4b.xn--3e0b707e/login?next=%2Fprofile", "숏.한국 프로필 열기")],
      [`${keep("‘키 만들기’를")} 눌러요`, `${keep("‘코드별 API 키’")} 아래에 있어요.`,
        capture("내 주소 오른쪽에 있는 키 만들기 단추",
          { file: "short-make", size: [548, 108], at: [452, 48, 83, 52] }, { file: "short-make-small", size: [352, 108], at: [252, 47, 90, 52] })
        + more("‘키 만들기’가 안 보이나요?", `<p>전에 만든 키가 있어서 그래요. 그 키를 모르면 ${keep("‘폐기’를")} 누르고 새로 만드세요. 폐기한 키는 어디에서도 쓸 수 없어요.</p>`)],
      [`${keep("‘키 복사’를")} 눌러요`, "키는 지금 한 번만 보여요. 화면을 닫기 전에 복사하세요.",
        capture("만들어진 키 아래에 있는 키 복사 단추",
          { file: "short-copy", size: [548, 178], at: [14, 119, 71, 52] }, { file: "short-copy-small", size: [352, 202], at: [10, 143, 77, 52] })],
      paste,
    ],
    gemini: () => [
      ["구글 API 키 페이지를 열어요", "개인 구글 계정으로 로그인하세요. 처음이면 약관에 동의해요.",
        button("https://aistudio.google.com/apikey", "구글 API 키 페이지 열기")],
      ["복사 단추를 눌러요", "목록에 있는 키를 그대로 쓰면 돼요.",
        capture("API 키 목록에서 첫 번째 그림인 복사 단추",
          { file: "google-list", size: [1019, 360], at: [735, 262, 48, 46] }, { file: "google-copy-small", size: [460, 170], at: [176, 82, 48, 46] })
        + more("목록이 비어 있나요?", `<p>${keep("‘API 키 만들기’를")} 누르고, 이어서 ${keep("‘키 만들기’를")} 눌러요.</p>`
          + capture("오른쪽 위에 있는 API 키 만들기 단추",
            { file: "google-list", size: [1019, 360], at: [833, 27, 158, 41] }, { file: "google-make-small", size: [460, 170], at: [274, 27, 158, 41] })
          + capture("새 키 만들기 창 오른쪽 아래에 있는 키 만들기 단추",
            { file: "google-new", size: [900, 540], at: [716, 410, 146, 60] }, { file: "google-new-small", size: [540, 200], at: [336, 90, 146, 60] }))],
      [paste[0], `${paste[1]} 방금 만든 키가 안 되면 1분 뒤에 다시 저장해 보세요.`],
    ],
  };

  const html = (name) => `<ol class="guide__steps">${STEPS[name]().map(([title, text, below = ""], i) => `
    <li><span class="guide__num" aria-hidden="true">${i + 1}</span><div><div><h3>${title}</h3><p>${text}</p></div>${below}</div></li>`).join("")}</ol>`;

  // 여는 단추와 펼쳐질 자리를 잇는다. 그림은 처음 펼칠 때 받는다.
  function attach(opener, body, name) {
    function set(open) {
      if (open && !body.firstChild) body.innerHTML = html(name);
      opener.setAttribute("aria-expanded", String(open));
      body.hidden = !open;
    }
    opener.addEventListener("click", () => {
      const open = body.hidden;
      set(open);
      if (open) Motion.move(body, [{ opacity: 0, transform: "translateY(-8px)" }, { opacity: 1, transform: "none" }], 280);
    });
    set(false);
    return { close: () => set(false) };
  }

  const opener = (label, id) => `<button type="button" class="howto" data-howto aria-controls="${id}" aria-label="${label}, 1분 만에 무료 API 키 발급받기">1분 만에 무료 API 키 발급받기${down}</button>`;

  return { attach, opener };
})();
