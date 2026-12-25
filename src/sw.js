// Keeps the page on the device, so it opens again without a connection. The build fills in the list and the id (vite.config.ts).
// The model is not in the list: src/engine/worker.ts keeps its own copy.
const CACHE = "readback-app-__ID__";
const FILES = __FILES__;

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys()
    .then((names) => Promise.all(names.filter((n) => n.startsWith("readback-app-") && n !== CACHE).map((n) => caches.delete(n))))
    .then(() => self.clients.claim()));
});

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== self.location.origin || url.pathname.endsWith(".onnx")) return;
  const saved = () => caches.open(CACHE).then((c) => c.match(e.request.mode === "navigate" ? "/" : e.request));
  // These addresses change whenever their content does, so a saved copy is never out of date. Anything else asks the network first.
  const fixed = url.pathname.startsWith("/assets/") || url.searchParams.has("v");
  e.respondWith(fixed ? saved().then((hit) => hit ?? fetch(e.request)) : fetch(e.request).catch(async () => (await saved()) ?? Response.error()));
});
