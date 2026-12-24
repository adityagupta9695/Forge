import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import * as ort from "onnxruntime-web/wasm";
import { Reader } from "../src/engine/reader.ts";
import type { Meta } from "../src/engine/types.ts";

export const root = fileURLToPath(new URL("..", import.meta.url));
export const json = <T>(p: string): T => JSON.parse(readFileSync(root + p, "utf8")) as T;
export interface Pair { id: string; lang: string; source: string; target: string; same: boolean; fact?: string }

/** The exact files the website serves, run by the same runtime. */
export async function loadReader(threads = 1): Promise<Reader> {
  ort.env.wasm.numThreads = threads;
  ort.env.wasm.wasmBinary = readFileSync(`${root}node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm`);
  const meta = json<Meta & { file: string }>("public/model/meta.json");
  return Reader.create(ort, readFileSync(`${root}public/model/${meta.file}`), json("public/model/vocab.json"), meta);
}

/** Read every distinct text once, then judge pairs from the cached readings. */
export async function readAll(reader: Reader, pairs: Pair[]) {
  const texts = [...new Set(pairs.flatMap((p) => [p.source, p.target]))].sort((a, b) => a.length - b.length);
  const map = new Map<string, Awaited<ReturnType<Reader["read"]>>[number]>();
  for (let i = 0; i < texts.length; i += 32) {
    const chunk = texts.slice(i, i + 32);
    (await reader.read(chunk)).forEach((r, k) => map.set(chunk[k], r));
  }
  return map;
}
