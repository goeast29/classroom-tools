// 사진 속 글자를 이 컴퓨터 안에서 읽는다. (PaddleOCR 한국어 모델 + ONNX Runtime)
// 받는 것: { bitmap }   보내는 것: { step } … { text } 또는 { error }
const VENDOR = new URL("../vendor/", location.href).href;
importScripts(`${VENDOR}onnxruntime/ort.wasm.min.js`);
ort.env.wasm.wasmPaths = `${VENDOR}onnxruntime/`;
ort.env.wasm.numThreads = 1;   // GitHub Pages 에서는 여러 갈래로 나눠 돌릴 수 없다

const LINE = 48;                    // 글자 인식 모델이 받는 줄 높이
const SPACE = 0.04;                 // 글자 사이에서 빈칸일 가능성이 이보다 크면 띄어 쓴다
let models = null, chars = null;

async function get(path) {
  const response = await fetch(VENDOR + path);
  if (!response.ok) throw new Error(`${path} ${response.status}`);
  return response;
}

function load() {
  models ??= Promise.all([
    get("paddleocr/det.onnx").then((r) => r.arrayBuffer()),
    get("paddleocr/korean-rec.onnx").then((r) => r.arrayBuffer()),
    get("paddleocr/korean-dict.txt").then((r) => r.text()),
  ]).then(async ([det, rec, dict]) => {
    // 글자표의 첫 줄(0번)은 빈 자리이고, 마지막 번호는 빈칸이다.
    chars = [...dict.replace(/\r/g, "").replace(/\n$/, "").split("\n"), " "];
    const options = { executionProviders: ["wasm"], graphOptimizationLevel: "all" };
    return { det: await ort.InferenceSession.create(new Uint8Array(det), options), rec: await ort.InferenceSession.create(new Uint8Array(rec), options) };
  }).catch((e) => { models = null; throw e; });
  return models;
}

function toTensor(ctx, width, height, mean, std) {
  const { data } = ctx.getImageData(0, 0, width, height), size = width * height, out = new Float32Array(size * 3);
  for (let i = 0; i < size; i++) for (let c = 0; c < 3; c++) out[c * size + i] = (data[i * 4 + c] / 255 - mean[c]) / std[c];
  return new ort.Tensor("float32", out, [1, 3, height, width]);
}

async function run(session, tensor) {
  const result = await session.run({ [session.inputNames[0]]: tensor });
  return result[session.outputNames[0]];
}

// 글자가 있는 줄을 찾는다. 결과: 원본 좌표의 기울어진 네모 [{ x, y, w, h, angle }]  (x, y 는 가운데)
async function findLines(session, bitmap) {
  // 작은 사진은 키우고, 큰 사진은 넓이를 기준으로 줄인다. (세로로 긴 캡처의 글자가 뭉개지지 않게)
  const scale = Math.min(Math.max(1, Math.min(2, 960 / Math.max(bitmap.width, bitmap.height))), Math.sqrt(3e6 / (bitmap.width * bitmap.height)));
  const W = Math.max(32, Math.round(bitmap.width * scale / 32) * 32), H = Math.max(32, Math.round(bitmap.height * scale / 32) * 32);
  const ctx = new OffscreenCanvas(W, H).getContext("2d", { willReadFrequently: true });
  ctx.imageSmoothingQuality = "high";
  ctx.fillStyle = "#fff";   // 투명한 바탕은 흰색으로 본다
  ctx.fillRect(0, 0, W, H);
  ctx.drawImage(bitmap, 0, 0, W, H);
  const map = (await run(session, toTensor(ctx, W, H, [0.485, 0.456, 0.406], [0.229, 0.224, 0.225]))).data;
  const sx = bitmap.width / W, sy = bitmap.height / H;

  // 이어진 점끼리 묶는다.
  const seen = new Uint8Array(W * H), stack = new Int32Array(W * H), blobs = [];
  for (let start = 0; start < W * H; start++) {
    if (seen[start] || map[start] < 0.3) continue;
    const points = [];
    let top = 0, score = 0;
    stack[top++] = start;
    seen[start] = 1;
    while (top) {
      const at = stack[--top], x = at % W, y = (at - x) / W;
      points.push(x * sx, y * sy);
      score += map[at];
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, ny = y + dy, next = ny * W + nx;
        if (nx < 0 || ny < 0 || nx >= W || ny >= H || seen[next] || map[next] < 0.3) continue;
        seen[next] = 1;
        stack[top++] = next;
      }
    }
    const n = points.length / 2;
    if (n < 12 || score / n < 0.5) continue;

    // 점들이 늘어선 방향이 곧 줄의 기울기다.
    let mx = 0, my = 0, xx = 0, yy = 0, xy = 0;
    for (let i = 0; i < points.length; i += 2) { mx += points[i]; my += points[i + 1]; }
    mx /= n;
    my /= n;
    for (let i = 0; i < points.length; i += 2) {
      const dx = points[i] - mx, dy = points[i + 1] - my;
      xx += dx * dx;
      yy += dy * dy;
      xy += dx * dy;
    }
    const spread = Math.hypot(xx - yy, 2 * xy), long = Math.sqrt((xx + yy + spread) / Math.max(1e-6, xx + yy - spread));
    blobs.push({ points, mx, my, long, size: n, angle: Math.atan2(2 * xy, xx - yy) / 2 });
  }

  // 짧은 줄은 기울기를 믿기 어려우니 긴 줄들의 가운데값을 따른다.
  const sure = blobs.filter((b) => b.long > 5 && Math.abs(b.angle) < 0.6).sort((a, b) => a.angle - b.angle);
  let half = sure.reduce((sum, b) => sum + b.size, 0) / 2, common = 0;
  for (const b of sure) { half -= b.size; if (half <= 0) { common = b.angle; break; } }
  if (Math.abs(common) < 0.004) common = 0;

  const boxes = blobs.map((b) => {
    const angle = b.long > 8 && Math.abs(b.angle - common) < 0.12 && common ? b.angle : common;
    const cos = Math.cos(angle), sin = Math.sin(angle);
    let left = Infinity, right = -Infinity, up = Infinity, down = -Infinity;
    for (let i = 0; i < b.points.length; i += 2) {
      const dx = b.points[i] - b.mx, dy = b.points[i + 1] - b.my, u = dx * cos + dy * sin, v = dy * cos - dx * sin;
      if (u < left) left = u;
      if (u > right) right = u;
      if (v < up) up = v;
      if (v > down) down = v;
    }
    const w = right - left + sx, h = down - up + sy, grow = w * h * 1.6 / (2 * (w + h));   // 모델이 줄여 놓은 만큼 다시 넓힌다
    const u = (left + right) / 2, v = (up + down) / 2;
    return { x: b.mx + u * cos - v * sin, y: b.my + u * sin + v * cos, w: w + grow * 2, h: h + grow * 2, angle };
  }).filter((b) => b.h >= 6 && b.w >= 4);
  return { boxes, common };
}

// 한 줄을 읽는다.
async function readLine(session, bitmap, box) {
  const width = Math.max(16, Math.round(box.w * LINE / box.h)), padded = Math.max(320, width);
  const ctx = new OffscreenCanvas(padded, LINE).getContext("2d", { willReadFrequently: true });
  ctx.imageSmoothingQuality = "high";
  ctx.fillStyle = "#808080";
  ctx.fillRect(0, 0, padded, LINE);
  ctx.beginPath();
  ctx.rect(0, 0, width, LINE);
  ctx.clip();
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, width, LINE);
  ctx.scale(LINE / box.h, LINE / box.h);
  ctx.translate(box.w / 2, box.h / 2);
  ctx.rotate(-box.angle);
  ctx.translate(-box.x, -box.y);
  ctx.drawImage(bitmap, 0, 0);

  const output = await run(session, toTensor(ctx, padded, LINE, [0.5, 0.5, 0.5], [0.5, 0.5, 0.5]));
  const [, steps, count] = output.dims, data = output.data, blank = count - 1;
  let text = "", before = 0, gap = 0, total = 0, letters = 0;   // gap: 앞 글자 뒤로 빈칸일 가능성이 가장 컸던 값
  for (let t = 0; t < steps; t++) {
    const row = t * count;
    let best = 0;
    for (let c = 1; c < count; c++) if (data[row + c] > data[row + best]) best = c;
    gap = Math.max(gap, data[row + blank]);
    if (best && best !== before) {
      if (best === blank) { if (text && !text.endsWith(" ")) text += " "; }
      else {
        if (text && !text.endsWith(" ") && gap > SPACE) text += " ";
        text += chars[best] ?? "";
        total += data[row + best];
        letters++;
      }
      gap = 0;
    }
    before = best;
  }
  // 모델이 자주 빠뜨리는 자리: 한글 뒤 문장부호와 한글 사이, 줄머리 번호 뒤
  text = text.trim().replace(/([가-힣][.,?!:])(?=[가-힣])/g, "$1 ").replace(/^(\d{1,2}[.)]|[①-⑳※])(?=[가-힣])/, "$1 ");
  return { text, sure: letters ? total / letters : 0 };
}

// 읽은 조각을 위에서 아래로, 왼쪽에서 오른쪽으로 이어 붙인다. 멀리 떨어진 칸은 탭으로 나눠 표에 붙이기 쉽게 한다.
function arrange(parts, angle) {
  const cos = Math.cos(angle), sin = Math.sin(angle);
  for (const p of parts) { p.u = p.x * cos + p.y * sin; p.v = p.y * cos - p.x * sin; }
  const lines = [];
  for (const p of parts.sort((a, b) => a.v - b.v)) {
    const line = lines.find((l) => Math.abs(l.v - p.v) < Math.min(l.h, p.h) * 0.45);
    if (line) line.parts.push(p); else lines.push({ v: p.v, h: p.h, parts: [p] });
  }
  return lines.map(({ parts: row }) => {
    row.sort((a, b) => a.u - b.u);
    return row.reduce((text, p, i) => {
      if (!i) return p.text;
      const far = (p.u - p.w / 2) - (row[i - 1].u + row[i - 1].w / 2) > Math.min(p.h, row[i - 1].h) * 0.6;
      return text + (far ? "\t" : " ") + p.text;
    }, "");
  }).join("\n");
}

onmessage = async ({ data: { bitmap } }) => {
  const step = (text) => postMessage({ step: text });
  try {
    step(models ? "글자 찾는 중…" : "준비하는 중…");
    const { det, rec } = await load();
    step("글자 찾는 중…");
    const { boxes, common } = await findLines(det, bitmap), parts = [];
    for (const [i, box] of boxes.entries()) {
      step(`읽는 중… ${i + 1}/${boxes.length}`);
      const { text, sure } = await readLine(rec, bitmap, box);
      if (text && sure > 0.5) parts.push({ ...box, text });
    }
    postMessage({ text: arrange(parts, common) });
  } catch (e) {
    postMessage({ error: String(e?.message || e) });
  } finally { bitmap.close(); }
};
