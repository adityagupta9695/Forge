import "@fontsource-variable/atkinson-hyperlegible-next";
import "@fontsource-variable/sofia-sans-extra-condensed";
import { createRoot } from "react-dom/client";
import { App } from "./ui/App.tsx";
import "./ui/styles.css";

if (import.meta.env.PROD) navigator.serviceWorker?.register("/sw.js").catch(() => undefined);
createRoot(document.getElementById("root")!).render(<App />);
