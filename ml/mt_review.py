"""Line-by-line judgement of the unedited M2M100 translations in data/mt_wild.json, mt_fresh.json and mt_round3.json.

"changed" means a patient following the text would do something different, or a fact is gone.
"unclear" means the wording is broken but the intended fact can still be guessed; these are not scored.
Everything else keeps the meaning. Made by the project with AI help, not by certified translators.

Rounds 2 and 3 were judged before Readback was run on them. There, a leftover English noun ("2 puffs") counts as unclear.
Round 3 follows the calls made in the first two: "in bed" for "at bedtime" is unclear, "afternoon" for "noon" is changed.
"""
import json
from collections import Counter

from corpus import DATA

CHANGED = {
    "es": {29: "1 cup every 8 hours", 30: "1 teaspoon in bed", 31: "half a cup", 53: "2 cups"},
    "zh": {4: "1 tablet every day", 6: "half of the tablet", 19: "wash the whole capsule once a day", 24: "inject 2 foams",
           25: "inject 1 foam", 29: "drink 1 cup of tea", 30: "1 cup", 31: "a cup and a half of tea", 32: "apply skin once; patch is gone",
           40: "1 tablet in the afternoon", 43: "take 1 slice of food", 46: "2 tablets a day; twice is gone", 51: "every morning", 53: "2 cups"},
    "ko": {18: "take medicine once a day; amount is gone", 19: "sprinkle 1 capsule", 24: "inject 2 pots", 25: "sprinkle 1 pot",
           26: "use two nostrils at once; amount is gone", 29: "1 glass", 31: "half a glass", 46: "take medicine; amount is gone",
           51: "every morning", 53: "2 glasses"},
    "ru": {19: "wash 1 capsule", 26: "2 bottles in each nostril", 32: "1 pack on the skin", 33: "1 pack on the skin", 51: "every morning"},
    "vi": {4: "1 pill every day", 6: "half a pill", 24: "eat 2 spoons", 25: "eat 1 spoon", 26: "2 drops in each nostril",
           30: "1 teaspoon", 51: "every morning", 53: "2 cups", 58: "the dose is gone; only the last sentence is left"},
    "fa": {4: "1 tablet every day", 17: "take it and do not use it", 19: "wash 1 capsule", 24: "boil 2 tablespoons",
           25: "1 tablespoon", 26: "2 tablespoons in each spoon", 40: "1 tablet in the afternoon", 51: "every morning"},
}
UNCLEAR = {"es": [4, 5, 16, 17, 22, 51, 52], "zh": [5, 17, 26, 34], "ko": [4, 5, 6, 11, 17, 30, 58], "ru": [4, 17, 24, 25], "vi": [17, 19], "fa": []}


CHANGED_2 = {
    "es": {19: "tear all of it", 24: "1 and a half cups", 26: "1 cup"},
    "zh": {5: "1 slice of food at lunch", 8: "two halves of a tablet", 9: "every day", 19: "soak it whole", 24: "a cup and a half of tea",
           25: "2 cups", 26: "1 cup of tea", 31: "inject 1 foam", 32: "inject 2 foams", 35: "apply 2 skins; patch is gone"},
    "ko": {9: "every day", 19: "sprinkle all of it", 24: "1 and a half glasses", 25: "eat 2 tables", 26: "1 glass", 31: "inject 1 pot",
           32: "inject 2 pots", 33: "1 pot on each moustache", 39: "take medicine once a day; amount is gone"},
    "ru": {0: "every day; morning is gone", 9: "every day", 19: "wash it whole", 33: "1 broth in each nostril", 34: "1 pack on the skin",
           35: "2 packs on the skin"},
    "vi": {9: "every day", 19: "wash all of it; do not boil", 25: "2 pills", 31: "eat 1 spoon", 32: "eat 2 spoons", 33: "1 spoon in each nostril",
           36: "remove 1 pill from under the tongue"},
    "fa": {4: "no more than 4 tablets, not 4 doses", 5: "in the afternoon", 9: "every day", 19: "wash it completely", 31: "boil 1 tablespoon",
           32: "2 tablespoons", 33: "wash 1 tablespoon", 35: "rub on 2 tablespoons", 37: "1 tablet in the afternoon, not noon"},
}
UNCLEAR_2 = {"es": [1, 9, 18, 23, 31, 32, 33, 34, 35, 37], "zh": [7, 33], "ko": [4, 8, 14, 36], "ru": [31, 32], "vi": [34, 35], "fa": []}

CHANGED_3 = {
    "es": {7: "1 and a half teaspoons", 10: "in the morning and the afternoon", 15: "1 teaspoon", 17: "1 and a half teaspoons", 23: "2 cups",
           34: "1 pill in the afternoon, not noon"},
    "zh": {1: "half a tablet every morning, then take it in the afternoon; that amount is gone", 7: "half a tablespoon",
           9: "1 capsule every 6 hours; under the tongue and only if needed are gone", 12: "half a pill", 15: "1 cup", 17: "half a soup before dinner",
           18: "only if needed is gone", 23: "2 cups", 25: "3 capsules a day; twice is gone", 36: "1 plug-in every 3 days; patch is gone"},
    "ko": {5: "inhale 3 pots", 10: "in the morning and the afternoon", 15: "1 glass", 18: "take medicine twice a day; amount is gone",
           19: "2 pills a day; 3 times is gone", 26: "bedtime is gone", 35: "10 mL in the afternoon, not noon"},
    "ru": {22: "1 pack on the skin"},
    "vi": {5: "drink 3 drops by breathing", 7: "1 and a half teaspoons", 12: "half a pill", 15: "1 teaspoon", 17: "1 and a half teaspoons", 23: "2 glasses of tea"},
    "fa": {1: "in the morning and the afternoon", 5: "3 tablespoons by breathing", 7: "in the afternoon, not noon", 10: "in the morning and the afternoon",
           18: "no more than 6 tablets, not 6 doses", 22: "1 spoon on the skin", 24: "1.2 tablets", 27: "the alcohol warning is gone",
           29: "in the afternoon, not noon", 34: "1 tablet in the afternoon, not noon", 35: "10 mL in the afternoon, not noon", 37: "only if needed is gone"},
}
UNCLEAR_3 = {"es": [5, 12, 22, 26, 27, 36], "zh": [5, 6, 22], "ko": [1, 7, 9, 12, 17], "ru": [5, 12, 36], "vi": [22, 36], "fa": [21]}


def label(file, size, changed, unclear):
    rows = json.loads((DATA / file).read_text(encoding="utf-8"))
    n = Counter()
    for i, r in enumerate(rows):
        k = i % size
        reads = changed[r["lang"]].get(k)
        r["label"] = "changed" if reads else "unclear" if k in unclear[r["lang"]] else "ok"
        r.pop("reads_as", None)
        if reads:
            r["reads_as"] = reads
        n[r["label"]] += 1
    (DATA / file).write_text(json.dumps(rows, ensure_ascii=False, indent=0), encoding="utf-8")
    print(file, dict(n))


if __name__ == "__main__":
    label("mt_wild.json", 60, CHANGED, UNCLEAR)
    label("mt_fresh.json", 40, CHANGED_2, UNCLEAR_2)
    label("mt_round3.json", 40, CHANGED_3, UNCLEAR_3)
