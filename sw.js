// 인터넷이 없어도 열리게 한다.
// - 화면을 이루는 파일: 인터넷이 되면 늘 새것을 받고, 안 되면 저장해 둔 것을 쓴다.
//   한 화면 안에서 새것과 옛것이 섞이지 않게, 첫 파일(index.html)을 어디서 가져왔는지에 나머지도 맞춘다.
// - assets/vendor/ 의 큰 파일: 한 번 받으면 저장해 두고 쓴다. 이 폴더의 파일을 바꾸면 아래 VENDOR 의 숫자를 올린다.
const PREFIX = "classroom-tools-";   // 저장소는 goeast29.github.io 의 다른 사이트와 함께 쓰므로 이름으로 구분한다
const SHELL = `${PREFIX}shell`, VENDOR = `${PREFIX}vendor-1`;
const HOME = self.registration.scope;
const WAIT = 2000;   // 인터넷이 이보다 느리면 저장해 둔 것을 쓴다

const source = new Map();   // 화면(clientId) → "new"(인터넷) | "saved"(저장해 둔 것)

const storeFor = (url) => caches.open(url.startsWith(`${HOME}assets/vendor/`) ? VENDOR : SHELL);

async function keep(url, response) {
  if (response.status !== 200) return;
  try { await (await storeFor(url)).put(url, response); } catch { /* 저장 공간이 모자라면 저장하지 않고 쓴다 */ }
}

async function prepare() {
  const page = await fetch(HOME, { cache: "no-cache" });
  if (!page.ok) throw new Error(`index ${page.status}`);
  const html = await page.clone().text();
  const files = [...html.matchAll(/(?:src|href)="((?:assets\/|manifest)[^"]+)"/g)].map((m) => m[1]);
  files.push("assets/js/ocr-worker.js", "assets/js/face-worker.js", "assets/img/pearl.webp", "assets/vendor/suit/SUIT-Variable.woff2");
  // 모두 받은 뒤에 한꺼번에 저장한다. 중간에 끊기면 옛것이 그대로 남는다.
  const got = await Promise.all(files.map(async (file) => {
    const url = new URL(file, HOME).href, response = await fetch(url, { cache: "no-cache" });
    if (!response.ok) throw new Error(`${file} ${response.status}`);
    return [url, new Response(await response.blob(), { headers: response.headers })];
  }));
  await Promise.all([[HOME, page], ...got].map(([url, response]) => keep(url, response)));
}

self.addEventListener("install", (event) => { self.skipWaiting(); event.waitUntil(prepare()); });

self.addEventListener("activate", (event) => event.waitUntil((async () => {
  for (const name of await caches.keys()) if (name.startsWith(PREFIX) && name !== SHELL && name !== VENDOR) await caches.delete(name);
  await self.clients.claim();
})()));

async function savedFirst(url, event) {
  const saved = await (await storeFor(url)).match(url);
  if (saved) return saved;
  const response = await fetch(url);
  event.waitUntil(keep(url, response.clone()));
  return response;
}

// 브라우저가 메모리에 둔 옛 파일을 다시 쓰면 새것과 옛것이 섞인다. 늘 여기를 거치게 한다.
function always(response) {
  const headers = new Headers(response.headers);
  headers.set("Cache-Control", "no-store");
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

async function newestFirst(url, event) {
  const opening = event.request.mode === "navigate", from = source.get(event.clientId);
  const saved = await (await storeFor(url)).match(url);
  if (!opening && from === "saved" && saved) return always(saved);
  const network = fetch(url, { cache: "no-cache" });
  let response;
  if (!saved) response = await network;
  else {
    // 새 화면의 부품은 늦어도 기다린다. 인터넷이 끊겼을 때만 저장해 둔 것을 쓴다.
    const late = from === "new" && !opening ? [] : [new Promise((resolve) => setTimeout(resolve, WAIT))];
    response = await Promise.race([network, ...late]).catch(() => null);
  }
  const fresh = Boolean(response?.ok) || !saved;
  if (fresh) event.waitUntil(keep(url, response.clone()));
  if (opening) {
    if (source.size > 50) source.clear();
    source.set(event.resultingClientId, fresh ? "new" : "saved");
    if (!fresh) event.waitUntil(network.then(prepare).catch(() => {}));   // 다음에 열 때 쓸 새것을 뒤에서 모두 받아 둔다
  }
  return always(fresh ? response : saved);
}

self.addEventListener("fetch", (event) => {
  const { request } = event, url = request.url.replace(/[?#].*$/, "");
  // 숏.한국과 구글로 가는 요청은 건드리지 않는다.
  if (request.method !== "GET" || !url.startsWith(HOME) || request.headers.has("range")) return;
  // 받을 파일 목록(files.json)은 도구가 늘면 바뀌므로 늘 새것을 본다.
  if (url.startsWith(`${HOME}assets/vendor/`) && !url.endsWith("/files.json")) event.respondWith(savedFirst(url, event));
  else event.respondWith(newestFirst(request.mode === "navigate" && url === `${HOME}index.html` ? HOME : url, event));
});
