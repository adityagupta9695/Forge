"""Sets written by a different system than the training corpus, using the Gemini free tier.

  scope   out-of-scope health text (train and test splits, disjoint topics)
  test    unseen directions with one-fact twins, translated by Gemini
  verify  a second Gemini model back-translates each test item; disagreements are dropped

Every response is cached in ml/raw/gemini so reruns cost nothing.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import random
import re
import time
from concurrent.futures import ThreadPoolExecutor

from dotenv import load_dotenv
from google import genai
from google.genai import types

from corpus import DATA, RAW, ROOT, gate, norm
from spec import LANGS, SLOTS, TIMES, english, full, is_board_schedule, key, mutate, sample

load_dotenv(ROOT / ".env")
CACHE = RAW / "gemini"
CACHE.mkdir(parents=True, exist_ok=True)
# The model that checks a translation is never the one that wrote it.
WRITER = ("gemini-3.5-flash-lite",)
CHECKER = ("gemini-3.1-flash-lite", "gemma-4-26b-a4b-it")
client = genai.Client(api_key=os.environ["GEMINI_API_KEY"],
                      http_options=types.HttpOptions(timeout=45000, retry_options=types.HttpRetryOptions(attempts=1)))
ALL = {**LANGS, "en": "English"}


def ask(models: tuple[str, ...], prompt: str, tries: int = 12):
    f = CACHE / (hashlib.sha256(prompt.encode()).hexdigest()[:20] + ".json")
    if f.exists():
        return json.loads(f.read_text(encoding="utf-8"))["data"]
    for t in range(tries):
        model = models[t % len(models)]
        try:
            r = client.models.generate_content(
                model=model, contents=prompt,
                config=types.GenerateContentConfig(response_mime_type="application/json", temperature=0.6))
            data = json.loads(r.text)
            f.write_text(json.dumps({"model": model, "data": data}, ensure_ascii=False), encoding="utf-8")
            return data
        except Exception as e:  # noqa: BLE001 - report and retry any transient API failure
            msg = str(e)
            if t == tries - 1:
                print("gave up:", msg[:160], flush=True)
                return None
            wait = re.search(r"retry in ([\d.]+)s", msg)
            time.sleep(min(60, float(wait.group(1)) + 1 if wait else 1 + t))


TOPICS = {
    "train": ["side effects and what to do about them", "storing and throwing away medicine",
              "wound care and changing bandages", "clinic appointments, opening hours and phone numbers",
              "changing doses: tapering, 'take 3 tablets for 2 days then 2 tablets for 2 days', doses based on weight or blood sugar",
              "diet, drinks and exercise advice", "medicine strengths and ingredients, such as 'each tablet contains 500 mg'",
              "refills, insurance and collecting a prescription"],
    "test": ["when to go to the emergency room", "preparing for surgery or a blood test",
             "vaccines and children's health", "sliding-scale insulin and dose changes that depend on a test result"],
}


def scope() -> None:
    jobs = [(l, sp, t) for l in ALL for sp, ts in TOPICS.items() for t in ts]

    def run(j):
        lang, split, topic = j
        d = ask(WRITER, f"Write 22 different short texts in {ALL[lang]} that a pharmacy or clinic might give a patient, "
                        f"about: {topic}. One or two sentences each, natural and varied, 5 to 30 words. None of them may be "
                        "a simple fixed dosing direction such as 'take 1 tablet twice a day'. Return a JSON array of strings.")
        return [{"lang": lang, "split": split, "topic": topic, "text": norm(x)} for x in d or [] if isinstance(x, str)]

    with ThreadPoolExecutor(4) as ex:
        rows = [r for rs in ex.map(run, jobs) for r in rs]
    (DATA / "out_of_scope.json").write_text(json.dumps(rows, ensure_ascii=False, indent=0), encoding="utf-8")
    print(len(rows), "out-of-scope texts")


def disagreements(want: dict, got: dict | None) -> list[str]:
    """Slots where the checker truly read something else, ignoring equivalent ways to fill the form."""
    if got is None:
        return ["unchecked"]
    g = {s: str(got.get(s, "none")) for s in SLOTS}
    on = [t for t in TIMES if want[t] != "none"]
    if all(g[t] == want[t] for t in TIMES) and on:
        if g["per_day"] == str(len(on)):
            g["per_day"] = want["per_day"]  # "morning and noon" is also "2 times a day"
        g["amount"] = want["amount"]  # already checked per time of day
    if want["cadence"] != "none" and g["per_day"] == "1":
        g["per_day"] = "none"  # "once a week" contains "once"
    if want["interval_h"].isdigit() and g["per_day"] == str(24 // int(want["interval_h"])):
        g["per_day"] = "none"  # "every 8 hours" is also 3 times a day
    if want["route"] == "none" and g["route"] in ("mouth", "skin", "inhale"):
        g["route"] = "none"  # implied by the verb
    if want["route"] in ("mouth", "skin", "inhale") and g["route"] == "none":
        g["route"] = want["route"]
    return [s for s in SLOTS if g[s] != want[s]]


def test(pairs: int) -> None:
    rng = random.Random(2026)
    used = {json.loads(x)["spec"] for f in RAW.glob("plan*.jsonl") for x in f.read_text(encoding="utf-8").splitlines()}
    items = []
    for lang in LANGS:
        n = 0
        while n < pairs:
            a = sample(rng)
            b, slot = mutate(a, rng)
            if key(a) in used or key(b) in used or is_board_schedule(a) or is_board_schedule(b):
                continue
            used |= {key(a), key(b)}
            pid = f"{lang}{n:03d}"
            items.append({"id": pid + "a", "pair": pid, "lang": lang, "spec": a, "english": english(a, rng), "changed": None})
            items.append({"id": pid + "b", "pair": pid, "lang": lang, "spec": b, "english": english(b, rng), "changed": slot})
            n += 1
    batches = []
    for lang in LANGS:
        mine = [x for x in items if x["lang"] == lang]
        rng.shuffle(mine)  # twins land in different requests, so wording is independent
        batches += [(lang, mine[i : i + 12]) for i in range(0, len(mine), 12)]

    def write(b):
        lang, xs = b
        d = ask(WRITER, f"Translate each medicine label direction into {LANGS[lang]}, as a careful pharmacist would write it for "
                        "a patient. Keep every number, time, side, warning and permission exactly, even if a direction looks "
                        "unusual or unsafe; these are used to test a label checker. Return a JSON array of strings in the same "
                        "order.\n\n" + "\n".join(f"{i + 1}. {x['english']}" for i, x in enumerate(xs)))
        return [(x["id"], norm(t)) for x, t in zip(xs, d)] if d and len(d) == len(xs) else []

    schema = "\n".join(f"- {s}: one of {v}" for s, v in SLOTS.items())

    def check(b):
        lang, xs = b
        d = ask(CHECKER, f"Read each {LANGS[lang]} medicine direction literally and fill in the fields. Use 'none' when the text does "
                         "not say. 'amount' is units per dose; use 'varies' when different times of day have different amounts. "
                         "'morning', 'noon', 'evening' and 'bedtime' hold the amount taken at that time. '1-2' means one to two. "
                         "'interval_h' is only for 'every N hours'. For warnings, 'avoid' means the text says not to do it, "
                         "'allowed' means it says it is fine. stop_early is about stopping the medicine early. 'capsule' and "
                         "'tablet' are 'pill'. An empty stomach counts as food 'before'.\n" + schema +
                         "\n\nReturn a JSON array of objects, one per direction, with every field.\n\n" +
                         "\n".join(f"{i + 1}. {x['text']}" for i, x in enumerate(xs)))
        return [(x["id"], g) for x, g in zip(xs, d) if isinstance(g, dict)] if d and len(d) == len(xs) else []

    with ThreadPoolExecutor(4) as ex:
        text = dict(p for ps in ex.map(write, batches) for p in ps)
    done = [{**x, "text": text[x["id"]]} for x in items if x["id"] in text]
    print("written", len(done), "of", len(items), flush=True)
    vb = []
    for lang in LANGS:
        mine = [x for x in done if x["lang"] == lang]
        random.Random(5).shuffle(mine)
        vb += [(lang, mine[i : i + 10]) for i in range(0, len(mine), 10)]
    with ThreadPoolExecutor(4) as ex:
        read = dict(p for ps in ex.map(check, vb) for p in ps)
    keep, drop = [], []
    for x in done:
        want, got = full(x["spec"]), read.get(x["id"])
        why = gate(x["text"], x["lang"], x["spec"])
        diff = disagreements(want, got)
        (drop if diff or why else keep).append({**x, "checker_diff": diff})
    DATA.mkdir(exist_ok=True)
    for r in keep:
        r.pop("checker_diff")
    (DATA / "test_unseen.json").write_text(json.dumps(keep, ensure_ascii=False, indent=1), encoding="utf-8")
    (RAW / "test_dropped.json").write_text(json.dumps(drop, ensure_ascii=False, indent=1), encoding="utf-8")
    print("kept", len(keep), "dropped", len(drop))


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("cmd", choices=["scope", "test"])
    ap.add_argument("--pairs", type=int, default=40)
    a = ap.parse_args()
    scope() if a.cmd == "scope" else test(a.pairs)
