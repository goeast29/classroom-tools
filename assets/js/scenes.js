// 도구를 나타내는 그림. 첫 화면의 썸네일과 도구 화면의 제목 옆에 같은 그림을 쓴다.
// 규칙
// - 종이는 흰색, 결과물은 주황색.
// - 움직이는 부분에는 class="go-…" 를 붙이고 style.css 의 .is-playing 아래에서 움직인다.
// - 모든 도구는 정확히 var(--play), 1초 동안 움직이고 처음 그림으로 돌아와 끝난다. 새 도구도 같다.
window.Scenes = (() => {
  const sheet = (x, y, w, h, fold, extra = "") =>
    `<path class="paper" ${extra} d="M${x + 7} ${y}h${w - 7 - fold}l${fold} ${fold}v${h - fold - 7}a7 7 0 0 1-7 7h${14 - w}a7 7 0 0 1-7-7v${14 - h}a7 7 0 0 1 7-7z"/>`;
  const corner = (x, y, w, fold) => `<path class="fold" d="M${x + w - fold} ${y}v${fold - 4}a4 4 0 0 0 4 4h${fold - 4}z"/>`;

  // 진짜로 찍히는 QR코드. 찍으면 이 사이트가 열린다.
  // 세 모서리의 큰 네모는 늘 제자리에 있고, 작은 칸만 STEPS 번에 나눠 채운다.
  // 위쪽 줄일수록 먼저, 같은 높이에서는 무작위로 생긴다. --n 은 차례.
  function qr() {
    const code = qrcode(0, "L"), cell = 4, STEPS = 40, SCATTER = 0.24;
    code.addData("https://goeast29.github.io/classroom-tools/", "Byte");
    code.make();
    const count = code.getModuleCount(), size = count * cell, left = 120 - size / 2, top = 80 - size / 2, far = count - 7;
    const square = (c, r, n, more = 0) => `M${left + c * cell} ${top + r * cell}h${n * cell + more}v${n * cell + more}h-${n * cell + more}z`;
    const corners = [[0, 0], [far, 0], [0, far]], steps = Array(STEPS).fill("");
    let seed = 29;
    const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };   // 늘 같은 순서로 흩어진다
    for (let r = 0; r < count; r++) for (let c = 0; c < count; c++) {
      if (!code.isDark(r, c) || corners.some(([x, y]) => c >= x && c < x + 7 && r >= y && r < y + 7)) continue;
      const when = (r / (count - 1)) * (1 - SCATTER) + random() * SCATTER;
      steps[Math.min(STEPS - 1, Math.floor(when * STEPS))] += square(c, r, 1, 0.4);   // 칸 사이에 틈이 보이지 않게 조금 크게
    }
    return `<rect class="paper" x="${left - 12}" y="${top - 12}" width="${size + 24}" height="${size + 24}" rx="12"/>
      <g shape-rendering="crispEdges">${steps.map((d, n) => (d ? `<path class="ink go-cell" style="--n:${n / (STEPS - 1)}" d="${d}"/>` : "")).join("")}
        <rect class="paper-flat go-blank" x="${left - 1}" y="${top - 1}" width="${size + 2}" height="${size + 2}"/>
        ${corners.map(([x, y], n) => `<path class="ink" fill-rule="evenodd" d="${square(x, y, 7)}${square(x + 1, y + 1, 5)}"/><path class="${n ? "ink" : "sun"}" d="${square(x + 2, y + 2, 3)}"/>`).join("")}</g>`;
  }

  // 이어진 고리: 링크 표시
  const CHAIN = `<path d="M8.5 11.5a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M11.5 8.5a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>`;

  const DRAW = {
    qr,
    // 글자를 하나씩 지울 수 있게 뒤쪽 글자는 따로 나눈다. --n 은 지워지는 차례.
    short() {
      const keep = "docs.google", erase = [...".com/forms/d/…"];
      const letters = erase.map((c, i) => `<tspan class="go-letter" style="--n:${(erase.length - 1 - i) / erase.length}">${c}</tspan>`).join("");
      return `
      <rect class="trace" x="7" y="31" width="226" height="42" rx="11"/>
      <g class="go-long"><rect class="paper go-bar" x="6" y="30" width="228" height="44" rx="12"/>
        <g class="chain ink-2" transform="translate(20 42)">${CHAIN}</g>
        <text class="ink-2" x="48" y="57" font-size="14" font-weight="600">${keep}${letters}</text></g>
      <rect class="sun lift" x="59" y="92" width="122" height="44" rx="12"/>
      <g class="chain" transform="translate(73 104)">${CHAIN}</g>
      <text class="ink" x="101" y="120" font-size="18" font-weight="700">짧은 주소</text>`;
    },
    // 두 종이의 사진은 같고 이름표만 다르다. 겹쳐 놓고 주황 선이 지나가면 HEIC 가 JPG 로 바뀐다.
    convert() {
      const file = (x, y, name, tag, text) => `${sheet(x, y, 88, 116, 20)}${corner(x, y, 88, 20)}
        <rect class="fold" x="${x + 12}" y="${y + 26}" width="64" height="42" rx="5"/>
        <circle class="paper-flat" cx="${x + 26}" cy="${y + 38}" r="4.5"/><path class="paper-flat" d="M${x + 18} ${y + 62}l15-18 9 10 7-7 16 15z"/>
        <rect class="${tag}" x="${x + 12}" y="${y + 76}" width="64" height="28" rx="6"/>
        <text class="${text}" x="${x + 44}" y="${y + 96.5}" font-size="18" font-weight="700" text-anchor="middle">${name}</text>`;
      return `
      <g class="go-before"><g transform="rotate(-7 78 80)">${file(34, 22, "HEIC", "tag", "ink-2")}</g></g>
      <g class="go-after"><g transform="rotate(5 162 80)"><g class="go-wipe">${file(118, 22, "JPG", "sun", "ink")}</g></g></g>
      <rect class="sun go-line" x="74" y="12" width="4" height="136" rx="2"/>`;
    },
    compress: () => `
      <g class="ghost"><rect x="40" y="20" width="160" height="120" rx="14"/><rect x="60" y="35" width="120" height="90" rx="11"/></g>
      <g class="go-small"><rect class="sun lift" x="80" y="50" width="80" height="60" rx="8"/>
        <circle class="paper-flat" cx="98" cy="66" r="6"/><path class="paper-flat" d="M90 100l20-25 12 14 9-10 19 21z"/></g>`,
    ocr: () => `<g transform="translate(120 82) scale(0.9) translate(-120 -80)">
      <rect class="paper" x="66" y="20" width="108" height="120" rx="12"/>
      <rect class="sun go-mark" x="82" y="86" width="76" height="26" rx="4"/>
      <text class="ink go-read" x="120" y="107" font-size="72" font-weight="700" text-anchor="middle">가</text>
      <path class="frame go-frame" d="M46 34V18a10 10 0 0 1 10-10h16M168 8h16a10 10 0 0 1 10 10v16M194 126v16a10 10 0 0 1-10 10h-16M72 152H56a10 10 0 0 1-10-10v-16"/></g>`,
    settings: () => `
      <g class="knob"><path d="M52 48h136M52 80h136M52 112h136"/></g>
      <circle class="paper" cx="96" cy="48" r="13"/><circle class="sun lift" cx="150" cy="80" r="13"/><circle class="paper" cx="78" cy="112" r="13"/>`,
  };

  return {
    html: (id) => `<svg viewBox="0 0 240 160" aria-hidden="true">${DRAW[id]()}</svg>`,
  };
})();
