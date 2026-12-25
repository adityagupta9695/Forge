import { useRef, useState } from "react";
import type { Report, Verdict } from "../engine/types.ts";
import { VERDICT } from "./Bench.tsx";
import { parsePairs, toCsv } from "./csv.ts";
import { SHEET } from "./examples.ts";
import { direction, Marked, marksOf } from "./Label.tsx";
import { checkPair } from "./useReader.ts";

const LIMIT = 500;
const ORDER: Verdict[] = ["mismatch", "unsure", "match"];
const COUNTED: Record<Verdict, string> = { mismatch: "do not use", unsure: "ask a translator", match: "match" };
type Row = Report & { line: number };

export function Batch() {
  const [text, setText] = useState("");
  const [rows, setRows] = useState<Row[]>([]);
  const [only, setOnly] = useState<Verdict | null>(null);
  const [over, setOver] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [message, setMessage] = useState("");
  const run = useRef(0);
  const file = useRef<HTMLInputElement>(null);

  const check = async (input: string) => {
    const pairs = parsePairs(input);
    if (!pairs.length) { setMessage(input.trim() ? "No pairs found. Use two columns: the original direction, then its translation." : "Paste some rows first, or use the sample sheet."); setRows([]); return; }
    const mine = ++run.current;
    const some = pairs.slice(0, LIMIT);
    setMessage(pairs.length > LIMIT ? `Checking the first ${LIMIT} of ${pairs.length} rows.` : "");
    setRows([]);
    setOnly(null);
    const out: Row[] = [];
    for (const p of some) {
      try { out.push({ ...(await checkPair(p.source, p.target)).report, line: out.length + 1 }); }
      catch (e) { if (mine === run.current) { setMessage((e as Error).message); setProgress(null); } return; }
      if (mine !== run.current) return;
      setProgress({ done: out.length, total: some.length });
      if (out.length % 5 === 0 || out.length === some.length) setRows([...out].sort((a, b) => ORDER.indexOf(a.verdict) - ORDER.indexOf(b.verdict)));
    }
    setProgress(null);
  };
  const load = (t: string) => { setText(t); void check(t); };
  const save = () => {
    const csv = toCsv([["row", "verdict", "original", "translation", "summary", "word to check"],
      ...rows.map((r) => [String(r.line), VERDICT[r.verdict], r.source.text, r.target.text, r.headline, marksOf(r.findings).map((m) => m.word).join(", ")])]);
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    a.download = "readback-results.csv";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  const open = async (f?: File) => { if (f) load(await f.text()); };
  const shown = only ? rows.filter((r) => r.verdict === only) : rows;

  return (
    <section className="batch" id="sheet">
      <header>
        <h2>Check a whole sheet</h2>
        <p>Paste two columns, or drop in a CSV. The dangerous rows rise to the top, so a translator reads those first.</p>
      </header>
      <div className={`batch-in${over ? " over" : ""}`}
        onDragOver={(e) => { if (e.dataTransfer.types.includes("Files")) { e.preventDefault(); setOver(true); } }}
        onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false); }}
        onDrop={(e) => { if (e.dataTransfer.files.length) { e.preventDefault(); setOver(false); void open(e.dataTransfer.files[0]); } }}>
        <textarea aria-label="Original and translation, one pair per line" value={text} onChange={(e) => setText(e.target.value)} rows={5} spellCheck={false}
          placeholder={"Take 1 tablet once a day.,Tome 1 tableta una vez al día.\nTake 2 capsules at bedtime.,Принимать по 2 капсулы перед сном."} />
        <div className="actions">
          <button className="button" onClick={() => check(text)} disabled={!!progress}>Check all rows</button>
          <button className="quiet" onClick={() => file.current?.click()}>Open a CSV</button>
          <button className="quiet" onClick={() => load(SHEET)}>Use a sample sheet</button>
          <input ref={file} type="file" accept=".csv,.tsv,.txt,text/csv" hidden onChange={(e) => {
            void open(e.target.files?.[0]);
            e.target.value = "";
          }} />
        </div>
      </div>
      {message && <p className="status" role="status">{message}</p>}
      {progress && <div className="status" role="status"><span>Checked {progress.done} of {progress.total}</span><progress max={progress.total} value={progress.done} /></div>}
      {rows.length > 0 && (
        <>
          <div className="tally" role="group" aria-label="Show only one result">
            {ORDER.map((v) => (
              <button key={v} className={`chip ${v}`} aria-pressed={only === v} onClick={() => setOnly(only === v ? null : v)}>
                <b>{rows.filter((r) => r.verdict === v).length}</b> {COUNTED[v]}
              </button>
            ))}
            {only && <button className="chip all" onClick={() => setOnly(null)}>Show all {rows.length}</button>}
            <button className="quiet" onClick={save}>Download results</button>
          </div>
          <div className="scroll" tabIndex={0} role="region" aria-label="Results">
            <table className="sheet verdicts">
              <thead><tr><th scope="col">Row</th><th scope="col">Result</th><th scope="col">Prescribed</th><th scope="col">Translation</th><th scope="col">Why</th></tr></thead>
              <tbody>
                {shown.map((r) => (
                  <tr key={r.line} className={r.verdict}>
                    <td>{r.line}</td><td><span className="sticker small">{VERDICT[r.verdict]}</span></td>
                    <td>{r.source.text}</td><td dir={direction(r.target.text)}><Marked text={r.target.text} marks={marksOf(r.findings)} /></td><td>{r.headline}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}
