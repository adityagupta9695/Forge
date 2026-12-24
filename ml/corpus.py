"""Turn raw Adaption output into clean labelled text, with a deterministic quality gate."""
from __future__ import annotations

import json
import random
import re
import unicodedata
from pathlib import Path

from spec import SLOT_NAMES, TIMES, english, full, is_board_schedule, key, sample

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / "ml" / "raw"
DATA = ROOT / "data"

LINE = re.compile(r"^\s*[\(\[]?\s*[0-9۰-۹]{1,2}\s*[\.\)\]:、．）-]\s*(.+?)\s*$")
SCRIPT = {
    "es": r"[a-záéíóúñü]", "zh": r"[\u4e00-\u9fff]", "ko": r"[\uac00-\ud7a3]",
    "ru": r"[а-яё]", "vi": r"[a-zàáâãèéêìíòóôõùúýăđĩũơưạ-ỹ]", "fa": r"[\u0600-\u06ff]", "en": r"[a-z]",
}


def held_out() -> set[str]:
    """Schedules in the unseen test. No training row may share one, in any language."""
    p = DATA / "test_unseen.json"
    return {key(r["spec"]) for r in json.loads(p.read_text(encoding="utf-8"))} if p.exists() else set()


def norm(t: str) -> str:
    t = unicodedata.normalize("NFKC", t).replace("\u200c", " ").replace("\u200b", "")
    return re.sub(r"\s+", " ", t).strip()


def parse_key(k: str) -> dict[str, str]:
    return dict(p.split("=") for p in k.split("|"))


def digits(t: str) -> list[str]:
    return [str(int(d)) for d in re.findall(r"\d+", norm(t))]  # int() reads Persian digits too


def expected_digits(spec: dict[str, str]) -> set[str]:
    """Every digit string that could legitimately appear in a phrasing of this spec."""
    f = full(spec)
    ok = {"24", "1", "2"} if f["max_per_day"] != "none" else {"1"}
    for s in ("amount", "per_day", "interval_h", "days", "max_per_day", *TIMES):
        v = f[s]
        if v in ("0.5", "1.5"):
            ok |= {"0", "1", "2", "5"}
        elif "-" in v:
            ok |= set(v.split("-"))
        elif v.isdigit():
            ok.add(v)
    if f["cadence"] != "none":
        ok |= {"1", "2", "7", "48"}
    if f["per_day"] != "none" or f["interval_h"] != "none":
        ok |= {"24"}
    times = [t for t in TIMES if f[t] != "none"]
    if times:
        ok.add(str(len(times)))
    if f["days"] in ("7", "14", "21"):
        ok.add(str(int(f["days"]) // 7))
    if f["days"] == "30":
        ok.add("1")
    if f["side"] == "both":
        ok.add("2")
    return ok


def gate(text: str, lang: str, spec: dict[str, str]) -> str | None:
    """Reason to reject a phrasing, or None."""
    if not 4 <= len(text) <= 420:
        return "length"
    letters = re.findall(r"[^\W\d_]", text.lower())
    if not letters or sum(bool(re.match(SCRIPT[lang], c)) for c in letters) / len(letters) < 0.8:
        return "script"
    if set(digits(text)) - expected_digits(spec):
        return "stray number"
    return None


def load_adapted(paths: list[Path]) -> tuple[list[dict], dict[str, int]]:
    plan = {}
    for f in RAW.glob("plan*.jsonl"):
        for line in f.read_text(encoding="utf-8").splitlines():
            r = json.loads(line)
            plan[r["prompt"].strip()] = r
    rows, stats = [], {"rows": 0, "unmatched": 0, "lines": 0, "kept": 0}
    seen, test = set(), held_out()
    for p in paths:
        for line in p.read_text(encoding="utf-8").splitlines():
            r = json.loads(line)
            stats["rows"] += 1
            src = plan.get((r.get("prompt") or r.get("enhanced_prompt") or "").strip())
            if src is None:
                stats["unmatched"] += 1
                continue
            spec = parse_key(src["spec"])
            if key(spec) in test or is_board_schedule(spec):
                stats["test schedule"] = stats.get("test schedule", 0) + 1
                continue
            for raw in (r.get("enhanced_completion") or "").splitlines():
                m = LINE.match(raw)
                if not m:
                    continue
                stats["lines"] += 1
                text = norm(m.group(1).strip("*\"“”"))
                why = gate(text, src["lang"], spec)
                if why or (src["lang"], text) in seen:
                    stats[why or "duplicate"] = stats.get(why or "duplicate", 0) + 1
                    continue
                seen.add((src["lang"], text))
                stats["kept"] += 1
                rows.append({"group": src["row_id"], "lang": src["lang"], "text": text, "spec": spec})
    return rows, stats


def english_rows(n: int, seed: int) -> list[dict]:
    rng = random.Random(seed)
    out, test = [], held_out()
    while len(out) < n:
        sp = sample(rng)
        if is_board_schedule(sp) or key(sp) in test:
            continue
        out.append({"group": f"en{len(out)}", "lang": "en", "text": english(sp, rng), "spec": sp})
    return out


if __name__ == "__main__":
    rows, stats = load_adapted(sorted(RAW.glob("adapted_*.jsonl")))
    print(stats)
    for r in rows[:: max(1, len(rows) // 24)]:
        print(r["lang"], "|", key(r["spec"]), "|", r["text"])
