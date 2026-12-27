// 인터넷이 없어도 열리게 한다.
// - 화면을 이루는 파일: 인터넷이 되면 늘 새것을 받고, 안 되면 저장해 둔 것을 쓴다.
// - assets/vendor/ 의 큰 파일: 한 번 받으면 저장해 두고 쓴다. 이 폴더의 파일을 바꾸면 아래 VENDOR 의 숫자를 올린다.
const PREFIX = "classroom-tools-";   // 저장소는 goeast29.github.io 의 다른 사이트와 함께 쓰므로 이름으로 구분한다
const SHELL = `${PREFIX}shell`, VENDOR = `${PREFIX}vendor-1`;
const HOME = self.registration.scope;
const WAIT = 2000;   // 인터넷이 이보다 느리면 저장해 둔 것을 쓴다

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
  await keep(HOME, page);
  await Promise.all(files.map(async (file) => {
    const url = new URL(file, HOME).href, response = await fetch(url, { cache: "no-cache" });
    if (!response.ok) throw new Error(`${file} ${response.status}`);
    await keep(url, response);
  }));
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
  const network = fetch(url, { cache: "no-cache" }).then((response) => {
    event.waitUntil(keep(url, response.clone()));
    return response;
  });
  const saved = await (await storeFor(url)).match(url);
  if (!saved) return always(await network);
  const late = new Promise((resolve) => setTimeout(resolve, WAIT));
  const response = await Promise.race([network, late]).catch(() => null);
  return always(response?.ok ? response : saved);
}

self.addEventListener("fetch", (event) => {
  const { request } = event, url = request.url.replace(/[?#].*$/, "");
  // 숏.한국과 구글로 가는 요청은 건드리지 않는다.
  if (request.method !== "GET" || !url.startsWith(HOME) || request.headers.has("range")) return;
  // 받을 파일 목록(files.json)은 도구가 늘면 바뀌므로 늘 새것을 본다.
  if (url.startsWith(`${HOME}assets/vendor/`) && !url.endsWith("/files.json")) event.respondWith(savedFirst(url, event));
  else event.respondWith(newestFirst(request.mode === "navigate" && url === `${HOME}index.html` ? HOME : url, event));
});
