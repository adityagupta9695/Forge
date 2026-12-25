import { useRef } from "react";
import type { Finding } from "../engine/types.ts";

const RTL = /[\u0590-\u08ff]/;
export const direction = (text: string) => (RTL.test(text) ? "rtl" : "ltr");

/** `left` marks a word that is right but incomplete: what remains after something was dropped. */
export interface Mark { word: string; left: boolean }
export const marksOf = (findings: Finding[]): Mark[] =>
  findings.flatMap((f) => (f.severity === "note" ? [] : (f.words ?? []).map((word) => ({ word, left: !!f.gap }))));

/** Split text around the flagged words so they can be marked, in the box behind the editable text or in a table cell. */
export function Marked({ text, marks }: { text: string; marks: Mark[] }) {
  const spans: [number, number, boolean][] = [];
  for (const { word, left } of marks) {
    const at = word ? text.toLowerCase().indexOf(word.toLowerCase()) : -1;
    if (at >= 0 && !spans.some(([a, b]) => at < b && at + word.length > a)) spans.push([at, at + word.length, left]);
  }
  spans.sort((a, b) => a[0] - b[0]);
  const out: React.ReactNode[] = [];
  let k = 0;
  for (const [a, b, left] of spans) {
    out.push(text.slice(k, a), <mark key={a} className={left ? "left" : undefined}>{text.slice(a, b)}</mark>);
    k = b;
  }
  return <>{out}{text.slice(k)}</>;
}

export function Label({ id, title, hint, value, onChange, marks = [] }: {
  id: string; title: string; hint: string; value: string; onChange: (v: string) => void; marks?: Mark[];
}) {
  const back = useRef<HTMLDivElement>(null);
  const dir = direction(value);
  return (
    <div className={`label ${id}`}>
      <label htmlFor={id}><b>{title}</b><span>{hint}</span></label>
      <div className="paper">
        <div className="marks" ref={back} aria-hidden dir={dir}><Marked text={value} marks={marks} />{"\n"}</div>
        <textarea id={id} value={value} dir={dir} spellCheck={false} rows={3} maxLength={400}
          onChange={(e) => onChange(e.target.value)}
          onScroll={(e) => { if (back.current) back.current.scrollTop = e.currentTarget.scrollTop; }} />
      </div>
    </div>
  );
}
