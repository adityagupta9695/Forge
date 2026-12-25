import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Slots } from "../engine/types.ts";
import { Strip } from "./Strip.tsx";

const base: Slots = Object.fromEntries(["interval_h", "cadence", "morning", "noon", "evening", "bedtime", "as_needed"].map((k) => [k, "none"]));
/** The engine's own readings of these two labels; tests/engine.test.ts fails if the model stops agreeing. */
export const HERO = {
  en: { before: "Take 1 tablet", after: "a day", slots: { ...base, amount: "1", unit: "pill", per_day: "1" } },
  es: { before: "Tome 1 tableta", after: "al día", slots: { ...base, amount: "1", unit: "pill", per_day: "11" } },
};
const STUDY = "https://psnet.ahrq.gov/issue/accuracy-computer-generated-spanish-language-medicine-labels";

export function Hero() {
  const [lang, setLang] = useState<"en" | "es">("en");
  const [touched, setTouched] = useState(false);
  const once = useRef<HTMLElement>(null);
  const was = useRef<number | null>(null);
  useEffect(() => {
    if (touched) return;
    const t = setTimeout(() => setLang("es"), 2200);
    return () => clearTimeout(t);
  }, [touched]);
  // The words around "once" change length. Slide it to its new place, so the eye stays on the word that did not change.
  useLayoutEffect(() => {
    const x = once.current!.offsetLeft;
    if (was.current !== null && was.current !== x && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
      once.current!.animate([{ transform: `translateX(${was.current - x}px)` }, { transform: "none" }], { duration: 520, easing: "cubic-bezier(.2, .8, .2, 1)" });
    }
    was.current = x;
  }, [lang]);
  const v = HERO[lang];
  const pick = (l: "en" | "es") => { setTouched(true); setLang(l); };

  return (
    <section className="hero" id="top">
      <div className={`specimen ${lang}`}>
        <div className="specimen-top">
          <p className="specimen-line" lang={lang} aria-live="polite">
            <span key={`${lang}b`} className="swap">{v.before}</span>{" "}
            <mark ref={once}>once</mark>{" "}
            <span key={`${lang}a`} className="swap">{v.after}</span>
          </p>
          <div className="reader-switch" role="group" aria-label="Who is reading the label">
            <button aria-pressed={lang === "en"} onClick={() => pick("en")}>English reader</button>
            <button aria-pressed={lang === "es"} onClick={() => pick("es")}>Spanish reader</button>
          </div>
        </div>
        <Strip slots={v.slots} side={lang === "en" ? "prescribed" : "patient"} title={lang === "en" ? "Read in English" : "Read in Spanish, where “once” is eleven"} />
      </div>
      <div className="hero-copy">
        <h1>The same word. Eleven times the dose.</h1>
        <p>In a study of 76 computer-translated Spanish labels, <a href={STUDY}>half had errors</a>. Readback reads a label the way the patient will, shows what they would take, and marks the word that changed it.</p>
      </div>
    </section>
  );
}
