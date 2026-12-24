import * as ort from "onnxruntime-web/wasm";
import wasmUrl from "onnxruntime-web/ort-wasm-simd-threaded.wasm?url";
import { Reader } from "./reader.ts";

ort.env.wasm.wasmPaths = { wasm: wasmUrl };
// One thread is enough for a model this small, and helper threads would re-run this bundled file.
ort.env.wasm.numThreads = 1;

/** The version in the address changes with the model, so an old copy is never reused. */
const CACHE = "readback-model";

async function download(url: string, onProgress: (done: number, total: number) => void): Promise<Uint8Array> {
  const cache = "caches" in self ? await caches.open(CACHE).catch(() => null) : null;
  const hit = await cache?.match(url);
  if (hit) return new Uint8Array(await hit.arrayBuffer());
  const res = await fetch(url);
  if (!res.ok || !res.body) throw new Error(`The reader could not be downloaded (${res.status}).`);
  const total = Number(res.headers.get("content-length")) || 0;
  const parts: Uint8Array[] = [];
  let done = 0;
  const reader = res.body.getReader();
  for (;;) {
    const { done: end, value } = await reader.read();
    if (end) break;
    parts.push(value);
    done += value.length;
    onProgress(done, total);
  }
  const all = new Uint8Array(done);
  let at = 0;
  for (const p of parts) { all.set(p, at); at += p.length; }
  if (cache) {
    for (const old of await cache.keys()) await cache.delete(old);
    await cache.put(url, new Response(all)).catch(() => undefined);
  }
  return all;
}

const ready = (async () => {
  const meta = await (await fetch("/model/meta.json", { cache: "no-cache" })).json();
  const [vocab, model] = await Promise.all([
    fetch(`/model/vocab.json?v=${meta.version}`).then((r) => r.json()),
    download(`/model/${meta.file}?v=${meta.version}`, (done, total) => self.postMessage({ type: "progress", done, total: total || meta.bytes })),
  ]);
  const reader = await Reader.create(ort, model, vocab, meta);
  await reader.check("Take 1 tablet once a day.", "Take 1 tablet once a day.", false);
  self.postMessage({ type: "ready" });
  return reader;
})();
ready.catch((e: Error) => self.postMessage({ type: "failed", message: e.message }));

self.onmessage = async (e: MessageEvent<{ id: number; source: string; target: string; explain: boolean }>) => {
  const { id, source, target, explain } = e.data;
  try {
    const reader = await ready;
    const t = performance.now();
    const report = await reader.check(source, target, explain);
    self.postMessage({ type: "report", id, report, ms: performance.now() - t });
  } catch (err) {
    self.postMessage({ type: "error", id, message: (err as Error).message });
  }
};
