import { day, dailyTotal, week } from "../engine/schedule.ts";
import type { Slots } from "../engine/types.ts";
import { say } from "../engine/compare.ts";

const HOURS = [["6 am", 6], ["noon", 12], ["6 pm", 18]] as const;
const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function Unit({ kind, half, i }: { kind: string; half?: boolean; i: number }) {
  return <span className={`unit ${kind}${half ? " half" : ""}`} style={{ "--i": i } as React.CSSProperties} aria-hidden />;
}

function Stack({ n, unit, at }: { n: number; unit: string; at: number }) {
  const kind = unit === "drop" ? "drop" : unit === "pill" || unit === "none" ? "pill" : unit === "patch" ? "patch" : "measure";
  if (kind === "measure" || n > 5) {
    return <span className="stack"><Unit kind={kind} i={at} /><b className="count">×{say(String(n))}</b></span>;
  }
  return (
    <span className="stack">
      {Array.from({ length: Math.floor(n) }, (_, i) => <Unit key={i} kind={kind} i={at + i} />)}
      {n % 1 ? <Unit kind={kind} half i={at + Math.floor(n)} /> : null}
    </span>
  );
}

const noun = (unit: string, n: number) => {
  if (unit === "none") return n === 1 ? "dose" : "doses";
  if (unit === "ml") return "mL";
  const one = unit;
  return n <= 1 ? one : one === "patch" ? "patches" : `${one}s`;
};

export const skipsDays = (slots: Slots) => !week(slots).every(Boolean);

/** How tall the tallest stack is, so two strips side by side can share one height. */
export const rows = (slots: Slots) =>
  Math.max(1, ...day(slots).map((d) => (["ml", "teaspoon", "tablespoon", "puff", "cup"].includes(slots.unit) || d.units > 5 ? 2.4 : Math.ceil(d.units))));

export function Strip({ slots, side, title, tall, showWeek }: { slots: Slots; side: "prescribed" | "patient"; title: string; tall?: number; showWeek?: boolean }) {
  const doses = day(slots);
  const total = dailyTotal(slots);
  const days = week(slots);
  const everyDay = days.every(Boolean);
  const summary = total === null || total === 0 ? "No schedule stated"
    : `${say(String(total))} ${noun(slots.unit, total)} ${everyDay ? "a day" : "on each dose day"}${slots.as_needed === "yes" ? ", at most, if needed" : ""}`;
  return (
    <div className={`strip ${side}`}>
      <div className="strip-head"><span>{title}</span><strong>{summary}</strong></div>
      <div className="track" style={{ "--rows": tall ?? rows(slots) } as React.CSSProperties} role="img" aria-label={`${title}: ${summary}`}>
        {HOURS.map(([label, h]) => <span key={h} className="tick" style={{ left: `${(h / 24) * 100}%` }}><i>{label}</i></span>)}
        {doses.map((d, i) => (
          <span key={`${i}-${d.hour}-${d.units}-${doses.length}`} className="dose" style={{ left: `${(d.hour / 24) * 100}%` }}>
            <Stack n={d.units} unit={slots.unit} at={i} />
          </span>
        ))}
      </div>
      {(showWeek ?? !everyDay) && total !== null && (
        <div className="week" role="img" aria-label={`${days.filter(Boolean).length} of 7 days`}>
          {DAYS.map((d, i) => <span key={d} className={days[i] ? "on" : ""}>{d}</span>)}
        </div>
      )}
    </div>
  );
}
