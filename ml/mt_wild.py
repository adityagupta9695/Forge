"""Translate everyday directions with a real open translation model (M2M100, MIT licence).

No errors are injected. Whatever goes wrong here is a genuine machine translation mistake.

  round 1  60 directions. Some rules and training wording were adjusted after reading its results.
  round 2  40 other directions, written and judged before Readback was run on any of them. Later fixes used its results.
  round 3  40 more, drawn by a fixed seed instead of by hand, and judged before Readback was run on any of them.
"""
import argparse
import json
import random

import torch
from transformers import M2M100ForConditionalGeneration, M2M100Tokenizer

from corpus import DATA, held_out, norm
from spec import LANGS, english, is_board_schedule, key, sample

SIGS = """Take 1 tablet once a day.
Take 1 tablet twice a day.
Take 1 tablet three times a day with food.
Take 2 tablets once a week.
Take 1 tablet every other day.
Take half a tablet at bedtime.
Take 1 and a half tablets in the morning.
Take 2 tablets in the morning and 1 tablet at bedtime.
Take 1 capsule every 8 hours for 10 days.
Take 1 capsule every 12 hours until finished.
Take 1 tablet every 6 hours as needed.
Take 1 to 2 tablets every 4 to 6 hours as needed. Do not take more than 8 doses in 24 hours.
Take 1 tablet on an empty stomach.
Take 1 tablet before meals twice a day.
Take 1 tablet after meals three times a day.
Take 1 tablet daily. Do not drink alcohol while taking this medicine.
Take 1 tablet at bedtime. Do not drive after taking this medicine.
Take 1 tablet once a day. Do not crush or chew.
Take 1 tablet once a day. Do not stop taking this medicine without asking your doctor.
Swallow 1 capsule whole once daily.
Put 1 drop in the left eye twice a day.
Put 2 drops in the right ear 3 times a day for 7 days.
Put 1 drop in both eyes at bedtime.
Put 1 drop in the right eye every 4 hours.
Inhale 2 puffs every 4 to 6 hours as needed.
Inhale 1 puff twice a day.
Use 2 puffs in each nostril once daily.
Take 5 mL by mouth every 6 hours.
Take 10 mL twice a day for 5 days.
Take 1 teaspoon every 8 hours.
Take 1 tablespoon at bedtime.
Give half a teaspoon twice a day with food.
Apply 1 patch to the skin once a week.
Apply 1 patch to the skin in the morning.
Place 1 tablet under the tongue as needed.
Take 4 tablets once weekly.
Take 3 tablets once a day for 5 days.
Take 1 tablet 4 times a day.
Take 2 capsules 3 times a day for 14 days.
Take 1 tablet in the evening.
Take 1 tablet at noon.
Take 1 tablet in the morning and half a tablet in the evening.
Take 2 tablets at bedtime as needed.
Take 1 tablet every 12 hours with food for 7 days.
Take 1 tablet once a day for 30 days.
Take 1 tablet once a day before breakfast.
Take 2 tablets twice a day until all the medicine is gone.
Take 1 capsule once a day in the morning.
Take 1 tablet every 4 hours. No more than 6 doses per day.
Take 1 tablet twice daily for 21 days.
Take 1 capsule 3 times a day. Avoid alcohol.
Take 1 tablet every other day in the morning.
Put 3 drops in the left ear at bedtime.
Take 2 teaspoons 4 times a day.
Take 15 mL once a day.
Take 1 tablet once a day with a meal.
Take 1 tablet by mouth once a day.
Take 1 tablet once a week on an empty stomach.
Take 1 capsule twice a day. You may stop taking this medicine when you feel better.
Take 6 tablets once a week with food.""".splitlines()

SECOND = """Take 2 tablets every morning.
Take 1 capsule at bedtime for 14 days.
Take 3 capsules twice a day with food.
Take 1 tablet every 8 hours for 5 days.
Take 2 tablets every 6 hours. Do not take more than 4 doses in 24 hours.
Take 1 tablet at noon with food.
Take 1 tablet in the morning and 1 tablet in the evening.
Take half a tablet twice a day.
Take 2 and a half tablets once a day.
Take 1 tablet every other day with food.
Take 5 tablets once a week on an empty stomach.
Take 1 capsule in the morning before eating.
Take 2 capsules after eating, 3 times a day.
Take 1 tablet every 24 hours.
Take 1 tablet as needed. Do not take more than 3 doses in 24 hours.
Take 1 to 2 capsules at bedtime as needed.
Take 1 tablet once a day until finished.
Take 1 tablet twice a day. Do not drink alcohol.
Take 1 tablet every night. Do not drive.
Take 2 tablets once a day. Swallow whole. Do not crush or chew.
Take 1 capsule 4 times a day for 10 days.
Take 7.5 mL by mouth twice a day.
Take 2.5 mL every 4 hours as needed.
Take 20 mL at bedtime.
Take 1 and a half teaspoons 3 times a day.
Take 2 tablespoons in the morning.
Give 1 teaspoon every 12 hours for 7 days.
Put 2 drops in each eye 4 times a day.
Put 1 drop in the left eye every morning.
Put 4 drops in the right ear twice a day for 10 days.
Put 3 drops in both ears once a day.
Inhale 1 puff every 12 hours.
Inhale 2 puffs 4 times a day.
Spray 1 puff in each nostril twice a day.
Apply 1 patch to the skin every day.
Apply 2 patches to the skin at bedtime.
Dissolve 1 tablet under the tongue every 5 minutes as needed. Do not take more than 3 doses.
Take 1 tablet in the morning, 1 tablet at noon and 2 tablets at bedtime.
Take 1 tablet 5 times a day for 7 days.
Take 1 tablet once a day. Do not stop taking this medicine suddenly.""".splitlines()


# Directions the form has no line for. A few belong in every round, because real labels contain them.
OUTSIDE = """Take 2.5 mL twice a day.
Take 7.5 mL at bedtime with food.
Take 20 mL every 6 hours as needed.
Take 1 tablet every 3 hours as needed.
Take 1 tablet every 10 minutes as needed. Do not take more than 3 doses.
Take 1 tablet once a month.
Inject 10 units before meals.
Take 2 and a half tablets in the morning.
Take 6 tablets once a week.
Take 1 capsule 3 times a day for 28 days.
Put 1 drop in the left eye every 2 hours.
Apply 1 patch every 3 days.""".splitlines()


def third(seed: int = 2026) -> list[str]:
    """36 directions from the sampler and 4 from OUTSIDE. Drawn, not chosen, so nobody could pick easy ones."""
    rng, out, test = random.Random(seed), [], held_out()
    while len(out) < 36:
        sp = sample(rng)
        # Eleven is there for one Spanish word, and few real labels say that alcohol or driving is fine.
        if "11" in sp.values() or "allowed" in sp.values() or is_board_schedule(sp) or key(sp) in test:
            continue
        text = english(sp, rng)
        if text not in (*SIGS, *SECOND, *out):
            out.append(text)
    return out + rng.sample(OUTSIDE, 4)


ROUNDS = {1: (lambda: SIGS, "mt_wild.json", "w"), 2: (lambda: SECOND, "mt_fresh.json", "f"), 3: (third, "mt_round3.json", "t")}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--round", type=int, default=1, choices=ROUNDS)
    pick, file, prefix = ROUNDS[ap.parse_args().round]
    sigs = pick()
    name = "facebook/m2m100_418M"
    tok = M2M100Tokenizer.from_pretrained(name, src_lang="en")
    model = M2M100ForConditionalGeneration.from_pretrained(name, torch_dtype=torch.float16).cuda().eval()
    rows = []
    for lang in LANGS:
        for k in range(0, len(sigs), 30):
            enc = tok(sigs[k : k + 30], return_tensors="pt", padding=True).to("cuda")
            out = model.generate(**enc, forced_bos_token_id=tok.get_lang_id(lang), num_beams=5, max_new_tokens=120)
            for s, t in zip(sigs[k : k + 30], tok.batch_decode(out, skip_special_tokens=True)):
                rows.append({"id": f"{prefix}{len(rows)}", "lang": lang, "source": s, "target": norm(t)})
    (DATA / file).write_text(json.dumps(rows, ensure_ascii=False, indent=0), encoding="utf-8")
    print(len(rows))
    for r in rows[::17]:
        print(r["lang"], r["source"], "=>", r["target"])


if __name__ == "__main__":
    main()
