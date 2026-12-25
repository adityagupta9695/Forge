"""Score the alternatives a clinic could use today on the same pairs. Thresholds are tuned on dev only.

  similarity  LaBSE sentence similarity, the usual automatic check for translation quality
  numbers     do the same digits appear on both sides?
  llm         a hosted general-purpose model asked directly (Gemini free tier, unseen set sample)
"""
from __future__ import annotations

import argparse
import json
import re
import time
from concurrent.futures import ThreadPoolExecutor

import numpy as np

from corpus import DATA, norm

PAIRS = json.loads((DATA / "pairs.json").read_text(encoding="utf-8")) if (DATA / "pairs.json").exists() else {}


def save(entry: dict) -> None:
    p = DATA / "baselines.json"
    old = json.loads(p.read_text(encoding="utf-8")) if p.exists() else []
    p.write_text(json.dumps([e for e in old if e["id"] != entry["id"]] + [entry], ensure_ascii=False), encoding="utf-8")


def similarity() -> None:
    import torch
    from transformers import AutoModel, AutoTokenizer

    name = "sentence-transformers/LaBSE"
    tok = AutoTokenizer.from_pretrained(name)
    model = AutoModel.from_pretrained(name, torch_dtype=torch.float16).cuda().eval()
    texts = sorted({norm(t) for ps in PAIRS.values() for p in ps for t in (p["source"], p["target"])}, key=len)
    emb = {}
    with torch.no_grad():
        for k in range(0, len(texts), 128):
            enc = tok(texts[k : k + 128], return_tensors="pt", padding=True, truncation=True, max_length=128).to("cuda")
            v = torch.nn.functional.normalize(model(**enc).pooler_output.float(), dim=-1).cpu().numpy()
            emb.update(zip(texts[k : k + 128], v))
    sim = lambda p: float(emb[norm(p["source"])] @ emb[norm(p["target"])])  # noqa: E731
    dev = [(sim(p), p["same"]) for p in PAIRS["dev"]]
    grid = np.arange(0.3, 1.0, 0.005)
    good, bad = np.array([s for s, y in dev if y]), np.array([s for s, y in dev if not y])
    best = max(grid, key=lambda t: (good >= t).mean() + (bad < t).mean())
    votes = {p["id"]: "match" if sim(p) >= best else "mismatch" for s in ("official", "unseen", "wild", "fresh", "round3", "scope") for p in PAIRS[s]}
    changed = [sim(p) for p in PAIRS["unseen"] if not p["same"]]
    print("LaBSE threshold", round(float(best), 3), "| median similarity: correct", round(float(np.median([sim(p) for p in PAIRS["unseen"] if p["same"]])), 3),
          "dangerous", round(float(np.median(changed)), 3))
    save({"id": "similarity", "name": "Meaning similarity (LaBSE)", "note": "Standard automatic translation check", "votes": votes,
          "medianDangerous": round(float(np.median(changed)), 3)})


def numbers() -> None:
    def ds(t):
        return sorted(re.findall(r"\d+", norm(t)))
    votes = {p["id"]: "match" if ds(p["source"]) == ds(p["target"]) else "mismatch" for s in ("official", "unseen", "wild", "fresh", "round3", "scope") for p in PAIRS[s]}
    save({"id": "numbers", "name": "Same digits on both sides", "note": "Simple number check", "votes": votes})


def llm(model: str, label: str, limit: int, size: int) -> None:
    from gemini_sets import CACHE, ask

    rng = np.random.default_rng(4)
    ps = [PAIRS["unseen"][i] for i in rng.permutation(len(PAIRS["unseen"]))[:limit]]
    votes = {}

    def run(b):
        d = ask((model,), f"[{model}] You are checking translated medicine labels before they reach a patient. For each item, compare the "
                "original English direction with its translation. Answer 'match' if a patient following the translation would do "
                "exactly the same thing, 'mismatch' if any dose, number, time, frequency, duration, side, route, food instruction "
                "or warning differs or is missing, or 'unsure'. Return a JSON array of those words, one per item, in order.\n\n" +
                "\n".join(f"{i + 1}. ORIGINAL: {p['source']} TRANSLATION: {p['target']}" for i, p in enumerate(b)), tries=6)
        return [(p["id"], v if v in ("match", "mismatch") else "unsure") for p, v in zip(b, d)] if d and len(d) == len(b) else []

    chunks = [ps[i : i + size] for i in range(0, len(ps), size)]
    with ThreadPoolExecutor(3) as ex:
        for r in ex.map(run, chunks):
            votes.update(r)
    print(label, "scored", len(votes), "of", len(ps))
    if votes:
        save({"id": model, "name": label, "note": "Hosted model, needs internet and a key", "votes": votes})


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("what", choices=["local", "llm"])
    ap.add_argument("--model", default="gemini-3.5-flash")
    ap.add_argument("--label", default="Gemini 3.5 Flash")
    ap.add_argument("--limit", type=int, default=270)
    ap.add_argument("--size", type=int, default=15)
    a = ap.parse_args()
    t = time.time()
    if a.what == "local":
        numbers()
        similarity()
    else:
        llm(a.model, a.label, a.limit, a.size)
    print(f"{time.time() - t:.0f}s")
