// 여러 도구가 함께 쓰는 부품: 주소 읽기(Address)와 QR코드 상자(QrPanel)

window.Address = {
  // https:// 없이 쓴 말이 주소처럼 생겼어도 이름이 섞였거나(1모둠,a.com) 파일 이름이면(계획서.hwp) 주소로 보지 않는다.
  notSite(text) {
    const host = text.split(/[/?#:]/)[0], last = host.split(".").pop().normalize("NFC");
    return /[^\p{L}\p{M}\p{N}._-]/u.test(host)
      || (/[가-힣]/.test(last) && !["한국", "닷컴", "닷넷", "삼성"].includes(last))
      || (host === text && /^(hwpx?|hwtx?|docx?|xlsx?|pptx?|pdf|txt|csv|zip|jpe?g|png|gif|bmp|webp|heic|mp[34]|wav|m4a|avi)$/i.test(last));
  },

  // 입력값을 읽는다. 결과: null(빈칸) | { error } | { isUrl, value(담을 값), shown(보여줄 값), host, addedHttps }
  read(raw) {
    const text = raw.trim();
    if (!text) return null;
    const hasHttp = /^https?:/i.test(text);
    const looksLikeSite = !/[\s@]/.test(text.split(/[/?#]/)[0])
      && !/^[a-z][a-z0-9+.-]*:(?!\d)/i.test(text)
      && /^[^/?#:]+\.[^/?#:.\d][^/?#:.]+(:\d+)?([/?#].*)?$/.test(text) && !this.notSite(text);
    // 브라우저는 주소 속 줄바꿈을 지워 두 주소를 하나로 붙여 버린다. 엉뚱한 주소가 되기 전에 막는다.
    if (hasHttp && /[\r\n]|[\p{L}\p{N}_-]https?:\/\//iu.test(text))
      return { error: "주소는 한 번에 하나만, 줄을 바꾸지 말고 넣어 주세요." };
    if (!hasHttp && !looksLikeSite) return { isUrl: false, value: text, shown: text, host: "글자" };
    try {
      const url = new URL(hasHttp ? text : `https://${text}`);
      if (/%20/.test(url.hostname)) throw new Error("도메인에 빈칸");
      // 한글 주소는 어떤 QR 앱에서도 열리도록 표준 형태(url.href)로 담는다.
      return { isUrl: true, value: url.href, shown: text, addedHttps: !hasHttp,
        host: text.replace(/^https?:\/\//i, "").split(/[/?#]/)[0] };
    } catch {
      return { error: "주소 형식이 맞지 않아요. 빈칸이나 빠진 글자가 없는지 확인해 주세요." };
    }
  },
};

window.QrPanel = (() => {
  const IMAGE_SIZE = 1024;   // 저장되는 이미지의 최대 가로세로 크기(px)
  const QUIET = 4;           // QR 규격이 요구하는 바깥 여백(칸)
  const DENSE = 57;          // 이보다 칸이 많으면 멀리서 찍기 어려움

  qrcode.stringToBytes = (s) => Array.from(new TextEncoder().encode(s));

  function encode(value) {
    for (const level of ["M", "L"]) {
      try {
        const qr = qrcode(0, level);
        qr.addData(value, "Byte");
        qr.make();
        return qr;
      } catch { /* 용량을 넘으면 다음 단계로 */ }
    }
    return null;
  }

  function draw(target, qr, label) {
    const count = qr.getModuleCount();
    const total = count + QUIET * 2;
    const cell = Math.floor(IMAGE_SIZE / total);
    target.width = target.height = cell * total;
    target.setAttribute("aria-label", label);
    paint(target.getContext("2d"), qr, 0, 0, target.width);
  }

  // QR코드가 처음 나타날 때 첫 화면의 썸네일처럼 채운다. 큰 네모 세 개는 처음부터 있고, 작은 네모는 위에서부터 여기저기 생긴다.
  function show(target, qr, p) {
    const count = qr.getModuleCount(), cell = target.width / (count + QUIET * 2), far = count - 7, ctx = target.getContext("2d");
    let seed = 29;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, target.width, target.height);
    ctx.fillStyle = "#000";
    for (let r = 0; r < count; r++) for (let c = 0; c < count; c++) {
      seed = (seed * 16807) % 2147483647;
      const big = (r < 7 && (c < 7 || c >= far)) || (r >= far && c < 7);
      if (qr.isDark(r, c) && (big || (r / count) * 0.72 + (seed / 2147483647) * 0.28 <= p)) ctx.fillRect((c + QUIET) * cell, (r + QUIET) * cell, cell, cell);
    }
  }

  // 한 변이 side 인 자리에 그릴 때 작은 네모 한 칸의 크기
  const cellOf = (qr, side) => Math.floor(side / (qr.getModuleCount() + QUIET * 2));

  // 네모난 자리에 QR코드를 그린다. 칸이 흐려지지 않게 화소에 딱 맞춘다.
  function paint(ctx, qr, x, y, side) {
    const count = qr.getModuleCount(), cell = cellOf(qr, side), gap = (side - cell * count) / 2;
    const left = Math.round(x + gap), top = Math.round(y + gap);
    ctx.fillStyle = "#fff";
    ctx.fillRect(x, y, side, side);
    ctx.fillStyle = "#000";
    for (let r = 0; r < count; r++)
      for (let c = 0; c < count; c++)
        if (qr.isDark(r, c)) ctx.fillRect(left + c * cell, top + r * cell, cell, cell);
  }

  // 크게 보기 창은 하나를 함께 쓴다.
  const dialog = document.querySelector("[data-big]");
  dialog.querySelector("button").addEventListener("click", () => dialog.close());
  dialog.addEventListener("close", () => { if (document.fullscreenElement) document.exitFullscreen(); });
  document.addEventListener("fullscreenchange", () => { if (!document.fullscreenElement && dialog.open) dialog.close(); });

  function openBig({ qr, shown }) {
    draw(dialog.querySelector("canvas"), qr, `${shown} QR코드`);
    dialog.querySelector("p").textContent = shown.replace(/^https?:\/\//i, "");
    // 먼저 창 안에서 크게 띄우고, 되는 기기에서는 전체 화면으로 넓힌다. (dialog 자체는 전체 화면이 될 수 없다)
    dialog.showModal();
    document.documentElement.requestFullscreen?.().catch(() => {});
  }

  // options.quiet: 더 중요한 단추가 옆에 있을 때(주소 단축) 저장 단추를 눈에 덜 띄게 한다.
  function create(box, emptyText, options = {}) {
    box.innerHTML = `
      <p class="empty">${Scenes.ghost("qr")}<span></span></p>
      <canvas class="qr" role="img" hidden></canvas>
      <div class="do" hidden>
        <div class="do__row">
          <button type="button" class="btn${options.quiet ? "" : " btn--take"}" data-do="save">PNG로 저장</button>
          <button type="button" class="btn" data-do="copy"><svg class="ico" aria-hidden="true"><use href="#i-copy"/></svg>이미지 복사</button>
          <button type="button" class="btn" data-do="big">크게 보기</button>
        </div>
        <p class="note" role="status"></p>
      </div>`;
    const empty = box.querySelector(".empty"), take = box.querySelector(".do");
    const canvas = box.querySelector("canvas"), status = box.querySelector(".note");
    const buttons = box.querySelectorAll("button");
    empty.lastElementChild.textContent = emptyText;
    let current = null, finish = null, turn = 0;   // finish: 채우는 중이면 바로 다 채운다

    function say(message, isError = false) {
      status.classList.remove("hide");
      status.textContent = message;
      status.classList.toggle("is-error", isError);
    }

    const toBlob = () => new Promise((resolve, reject) => {
      finish?.();   // 덜 채워진 그림이 나가지 않게
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("이미지 생성 실패"))), "image/png");
    });

    const actions = {
      async save() {
        try {
          const url = URL.createObjectURL(await toBlob());
          const a = document.createElement("a");
          a.href = url;
          a.download = `QR_${current.fileName.replace(/[\\/:*?"<>|]/g, "_")}.png`;
          a.click();
          setTimeout(() => URL.revokeObjectURL(url), 10000);
          say(`${a.download} 파일로 저장했어요.`);
        } catch {
          say("저장하지 못했어요. QR코드를 마우스 오른쪽 단추로 눌러 저장해 주세요.", true);
        }
      },
      async copy() {
        try {
          await navigator.clipboard.write([new ClipboardItem({ "image/png": toBlob() })]);
          Motion.copied(box.querySelector('[data-do="copy"]'), status, "복사했어요. 문서에 붙여넣으세요.");
        } catch {
          say("이 브라우저에서는 복사할 수 없어요. PNG로 저장해 주세요.", true);
        }
      },
      big() { openBig(current); },
    };
    buttons.forEach((b) => b.addEventListener("click", actions[b.dataset.do]));

    return {
      // item: { value, shown, fileName } 또는 null(비우기). 결과: "ok" | "dense" | "too-long" | "empty"
      // fresh: 새로 채우며 보여줄지. 한 글자씩 쓰는 동안에는 처음 한 번만 채운다.
      set(item, fresh = !current) {
        const mine = ++turn;
        finish?.();
        finish = null;
        const qr = item && encode(item.value);
        current = qr ? { ...item, qr } : null;
        canvas.hidden = !current;
        empty.hidden = Boolean(current);
        take.hidden = !current;
        say("");
        if (!item) return "empty";
        if (!qr) return "too-long";
        draw(canvas, qr, `${item.shown} QR코드`);
        if (fresh) {
          let over = false;
          const end = Motion.run(700, (p) => {
            if (mine !== turn) return;
            if (p === 1) { over = true; if (current) draw(canvas, current.qr, `${current.shown} QR코드`); } else if (current) show(canvas, current.qr, p);
          });
          finish = over ? null : end;
        }
        return qr.getModuleCount() >= DENSE ? "dense" : "ok";
      },
    };
  }

  return { create, encode, paint, cell: cellOf };
})();
