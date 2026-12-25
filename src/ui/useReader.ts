import { useCallback, useEffect, useRef, useState } from "react";
import type { Report } from "../engine/types.ts";

export type Status = { state: "loading"; done: number; total: number } | { state: "ready" } | { state: "failed"; message: string };
export interface Checked { report: Report; ms: number }

let worker: Worker | null = null;
let next = 1;
const waiting = new Map<number, { ok: (c: Checked) => void; no: (e: Error) => void }>();
let status: Status = { state: "loading", done: 0, total: 0 };
const watchers = new Set<(s: Status) => void>();
const publish = (s: Status) => { status = s; watchers.forEach((w) => w(s)); };

function start(): Worker {
  if (worker) return worker;
  worker = new Worker(new URL("../engine/worker.ts", import.meta.url), { type: "module" });
  worker.onmessage = ({ data }) => {
    if (data.type === "progress") publish({ state: "loading", done: data.done, total: data.total });
    else if (data.type === "ready") publish({ state: "ready" });
    else if (data.type === "failed") {
      publish({ state: "failed", message: data.message });
      waiting.forEach((w) => w.no(new Error(data.message)));
      waiting.clear();
    } else {
      const w = waiting.get(data.id);
      waiting.delete(data.id);
      if (data.type === "report") w?.ok({ report: data.report, ms: data.ms });
      else w?.no(new Error(data.message));
    }
  };
  worker.onerror = () => publish({ state: "failed", message: "This browser could not start the reader." });
  return worker;
}

export function checkPair(source: string, target: string, explain = true): Promise<Checked> {
  const id = next++;
  return new Promise((ok, no) => {
    waiting.set(id, { ok, no });
    start().postMessage({ id, source, target, explain });
  });
}

export function useStatus(): Status {
  const [s, set] = useState(status);
  useEffect(() => { start(); set(status); watchers.add(set); return () => void watchers.delete(set); }, []);
  return s;
}

/** True once the page and the model are both saved on this device, so a reload works without a connection. */
export function useOffline(ready: boolean): boolean {
  const [on, set] = useState(false);
  useEffect(() => {
    if (!ready || !import.meta.env.PROD || !navigator.serviceWorker) return;
    void navigator.serviceWorker.ready.then(async () => set((await (await caches.open("readback-model")).keys()).length > 0)).catch(() => undefined);
  }, [ready]);
  return on;
}

/** Re-checks shortly after the last keystroke and ignores results that arrive out of order. */
export function useCheck(source: string, target: string) {
  const [result, setResult] = useState<Checked | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const turn = useRef(0);
  const run = useCallback(async () => {
    const mine = ++turn.current;
    if (!source.trim() || !target.trim()) { setResult(null); setBusy(false); return; }
    setBusy(true);
    setProblem("");
    try {
      const r = await checkPair(source, target);
      if (mine === turn.current) setResult(r);
    } catch (e) { if (mine === turn.current) { setResult(null); setProblem((e as Error).message); } }
    if (mine === turn.current) setBusy(false);
  }, [source, target]);
  useEffect(() => { const t = setTimeout(run, 220); return () => clearTimeout(t); }, [run]);
  return { result, busy, problem };
}
