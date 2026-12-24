import { useEffect, useState } from "react";
import type { Slots } from "../engine/types.ts";
import { Strip } from "./Strip.tsx";

const base: Slots = Object.fromEntries(["interval_h", "cadence", "morning", "noon", "evening", "bedtime", "as_needed"].map((k) => [k, "none"]));
/** The engine's own readings of these two labels; tests/engine.test.ts fails if the model stops agreeing. */
export const HERO = {
  en: { before: "Take 1 tablet", after: "a day", slots: { ...base, amount: "1", unit: "pill", per_day: "1" } },
  es: { before: "Tome 1 tableta", after: "al día", slots: { ...base, amount: "1", unit: "pill", per_day: "11" } },
};

export function Hero() {
  const [lang, setLang] = useState<"en" | "es">("en");
  const [touched, setTouched] = useState(false);
  useEffect(() => {
    if (touched) return;
    const t = setTimeout(() => setLang("es"), 2200);
    return () => clearTimeout(t);
  }, [touched]);
  const v = HERO[lang];
  const pick = (l: "en" | "es") => { setTouched(true); setLang(l); };

  return (
    <section className="hero" id="top">
      <div className={`specimen ${lang}`}>
        <p className="specimen-line" lang={lang} aria-live="polite">
          <span key={`${lang}b`} className="swap">{v.before}</span>{" "}
          <mark>once</mark>{" "}
          <span key={`${lang}a`} className="swap">{v.after}</span>
        </p>
        <Strip slots={v.slots} side={lang === "en" ? "prescribed" : "patient"} title={lang === "en" ? "Read in English" : "Read in Spanish, where “once” is eleven"} />
        <div className="reader-switch" role="group" aria-label="Who is reading the label">
          <button aria-pressed={lang === "en"} onClick={() => pick("en")}>English reader</button>
          <button aria-pressed={lang === "es"} onClick={() => pick("es")}>Spanish reader</button>
        </div>
      </div>
      <div className="hero-copy">
        <h1>The same word. Eleven times the dose.</h1>
        <div>
          <p>Readback reads a translated medicine label the way a patient would, without seeing the original. Then it shows what they would actually take, and flags the word that changed it.</p>
          <a className="button" href="#check">Check a label</a>
        </div>
      </div>
    </section>
  );
}
