import { Batch } from "./Batch.tsx";
import { Bench } from "./Bench.tsx";
import { Evidence } from "./Evidence.tsx";
import { Hero } from "./Hero.tsx";
import { How } from "./How.tsx";

export const REPO = "https://github.com/adityagupta9695/Forge";

export function App() {
  return (
    <>
      <a className="skip" href="#check">Skip to the label checker</a>
      <header className="top">
        <div>
          <a className="brand" href="#top"><img src="/favicon.svg" alt="" />Readback</a>
          <nav aria-label="Main">
            <a className="keep" href="#check">Check a label</a>
            <a href="#sheet">Sheets</a>
            <a href="#evidence">Evidence</a>
            <a href="#how">How it works</a>
            <a className="keep" href={REPO}>Code</a>
          </nav>
        </div>
      </header>
      <main>
        <Hero />
        <Bench />
        <Batch />
        <Evidence />
        <How />
      </main>
      <footer>
        <p>Readback is a research prototype. A qualified translator should confirm any label before a patient uses it.</p>
        <p>Built by Aditya Gupta. <a href={REPO}>Code, data and full benchmark</a></p>
      </footer>
    </>
  );
}
