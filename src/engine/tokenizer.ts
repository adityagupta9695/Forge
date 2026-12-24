/** Unigram (Viterbi) tokenizer. Mirrors ml/tokenizer.py; tests/parity.test.ts checks they agree. */
export type Piece = [string, number];

const BOS = 0, EOS = 2, UNK = 3;
export const PAD = 1;

export function clean(text: string): string {
  return text.normalize("NFKC").replace(/\u200c/g, " ").replace(/\u200b/g, "").replace(/\s+/g, " ").trim();
}

export class Tokenizer {
  private table = new Map<string, [number, number]>();
  private longest = 0;
  private unk: number;

  constructor(pieces: Piece[], private maxLen = 128) {
    let min = 0;
    pieces.forEach(([p, s], i) => {
      this.table.set(p, [i, s]);
      this.longest = Math.max(this.longest, Array.from(p).length);
      min = Math.min(min, s);
    });
    this.unk = min - 10;
  }

  encode(text: string): number[] {
    const s = Array.from("▁" + clean(text).replace(/ /g, "▁"));
    const n = s.length;
    const best = new Float64Array(n + 1).fill(-1e18);
    const from = new Int32Array(n + 1);
    const pid = new Int32Array(n + 1).fill(UNK);
    best[0] = 0;
    for (let i = 0; i < n; i++) {
      if (best[i] <= -1e17) continue;
      let piece = "";
      for (let j = i + 1; j <= Math.min(n, i + this.longest); j++) {
        piece += s[j - 1];
        const hit = this.table.get(piece);
        let score: number, id: number;
        if (!hit || hit[0] < 4) {
          if (j > i + 1) continue;
          score = this.unk;
          id = UNK;
        } else {
          [id, score] = hit;
        }
        if (best[i] + score > best[j]) {
          best[j] = best[i] + score;
          from[j] = i;
          pid[j] = id;
        }
      }
    }
    const ids: number[] = [];
    for (let j = n; j > 0; j = from[j]) ids.push(pid[j]);
    return [BOS, ...ids.reverse().slice(0, this.maxLen - 2), EOS];
  }
}
