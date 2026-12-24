/** Choose the three confidence floors on development pairs only, then write them into the shipped model metadata. */
import { writeFileSync } from "node:fs";
import { judge } from "../src/engine/compare.ts";
import type { Meta } from "../src/engine/types.ts";
import { json, loadReader, readAll, root, type Pair } from "./load.ts";

const reader = await loadReader();
const { dev } = json<Record<string, Pair[]>>("data/pairs.json");
const scope = json<{ lang: string; split: string; text: string }[]>("data/out_of_scope.json").filter((x) => x.split === "train");
const map = await readAll(reader, dev);
const meta = json<Meta>("public/model/meta.json");

const inside = dev.filter((p) => p.same).map((p) => map.get(p.target)!.scope).sort((a, b) => a - b);
meta.scopeFloor = Math.max(0.5, Math.min(0.9, Number(inside[Math.floor(inside.length * 0.005)].toFixed(3))));
const steps = [0.5, 0.6, 0.7, 0.8, 0.85, 0.9, 0.93, 0.95, 0.97, 0.98, 0.99];
let best: { m: number; d: number; missed: number; alarm: number; human: number } | null = null;
for (const d of steps) for (const m of steps) {
  const t = { ...meta, matchFloor: m, mismatchFloor: d };
  let missed = 0, alarm = 0, human = 0, bad = 0, good = 0;
  for (const p of dev) {
    const v = judge(map.get(p.source)!, map.get(p.target)!, t).verdict;
    if (p.same) { good++; if (v === "mismatch") alarm++; } else { bad++; if (v === "match") missed++; }
    if (v === "unsure") human++;
  }
  const r = { m, d, missed: missed / bad, alarm: alarm / good, human: human / dev.length };
  // Missing a dangerous change costs most, then crying wolf, then using a translator's time.
  const cost = (x: typeof r) => x.missed * 20 + x.alarm * 4 + x.human;
  if (!best || cost(r) < cost(best)) best = r;
}
meta.matchFloor = best!.m;
meta.mismatchFloor = best!.d;
writeFileSync(`${root}public/model/meta.json`, JSON.stringify(meta));
console.log("floors", { match: meta.matchFloor, mismatch: meta.mismatchFloor, scope: meta.scopeFloor }, "dev", best, "scope texts available", scope.length);
