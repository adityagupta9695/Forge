import { useMemo, useState } from "react";
import type { Finding, Report, Verdict } from "../engine/types.ts";
import { patientSlots } from "../engine/compare.ts";
import { EXAMPLES } from "./examples.ts";
import { Form } from "./Form.tsx";
import { direction, Label, marksOf } from "./Label.tsx";
import { rows, skipsDays, Strip } from "./Strip.tsx";
import { useCheck, useOffline, useStatus, type Checked } from "./useReader.ts";

export const VERDICT: Record<Verdict, string> = { mismatch: "Do not use", unsure: "Ask a translator", match: "Matches" };
const SEVERITY = { critical: "Critical", serious: "Serious", note: "Note" } as const;
const CONFIRM = "Checked with Readback. A qualified translator should confirm before this label is used.";

/** One line that starts as a progress bar and ends as the promise it was loading for. */
function Device() {
  const s = useStatus();
  const offline = useOffline(s.state === "ready");
  if (s.state === "failed") return <p className="status failed" role="alert">{s.message} Reload the page to try again.</p>;
  const mb = (n: number) => (n / 1e6).toFixed(0);
  return (
    <div className={`device ${s.state}`} role="status">
      {s.state === "ready"
        ? <span>The reader runs on this device. Labels are not sent anywhere{offline ? ", and it works offline" : ""}.</span>
        : <><span>Loading the reader{s.total ? `, ${mb(s.done)} of ${mb(s.total)} MB` : ""}. This happens once.</span><progress max={s.total || 1} value={s.done} /></>}
    </div>
  );
}

/** A changed fact points at the word that changed it. A lost one says what is gone, and what is left. */
function Cause({ f }: { f: Finding }) {
  const words = f.words?.length ? <q><bdi>{f.words.join(" … ")}</bdi></q> : null;
  if (f.gap) return <small>{f.gap}{words && <>, only {words} is left</>}</small>;
  return words && <small>from {words}</small>;
}

function Facts({ findings }: { findings: Finding[] }) {
  if (!findings.length) return null;
  return (
    <table className="facts">
      <thead><tr><th scope="col">What changed</th><th scope="col">Prescribed</th><th scope="col">Translation says</th><th scope="col">How sure</th></tr></thead>
      <tbody>
        {findings.map((f) => (
          <tr key={f.id} className={f.severity}>
            <th scope="row">{f.label}<small>{SEVERITY[f.severity]}</small></th>
            <td className="was">{f.prescribed}</td>
            <td className="now">{f.patient}<Cause f={f} /></td>
            <td>{f.slots.length ? `${Math.round(f.confidence * 100)}%` : "exact"}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

const cause = (f: Finding) => {
  const words = f.words?.length ? `"${f.words.join(" ... ")}"` : "";
  return f.gap ? ` (${f.gap}${words && `, only ${words} is left`})` : words && ` (from ${words})`;
};
const changes = (r: Report) => r.findings.map((f) => `${f.label}: prescribed "${f.prescribed}", translation says "${f.patient}"${cause(f)}`);

function note(r: Report): string {
  const lines = changes(r).map((l) => `- ${l}`);
  return [`Label check: ${VERDICT[r.verdict]}`, r.headline, "", `Prescribed: ${r.source.text}`, `Translation: ${r.target.text}`, ...(lines.length ? ["", "What changed:", ...lines] : []), "", CONFIRM].join("\n");
}

/** The same note on paper, for the prescription bag or a translator's tray. Only visible in print. */
function PrintNote({ r }: { r: Report }) {
  const lines = changes(r);
  return (
    <div className="print-note" aria-hidden>
      <p className="print-verdict">{VERDICT[r.verdict]}</p>
      <h1>{r.headline}</h1>
      <h2>Prescribed</h2><p className="print-label">{r.source.text}</p>
      <h2>Translation</h2><p className="print-label" dir={direction(r.target.text)}>{r.target.text}</p>
      {lines.length > 0 && <><h2>What changed</h2><ul>{lines.map((l) => <li key={l}>{l}</li>)}</ul></>}
      <h2>Translator</h2><p className="print-line">Corrected label:</p><p className="print-line">Name and date:</p>
      <p>{CONFIRM}</p>
    </div>
  );
}

function printNote() {
  document.body.classList.add("printing");
  addEventListener("afterprint", () => document.body.classList.remove("printing"), { once: true });
  window.print();
}

function Result({ checked, busy }: { checked: Checked; busy: boolean }) {
  const r = checked.report;
  const [copied, setCopied] = useState("");
  const copy = async () => {
    try { await navigator.clipboard.writeText(note(r)); setCopied("Copied"); }
    catch { setCopied("Copying was blocked"); }
    setTimeout(() => setCopied(""), 1800);
  };
  const patient = patientSlots(r);
  const tall = Math.max(rows(r.source.slots), rows(patient));
  const weekly = skipsDays(r.source.slots) || skipsDays(r.target.slots);
  // Never draw pills for text that was declined or not fully read.
  const readable = !r.declined && r.unread.length === 0 && (r.verdict !== "unsure" || r.floor > 0.5);
  return (
    <div className={`result ${r.verdict}${busy ? " busy" : ""}`}>
      <div className="verdict" key={r.verdict + r.headline} aria-live="polite">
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
      {readable && <Form report={r} />}
      <div className="result-foot">
        <button className={r.verdict === "match" ? "quiet" : "button"} onClick={copy}>{copied || "Copy note for the translator"}</button>
        <button className="quiet" onClick={printNote}>Print note</button>
        <span>Checked in {checked.ms < 1000 ? `${Math.round(checked.ms)} ms` : `${(checked.ms / 1000).toFixed(1)} s`}, on this device.</span>
      </div>
      <PrintNote r={r} />
    </div>
  );
}

export function Bench() {
  const [pick, setPick] = useState(0);
  const [source, setSource] = useState(EXAMPLES[0].source);
  const [target, setTarget] = useState(EXAMPLES[0].target);
  const { result, busy, problem } = useCheck(source, target);
  const status = useStatus();
  const marks = useMemo(() => (result && result.report.target.text === target.trim() ? marksOf(result.report.findings) : []), [result, target]);
  const choose = (i: number) => { setPick(i); setSource(EXAMPLES[i].source); setTarget(EXAMPLES[i].target); };
  const edit = (set: (v: string) => void) => (v: string) => { setPick(-1); set(v); };
  const clear = () => { setPick(-1); setSource(""); setTarget(""); document.getElementById("source")?.focus(); };

  return (
    <section className="bench" id="check">
      <header>
        <h2>Check a label</h2>
        <p>Paste a direction and its translation. Spanish, Chinese, Korean, Russian, Vietnamese and Persian work today.</p>
      </header>
      <div className="examples" role="group" aria-label="Example labels">
        {EXAMPLES.map((e, i) => <button key={e.name} aria-pressed={i === pick} onClick={() => choose(i)}>{e.name}</button>)}
        <button className="clear" onClick={clear} disabled={!source && !target}>Clear both</button>
      </div>
      <p className="origin">{pick >= 0 ? EXAMPLES[pick].origin : "Your own label."}</p>
      <div className="labels">
        <Label id="source" title="Prescribed" hint="English" value={source} onChange={edit(setSource)} />
        <Label id="target" title="Translation" hint="what the patient gets" value={target} onChange={edit(setTarget)} marks={marks} />
      </div>
      <Device />
      {problem && status.state === "ready" && <p className="status failed" role="alert">This label could not be checked: {problem}. Edit it to try again.</p>}
      {result ? <Result checked={result} busy={busy} /> : !source.trim() || !target.trim()
        ? <p className="status">Add both the original direction and its translation to check them.</p> : null}
    </section>
  );
}
