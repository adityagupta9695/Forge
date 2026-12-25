import { STRENGTH_RE, western } from "./rules.ts";
import { TIMES } from "./schedule.ts";
import type { Reading, Slots } from "./types.ts";

/**
 * The form holds common values only (no "every 3 hours", no "20 mL"). A model asked for a value it has no line for
 * picks a nearby one, and two different numbers could then look the same. So every number a text states must be
 * accounted for by its own reading. Anything left over means the text was not fully read.
 */
const SPELLED: [number, string][] = [
  [6, "six|seis|여섯|шест[ьи]|sáu|شش"], [7, "seven|siete|일곱|сем[ьи]|bảy|هفت"], [8, "eight|ocho|여덟|восемь|восьми|tám|هشت"],
  [9, "nine|nueve|아홉|девят[ьи]|chín"], [12, "twelve|doce|двенадцат[ьи]|دوازده"], [15, "fifteen|quince|пятнадцат[ьи]|پانزده"],
  [20, "(?:twenty|veinte|двадцат[ьи]|بیست)(?!\\s+(?:و\\s+)?(?:один|одного|четыр\\p{L}*|یک|چهار))"],
];
const WORDS = SPELLED.map(([n, w]) => [n, new RegExp(`(?<!\\p{L})(?:${w})(?!\\p{L})`, "giu")] as const);
const HALF = new RegExp(
  "(?<!\\p{L})(half|(?<!por )medi[oa]s?(?! d[ií]a| hora)|mitad|половин\\p{L}*|пол(?=\\s|таб)|полтор\\p{L}*|nửa(?! giờ| tiếng)|rưỡi|نیم(?! ساعت)|نیمی|نصف)(?!\\p{L})|半(?!小[时時]|个小时|夜)|(?<!\\p{L})(?:절)?반(?=\\s|알|정|개|캡)", "iu");
/** English schedules with no line on the form at all. */
const NO_LINE = /\b(month(?:ly)?|years?|yearly|quarters?|third|fourth|hourly|minutes?|taper\p{L}*|units?)\b/iu;
const DIGIT: Record<string, number> = { 一: 1, 二: 2, 两: 2, 兩: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };

function chinese(run: string): number {
  if (!run.includes("十")) return DIGIT[run[run.length - 1]];
  const [tens, ones] = run.split("十");
  return (tens ? DIGIT[tens[tens.length - 1]] : 1) * 10 + (ones ? DIGIT[ones[0]] : 0);
}

/** Numbers a text states, apart from printed strengths such as 500 mg. */
export function stated(text: string): number[] {
  let t = western(text).replace(STRENGTH_RE, " ");
  const out: number[] = [];
  t = t.replace(/(?:(\d+)\s+)?(\d+)\s*[⁄/]\s*(\d+)/g, (_, whole, a, b) => { out.push(Number(whole ?? 0) + Number(a) / Number(b)); return " "; });
  t = t.replace(/([一二两兩三四五六七八九])[点點]([一二三四五六七八九])/g, (_, a, b) => { out.push(DIGIT[a] + DIGIT[b] / 10); return " "; });
  for (const m of t.matchAll(/\d+(?:[.,]\d+)?/g)) out.push(Number(m[0].replace(",", ".")));
  for (const m of t.matchAll(/[一二两兩三四五六七八九十]+/g)) out.push(chinese(m[0]));
  for (const [n, re] of WORDS) for (const _ of t.matchAll(re)) out.push(n);
  return out;
}

/** Every number that could honestly appear in a text with this reading. */
function explained(s: Slots): Set<number> {
  const ok = new Set<number>([1]);
  const add = (v: string) => { for (const x of v.split("-")) if (/^[\d.]+$/.test(x)) ok.add(Number(x)); };
  for (const slot of ["amount", "per_day", "interval_h", "days", "max_per_day", ...TIMES]) add(s[slot]);
  if (ok.has(1.5)) ok.add(0.5); // "1과 1/2" writes the half on its own
  if (s.cadence === "every_other_day") ok.add(2).add(48);
  if (s.cadence === "weekly") ok.add(7);
  if (s.per_day !== "none" || s.interval_h !== "none" || s.max_per_day !== "none") ok.add(24);
  const times = TIMES.filter((t) => s[t] !== "none").length;
  if (times) ok.add(times);
  if (/^(7|14|21)$/.test(s.days)) ok.add(Number(s.days) / 7);
  if (s.side === "both") ok.add(2);
  return ok;
}

/** Leftovers from two languages can only be compared as numbers. "minutes" is only ever found on the English side. */
export const isNumber = (left: string) => /^[\d.]+$|^½$/.test(left);

/** What the text says that its reading does not account for. Empty when everything was read. */
export function unread(r: Reading): string[] {
  const ok = explained(r.slots);
  const left = stated(r.text).filter((n) => !ok.has(n)).map((n) => String(Number(n.toFixed(2))));
  const halves = ["amount", ...TIMES].some((x) => r.slots[x] === "0.5" || r.slots[x] === "1.5");
  if (!halves && HALF.test(western(r.text))) left.push("½");
  const word = r.text.match(NO_LINE) ?? r.text.match(/\b(OD|UD)\b/);
  if (word) left.push(word[0].toLowerCase());
  return [...new Set(left)].sort();
}
