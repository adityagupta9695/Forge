import raw from "../data/results.json";
import { REPO } from "./links.ts";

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

function Headline({ big, rest, children }: { big: string; rest: string; children: React.ReactNode }) {
  return <li><strong>{big}</strong><b>{rest}</b><p>{children}</p></li>;
}

export function Evidence() {
  // One of each kind per language, so the list shows the range of failures and not five versions of one.
  const varied = (kind: string, n: number) =>
    results.failures.filter((f, i, all) => f.kind === kind && all.findIndex((g) => g.kind === kind && g.lang === f.lang) === i).slice(0, n);
  const wrong = [...varied("missed", 3), ...varied("false alarm", 2)];
  const { translated: w, outside } = results;
  const [official, unseen, real] = [results.official[0], results.unseen[0], results.round3[0]];
  const gemini = results.unseen.find((r) => r.id.startsWith("gemini"));
  const clear = w.total - w.unclear;
  return (
    <section className="evidence" id="evidence">
      <header>
        <h2>Does it work?</h2>
        <p>The number that matters most is how many dangerous labels it calls fine. On tidy labels that is close to none. On a real translator’s mistakes, some still get through.</p>
      </header>
      <ul className="headlines">
        <Headline big={`${official.missed} of ${official.changed.toLocaleString("en")}`} rest="wrong labels let through, on official human translations">Every California pharmacy board direction, checked against every other. It wrongly rejected {official.falseAlarm} of {official.correct} good ones.</Headline>
        <Headline big={`${outside.declined} of ${outside.total}`} rest="other health texts declined">Surgery prep, vaccines, emergency advice, sliding-scale insulin. It sends them to a person instead of guessing.</Headline>
        <Headline big={`${real.missed} of ${real.changed}`} rest="real translator mistakes let through">Nothing planted, and judged before Readback saw them. It wrongly rejected {real.falseAlarm} of {real.correct} good ones.</Headline>
      </ul>

      <h3>What a free translator does to a label</h3>
      <p className="lead">{w.directions} everyday directions went through M2M100, an open translation model, in six languages. Of the {clear} results with a clear meaning, {w.changed} changed what the patient would do. That is about 1 in {Math.round(clear / w.changed)}.</p>
      <ul className="failures means">
        {results.samples.map((s) => (
          <li key={s.target}><b>{s.lang}: “{s.reads}”</b><span>{s.source}</span><span dir="auto">{s.target}</span></li>
        ))}
      </ul>
      <p className="lead">The last {real.changed + real.correct} clear results are the fairest test here. This is how Readback did on them, beside the checks a clinic could run today.</p>
      <div className="pair">
        <Bars title="Dangerous labels let through" sub="Lower is safer" rows={results.round3} value={(r) => [r.missed, r.changed]} />
        <Bars title="Good labels wrongly rejected" sub="Lower is less wasted work" rows={results.round3} value={(r) => [r.falseAlarm, r.correct]} />
      </div>
      <p className="lead">Readback also sent {pct(real.toHuman, real.changed + real.correct)} of them to a person. The other two checks never say they are unsure.</p>

      {wrong.length > 0 && (
        <>
          <h3>Where it still fails</h3>
          <ul className="failures">
            {wrong.map((f, i) => (
              <li key={i}><b>{f.kind === "missed" ? "Missed" : "False alarm"}, {f.lang}</b><span>{f.source}</span><span dir="auto">{f.target}</span></li>
            ))}
          </ul>
        </>
      )}

      <h3>Every table</h3>
      <details className="fold">
        <summary>New directions and wording <span>{unseen.missed} of {unseen.changed} let through</span></summary>
        <p className="lead">Written by a different AI system than the training text. Every wrong label differs from the right one by a single fact. Readback first let 2 through, both on one Korean word for tablespoon, and a rule now reads that word.{gemini && ` ${gemini.name}, a large cloud model, let ${gemini.missed} of ${gemini.changed} through on the sample it was given.`}</p>
        <ScoreTable rows={results.unseen} caption="Unseen directions, six languages" />
      </details>
      <details className="fold">
        <summary>Official human translations <span>{official.missed} of {official.changed.toLocaleString("en")} let through</span></summary>
        <p className="lead">California’s pharmacy board publishes 15 standard directions translated by people. None of these schedules appear in training.</p>
        <ScoreTable rows={results.official} caption="Official translations, California State Board of Pharmacy" />
      </details>
      <details className="fold">
        <summary>Real machine translations <span>{real.missed} of {real.changed} let through</span></summary>
        <p className="lead">Two earlier rounds shaped the rules, so only the third is scored here. All three are in the <a href={`${REPO}/blob/main/docs/BENCHMARK.md`}>full benchmark</a>.</p>
        <ScoreTable rows={results.round3} caption="Unedited M2M100 output, judged line by line by the project with AI help, not by certified translators" />
      </details>
      <details className="fold">
        <summary>By language <span>unseen directions</span></summary>
        <div className="scroll" tabIndex={0} role="region" aria-label="Results by language">
          <table className="sheet">
            <thead><tr><th scope="col">Language</th><th scope="col">Dangerous labels caught</th><th scope="col">Let through</th><th scope="col">Good labels rejected</th><th scope="col">Sent to a person</th></tr></thead>
            <tbody>{results.byLanguage.map(({ id, name, unseen: u }) => (
              <tr key={id}><th scope="row">{name}</th><td>{pct(u.caught, u.changed)}</td><td>{u.missed} of {u.changed}</td><td>{u.falseAlarm} of {u.correct}</td><td>{pct(u.toHuman, u.changed + u.correct)}</td></tr>
            ))}</tbody>
          </table>
        </div>
      </details>
    </section>
  );
}
