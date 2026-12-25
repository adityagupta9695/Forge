import { patientSlots, say } from "../engine/compare.ts";
import { TIMES } from "../engine/schedule.ts";
import type { Report } from "../engine/types.ts";

/** Every line of the form, in the order a label usually says them. */
export const LINES: [string, string][] = [
  ["amount", "Amount each time"], ["unit", "Measure"], ["per_day", "Times a day"], ["interval_h", "Hours between doses"], ["cadence", "Which days"],
  ["morning", "Morning"], ["noon", "Noon"], ["evening", "Evening"], ["bedtime", "Bedtime"], ["as_needed", "Only if needed"], ["food", "Food"],
  ["days", "How long"], ["max_per_day", "Daily limit"], ["route", "Where it goes"], ["side", "Which side"],
  ["alcohol", "Alcohol"], ["driving", "Driving"], ["crush", "Crushing"], ["stop_early", "Stopping early"],
];
const SCHEDULE: string[] = ["per_day", "interval_h", "cadence", ...TIMES];

export const show = (slot: string, v: string) =>
  v === "none" ? "not stated" : v === "avoid" ? "not allowed" : v === "allowed" ? "allowed" : slot === "interval_h" ? `${say(v)} hours`
    : slot === "max_per_day" ? `${v} doses` : slot === "days" && /^\d/.test(v) ? `${v} days` : say(v);

/** The two finished forms side by side. Changed lines come first, and lines neither label mentions are only named. */
export function Form({ report }: { report: Report }) {
  const a = report.source.slots, b = patientSlots(report);
  const real = report.findings.filter((f) => f.severity !== "note");
  const timing = real.some((f) => ["frequency", "when", "spacing"].includes(f.id));
  const lines = LINES.map(([slot, label]) => {
    const same = a[slot] === b[slot];
    const changed = !same && (real.some((f) => f.slots.includes(slot)) || (timing && SCHEDULE.includes(slot)) || b[slot] === "cup");
    return { slot, label, same, changed, silent: same && a[slot] === "none" };
  });
  const said = lines.filter((l) => !l.silent).sort((x, y) => Number(y.changed) - Number(x.changed));
  const silent = lines.filter((l) => l.silent);
  const changed = said.filter((l) => l.changed).length;
  return (
    <details className="form">
      <summary>See both forms, all {LINES.length} lines <span>{changed ? `${changed} ${changed === 1 ? "line" : "lines"} changed, ` : ""}{said.length - changed} agree, {silent.length} not mentioned</span></summary>
      <table>
        <thead><tr><th scope="col">Line</th><th scope="col">Original</th><th scope="col">Translation</th><th scope="col">Result</th></tr></thead>
        <tbody>{said.map(({ slot, label, same, changed }) => (
          <tr key={slot} className={changed ? "changed" : ""}>
            <th scope="row">{label}</th><td>{show(slot, a[slot])}</td><td>{show(slot, b[slot])}</td><td>{changed ? "Changed" : same ? "Same" : "Means the same"}</td>
          </tr>
        ))}</tbody>
      </table>
      <p>Not mentioned in either: {silent.map((l) => l.label.toLowerCase()).join(", ")}.</p>
    </details>
  );
}
