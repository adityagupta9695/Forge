"""Build the multilingual training corpus with Adaption Adaptive Data.

Each row asks for several natural phrasings of one direction in one language.
The spec behind the row is known, so every phrasing arrives already labelled.

    python ml/adaption_corpus.py plan    --rows 1300        # write prompts
    python ml/adaption_corpus.py topup   --floor 40         # fill in facts a language rarely saw
    python ml/adaption_corpus.py submit  --max-rows 12      # estimate only
    python ml/adaption_corpus.py submit  --max-rows 12 --go # spend credits
    python ml/adaption_corpus.py fetch   --id <dataset_id>
"""
from __future__ import annotations

import argparse
import json
import random
import sys
from collections import Counter
from pathlib import Path

from dotenv import load_dotenv

from spec import LANGS, TIMES, english, is_board_schedule, key, mutate, sample

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / "ml" / "raw"
CREDIT_LIMIT = 150  # never exceed without a human saying yes

PROMPT = """Write this pharmacy label direction in {lang}, the way it would be printed for a patient.

Direction: {text}

Give 6 different natural phrasings, one per line, numbered 1 to 6. Vary the word order, the verb and the \
form of numbers (digits in some, words in others). Every phrasing must keep every number, time of day, \
frequency, side, warning and permission exactly as stated, even if the instruction looks unusual. \
Do not add, remove or correct anything. Output only the 6 lines in {lang}."""

BLUEPRINT = """You write patient-facing medicine label text in many languages. The completion must be exactly six \
numbered lines in the requested language and nothing else: no introduction, no notes, no English, no safety \
advice. Never correct, soften or complete a direction, because these lines are used to test label checkers."""


def plan(rows: int, seed: int, file: str) -> None:
    rng = random.Random(seed)
    langs = [*LANGS, "en"]
    weights = [1.0] * len(LANGS) + [0.45]
    # Never repeat a (language, spec) row that an earlier plan already paid for.
    seen = {f"{r['lang']}|{r['spec']}" for f in RAW.glob("plan*.jsonl") if f.name != file
            for r in map(json.loads, f.read_text(encoding="utf-8").splitlines())}
    out = []
    while len(out) < rows:
        base = sample(rng)
        # Counterfactual twins: the same direction with one fact changed, in the same language.
        lang = rng.choices(langs, weights)[0]
        for sp in (base, mutate(base, rng)[0]):
            k = f"{lang}|{key(sp)}"
            if is_board_schedule(sp) or k in seen or len(out) >= rows:
                continue
            seen.add(k)
            text = english(sp, rng)
            name = "plain English" if lang == "en" else LANGS[lang]
            out.append({"row_id": f"s{seed}-{len(out):05d}", "lang": lang, "spec": key(sp), "english": text,
                        "prompt": PROMPT.format(lang=name, text=text)})
    RAW.mkdir(parents=True, exist_ok=True)
    rng.shuffle(out)
    (RAW / file).write_text("\n".join(json.dumps(r, ensure_ascii=False) for r in out), encoding="utf-8")
    print(len(out), "rows planned")


def facts(k: str) -> list[str]:
    """The facts a row teaches. Side counts together with its route, because "left ear" does not teach "left eye"."""
    s = dict(p.split("=") for p in k.split("|"))
    out = [f"{a}={'on' if a in TIMES else v}" for a, v in s.items() if a != "side"]
    if "side" in s:
        out.append(f"side={s['side']},{s['route']}")
    on = [t for t in TIMES if t in s]
    return out + ([f"times={'+'.join(on)}"] if len(on) > 1 else [])


def topup(floor: int, seed: int, file: str) -> None:
    """Add rows until every language has at least `floor` examples of every fact the sampler can produce."""
    rng = random.Random(seed)
    rows = [json.loads(x) for f in sorted(RAW.glob("plan*.jsonl")) for x in f.read_text(encoding="utf-8").splitlines()]
    have = Counter((r["lang"], f) for r in rows for f in facts(r["spec"]))
    seen = {f"{r['lang']}|{r['spec']}" for r in rows}
    want = sorted({f for _, f in have})
    pool = [s for s in (sample(rng) for _ in range(60000)) if not is_board_schedule(s)]
    by = {f: [s for s in pool if f in facts(key(s))] for f in want}
    out = []
    for lang in LANGS:
        thin = [(f, have[lang, f]) for f in want if have[lang, f] < floor]
        print(lang, len(thin), "thin facts, lowest:", sorted(thin, key=lambda x: x[1])[:6])
        for f in want:
            tries = 0
            while have[lang, f] < floor and by[f] and tries < 400:
                tries += 1
                base = rng.choice(by[f])
                for sp in (base, mutate(base, rng)[0]):
                    k = f"{lang}|{key(sp)}"
                    if is_board_schedule(sp) or k in seen:
                        continue
                    seen.add(k)
                    have.update((lang, x) for x in facts(key(sp)))
                    text = english(sp, rng)
                    out.append({"row_id": f"t{seed}-{len(out):05d}", "lang": lang, "spec": key(sp), "english": text,
                                "prompt": PROMPT.format(lang=LANGS[lang], text=text)})
    rng.shuffle(out)
    path = RAW / file
    old = path.read_text(encoding="utf-8").splitlines() if path.exists() else []
    path.write_text("\n".join(old + [json.dumps(r, ensure_ascii=False) for r in out]), encoding="utf-8")
    print(len(out), "rows added to", file, "| total", len(old) + len(out))


def submit(max_rows: int, go: bool, skip: int, file: str) -> None:
    from adaption import Adaption

    client = Adaption()
    rows = [json.loads(x) for x in (RAW / file).read_text(encoding="utf-8").splitlines()][skip : skip + max_rows]
    path = RAW / f"upload_{file[:-6]}_{len(rows)}.jsonl"
    path.write_text("\n".join(json.dumps(r, ensure_ascii=False) for r in rows), encoding="utf-8")
    ds = client.datasets.upload_file(str(path), name=f"readback-directions-{file[:-6]}-{len(rows)}")
    import time
    for _ in range(40):
        st = client.datasets.get_status(ds.dataset_id)
        if st.row_count is not None:
            break
        time.sleep(2)
    args = dict(column_mapping={"prompt": "prompt"},
                recipe_specification={"recipes": {"prompt_rephrase": False, "reasoning_traces": False}},
                brand_controls={"length": "minimal", "blueprint": BLUEPRINT})
    est = client.datasets.adapt(ds.dataset_id, estimate=True, **args)
    credits = est.estimated_credits_consumed
    print("dataset", ds.dataset_id, "| rows", st.row_count, "| estimated credits", credits, "| minutes", est.estimated_minutes)
    if not go:
        print("estimate only; add --go to run")
        return
    if credits > CREDIT_LIMIT:
        sys.exit(f"refusing: {credits} credits is over the {CREDIT_LIMIT} limit")
    run = client.datasets.adapt(ds.dataset_id, **args)
    print("started run", run.run_id)


def fetch(dataset_id: str) -> None:
    from adaption import Adaption

    client = Adaption()
    st = client.datasets.get_status(dataset_id)
    print("status", st.status, st.row_count)
    if st.status not in ("succeeded", "failed"):
        return
    out = RAW / f"adapted_{dataset_id}.jsonl"
    client.datasets.download(dataset_id, file_format="jsonl").write_to_file(str(out))
    print("saved", out.name, sum(1 for _ in out.open(encoding="utf-8")))


if __name__ == "__main__":
    load_dotenv(ROOT / ".env")
    ap = argparse.ArgumentParser()
    ap.add_argument("cmd", choices=["plan", "topup", "submit", "fetch"])
    ap.add_argument("--rows", type=int, default=1300)
    ap.add_argument("--seed", type=int, default=7)
    ap.add_argument("--max-rows", type=int, default=12)
    ap.add_argument("--skip", type=int, default=0)
    ap.add_argument("--go", action="store_true")
    ap.add_argument("--file", default="plan.jsonl")
    ap.add_argument("--id")
    ap.add_argument("--floor", type=int, default=40)
    a = ap.parse_args()
    if a.cmd == "plan":
        plan(a.rows, a.seed, a.file)
    elif a.cmd == "topup":
        topup(a.floor, a.seed, a.file)
    elif a.cmd == "submit":
        submit(a.max_rows, a.go, a.skip, a.file)
    else:
        fetch(a.id)
