import { expect, test } from "vitest";
import { Tokenizer, type Piece } from "../src/engine/tokenizer.ts";
import { json, loadReader } from "../bench/load.ts";

interface Fixture { text: string; ids: number[]; logits: number[]; scope: number }
const fixtures = json<Fixture[]>("tests/parity.json");

test("the browser tokenizer produces the ids the model was trained with", () => {
  const tok = new Tokenizer(json<Piece[]>("public/model/vocab.json"));
  for (const f of fixtures) expect(tok.encode(f.text), f.text).toEqual(f.ids);
});

test("the browser runtime agrees with the training-side runtime", async () => {
  const reader = await loadReader();
  for (const f of fixtures.slice(0, 40)) {
    const [r] = await reader.read([f.text]);
    expect(Math.abs(r.scope - f.scope), f.text).toBeLessThan(0.05);
    const first = Object.keys(reader.meta.slots)[0];
    const best = f.logits.indexOf(Math.max(...f.logits.slice(0, reader.meta.slots[first].length)));
    expect(r.slots[first], f.text).toBe(reader.meta.slots[first][best]);
  }
}, 60_000);
