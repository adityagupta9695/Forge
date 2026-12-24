"""Unigram (Viterbi) tokenizer over the reduced vocabulary.

The browser runs the same algorithm in TypeScript; tests check both produce identical ids.
"""
from __future__ import annotations

import re
import unicodedata

BOS, PAD, EOS, UNK = 0, 1, 2, 3


class Tokenizer:
    def __init__(self, pieces: list[list], max_len: int = 128):
        self.max_len = max_len
        self.score = {p: s for p, s in pieces}
        self.id = {p: i for i, (p, _) in enumerate(pieces)}
        self.longest = max(len(p) for p, _ in pieces)
        self.unk = min(s for _, s in pieces) - 10.0

    @staticmethod
    def clean(text: str) -> str:
        t = unicodedata.normalize("NFKC", text).replace("\u200c", " ").replace("\u200b", "")
        return re.sub(r"\s+", " ", t).strip()

    def encode(self, text: str) -> tuple[list[int], list[tuple[int, int]]]:
        """Token ids plus (start, end) character spans into the cleaned text."""
        t = self.clean(text)
        s = "▁" + t.replace(" ", "▁")
        n = len(s)
        best = [0.0] + [-1e18] * n
        back = [(0, UNK)] * (n + 1)
        for i in range(n):
            if best[i] <= -1e17:
                continue
            for j in range(i + 1, min(n, i + self.longest) + 1):
                piece = s[i:j]
                sc = self.score.get(piece)
                if sc is None or self.id[piece] < 4:
                    if j > i + 1:
                        continue
                    sc, pid = self.unk, UNK
                else:
                    pid = self.id[piece]
                if best[i] + sc > best[j]:
                    best[j], back[j] = best[i] + sc, (i, pid)
        ids, spans, j = [], [], n
        while j > 0:
            i, pid = back[j]
            ids.append(pid)
            spans.append((max(0, i - 1), j - 1))
            j = i
        ids, spans = ids[::-1][: self.max_len - 2], spans[::-1][: self.max_len - 2]
        return [BOS, *ids, EOS], [(0, 0), *spans, (0, 0)]
