// 사진 속 얼굴을 이 컴퓨터 안에서 찾는다. (YuNet + ONNX Runtime)
// 받는 것: { id, bitmap }   보내는 것: { id, faces: [{ x, y, w, h, lying }] } (x, y 는 가운데, 사진의 화소. lying: 옆으로 누운 얼굴) 또는 { id, error }
const VENDOR = new URL("../vendor/", location.href).href;
importScripts(`${VENDOR}onnxruntime/ort.wasm.min.js`);
ort.env.wasm.wasmPaths = `${VENDOR}onnxruntime/`;
ort.env.wasm.numThreads = 1;

// 큰 얼굴은 작게 줄인 사진에서, 멀리 있는 작은 얼굴은 크게 둔 사진에서 잘 찾는다.
// 320 은 화면을 가득 채운 얼굴에만 쓴다. 작은 얼굴까지 받으면 엉뚱한 곳을 얼굴로 본다.
const SIDES = [320, 640, 1920], SURE = 0.5, HUGE = 0.25;
let model = null;

function load() {
  model ??= (async () => {
    const response = await fetch(`${VENDOR}yunet/face_detection_yunet_2026may.onnx`);
    if (!response.ok) throw new Error(`yunet ${response.status}`);
    return ort.InferenceSession.create(new Uint8Array(await response.arrayBuffer()), { executionProviders: ["wasm"] });
  })().catch((e) => { model = null; throw e; });
  return model;
}

// lying: 사진을 오른쪽으로 90도 돌려서 본다. 얼굴 자리는 돌리기 전 사진의 것으로 돌려준다.
async function look(session, bitmap, side, lying = false) {
  const [wide, high] = lying ? [bitmap.height, bitmap.width] : [bitmap.width, bitmap.height], scale = side / Math.max(wide, high);
  const W = Math.max(32, Math.round(wide * scale / 32) * 32), H = Math.max(32, Math.round(high * scale / 32) * 32);
  const ctx = new OffscreenCanvas(W, H).getContext("2d", { willReadFrequently: true });
  ctx.imageSmoothingQuality = "high";
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, W, H);
  if (lying) { ctx.translate(W, 0); ctx.rotate(Math.PI / 2); ctx.drawImage(bitmap, 0, 0, H, W); } else ctx.drawImage(bitmap, 0, 0, W, H);
  const { data } = ctx.getImageData(0, 0, W, H), size = W * H, input = new Float32Array(size * 3);
  for (let i = 0; i < size; i++) for (let c = 0; c < 3; c++) input[c * size + i] = data[i * 4 + 2 - c];   // 파랑, 초록, 빨강 차례
  const out = await session.run({ input: new ort.Tensor("float32", input, [1, 3, H, W]) });
  const found = [], sx = wide / W, sy = high / H;
  for (const step of [8, 16, 32]) {
    const kind = out[`cls_${step}`].data, there = out[`obj_${step}`].data, b = out[`bbox_${step}`].data, across = W / step;
    for (let i = 0; i < kind.length; i++) {
      const score = Math.sqrt(Math.max(0, kind[i]) * Math.max(0, there[i]));
      if (score < SURE) continue;
      found.push({ score, x: (i % across + b[i * 4]) * step * sx, y: (Math.floor(i / across) + b[i * 4 + 1]) * step * sy,
        w: Math.exp(b[i * 4 + 2]) * step * sx, h: Math.exp(b[i * 4 + 3]) * step * sy });
    }
  }
  return lying ? found.map(({ score, x, y, w, h }) => ({ score, x: y, y: bitmap.height - x, w: h, h: w, lying })) : found;
}

// 같은 얼굴을 여러 번 찾은 것은 하나만 남긴다.
function single(found) {
  const kept = [];
  for (const a of found.sort((p, q) => q.score - p.score)) {
    const same = kept.some((b) => {
      const w = Math.min(a.x + a.w / 2, b.x + b.w / 2) - Math.max(a.x - a.w / 2, b.x - b.w / 2);
      const h = Math.min(a.y + a.h / 2, b.y + b.h / 2) - Math.max(a.y - a.h / 2, b.y - b.h / 2);
      return w > 0 && h > 0 && w * h > 0.45 * Math.min(a.w * a.h, b.w * b.h);
    });
    if (!same) kept.push(a);
  }
  return kept;
}

let line = Promise.resolve();   // 한 번에 한 장씩
onmessage = ({ data: { id, bitmap } }) => {
  line = line.then(async () => {
    try {
      const session = await load(), long = Math.max(bitmap.width, bitmap.height), found = [];
      // 거꾸로 선 얼굴은 그대로도 찾지만 옆으로 누운 얼굴은 많이 놓친다. 돌려 본 쪽에서 더 또렷하면 돌려서도 찾는다.
      const plain = await look(session, bitmap, 640), turned = await look(session, bitmap, 640, true);
      const clear = (some) => single(some).reduce((sum, f) => sum + f.score, 0);
      for (const lying of clear(turned) > clear(plain) ? [false, true] : [false]) for (const side of SIDES) if (side < long * 2 || side === 640) {
        const seen = side === 640 ? (lying ? turned : plain) : await look(session, bitmap, side, lying);
        found.push(...(side === 320 ? seen.filter((f) => Math.min(f.w, f.h) > long * HUGE * 0.8 && Math.max(f.w, f.h) > long * HUGE) : seen));
      }
      postMessage({ id, faces: single(found).map(({ x, y, w, h, lying }) => ({ x, y, w, h, lying })) });
    } catch (e) { postMessage({ id, error: String(e?.message || e) }); }
    bitmap.close();
  });
};
