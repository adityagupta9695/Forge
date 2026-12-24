"""The reader: a small multilingual encoder with one attention query per label slot.

Input is a single text in any supported language. Output is what a person following that
text would do. The model never sees the other language, so it cannot be led by the original.
"""
from __future__ import annotations

import torch
from torch import nn

from spec import SLOTS

SIZES = [len(c) for c in SLOTS.values()]


class Reader(nn.Module):
    def __init__(self, encoder: nn.Module, dim: int, dropout: float = 0.1):
        super().__init__()
        self.encoder = encoder
        n = len(SIZES) + 1  # +1: "is this a direction I understand?"
        self.query = nn.Parameter(torch.randn(n, dim) * 0.02)
        self.key = nn.Linear(dim, dim)
        self.value = nn.Linear(dim, dim)
        self.norm = nn.LayerNorm(dim)
        self.drop = nn.Dropout(dropout)
        self.heads = nn.ModuleList([nn.Linear(dim, s) for s in SIZES])
        self.scope = nn.Linear(dim, 1)
        self.scale = dim ** -0.5

    def forward(self, input_ids, attention_mask):
        h = self.encoder(input_ids=input_ids, attention_mask=attention_mask).last_hidden_state
        score = torch.einsum("qd,btd->bqt", self.query, self.key(h)) * self.scale * 4
        score = score.masked_fill(attention_mask[:, None, :] == 0, -1e4)
        attn = score.softmax(-1)
        pooled = self.drop(self.norm(attn @ self.value(h)))
        logits = torch.cat([head(pooled[:, i]) for i, head in enumerate(self.heads)], -1)
        return logits, self.scope(pooled[:, -1]).squeeze(-1), attn[:, :-1]


def split(logits: torch.Tensor) -> list[torch.Tensor]:
    return list(logits.split(SIZES, -1))
