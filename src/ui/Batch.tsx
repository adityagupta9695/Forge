import { useRef, useState } from "react";
import type { Report } from "../engine/types.ts";
import { VERDICT } from "./Bench.tsx";
import { parsePairs, toCsv } from "./csv.ts";
import { SHEET } from "./examples.ts";
import { checkPair } from "./useReader.ts";

const LIMIT = 500;
const rank = { mismatch: 0, unsure: 1, match: 2 };

export function Batch() {
  const [text, setText] = useState("");
  const [rows, setRows] = useState<Report[]>([]);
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
    const out: Report[] = [];
    for (const p of some) {
      try { out.push((await checkPair(p.source, p.target, false)).report); }
      catch (e) { if (mine === run.current) { setMessage((e as Error).message); setProgress(null); } return; }
      if (mine !== run.current) return;
      setProgress({ done: out.length, total: some.length });
      if (out.length % 5 === 0 || out.length === some.length) setRows([...out].sort((a, b) => rank[a.verdict] - rank[b.verdict]));
    }
    setProgress(null);
  };
  const load = (t: string) => { setText(t); void check(t); };
  const save = () => {
    const csv = toCsv([["verdict", "original", "translation", "summary"], ...rows.map((r) => [VERDICT[r.verdict], r.source.text, r.target.text, r.headline])]);
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    a.download = "readback-results.csv";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  const count = (v: Report["verdict"]) => rows.filter((r) => r.verdict === v).length;

  return (
    <section className="batch" id="sheet">
      <header>
        <h2>Check a whole sheet</h2>
        <p>Paste two columns or open a CSV. The dangerous rows rise to the top, so a translator reads those first.</p>
      </header>
      <div className="batch-in">
        <textarea aria-label="Original and translation, one pair per line" value={text} onChange={(e) => setText(e.target.value)} rows={5} spellCheck={false}
          placeholder={"Take 1 tablet once a day.,Tome 1 tableta una vez al día.\nTake 2 capsules at bedtime.,Принимать по 2 капсулы перед сном."} />
        <div className="actions">
          <button className="button" onClick={() => check(text)} disabled={!!progress}>Check all rows</button>
          <button className="quiet" onClick={() => file.current?.click()}>Open a CSV</button>
          <button className="quiet" onClick={() => load(SHEET)}>Use a sample sheet</button>
          <input ref={file} type="file" accept=".csv,.tsv,.txt,text/csv" hidden onChange={async (e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) load(await f.text());
          }} />
        </div>
      </div>
      {message && <p className="status" role="status">{message}</p>}
      {progress && <div className="status" role="status"><span>Checked {progress.done} of {progress.total}</span><progress max={progress.total} value={progress.done} /></div>}
      {rows.length > 0 && (
        <>
          <div className="tally">
            <span className="mismatch"><b>{count("mismatch")}</b> do not use</span>
            <span className="unsure"><b>{count("unsure")}</b> ask a translator</span>
            <span className="match"><b>{count("match")}</b> match</span>
            <button className="quiet" onClick={save}>Download results</button>
          </div>
          <div className="scroll" tabIndex={0} role="region" aria-label="Results">
            <table className="sheet">
              <thead><tr><th scope="col">Result</th><th scope="col">Prescribed</th><th scope="col">Translation</th><th scope="col">Why</th></tr></thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={i} className={r.verdict}>
                    <td><span className="sticker small">{VERDICT[r.verdict]}</span></td>
                    <td>{r.source.text}</td><td dir="auto">{r.target.text}</td><td>{r.headline}</td>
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
