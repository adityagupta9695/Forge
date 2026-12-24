import { useRef } from "react";

const RTL = /[\u0590-\u08ff]/;

/** Split text around the flagged words so they can be marked behind the editable text. */
export function markWords(text: string, words: string[]): { text: string; hit: boolean }[] {
  const spans: [number, number][] = [];
  for (const w of words) {
    if (!w) continue;
    const at = text.toLowerCase().indexOf(w.toLowerCase());
    if (at >= 0 && !spans.some(([a, b]) => at < b && at + w.length > a)) spans.push([at, at + w.length]);
  }
  spans.sort((a, b) => a[0] - b[0]);
  const out: { text: string; hit: boolean }[] = [];
  let k = 0;
  for (const [a, b] of spans) {
    if (a > k) out.push({ text: text.slice(k, a), hit: false });
    out.push({ text: text.slice(a, b), hit: true });
    k = b;
  }
  if (k < text.length) out.push({ text: text.slice(k), hit: false });
  return out;
}

export function Label({ id, title, hint, value, onChange, marks = [] }: {
  id: string; title: string; hint: string; value: string; onChange: (v: string) => void; marks?: string[];
}) {
  const back = useRef<HTMLDivElement>(null);
  const dir = RTL.test(value) ? "rtl" : "ltr";
  return (
    <div className={`label ${id}`}>
      <label htmlFor={id}><b>{title}</b><span>{hint}</span></label>
      <div className="paper">
        <div className="marks" ref={back} aria-hidden dir={dir}>
          {markWords(value, marks).map((p, i) => (p.hit ? <mark key={i}>{p.text}</mark> : <span key={i}>{p.text}</span>))}{"\n"}
        </div>
        <textarea id={id} value={value} dir={dir} spellCheck={false} rows={3} maxLength={400}
          onChange={(e) => onChange(e.target.value)}
          onScroll={(e) => { if (back.current) back.current.scrollTop = e.currentTarget.scrollTop; }} />
      </div>
    </div>
  );
}
