"""The label schema: what a medicine direction can say, and how to say it in English.

A `Spec` is the ground truth. English text is realised from it, translations are
written from it, and the reader model is trained to recover it from text alone.
"""
from __future__ import annotations

import random

# Slot name -> ordered class list. Index 0 always means "the text does not say".
# A time of day carries its own amount, so "2 in the morning, 1 at bedtime" is representable.
TIME_CLASSES = ["none", "0.5", "1", "1.5", "2", "3", "4", "5", "10", "11", "1-2"]
SLOTS: dict[str, list[str]] = {
    "amount": ["none", "0.5", "1", "1.5", "2", "3", "4", "5", "10", "11", "1-2", "varies"],
    "unit": ["none", "pill", "drop", "puff", "ml", "teaspoon", "tablespoon", "patch"],
    "per_day": ["none", "1", "2", "3", "4", "5", "6", "11"],
    "interval_h": ["none", "4", "6", "8", "12", "4-6"],
    "cadence": ["none", "every_other_day", "weekly"],
    "morning": TIME_CLASSES,
    "noon": TIME_CLASSES,
    "evening": TIME_CLASSES,
    "bedtime": TIME_CLASSES,
    "as_needed": ["none", "yes"],
    "food": ["none", "with", "before", "after"],
    "days": ["none", "3", "5", "7", "10", "14", "21", "30", "until_finished"],
    "max_per_day": ["none", "2", "3", "4", "6", "8"],
    "route": ["none", "mouth", "eye", "ear", "nose", "skin", "inhale", "under_tongue"],
    "side": ["none", "left", "right", "both"],
    "alcohol": ["none", "avoid", "allowed"],
    "driving": ["none", "avoid", "allowed"],
    "crush": ["none", "avoid", "allowed"],
    "stop_early": ["none", "avoid", "allowed"],
}
SLOT_NAMES = list(SLOTS)
TIMES = ("morning", "noon", "evening", "bedtime")
WARNINGS = ("alcohol", "driving", "crush", "stop_early")

LANGS = {
    "es": "Spanish",
    "zh": "Chinese",
    "ko": "Korean",
    "ru": "Russian",
    "vi": "Vietnamese",
    "fa": "Persian (Farsi)",
}

Spec = dict[str, str]


def full(spec: Spec) -> Spec:
    return {s: spec.get(s, "none") for s in SLOT_NAMES}


def key(spec: Spec) -> str:
    return "|".join(f"{s}={v}" for s, v in full(spec).items() if v != "none")


def is_board_schedule(spec: Spec) -> bool:
    """True for the 15 schedules in the official gold set. Never used in training."""
    f = full(spec)
    times = {t for t in TIMES if f[t] != "none"}
    allowed = [{"bedtime"}, {"morning"}, {"morning", "bedtime"},
               {"morning", "noon", "evening"}, {"morning", "noon", "bedtime"}]
    rest = [s for s in SLOT_NAMES if f[s] != "none" and s not in (*TIMES, "amount", "unit", "route")]
    return times in allowed and f["amount"] in {"1", "2", "3"} and f["unit"] == "pill" and not rest


# --------------------------------------------------------------------------- sampling

def sample(rng: random.Random) -> Spec:
    s: Spec = {}
    form = rng.choices(["pill", "drop", "puff", "ml", "teaspoon", "tablespoon", "patch"],
                       [58, 10, 8, 8, 6, 5, 5])[0]
    s["unit"] = form
    if form == "pill":
        s["amount"] = rng.choices(["0.5", "1", "1.5", "2", "3", "4", "11"], [9, 34, 5, 25, 12, 7, 5])[0]
        if rng.random() < 0.05:
            s["amount"] = "1-2"
        if rng.random() < 0.45:
            s["route"] = rng.choices(["mouth", "under_tongue"], [88, 12])[0]
    elif form == "drop":
        s["amount"] = rng.choice(["1", "2", "3", "4", "5"])
        s["route"] = rng.choices(["eye", "ear"], [6, 4])[0]
        s["side"] = rng.choice(["left", "right", "both"])
    elif form == "puff":
        s["amount"] = rng.choice(["1", "2", "3", "4"])
        s["route"] = rng.choices(["inhale", "nose"], [7, 3])[0]
        if s["route"] == "nose" and rng.random() < 0.6:
            s["side"] = rng.choice(["left", "right", "both"])
    elif form in ("ml", "teaspoon", "tablespoon"):
        s["amount"] = rng.choice(["2", "3", "4", "5", "10"] if form == "ml" else ["0.5", "1", "1.5", "2", "3"])
        if rng.random() < 0.4:
            s["route"] = "mouth"
    else:
        s["amount"] = rng.choice(["1", "2"])
        s["route"] = "skin"

    if form == "patch":
        timing = rng.choice(["per_day", "cadence", "times"])
    else:
        timing = rng.choices(["per_day", "interval", "times", "cadence"], [38, 22, 30, 10])[0]
    if timing == "per_day":
        s["per_day"] = rng.choices(["1", "2", "3", "4", "5", "6", "11"], [26, 26, 20, 12, 5, 5, 6])[0]
    elif timing == "interval":
        s["interval_h"] = rng.choice(["4", "6", "8", "12", "4-6"])
    elif timing == "cadence":
        s["cadence"] = rng.choice(["every_other_day", "weekly"])
    else:
        for t in rng.choice([("morning",), ("bedtime",), ("evening",), ("noon",), ("morning", "bedtime"),
                             ("morning", "evening"), ("noon", "bedtime"), ("morning", "noon"),
                             ("morning", "noon", "evening"), ("morning", "noon", "bedtime"),
                             ("morning", "noon", "evening", "bedtime")]):
            s[t] = s["amount"]
        on = [t for t in TIMES if t in s]
        if len(on) > 1 and form in ("pill", "ml", "teaspoon", "drop") and rng.random() < 0.38:
            pool = {"pill": ["0.5", "1", "2", "3", "4"], "ml": ["2", "3", "5", "10"], "teaspoon": ["0.5", "1", "2"],
                    "drop": ["1", "2", "3"]}[form]
            vals = [rng.choice(pool) for _ in on]
            if len(set(vals)) > 1:
                s.update(zip(on, vals))
                s["amount"] = "varies"
    if timing == "per_day" and s["per_day"] == "1" and rng.random() < 0.3:
        s[rng.choice(["morning", "bedtime", "evening"])] = s["amount"]

    if timing in ("per_day", "interval") and rng.random() < 0.25:
        s["as_needed"] = "yes"
        if rng.random() < 0.55:
            s["max_per_day"] = rng.choice(["2", "3", "4", "6", "8"])
    if s["unit"] in ("pill", "ml", "teaspoon", "tablespoon") and rng.random() < 0.34:
        s["food"] = rng.choice(["with", "before", "after"])
    if "as_needed" not in s and rng.random() < 0.34:
        s["days"] = rng.choice(["3", "5", "7", "10", "14", "21", "30", "until_finished"])
    if rng.random() < 0.34:
        pool = ["alcohol", "driving", "stop_early"] + (["crush"] if form == "pill" else [])
        s[rng.choice(pool)] = rng.choices(["avoid", "allowed"], [62, 38])[0]
    return s


def mutate(spec: Spec, rng: random.Random) -> tuple[Spec, str]:
    """Change exactly one safety-relevant fact. Returns (new spec, slot changed)."""
    f = full(spec)
    options: list[tuple[str, str]] = []
    on = [t for t in TIMES if f[t] != "none"]
    uniform = f["amount"] != "varies"
    for slot in SLOT_NAMES:
        v = f[slot]
        if slot in TIMES:
            continue
        if slot in ("unit", "route"):
            if slot == "unit" and v in ("teaspoon", "tablespoon"):
                options.append((slot, "tablespoon" if v == "teaspoon" else "teaspoon"))
            if slot == "route" and v in ("eye", "ear"):
                options.append((slot, "ear" if v == "eye" else "eye"))
            continue
        if v == "none":
            continue
        if slot in (*WARNINGS, "as_needed", "food"):
            options.append((slot, "none"))
        if slot != "as_needed" and not (slot == "amount" and not uniform):
            options += [(slot, o) for o in SLOTS[slot] if o not in ("none", v, "varies")]
    options += [("times", f"{a}>{b}") for a in on for b in TIMES if b not in on]
    if not uniform:  # swap two different amounts, e.g. 2+1 becomes 1+2
        options += [("times", f"{a}<>{b}") for a in on for b in on if a < b and f[a] != f[b]]
    # Pick the slot first so slots with many classes do not dominate.
    slot = rng.choice(sorted({o[0] for o in options}))
    val = rng.choice([o[1] for o in options if o[0] == slot])
    new = dict(f)
    if slot == "times" and "<>" in val:
        a, b = val.split("<>")
        new[a], new[b] = f[b], f[a]
    elif slot == "times":
        a, b = val.split(">")
        new[a], new[b] = "none", f[a]
    else:
        new[slot] = val
        if slot == "amount":
            new.update({t: val for t in on})
    return {k: v for k, v in new.items() if v != "none"}, slot


# --------------------------------------------------------------------------- English

NUM = {"0.5": ["half", "1/2"], "1": ["1", "one"], "1.5": ["1 and a half", "1 1/2", "one and a half"],
       "2": ["2", "two"], "3": ["3", "three"], "4": ["4", "four"], "5": ["5", "five"], "6": ["6", "six"],
       "1-2": ["1 to 2", "one to two", "1-2"], "8": ["8", "eight"], "10": ["10", "ten"], "11": ["11", "eleven"]}
VERB = {"pill": ["Take"], "drop": ["Put", "Place", "Instill"], "puff": ["Inhale", "Use", "Take"],
        "ml": ["Take", "Give", "Drink"], "teaspoon": ["Take", "Give"], "tablespoon": ["Take", "Give"],
        "patch": ["Apply", "Place", "Put"]}
UNIT = {"pill": ["tablet", "pill", "capsule"], "drop": ["drop"], "puff": ["puff"], "ml": ["mL"],
        "teaspoon": ["teaspoon"], "tablespoon": ["tablespoon"], "patch": ["patch"]}
TIME_TXT = {"morning": "in the morning", "noon": "at noon", "evening": "in the evening", "bedtime": "at bedtime"}


def _amount(a: str, unit: str, rng: random.Random) -> str:
    u = rng.choice(UNIT[unit])
    if a == "0.5":
        return rng.choice([f"half a {u}", f"1/2 {u}", f"one half {u}"])
    n = rng.choice(NUM[a])
    if unit == "ml":
        return f"{n} mL"
    plural = {"patch": "patches"}.get(u, u + "s")
    return f"{n} {u if a == '1' else plural}"


def _join(xs: list[str]) -> str:
    return xs[0] if len(xs) == 1 else ", ".join(xs[:-1]) + " and " + xs[-1]


def english(spec: Spec, rng: random.Random) -> str:
    f = full(spec)
    unit = f["unit"]
    verb = rng.choice(VERB[unit])
    on = [t for t in TIMES if f[t] != "none"]
    varies = f["amount"] == "varies"
    amt = "" if varies else _amount(f["amount"], unit, rng)
    side = f["side"]
    route = ""
    if f["route"] == "mouth":
        route = rng.choice([" by mouth", " orally"])
    elif f["route"] == "under_tongue":
        route = " under the tongue"
    elif f["route"] in ("eye", "ear", "nose"):
        part = {"eye": "eye", "ear": "ear", "nose": "nostril"}[f["route"]]
        if side == "both":
            route = rng.choice([f" in both {part}s", f" in each {part}"])
        elif side != "none":
            route = f" in the {side} {part}"
        else:
            route = " in the nose"
    elif f["route"] == "skin":
        route = rng.choice([" to the skin", " on clean, dry skin"])
    elif f["route"] == "inhale" and verb != "Inhale":
        route = " by inhalation"

    when = []
    if f["per_day"] != "none":
        n = f["per_day"]
        word = {"1": ["once a day", "once daily", "one time a day"], "2": ["twice a day", "two times a day", "2 times daily"],
                }.get(n) or [f"{w} times a day" for w in NUM[n]] + [f"{n} times daily"]
        when.append(rng.choice(word))
    if f["interval_h"] != "none":
        h = f["interval_h"]
        when.append("every 4 to 6 hours" if h == "4-6" else f"every {h} hours" if h != "12" else
                    rng.choice(["every 12 hours", "every twelve hours"]))
    if f["cadence"] == "every_other_day":
        when.append("every other day")
    elif f["cadence"] == "weekly":
        when.append(rng.choice(["once a week", "one time each week", "once weekly"]))
    if on and varies:
        when.append(_join([f"{_amount(f[t], unit, rng)} {TIME_TXT[t]}" for t in on]))
    elif on and len(on) > 1 and rng.random() < 0.35:  # spelled out, like the official labels
        u = _amount(f["amount"], unit, rng)
        amt = ""
        when.append(_join([f"{u} {TIME_TXT[t]}" for t in on]))
    elif on:
        when.append(_join([TIME_TXT[t] for t in on]))
    if f["as_needed"] == "yes":
        when.append(rng.choice(["as needed", "if needed", "only when needed"]))
    head = f"{verb} {amt}{route}" if amt else f"{verb}{route}"
    body = " ".join([head] + when)
    if f["food"] != "none":
        body += {"with": rng.choice([" with food", " with a meal"]), "before": rng.choice([" before meals", " on an empty stomach"]),
                 "after": rng.choice([" after meals", " after eating"])}[f["food"]]
    d = f["days"]
    if d == "until_finished":
        body += rng.choice([" until finished", " until all the medicine is gone"])
    elif d != "none":
        body += f" for {d} days"
    out = [body + "."]
    if f["max_per_day"] != "none":
        m = f["max_per_day"]
        noun = {"ml": "doses", "teaspoon": "doses", "tablespoon": "doses"}.get(unit, rng.choice(["doses"]))
        out.append(rng.choice([f"Do not take more than {m} {noun} in 24 hours.", f"No more than {m} {noun} per day."]))
    warn = {
        ("alcohol", "avoid"): ["Do not drink alcohol while taking this medicine.", "Avoid alcohol."],
        ("alcohol", "allowed"): ["You may drink alcohol while taking this medicine.", "Alcohol is allowed with this medicine."],
        ("driving", "avoid"): ["Do not drive after taking this medicine.", "Do not drive or use machines."],
        ("driving", "allowed"): ["You may drive after taking this medicine.", "It is safe to drive."],
        ("crush", "avoid"): ["Do not crush or chew.", "Swallow whole. Do not crush."],
        ("crush", "allowed"): ["You may crush or chew it.", "It can be crushed or chewed."],
        ("stop_early", "avoid"): ["Do not stop taking this medicine without asking your doctor.",
                                  "Do not stop suddenly."],
        ("stop_early", "allowed"): ["You may stop taking this medicine when you feel better.",
                                    "Stop taking it once you feel better."],
    }
    for w in WARNINGS:
        if f[w] != "none":
            out.append(rng.choice(warn[(w, f[w])]))
    return " ".join(out)


if __name__ == "__main__":
    r = random.Random(1)
    for _ in range(12):
        sp = sample(r)
        m, slot = mutate(sp, r)
        print(english(sp, r), "\n    ->", slot, "|", english(m, r))
