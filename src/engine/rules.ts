import type { Finding } from "./types.ts";
import { clean } from "./tokenizer.ts";

/** Strength units in every supported language, so 500 mg can be compared with 50 毫克. */
const STRENGTH: [string, string][] = [
  ["mcg", "mcg|µg|μg|мкг|微克|마이크로그램|میکروگرم|microgramos?|micrograms?"],
  ["mg", "mg|мг|毫克|밀리그램|میلی ?گرم|miligramos?|milligrams?"],
  ["units", "units?|IU|UI|unidades|ед|МЕ|单位|單位|단위|đơn vị|واحد"],
];

/** English direction words that should never survive in a finished translation. */
const LEFTOVER = new Set(
  ("take tablet tablets pill pills capsule capsules daily twice mouth every hours hour needed food meals with bedtime " +
   "morning evening drops drop eye ear puff puffs teaspoon tablespoon weekly week day days times apply skin until finished " +
   "alcohol-free drink crush chew").split(" "));

/** NFKC text with Persian and Arabic digits written as 0 to 9. */
export function western(t: string): string {
  return clean(t).replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x6f0)).replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660));
}

/** Printed strengths. "Units" are left out because they are how much to take, as with insulin. */
export const STRENGTH_RE = new RegExp(`\\d+(?:[.,]\\d+)?\\s*(?:${STRENGTH.filter(([u]) => u !== "units").map(([, p]) => p).join("|")})(?![\\p{L}])`, "giu");

export function strengths(text: string): string[] {
  const t = western(text);
  const out: string[] = [];
  for (const [unit, pattern] of STRENGTH) {
    const re = new RegExp(`(\\d+(?:[.,]\\d+)?)\\s*(?:${pattern})(?![\\p{L}])`, "giu");
    for (const m of t.matchAll(re)) out.push(`${m[1].replace(",", ".").replace(/(\.\d*?)0+$/, "$1").replace(/\.$/, "")} ${unit}`);
  }
  return out.sort();
}

export function isEnglish(text: string): boolean {
  const w = clean(text).toLowerCase().match(/[a-z]+/g) ?? [];
  return w.length > 0 && w.filter((x) => LEFTOVER.has(x) || /^(the|a|in|at|to|for|of|and|do|not|is|you|your|this|by|as|once)$/.test(x)).length / w.length > 0.55;
}

/** Machine translators often turn a spoon into a cup, and a cup holds 48 teaspoons. */
const SPOON = /\b(teaspoons?|tablespoons?|tsp|tbsp|ml)\b/i;
const CUP = /(?<!\p{L})(tazas?|vasos?|cốc|tách|ly|стакан\p{L}*|чаш\p{L}+)(?!\p{L})|杯|컵|(?<!\p{L})잔|فنجان|لیوان/iu;

/**
 * Patches, drops and spoons name themselves. The reader learned patches and drops next to words such as "skin" and "eye",
 * so in a bare label like "Apply 1 patch once a week" it can take them for pills. It saw the Korean loanword for
 * tablespoon once in 32,421 phrasings, and takes it for a teaspoon. The printed word settles all of these.
 */
const FORM: Record<string, RegExp> = {
  patch: /(?<!\p{L})(patch(es)?|parches?)(?!\p{L})|[贴貼]|패치|пластыр\p{L}*|miếng (cao )?dán|چسب|پچ/iu,
  drop: /(?<!\p{L})(drops?|gotas?|giọt)(?!\p{L})|滴|방울|капл\p{L}*|капель|قطره/iu,
  tablespoon: /(?<!\p{L})(tablespoons?|tbsp|cucharadas?|(muỗng|thìa) canh)(?!\p{L})|汤匙|湯匙|大匙|테이블\s?스푼|큰\s?술|столов\p{L}+\s+лож\p{L}*|(قاشق\s?)?غذا\s?خوری/iu,
  teaspoon: /(?<!\p{L})(teaspoons?|tsp|cucharaditas?|(muỗng|thìa) cà phê)(?!\p{L})|茶匙|小匙|티\s?스푼|작은\s?술|чайн\p{L}+\s+лож\p{L}*|(قاشق\s?)?چای\s?خوری/iu,
};
/** "5 mL (1 teaspoon)" is one amount said twice, so the spoon in it does not settle the unit. */
const ML = /m\s?l(?!\p{L})|мл(?!\p{L})|毫升|밀리리터|میلی\s?لیتر/iu;
/** Vietnamese and Korean often use the verb for sticking on instead of the noun. */
const PATCH = new RegExp(`${FORM.patch.source}|붙[이여]|(?<!\\p{L})dán(?!\\p{L})`, "iu");
/** Words that can only mean an injection when the original is a tablet or an inhaler. Russian "вводить" is left out: labels use it for drops. */
const INJECT = /(?<!\p{L})(inject|inyec)\p{L}*|注射|注入|주사|주입|инъекц\p{L}*|(?<!\p{L})tiêm(?!\p{L})|تزریق/iu;

export function statedForm(text: string): { unit: string; word: string } | null {
  const hits = Object.entries(FORM).flatMap(([unit, re]) => { const m = clean(text).match(re); return m ? [{ unit, word: m[0] }] : []; });
  return hits.length !== 1 || (hits[0].unit.endsWith("spoon") && ML.test(clean(text))) ? null : hits[0];
}

/** Checks that need no model: exact strengths, spoons that became cups, inhalers that became injections, lost patches, and leftover English. */
export function ruleFindings(source: string, target: string): Finding[] {
  const out: Finding[] = [];
  const a = strengths(source), b = strengths(target);
  if (a.join() !== b.join()) {
    out.push({ id: "strength", severity: "critical", label: "Strength", prescribed: a.join(", ") || "not stated",
      patient: b.join(", ") || "missing", confidence: 1, slots: [], words: b.map((x) => x.split(" ")[0]) });
  }
  const spoon = clean(source).match(SPOON), cup = clean(target).match(CUP);
  if (spoon && cup && !/\b(cup|glass)/i.test(source)) {
    out.push({ id: "cup", severity: "critical", label: "Measure", prescribed: spoon[0], patient: "cup", confidence: 1, slots: [], words: [cup[0]] });
  }
  const inhaled = /\b(inhal\p{L}*|puffs?)\b/iu.test(source);
  const needle = clean(target).match(INJECT);
  if (needle && (inhaled || /\b(tablets?|pills?|capsules?|by mouth|orally|swallow|drink)\b/i.test(source)) && !/\b(inject|nose|nostril|insulin)/i.test(source)) {
    out.push({ id: "inject", severity: "critical", label: "How it is taken", prescribed: inhaled ? "inhaled" : "by mouth", patient: "injected", confidence: 1, slots: [], words: [needle[0]] });
  }
  // Too few patch labels skip the noun to call this certain, so it only sends the label to a person.
  if (statedForm(source)?.unit === "patch" && !PATCH.test(clean(target))) {
    out.push({ id: "patch", severity: "serious", label: "Measure", prescribed: "patch", patient: "no word for a patch", confidence: 0.5, slots: ["unit"], words: [], gap: "no word for a patch in the translation" });
  }
  if (!isEnglish(target)) {
    const left = [...new Set((clean(target).match(/[A-Za-z]+/g) ?? []).filter((w) => LEFTOVER.has(w.toLowerCase())))];
    if (left.length) {
      out.push({ id: "leftover", severity: "serious", label: "Left in English", prescribed: "fully translated",
        patient: left.map((w) => `“${w}”`).join(", "), confidence: 1, slots: [], words: left });
    }
  }
  return out;
}
