/** Score the shipped engine and every baseline on the same pairs. Writes src/data/results.json and docs/BENCHMARK.md. */
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { judge } from "../src/engine/compare.ts";
import type { Verdict } from "../src/engine/types.ts";
import { json, loadReader, readAll, root, type Pair } from "./load.ts";

const LANG: Record<string, string> = { es: "Spanish", zh: "Chinese", ko: "Korean", ru: "Russian", vi: "Vietnamese", fa: "Persian" };
const reader = await loadReader();
const sets = json<Record<string, Pair[]>>("data/pairs.json");
type Votes = Record<string, Verdict>;
const readback: Votes = {};
const detail = new Map<string, string>();
for (const name of ["official", "unseen", "wild", "fresh", "round3", "scope"]) {
  const map = await readAll(reader, sets[name]);
  for (const p of sets[name]) {
    const r = judge(map.get(p.source)!, map.get(p.target)!, reader.meta);
    readback[p.id] = r.verdict;
    detail.set(p.id, r.headline);
  }
}
const times: number[] = [];
for (const p of sets.unseen.slice(0, 60)) {
  const t = performance.now();
  await reader.check(p.source, p.target, false);
  times.push(performance.now() - t);
}
times.sort((a, b) => a - b);

/** 95% Wilson interval, so small counts are not oversold. */
function wilson(k: number, n: number): [number, number] {
  if (!n) return [0, 0];
  const z = 1.96, p = k / n, d = 1 + (z * z) / n;
  const c = p + (z * z) / (2 * n), w = z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n));
  return [Math.max(0, (c - w) / d), Math.min(1, (c + w) / d)];
}
function score(pairs: Pair[], v: Votes) {
  const seen = pairs.filter((p) => v[p.id]);
  const bad = seen.filter((p) => !p.same), good = seen.filter((p) => p.same);
  const k = (ps: Pair[], x: Verdict) => ps.filter((p) => v[p.id] === x).length;
  return {
    changed: bad.length, caught: k(bad, "mismatch"), missed: k(bad, "match"), missedRange: wilson(k(bad, "match"), bad.length),
    correct: good.length, passed: k(good, "match"), falseAlarm: k(good, "mismatch"), falseAlarmRange: wilson(k(good, "mismatch"), good.length),
    toHuman: k(seen, "unsure"),
  };
}
const methods: { id: string; name: string; votes: Votes; note: string }[] = [
  { id: "readback", name: "Readback", votes: readback, note: "This model, on this device" }];
if (existsSync(`${root}data/baselines.json`)) {
  for (const b of json<{ id: string; name: string; note: string; votes: Votes }[]>("data/baselines.json")) methods.push(b);
}
const table = (set: string) => methods.filter((m) => sets[set].some((p) => m.votes[p.id])).map((m) => ({ id: m.id, name: m.name, note: m.note, ...score(sets[set], m.votes) }));
const facts = [...new Set(sets.unseen.map((p) => p.fact).filter(Boolean))] as string[];
const meta = json<{ parameters: number; bytes: number; devExact: number }>("public/model/meta.json");
const outside = sets.scope;
const foreign = json<{ lang: string; split: string; text: string }[]>("data/other_languages.json").filter((x) => x.split === "test");
const foreignRead = await readAll(reader, foreign.map((x) => ({ source: x.text, target: x.text }) as Pair));
interface Judged { id: string; lang: string; source: string; target: string; label: string; reads_as?: string }
const translated = [...json<Judged[]>("data/mt_wild.json"), ...json<Judged[]>("data/mt_fresh.json"), ...json<Judged[]>("data/mt_round3.json")];
const results = {
  model: { parameters: meta.parameters, bytes: statSync(`${root}public/model/reader.onnx`).size, msMedian: Math.round(times[30]) },
  official: table("official"), unseen: table("unseen"), wild: table("wild"), fresh: table("fresh"), round3: table("round3"),
  translated: { directions: new Set(translated.map((w) => w.source)).size, total: translated.length, changed: translated.filter((w) => w.label === "changed").length, unclear: translated.filter((w) => w.label === "unclear").length },
  samples: ["w64", "w29", "f105", "w324", "f153"].map((id) => translated.find((w) => w.id === id)!).map((w) => ({ lang: LANG[w.lang], source: w.source, target: w.target, reads: w.reads_as })),
  byLanguage: Object.entries(LANG).map(([id, name]) => ({
    id, name, official: score(sets.official.filter((p) => p.lang === id), readback), unseen: score(sets.unseen.filter((p) => p.lang === id), readback) })),
  byFact: facts.map((f) => ({ fact: f, ...score(sets.unseen.filter((p) => p.fact === f), readback) })).sort((a, b) => b.changed - a.changed),
  outside: { total: outside.length, declined: outside.filter((p) => readback[p.id] === "unsure").length, passed: outside.filter((p) => readback[p.id] === "match").length },
  foreign: { total: foreign.length, languages: new Set(foreign.map((x) => x.lang)).size, declined: foreign.filter((x) => foreignRead.get(x.text)!.scope < reader.meta.scopeFloor).length },
  failures: [...sets.round3, ...sets.unseen, ...sets.official].filter((p) => (p.same ? readback[p.id] === "mismatch" : readback[p.id] === "match"))
    .map((p) => ({ lang: LANG[p.lang], source: p.source, target: p.target, kind: p.same ? "false alarm" : "missed", fact: p.fact ?? null, said: detail.get(p.id) })),
};
mkdirSync(`${root}src/data`, { recursive: true });
writeFileSync(`${root}src/data/results.json`, JSON.stringify(results, null, 1));
writeFileSync(`${root}data/readback_votes.json`, JSON.stringify(readback));

const pct = (k: number, n: number) => (n ? `${((100 * k) / n).toFixed(1)}%` : "n/a");
const md = (rows: ReturnType<typeof table>) => ["| Method | Dangerous changes caught | Let through as fine | Correct labels wrongly rejected | Sent to a person |", "|---|---|---|---|---|",
  ...rows.map((r) => `| ${r.name} | ${r.caught}/${r.changed} (${pct(r.caught, r.changed)}) | ${r.missed} (${pct(r.missed, r.changed)}) | ${r.falseAlarm}/${r.correct} (${pct(r.falseAlarm, r.correct)}) | ${pct(r.toHuman, r.changed + r.correct)} |`)].join("\n");
mkdirSync(`${root}docs`, { recursive: true });
writeFileSync(`${root}docs/BENCHMARK.md`, `# Benchmark

Generated by \`npm run benchmark\` from the same model file and engine the website uses.

## Official human translations

${md(results.official)}

## Unseen directions from a different writer

${md(results.unseen)}

## Real machine translations, no planted errors

Unedited M2M100 output for ${results.translated.directions} everyday directions in six languages, judged line by line with AI help and not by certified translators.
Of ${results.translated.total - results.translated.unclear} clear results, ${results.translated.changed} changed what a patient would do.

Round 3 is the clean test. A fixed seed drew its directions, its judgements were committed before the reader saw it, and nothing was tuned on it.

${md(results.round3)}

Round 2 was the clean test until its mistakes were used to write more rules, so treat it as development data now. Before those rules, Readback let 12 of its 44 dangerous labels through and rejected 9 of its 176 good ones. Today:

${md(results.fresh)}

Round 1 was read while building. The teaspoon-to-cup rule, the missing-unit rule and extra "every day" wording came from it, so it is development data too.

${md(results.wild)}

## By language (Readback, unseen directions)

| Language | Caught | Let through | Wrongly rejected | Sent to a person |
|---|---|---|---|---|
${results.byLanguage.map(({ name, unseen: u }) => `| ${name} | ${pct(u.caught, u.changed)} | ${pct(u.missed, u.changed)} | ${pct(u.falseAlarm, u.correct)} | ${pct(u.toHuman, u.changed + u.correct)} |`).join("\n")}

## Text it was never meant to read

${results.outside.declined} of ${results.outside.total} health texts that are not dosing directions were declined; ${results.outside.passed} were passed as a match.

${results.foreign.declined} of ${results.foreign.total} dosing directions in ${results.foreign.languages} languages it was never trained on (Catalan, Dutch, Bulgarian, Urdu, Swahili, Serbian) were declined.
`);
const short = (title: string, rows: ReturnType<typeof table>) => rows.map((r, i) =>
  `| ${i ? "" : `**${title}**`} | ${r.id === "readback" ? "**Readback**" : r.name} | ${r.missed} of ${r.changed} (${pct(r.missed, r.changed)}) | ${r.falseAlarm} of ${r.correct} (${pct(r.falseAlarm, r.correct)}) | ${pct(r.toHuman, r.changed + r.correct)} |`);
const readme = `${root}README.md`;
writeFileSync(readme, readFileSync(readme, "utf8").replace(/(<!-- results:start -->)[^]*?(<!-- results:end -->)/, (_, open, close) => [open,
  "| Test | Method | Dangerous labels let through | Good labels rejected | Sent to a person |", "|---|---|---|---|---|",
  ...short("Official human translations", results.official), ...short("Unseen directions", results.unseen), ...short("Real machine translations", results.round3),
  "", `Readback also declined ${results.outside.declined} of ${results.outside.total} health texts that were not dosing directions. It takes under ${Math.ceil(results.model.msMedian / 50) * 50} ms per label on a laptop.`, close].join("\n")));
console.log(readBack());
function readBack() {
  const f = (r: ReturnType<typeof table>[number]) => `${r.name.padEnd(26)} caught ${pct(r.caught, r.changed)} missed ${r.missed}/${r.changed} falseAlarm ${r.falseAlarm}/${r.correct} human ${pct(r.toHuman, r.changed + r.correct)}`;
  return ["OFFICIAL", ...results.official.map(f), "UNSEEN", ...results.unseen.map(f), "ROUND 1", ...results.wild.map(f), "ROUND 2", ...results.fresh.map(f), "ROUND 3", ...results.round3.map(f), ...results.byLanguage.map((l) => `  ${l.name.padEnd(11)} official missed ${l.official.missed} fa ${l.official.falseAlarm} human ${l.official.toHuman} | unseen missed ${l.unseen.missed}/${l.unseen.changed} fa ${l.unseen.falseAlarm}/${l.unseen.correct} human ${l.unseen.toHuman}`), `OUTSIDE declined ${results.outside.declined}/${results.outside.total} passed ${results.outside.passed}`, `FOREIGN declined ${results.foreign.declined}/${results.foreign.total}`, `median ${results.model.msMedian} ms, ${(results.model.bytes / 1e6).toFixed(1)} MB`, `failures ${results.failures.length}`].join("\n");
}
