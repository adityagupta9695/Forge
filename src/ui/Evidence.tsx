import raw from "../data/results.json";

interface Score { changed: number; caught: number; missed: number; correct: number; falseAlarm: number; toHuman: number }
interface Row extends Score { id: string; name: string; note: string }
interface Results {
  model: { parameters: number; bytes: number; msMedian: number };
  official: Row[]; unseen: Row[]; wild: Row[]; fresh: Row[]; round3: Row[];
  translated: { directions: number; total: number; changed: number; unclear: number };
  samples: { lang: string; source: string; target: string; reads: string }[];
  byLanguage: { id: string; name: string; official: Score; unseen: Score }[];
  outside: { total: number; declined: number; passed: number };
  failures: { lang: string; source: string; target: string; kind: string; fact: string | null; said: string }[];
}
export const results = raw as unknown as Results;
const pct = (k: number, n: number) => {
  const v = n ? (100 * k) / n : 0;
  return `${v > 0 && v < 10 ? v.toFixed(1) : v.toFixed(0)}%`;
};

function Bars({ title, sub, rows, value }: { title: string; sub: string; rows: Row[]; value: (r: Row) => [number, number] }) {
  const max = Math.max(...rows.map((r) => value(r)[0] / (value(r)[1] || 1)), 0.05);
  return (
    <figure className="bars">
      <figcaption><b>{title}</b><span>{sub}</span></figcaption>
      {rows.map((r) => {
        const [k, n] = value(r);
        return (
          <div className={`bar ${r.id}`} key={r.id} title={`${r.name}: ${k} of ${n}`}>
            <span className="bar-name">{r.name}</span>
            <span className="bar-track"><i style={{ width: `calc((100% - 9rem) * ${k / (n || 1) / max})` }} /><b>{pct(k, n)}</b><small>{k} of {n}</small></span>
          </div>
        );
      })}
    </figure>
  );
}

function ScoreTable({ rows, caption }: { rows: Row[]; caption: string }) {
  return (
    <div className="scroll" tabIndex={0} role="region" aria-label={caption}>
      <table className="sheet">
        <caption>{caption}</caption>
        <thead><tr><th scope="col">Method</th><th scope="col">Dangerous labels caught</th><th scope="col">Let through</th><th scope="col">Good labels rejected</th><th scope="col">Sent to a person</th></tr></thead>
        <tbody>{rows.map((r) => (
          <tr key={r.id}><th scope="row">{r.name}<small>{r.note}</small></th><td>{pct(r.caught, r.changed)}</td><td>{r.missed} of {r.changed}</td><td>{r.falseAlarm} of {r.correct}</td><td>{pct(r.toHuman, r.changed + r.correct)}</td></tr>
        ))}</tbody>
      </table>
    </div>
  );
}

export function Evidence() {
  // One of each kind per language, so the list shows the range of failures and not five versions of one.
  const varied = (kind: string, n: number) =>
    results.failures.filter((f, i, all) => f.kind === kind && all.findIndex((g) => g.kind === kind && g.lang === f.lang) === i).slice(0, n);
  const missed = varied("missed", 3), alarms = varied("false alarm", 3);
  const { translated: w } = results;
  const clear = w.total - w.unclear;
  return (
    <section className="evidence" id="evidence">
      <header>
        <h2>Does it work?</h2>
        <p>Hard test first: directions and wording the model never saw, written by a different AI system than its training data. Every wrong label differs from the right one by a single fact.</p>
      </header>
      <div className="pair">
        <Bars title="Dangerous labels let through" sub="Lower is safer" rows={results.unseen} value={(r) => [r.missed, r.changed]} />
        <Bars title="Good labels wrongly rejected" sub="Lower is less wasted work" rows={results.unseen} value={(r) => [r.falseAlarm, r.correct]} />
      </div>
      <h3>On official human translations</h3>
      <p className="lead">California’s pharmacy board publishes 15 standard directions translated by people. Each was checked against every other in the same language. None of these schedules appear in training.</p>
      <ScoreTable rows={results.official} caption="Official translations, California State Board of Pharmacy" />
      <h3>On a real translator, with no planted errors</h3>
      <p className="lead">{w.directions} everyday directions went through M2M100, a free translation model, in six languages. Of the {clear} results with a clear meaning, {w.changed} changed what the patient would do. That is 1 in {Math.round(clear / w.changed)}.</p>
      <ul className="failures means">
        {results.samples.map((s) => (
          <li key={s.target}><b>{s.lang}: “{s.reads}”</b><span>{s.source}</span><span dir="auto">{s.target}</span></li>
        ))}
      </ul>
      <p className="lead">The scores below use the {results.round3[0].changed + results.round3[0].correct} clear results that were judged before Readback saw any of them. Real mistakes are messier than planted ones, and this is where it has the most room to improve.</p>
      <ScoreTable rows={results.round3} caption="Unedited M2M100 output, judged line by line by the project, not by certified translators" />
      <h3>By language</h3>
      <div className="scroll" tabIndex={0} role="region" aria-label="Results by language">
        <table className="sheet">
          <thead><tr><th scope="col">Language</th><th scope="col">Dangerous labels caught</th><th scope="col">Let through</th><th scope="col">Good labels rejected</th><th scope="col">Sent to a person</th></tr></thead>
          <tbody>{results.byLanguage.map(({ id, name, unseen: u }) => (
            <tr key={id}><th scope="row">{name}</th><td>{pct(u.caught, u.changed)}</td><td>{u.missed} of {u.changed}</td><td>{u.falseAlarm} of {u.correct}</td><td>{pct(u.toHuman, u.changed + u.correct)}</td></tr>
          ))}</tbody>
        </table>
      </div>
      {missed.length + alarms.length > 0 && (
        <>
          <h3>Where it still fails</h3>
          <ul className="failures">
            {[...missed, ...alarms].map((f, i) => (
              <li key={i}><b>{f.kind === "missed" ? "Missed" : "False alarm"}, {f.lang}</b><span>{f.source}</span><span dir="auto">{f.target}</span></li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
