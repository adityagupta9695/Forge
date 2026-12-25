import { isNumber, unread } from "./numbers.ts";
import { ruleFindings, statedForm } from "./rules.ts";
import { TIMES, dailyTotal, timesPerDay } from "./schedule.ts";
import type { Finding, Meta, Reading, Report, Severity, Slots } from "./types.ts";

const WORDS: Record<string, string> = {
  "0.5": "½", "1.5": "1½", "1-2": "1 to 2", every_other_day: "every other day", weekly: "once a week",
  under_tongue: "under the tongue", inhale: "inhaled", mouth: "by mouth", skin: "on the skin", eye: "in the eye",
  ear: "in the ear", nose: "in the nose", with: "with food", before: "before eating", after: "after eating",
  until_finished: "until finished", both: "both sides", ml: "mL",
};
export const say = (v: string) => WORDS[v] ?? v;

const WARN: Record<string, [string, string, string]> = {
  alcohol: ["Alcohol", "do not drink", "drinking is fine"],
  driving: ["Driving", "do not drive", "driving is fine"],
  crush: ["Crushing", "do not crush", "crushing is fine"],
  stop_early: ["Stopping early", "do not stop", "stop when better"],
};
const plural = (n: string, unit: string) => {
  if (unit === "none") return say(n);
  if (unit === "ml") return `${say(n)} mL`;
  const one = n === "0.5" || n === "1";
  return `${say(n)} ${unit}${one ? "" : unit === "patch" ? "es" : "s"}`;
};

/** One and a half that became a half, or a one, has lost a word. Nothing in the text is wrong on its own. */
const lost = (was: string, now: string) =>
  now === "none" ? "nothing in the translation says this" : was !== "1.5" ? undefined : now === "0.5" ? "the 1 is missing" : now === "1" ? "the half is missing" : undefined;

function howOften(s: Slots): string {
  if (s.cadence !== "none") return say(s.cadence);
  if (s.interval_h !== "none") return `every ${say(s.interval_h)} hours`;
  const n = timesPerDay(s);
  return n === null ? "not stated" : n === 1 ? "once a day" : `${n} times a day`;
}
const when = (s: Slots) => TIMES.filter((t) => s[t] !== "none").join(", ") || "not stated";

/** Every fact that differs between the two readings. Deterministic; the model has no say here. */
export function differences(a: Reading, b: Reading): Finding[] {
  const out: Finding[] = [];
  const s = a.slots, t = b.slots;
  const conf = (slots: string[]) => Math.min(...slots.flatMap((x) => [a.confidence[x] ?? 1, b.confidence[x] ?? 1]));
  const add = (id: string, severity: Severity, label: string, prescribed: string, patient: string, slots: string[], gap?: string) =>
    out.push({ id, severity, label, prescribed, patient, slots, confidence: conf(slots), ...(gap && { gap }) });

  const sTimes = TIMES.filter((x) => s[x] !== "none"), tTimes = TIMES.filter((x) => t[x] !== "none");
  const shared = sTimes.join() === tTimes.join() && sTimes.length > 0;

  // How much
  if (shared && (s.amount === "varies" || t.amount === "varies")) {
    for (const x of sTimes) {
      if (s[x] !== t[x]) add(`amount_${x}`, "critical", `Amount, ${x}`, plural(s[x], s.unit), plural(t[x], t.unit), [x], lost(s[x], t[x]));
    }
  } else if (s.amount !== t.amount) {
    add("amount", "critical", "Amount each time", s.amount === "none" ? "not stated" : plural(s.amount, s.unit),
      t.amount === "none" ? "missing" : plural(t.amount, t.unit), ["amount"], lost(s.amount, t.amount));
  }
  if (s.unit !== t.unit && s.unit !== "none") {
    // "Take 1" with no noun is normal in several languages, but a lost spoon, drop, puff or patch is not.
    const measured = s.unit !== "pill";
    if (t.unit !== "none") add("unit", "critical", "Measure", say(s.unit), say(t.unit), ["unit"]);
    else if (measured) add("unit", "serious", "Measure", say(s.unit), "missing", ["unit"], lost(s.unit, "none"));
  }

  // How often
  const n = timesPerDay(s), m = timesPerDay(t);
  const freq = ["per_day", "interval_h", "cadence"];
  if (s.cadence !== t.cadence) {
    add("frequency", "critical", "How often", howOften(s), howOften(t), ["cadence"]);
  } else if (n !== m) {
    const used = freq.filter((x) => s[x] !== t[x]);
    add("frequency", "critical", "How often", howOften(s), howOften(t), used.length ? used : ["per_day"]);
  } else if (s.interval_h !== t.interval_h) {
    const same = s.interval_h !== "4-6" && t.interval_h !== "4-6";
    add("spacing", same ? "note" : "critical", "Spacing", howOften(s), howOften(t), ["interval_h"]);
  }
  if (!shared && sTimes.join() !== tTimes.join()) {
    const lost = tTimes.length === 0;
    const extra = sTimes.length === 0;
    if (!(n !== m && (lost || extra))) add("when", "serious", "Time of day", when(s), when(t), [...new Set([...sTimes, ...tTimes])]);
  }

  // Everything else a label can say
  const simple: [string, Severity, string][] = [
    ["max_per_day", "critical", "Daily limit"], ["days", "serious", "How long"], ["food", "serious", "Food"],
    ["side", "serious", "Which side"], ["as_needed", "serious", "Only if needed"],
  ];
  for (const [slot, sev, label] of simple) {
    if (s[slot] === t[slot]) continue;
    const show = (v: string, missing: string) =>
      v === "none" ? missing : slot === "days" && /^\d/.test(v) ? `${v} days` : slot === "max_per_day" ? `${v} doses` : say(v);
    add(slot, sev, label, show(s[slot], "not stated"), show(t[slot], "missing"), [slot], t[slot] === "none" ? lost("", "none") : undefined);
  }
  if (s.route !== t.route) {
    // Swallowing is implied by "take", so only a conflicting or lost special route matters.
    const implied = (v: string) => v === "none" || v === "mouth" || v === "inhale" || v === "skin";
    if (!(implied(s.route) && implied(t.route) && (s.route === "none" || t.route === "none")))
      add("route", "critical", "Where it goes", s.route === "none" ? "not stated" : say(s.route), t.route === "none" ? "missing" : say(t.route), ["route"], lost("", t.route));
  }
  for (const [slot, [label, avoid, ok]] of Object.entries(WARN)) {
    if (s[slot] === t[slot]) continue;
    const show = (v: string, missing: string) => (v === "avoid" ? avoid : v === "allowed" ? ok : missing);
    add(slot, "serious", label, show(s[slot], "not mentioned"), show(t[slot], "warning missing"), [slot], lost("", t[slot]));
  }
  return out;
}

/** What the patient would take, for drawing. The form has no line for cups, so the cup rule supplies that unit. */
export const patientSlots = (r: Report): Slots => (r.findings.some((f) => f.id === "cup") ? { ...r.target.slots, unit: "cup" } : r.target.slots);

/** The reading with its unit taken from the printed word, when the label names a patch or drops. */
function settle(r: Reading): Reading {
  const form = statedForm(r.text);
  return form ? { ...r, slots: { ...r.slots, unit: form.unit }, confidence: { ...r.confidence, unit: 1 } } : r;
}

export function judge(rawSource: Reading, rawTarget: Reading, meta: Meta): Report {
  const source = settle(rawSource), target = settle(rawTarget);
  const rules = ruleFindings(source.text, target.text);
  const ruled = (id: string) => rules.some((f) => f.id === id);
  const cup = ruled("cup");
  const oddA = unread(source), oddB = unread(target);
  const numA = oddA.filter(isNumber), numB = oddB.filter(isNumber);
  if (numA.length && numB.length && numA.join() !== numB.join()) {
    rules.push({ id: "number", severity: "critical", label: "Number", prescribed: numA.join(", "), patient: numB.join(", "), confidence: 1, slots: [], words: numB });
  }
  const odd = [...new Set([...oddA, ...oddB])];
  // If a side was not fully read, its amounts and times are nearest guesses. Only the exact rules can be trusted.
  const read = odd.length ? [] : differences(source, target).filter((f) => !(cup && f.id === "unit") && !(ruled("inject") && f.id === "route"));
  // A unit the reader is sure about says more than "no word for a patch".
  const all = [...rules.filter((f) => f.id !== "patch" || !read.some((x) => x.id === "unit")), ...read];
  const form = statedForm(target.text);
  if (form) for (const f of all) if (f.id === "unit") f.words = [form.word];
  const order = { critical: 0, serious: 1, note: 2 };
  all.sort((x, y) => order[x.severity] - order[y.severity] || y.confidence - x.confidence);
  const real = all.filter((f) => f.severity !== "note");
  const certain = real.filter((f) => f.confidence >= meta.mismatchFloor);
  const floor = Math.min(...Object.values(source.confidence), ...Object.values(target.confidence));
  const declined = source.scope < meta.scopeFloor || target.scope < meta.scopeFloor;
  const base = { findings: all, source, target, floor, unread: odd, declined };
  const a = dailyTotal(source.slots), b = dailyTotal(target.slots);

  if (declined) {
    const which = source.scope < meta.scopeFloor ? "original" : "translation";
    // Health texts mention injections for good reasons, so that rule only counts between two directions.
    const rule = real.filter((f) => f.slots.length === 0 && f.severity === "critical" && f.id !== "inject");
    if (rule.length) return { ...base, findings: rule, verdict: "mismatch", headline: `${rule[0].label} changed: ${rule[0].prescribed} became ${rule[0].patient}.`, reason: "Found by exact comparison of the printed strengths." };
    return { ...base, findings: rule, verdict: "unsure", headline: "Send this one to a translator.", reason: `The ${which} is not a simple dosing direction Readback was trained to read.` };
  }
  if (certain.length) {
    const f = certain[0];
    const sameDay = source.slots.cadence === target.slots.cadence;
    const total = sameDay && a !== null && b !== null && a !== b && !cup && /^(amount|frequency)/.test(f.id) && target.slots.unit !== "none";
    return {
      ...base, verdict: "mismatch",
      headline: total ? `A patient would take ${plural(String(b), target.slots.unit)} a day, not ${say(String(a))}.` : `${f.label}: ${f.prescribed} became ${f.patient}.`,
      reason: `${certain.length === 1 ? "One fact" : `${certain.length} facts`} changed between the prescription and the translation.`,
    };
  }
  if (odd.length) return { ...base, verdict: "unsure", headline: "Send this one to a translator.", reason: `Readback has no line on its form for “${odd.join("”, “")}”, so it won’t guess.` };
  if (real[0]?.id === "patch") return { ...base, verdict: "unsure", headline: "The word for “patch” may be missing.", reason: "The original names a patch, and Readback found no word for one in the translation. Ask a translator." };
  if (real.length) return { ...base, verdict: "unsure", headline: "Something may have changed.", reason: "Readback saw a possible difference but is not sure enough to call it. Ask a translator." };
  if (floor < meta.matchFloor) return { ...base, verdict: "unsure", headline: "Probably fine, but not certain.", reason: "No difference found, but part of the text was hard to read. Ask a translator." };
  return { ...base, verdict: "match", headline: "The translation says the same thing.", reason: "Every fact Readback checks came back the same." };
}
