"""Build every (original, translation) pair the benchmark scores. Written once, used by all methods.

  dev       chosen thresholds only. Held-out training groups against true and one-fact-changed English.
  official  California Board of Pharmacy human translations, every direction against every translation.
  unseen    directions and phrasings from a different writer, each with a one-fact twin.
  wild      unedited output of an open translation model, judged line by line in mt_review.py. Some rules were tuned after seeing it.
  fresh     40 more directions from the same translator, judged before the reader saw them. Later fixes used its results.
  round3    40 more, drawn by a fixed seed and judged before the reader saw them. Nothing was tuned on it.
  scope     health text that is not a dosing direction; the right answer is to decline.
"""
import json
import random

from corpus import DATA
from spec import english, full, mutate


def j(name):
    return json.loads((DATA / name).read_text(encoding="utf-8"))


def main():
    rng = random.Random(99)
    out = {"dev": [], "official": [], "unseen": [], "wild": [], "fresh": [], "round3": [], "scope": []}
    for i, r in enumerate(j("dev_readings.json")):
        if r["lang"] == "en":
            continue
        wrong, slot = mutate(r["spec"], rng)
        out["dev"].append({"id": f"d{i}t", "lang": r["lang"], "source": english(r["spec"], rng), "target": r["text"], "same": True})
        out["dev"].append({"id": f"d{i}f", "lang": r["lang"], "source": english(wrong, rng), "target": r["text"], "same": False, "fact": slot})
    gold = j("gold_ca_board.json")
    for a in gold:
        for b in gold:
            if a["lang"] == b["lang"]:
                same = full(a["spec"]) == full(b["spec"])
                out["official"].append({"id": f"{a['id']}>{b['direction']}", "lang": a["lang"], "source": a["english"], "target": b["text"], "same": same})
    by = {}
    for r in j("test_unseen.json"):
        by.setdefault(r["pair"], []).append(r)
    for pid, rs in by.items():
        for a in rs:
            for b in rs:
                slot = next((x["changed"] for x in rs if x["changed"]), None)
                out["unseen"].append({"id": f"{a['id']}>{b['id'][-1]}", "lang": a["lang"], "source": a["english"], "target": b["text"],
                                      "same": a is b, **({} if a is b else {"fact": slot})})
    for name in ("wild", "fresh", "round3"):
        out[name] = [{"id": r["id"], "lang": r["lang"], "source": r["source"], "target": r["target"], "same": r["label"] == "ok"}
                     for r in j(f"mt_{name}.json") if r["label"] != "unclear"]
    for i, r in enumerate(x for x in j("out_of_scope.json") if x["split"] == "test" and x["lang"] != "en"):
        out["scope"].append({"id": f"s{i}", "lang": r["lang"], "source": "Take 1 tablet twice a day.", "target": r["text"], "same": False})
    for k, v in out.items():
        print(k, len(v), "same", sum(p["same"] for p in v))
    (DATA / "pairs.json").write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")


if __name__ == "__main__":
    main()
