"""Shrink the 250k-piece multilingual vocabulary to what seven languages actually use.

Pieces are chosen from general-purpose sentences and training text, never from test data.
Writes a compact tokenizer the browser can load.
"""
from __future__ import annotations

import bz2
import json
import re
from collections import Counter
from itertools import islice
from pathlib import Path

from transformers import AutoTokenizer

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / "ml" / "raw"
TATOEBA = {"es": "spa", "zh": "cmn", "ko": "kor", "ru": "rus", "vi": "vie", "fa": "pes", "en": "eng"}
CHAR_OK = re.compile(r"^[▁\u0020-\u024f\u0300-\u036f\u0400-\u045f\u0600-\u06ff\u1e00-\u1eff\u2010-\u2044"
                     r"\u3000-\u303f\uac00-\ud7a3\u4e00-\u9fff\uff00-\uff65]+$")


def general(lang: str, n: int, skip: int = 0) -> list[str]:
    path = RAW / "tatoeba" / f"{TATOEBA[lang]}.tsv.bz2"
    with bz2.open(path, "rt", encoding="utf-8") as f:
        return [ln.rstrip("\n").split("\t")[2] for ln in islice(f, skip, skip + n) if ln.count("\t") >= 2]


def build(train_texts: list[str], base: str, size: int = 32000) -> dict:
    tok = AutoTokenizer.from_pretrained(base)
    spec = json.loads(tok.backend_tokenizer.to_str())
    pieces = spec["model"]["vocab"]  # [[piece, score], ...] in id order
    count: Counter[int] = Counter()
    for lang in TATOEBA:
        for ids in tok(general(lang, 60000), add_special_tokens=False)["input_ids"]:
            count.update(ids)
    must: set[int] = set(range(4))
    for ids in tok(train_texts, add_special_tokens=False)["input_ids"]:
        must.update(ids)
    # Single characters guarantee that any in-script text can be segmented.
    single = {i for i, (p, _) in enumerate(pieces) if len(p) == 1 and CHAR_OK.match(p)}
    keep = must | single
    for i, _ in count.most_common():
        if len(keep) >= size:
            break
        if CHAR_OK.match(pieces[i][0]):
            keep.add(i)
    ids = sorted(keep)
    return {"ids": ids, "pieces": [[pieces[i][0], round(pieces[i][1], 4)] for i in ids]}
