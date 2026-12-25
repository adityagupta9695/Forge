import { useMemo, useState } from "react";
import type { Finding, Report, Verdict } from "../engine/types.ts";
import { patientSlots } from "../engine/compare.ts";
import { EXAMPLES } from "./examples.ts";
import { Label } from "./Label.tsx";
import { rows, skipsDays, Strip } from "./Strip.tsx";
import { useCheck, useStatus, type Checked } from "./useReader.ts";

export const VERDICT: Record<Verdict, string> = { mismatch: "Do not use", unsure: "Ask a translator", match: "Matches" };
const SEVERITY = { critical: "Critical", serious: "Serious", note: "Note" } as const;

function Loading() {
  const s = useStatus();
  if (s.state === "ready") return null;
  if (s.state === "failed") return <p className="status failed" role="alert">{s.message} Reload the page to try again.</p>;
  const mb = (n: number) => (n / 1e6).toFixed(0);
  return (
    <div className="status" role="status">
      <span>Loading the reader{s.total ? `, ${mb(s.done)} of ${mb(s.total)} MB` : ""}. This happens once, then it works offline.</span>
      <progress max={s.total || 1} value={s.done} />
    </div>
  );
}

function Facts({ findings }: { findings: Finding[] }) {
  if (!findings.length) return null;
  return (
    <table className="facts">
      <thead><tr><th scope="col">Fact</th><th scope="col">Prescribed</th><th scope="col">Translation says</th><th scope="col">How sure</th></tr></thead>
      <tbody>
        {findings.map((f) => (
          <tr key={f.id} className={f.severity}>
            <th scope="row">{f.label}<small>{SEVERITY[f.severity]}</small></th>
            <td className="was">{f.prescribed}</td>
            <td className="now">{f.patient}{f.words?.length ? <small>from <q>{f.words.join(" … ")}</q></small> : null}</td>
            <td>{f.slots.length ? `${Math.round(f.confidence * 100)}%` : "exact"}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function note(r: Report): string {
  const lines = r.findings.map((f) => `- ${f.label}: prescribed "${f.prescribed}", translation says "${f.patient}"${f.words?.length ? ` (from "${f.words.join(" ... ")}")` : ""}`);
  return [`Label check: ${VERDICT[r.verdict]}`, r.headline, "", `Prescribed: ${r.source.text}`, `Translation: ${r.target.text}`, ...(lines.length ? ["", "What changed:", ...lines] : []), "", "Checked with Readback. A qualified translator should confirm before this label is used."].join("\n");
}

function Result({ checked, busy }: { checked: Checked; busy: boolean }) {
  const r = checked.report;
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    await navigator.clipboard.writeText(note(r));
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };
  const patient = patientSlots(r);
  const tall = Math.max(rows(r.source.slots), rows(patient));
  const weekly = skipsDays(r.source.slots) || skipsDays(r.target.slots);
  // Never draw pills for text that was declined or not fully read.
  const readable = !r.declined && r.unread.length === 0 && (r.verdict !== "unsure" || r.floor > 0.5);
  return (
    <div className={`result ${r.verdict}${busy ? " busy" : ""}`} aria-live="polite">
      <div className="verdict">
        <span className="sticker">{VERDICT[r.verdict]}</span>
        <h3>{r.headline}</h3>
        <p>{r.reason}</p>
      </div>
      {readable && (
        <div className="strips">
          <Strip slots={r.source.slots} side="prescribed" title="As prescribed" tall={tall} showWeek={weekly} />
          <Strip slots={patient} side="patient" title="As the patient will read it" tall={tall} showWeek={weekly} />
        </div>
      )}
      <Facts findings={r.findings} />
      <div className="result-foot">
        <button className="quiet" onClick={copy}>{copied ? "Copied" : "Copy note for the translator"}</button>
        <span>Read in {checked.ms < 1000 ? `${Math.round(checked.ms)} ms` : `${(checked.ms / 1000).toFixed(1)} s`} on this device. Nothing was sent anywhere.</span>
      </div>
    </div>
  );
}

export function Bench() {
  const [pick, setPick] = useState(0);
  const [source, setSource] = useState(EXAMPLES[0].source);
  const [target, setTarget] = useState(EXAMPLES[0].target);
  const { result, busy, problem } = useCheck(source, target);
  const status = useStatus();
  const marks = useMemo(
    () => (result && result.report.target.text === target.trim() ? result.report.findings.flatMap((f) => (f.severity === "note" ? [] : f.words ?? [])) : []),
    [result, target]);
  const choose = (i: number) => { setPick(i); setSource(EXAMPLES[i].source); setTarget(EXAMPLES[i].target); };
  const edit = (set: (v: string) => void) => (v: string) => { setPick(-1); set(v); };

  return (
    <section className="bench" id="check">
      <header>
        <h2>Check a label</h2>
        <p>Type or paste any direction and its translation. Spanish, Chinese, Korean, Russian, Vietnamese and Persian work today.</p>
      </header>
      <div className="examples" role="group" aria-label="Example labels">
        {EXAMPLES.map((e, i) => <button key={e.name} aria-pressed={i === pick} onClick={() => choose(i)}>{e.name}</button>)}
      </div>
      {pick >= 0 && <p className="origin">{EXAMPLES[pick].origin}</p>}
      <div className="labels">
        <Label id="source" title="Prescribed" hint="English" value={source} onChange={edit(setSource)} />
        <Label id="target" title="Translation" hint="what the patient gets" value={target} onChange={edit(setTarget)} marks={marks} />
      </div>
      <Loading />
      {problem && status.state === "ready" && <p className="status failed" role="alert">This label could not be checked: {problem}. Edit it to try again.</p>}
      {result ? <Result checked={result} busy={busy} /> : !source.trim() || !target.trim()
        ? <p className="status">Add both the original direction and its translation to check them.</p> : null}
    </section>
  );
}
