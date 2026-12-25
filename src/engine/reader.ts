import type * as Ort from "onnxruntime-web";
import { judge } from "./compare.ts";
import { calm, expand, readable } from "./prepare.ts";
import { PAD, Tokenizer, clean, type Piece } from "./tokenizer.ts";
import type { Finding, Meta, Reading, Report } from "./types.ts";

type OrtModule = Pick<typeof Ort, "Tensor" | "InferenceSession">;

export class Reader {
  private names: string[];
  /** Full log-probabilities, kept beside each reading so reports stay plain data that a worker can send. */
  private tables = new WeakMap<Reading, Record<string, number[]>>();
  private constructor(private ort: OrtModule, private session: Ort.InferenceSession, private tok: Tokenizer, readonly meta: Meta) {
    this.names = Object.keys(meta.slots);
  }

  static async create(ort: OrtModule, model: Uint8Array, vocab: Piece[], meta: Meta): Promise<Reader> {
    const session = await ort.InferenceSession.create(model, { executionProviders: ["wasm"], graphOptimizationLevel: "all" });
    return new Reader(ort, session, new Tokenizer(vocab), meta);
  }

  /** Read each text on its own. Nothing about one text can influence another. */
  async read(texts: string[]): Promise<Reading[]> {
    const enc = texts.map((t) => this.tok.encode(calm(t)));
    const len = Math.max(...enc.map((e) => e.length));
    const ids = new BigInt64Array(texts.length * len).fill(BigInt(PAD));
    const mask = new BigInt64Array(texts.length * len);
    enc.forEach((e, r) => e.forEach((v, c) => { ids[r * len + c] = BigInt(v); mask[r * len + c] = 1n; }));
    const dims = [texts.length, len];
    const out = await this.session.run({
      input_ids: new this.ort.Tensor("int64", ids, dims), attention_mask: new this.ort.Tensor("int64", mask, dims),
    });
    const logits = out.logits.data as Float32Array, scope = out.scope.data as Float32Array;
    const width = logits.length / texts.length;
    return texts.map((text, r) => {
      const slots: Record<string, string> = {}, confidence: Record<string, number> = {};
      const table: Record<string, number[]> = {};
      let k = r * width;
      for (const name of this.names) {
        const classes = this.meta.slots[name];
        const row = Array.from(logits.subarray(k, k + classes.length), (x) => x / this.meta.temperature);
        k += classes.length;
        const top = Math.max(...row);
        const sum = row.reduce((s, x) => s + Math.exp(x - top), 0);
        slots[name] = classes[row.indexOf(top)];
        confidence[name] = 1 / sum;
        table[name] = row.map((x) => x - top - Math.log(sum));
      }
      const reading = { text: clean(text), slots, confidence, scope: readable(text) ? 1 / (1 + Math.exp(-scope[r])) : 0 };
      this.tables.set(reading, table);
      return reading;
    });
  }

  private logp(r: Reading, slot: string, value: string): number {
    return this.tables.get(r)![slot][this.meta.slots[slot].indexOf(value)];
  }

  async check(source: string, target: string, explain = true): Promise<Report> {
    const [a, b] = await this.read([expand(source), target]);
    const report = judge(a, b, this.meta);
    if (a.text !== clean(source)) report.reason += ` The shorthand was read as “${a.text}”.`;
    if (explain && report.verdict === "mismatch") await this.explain(report, b);
    return report;
  }

  /**
   * Which word carries the changed fact? Remove each word and re-read: a cause is a word the fact depends on.
   * If several qualify ("once" and "día"), read each one alone and keep the word that states the fact by itself.
   */
  private async explain(report: Report, read: Reading): Promise<void> {
    const text = report.target.text;
    const words = segment(text).slice(0, 48);
    const soft = calm(text).length === text.length ? calm(text) : text;
    const open = report.findings.filter((f) => !f.words && f.slots.length && f.severity !== "note");
    if (!open.length || words.length < 2) return;
    const without = words.map((w) => (soft.slice(0, w.at) + " " + soft.slice(w.at + w.text.length)).replace(/\s+/g, " "));
    const readings = await this.read(without);
    const now = report.target;
    for (const f of open as Finding[]) {
      const facts = f.id === "frequency" ? ["per_day", "interval_h", "cadence"] : f.slots;
      const slots = facts.filter((s) => now.slots[s] !== "none");
      if (!slots.length) continue;
      const drop = readings.map((r) => Math.max(...slots.map((s) => this.logp(read, s, now.slots[s]) - this.logp(r, s, now.slots[s]))));
      const best = Math.max(...drop);
      if (best < 0.7) continue;
      const cause = words.filter((_, i) => drop[i] > Math.max(0.7, best * 0.45)).slice(0, 6);
      if (cause.length > 1) {
        const alone = (await this.read(cause.map((w) => soft.slice(w.at, w.at + w.text.length)))).map((r) => Math.max(...slots.map((s) => this.logp(r, s, now.slots[s]))));
        f.words = [cause[alone.indexOf(Math.max(...alone))].text];
      } else f.words = [cause[0].text];
    }
  }
}

/** Words with offsets; Chinese has no spaces, so it is split with the platform's word breaker. */
export function segment(text: string): { text: string; at: number }[] {
  const seg = new Intl.Segmenter(/[\u4e00-\u9fff]/.test(text) ? "zh" : undefined, { granularity: "word" });
  return [...seg.segment(text)].filter((s) => s.isWordLike).map((s) => ({ text: s.segment, at: s.index }));
}
