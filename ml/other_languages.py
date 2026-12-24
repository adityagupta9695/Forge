"""Dosing directions in languages the reader does not support, so it learns to decline them.

Written by M2M100. Quality does not matter much here: the only label is "not a language I read".
"""
import json
import random

import torch
from transformers import M2M100ForConditionalGeneration, M2M100Tokenizer

from corpus import DATA, held_out, norm
from spec import english, is_board_schedule, key, sample

TRAIN = "pt fr it de ja ar hi tl uk pl tr id th hy km bn pa ro ht so".split()
TEST = "ca nl bg ur sw sr".split()


def main():
    name = "facebook/m2m100_418M"
    tok = M2M100Tokenizer.from_pretrained(name, src_lang="en")
    model = M2M100ForConditionalGeneration.from_pretrained(name, torch_dtype=torch.float16).cuda().eval()
    rng, test, rows = random.Random(77), held_out(), []
    for split, langs, n in (("train", TRAIN, 48), ("test", TEST, 24)):
        for lang in langs:
            texts = []
            while len(texts) < n:
                sp = sample(rng)
                if key(sp) not in test and not is_board_schedule(sp):
                    texts.append(english(sp, rng))
            enc = tok(texts, return_tensors="pt", padding=True).to("cuda")
            out = model.generate(**enc, forced_bos_token_id=tok.get_lang_id(lang), num_beams=2, max_new_tokens=110)
            rows += [{"lang": lang, "split": split, "text": norm(t)} for t in tok.batch_decode(out, skip_special_tokens=True)]
    (DATA / "other_languages.json").write_text(json.dumps(rows, ensure_ascii=False, indent=0), encoding="utf-8")
    print(len(rows))
    for r in rows[::60]:
        print(r["lang"], r["text"])


if __name__ == "__main__":
    main()
