// 보아스 서비스 워커 (ver 0.39). 버전을 올리면 캐시 이름도 같이 올린다.
const CACHE = "boaz-0.39";
const FILES = ["./", "index.html", "manifest.webmanifest", "fonts/PretendardVariable.woff2", "icons/icon-180.png", "icons/icon-192.png", "icons/icon-512.png",
  "src/app.js", "src/calc.js", "src/backup.js", "src/store.js", "src/monthly.js", "src/format.js", "src/demo.js", "src/assetadd.js", "src/maturity.js", "src/fx.js"];
self.addEventListener("install", (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES))); self.skipWaiting(); });
self.addEventListener("activate", (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k))))); self.clients.claim(); });
// 항상 최신을 먼저 받고, 안 되면(비행기 모드 등) 캐시를 쓴다 (Weighly와 같은 방식)
self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET") return;
  if (new URL(e.request.url).origin !== self.location.origin) return; // 환율 같은 바깥 요청은 그대로 보냄 (캐시하지 않음)
  e.respondWith(fetch(e.request, { cache: "no-store" }).then((r) => { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); return r; }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
