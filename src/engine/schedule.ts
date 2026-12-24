import type { Slots } from "./types.ts";

export const TIMES = ["morning", "noon", "evening", "bedtime"] as const;
const CLOCK: Record<string, number> = { morning: 8, noon: 12, evening: 18, bedtime: 22 };

export interface Dose { hour: number; units: number }

export function units(v: string): number {
  if (v === "1-2") return 2;
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

/** Doses in one treatment day, or null when the text never says how often. */
export function timesPerDay(s: Slots): number | null {
  if (s.per_day !== "none") return Number(s.per_day);
  if (s.interval_h !== "none") return s.interval_h === "4-6" ? 6 : 24 / Number(s.interval_h);
  const on = TIMES.filter((t) => s[t] !== "none").length;
  if (on) return on;
  return s.cadence !== "none" ? 1 : null;
}

/** The doses a person following these words would take in one treatment day. */
export function day(s: Slots): Dose[] {
  const on = TIMES.filter((t) => s[t] !== "none");
  const n = timesPerDay(s);
  const each = s.amount === "varies" ? 0 : units(s.amount);
  if (on.length && (s.per_day === "none" || Number(s.per_day) === on.length)) {
    return on.map((t) => ({ hour: CLOCK[t], units: units(s[t]) || each }));
  }
  if (n === null) return [];
  if (s.interval_h !== "none") {
    const step = 24 / n;
    return Array.from({ length: n }, (_, i) => ({ hour: (8 + i * step) % 24, units: each })).sort((a, b) => a.hour - b.hour);
  }
  if (n === 1) return [{ hour: 8, units: each }];
  const [a, b] = n > 5 ? [6, 23] : [8, 20];
  return Array.from({ length: n }, (_, i) => ({ hour: a + (i * (b - a)) / (n - 1), units: each }));
}

export function dailyTotal(s: Slots): number | null {
  const d = day(s);
  return d.length ? d.reduce((t, x) => t + x.units, 0) : null;
}

/** Which of seven days a dose falls on. */
export function week(s: Slots): boolean[] {
  return Array.from({ length: 7 }, (_, i) =>
    s.cadence === "weekly" ? i === 0 : s.cadence === "every_other_day" ? i % 2 === 0 : true);
}
