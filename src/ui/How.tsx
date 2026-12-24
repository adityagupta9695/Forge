import { results } from "./Evidence.tsx";

const million = (n: number) => `${Math.round(n / 1e6)} million`;

export function How() {
  const { model, outside } = results;
  return (
    <section className="how" id="how">
      <header>
        <h2>Two readers who never compare notes</h2>
        <p>Pharmacies already do this for risky medicines: two people work out the dose separately, then compare. Readback does the same with a label.</p>
      </header>
      <ol className="steps">
        <li><h3>Read each side alone</h3><p>A small language model reads the original. It then reads the translation, with no access to the original. Seeing both would let it assume they agree.</p></li>
        <li><h3>Write down the facts</h3><p>Each reading becomes the same 19-line form: how much, how often, which times, how long, which eye, what to avoid.</p></li>
        <li><h3>Compare with plain code</h3><p>Ordinary rules compare the two forms. The model cannot talk its way past a difference, and every flag names the fact that changed.</p></li>
        <li><h3>Say when it isn’t sure</h3><p>If either reading is shaky, the label goes to a person. It declined {outside.declined} of {outside.total} health texts that were not dosing directions.</p></li>
      </ol>
      <div className="columns">
        <div>
          <h3>The model</h3>
          <p>{million(model.parameters)} parameters, {(model.bytes / 1e6).toFixed(0)} MB, about {model.msMedian} ms per label on a laptop. It was trained on tens of thousands of label phrasings in six languages, made in matched pairs that differ by one fact, so it had to learn the fact and not the style. It runs in the browser, so patient text stays on the device.</p>
        </div>
        <div>
          <h3>What it can’t do</h3>
          <p>It is a second check, not a translator and not medical advice. It reads fixed dosing directions, not tapers, sliding scales or full discharge notes. Amounts its form has no line for, such as 20 mL, go to a person. It does not know whether a dose is right for a patient or a drug, only whether the two labels agree. It handles six languages today and declines the rest. No clinic has tested it yet.</p>
        </div>
      </div>
    </section>
  );
}
