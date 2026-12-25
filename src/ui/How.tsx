import type { Slots } from "../engine/types.ts";
import { results } from "./Evidence.tsx";
import { LINES, show } from "./Form.tsx";
import { HERO } from "./Hero.tsx";

const million = (n: number) => `${Math.round(n / 1e6)} million`;
const FILLED = ["amount", "unit", "per_day"];

function BlindReader({ lang, sees, text }: { lang: "en" | "es"; sees: string; text: string }) {
  const slots: Slots = HERO[lang].slots;
  return (
    <div className={`blind ${lang}`}>
      <h3>{sees}</h3>
      <p className="blind-label" lang={lang}>{text}</p>
      <table>
        <tbody>{LINES.filter(([slot]) => FILLED.includes(slot)).map(([slot, label]) => (
          <tr key={slot} className={slot === "per_day" ? "differs" : ""}><th scope="row">{label}</th><td>{show(slot, slots[slot])}</td></tr>
        ))}</tbody>
      </table>
      <small>and {LINES.length - FILLED.length} more lines</small>
    </div>
  );
}

export function How() {
  const { model, outside } = results;
  const text = (l: "en" | "es") => `${HERO[l].before} once ${HERO[l].after}.`;
  return (
    <section className="how" id="how">
      <header>
        <h2>Two readers who never compare notes</h2>
        <p>Pharmacies already do this for risky medicines: two people work out the dose separately, then compare. Readback does the same with a label.</p>
      </header>
      <div className="blinds">
        <BlindReader lang="en" sees="The first sees only the original" text={text("en")} />
        <div className="wall"><span>Neither sees the other, so neither can assume they agree</span></div>
        <BlindReader lang="es" sees="The second sees only the translation" text={text("es")} />
      </div>
      <dl className="outcomes">
        <div className="mismatch"><dt>Plain code compares the two forms, line by line</dt><dd><span>Times a day: 1 became 11</span><b className="sticker small">Do not use</b></dd></div>
        <div className="unsure"><dt>A reading is shaky, or the text isn’t a dosing direction</dt><dd><span>{outside.declined} of {outside.total} other health texts were declined</span><b className="sticker small">Ask a translator</b></dd></div>
      </dl>
      <div className="columns">
        <div>
          <h3>The model</h3>
          <p>{million(model.parameters)} parameters in {(model.bytes / 1e6).toFixed(0)} MB, and under {Math.ceil(model.msMedian / 50) * 50} ms to read a label on a laptop. It learned from tens of thousands of label phrasings, made in pairs that differ by one fact, so it had to learn the fact and not the style.</p>
        </div>
        <div>
          <h3>What it can’t do</h3>
          <p>It is a second check, not a translator and not medical advice. It reads fixed dosing directions, not tapers, sliding scales or discharge notes. It only knows whether two labels agree, not whether a dose is right for a patient. No clinic has tested it yet.</p>
        </div>
      </div>
    </section>
  );
}
