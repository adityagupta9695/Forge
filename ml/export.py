"""Export the trained reader to a small int8 ONNX file the browser can run.

    python ml/export.py --name base
"""
from __future__ import annotations

import argparse
import json
import random

import numpy as np
import onnxruntime as ort
import torch
from onnxruntime.quantization import QuantType, quantize_dynamic
from torch import nn
from transformers import AutoConfig, AutoModel

from corpus import RAW, ROOT, load_adapted
from model import SIZES, Reader
from spec import LANGS, SLOTS, full
from tokenizer import PAD, Tokenizer
from train import BASE, CKPT, INDEX, exact

OUT = ROOT / "public" / "model"


class Wrap(nn.Module):
    def __init__(self, m):
        super().__init__()
        self.m = m

    def forward(self, input_ids, attention_mask):
        logits, scope, _ = self.m(input_ids, attention_mask)
        return logits, scope


def load(name: str):
    ck = torch.load(CKPT / f"{name}.pt", map_location="cpu", weights_only=True)
    cfg = AutoConfig.from_pretrained(BASE)
    cfg.vocab_size = len(ck["vocab"]["ids"])
    cfg.num_hidden_layers = ck["args"]["layers"]
    enc = AutoModel.from_config(cfg, add_pooling_layer=False, attn_implementation="eager")
    m = Reader(enc, cfg.hidden_size)
    m.load_state_dict(ck["state"])
    return m.eval(), Tokenizer(ck["vocab"]["pieces"]), ck


def run(sess, tok, rows, size=32):
    lg, sc = [], []
    for k in range(0, len(rows), size):
        enc = [tok.encode(r["text"])[0] for r in rows[k : k + size]]
        m = max(map(len, enc))
        ids = np.array([e + [PAD] * (m - len(e)) for e in enc], dtype=np.int64)
        a, b = sess.run(None, {"input_ids": ids, "attention_mask": (ids != PAD).astype(np.int64)})
        lg.append(a)
        sc.append(1 / (1 + np.exp(-b)))
    return np.concatenate(lg), np.concatenate(sc)


def probs(logits, t):
    out, k = [], 0
    for n in SIZES:
        x = logits[:, k : k + n] / t
        x = np.exp(x - x.max(1, keepdims=True))
        out.append(x / x.sum(1, keepdims=True))
        k += n
    return np.concatenate(out, 1)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--name", default="base")
    a = ap.parse_args()
    model, tok, ck = load(a.name)
    OUT.mkdir(parents=True, exist_ok=True)
    fp32 = CKPT / f"{a.name}.onnx"
    ids = torch.tensor([tok.encode("Take 1 tablet once a day.")[0], tok.encode("Take 2 pills at bedtime.")[0]][:1] * 2)
    torch.onnx.export(Wrap(model), (ids, torch.ones_like(ids)), str(fp32), input_names=["input_ids", "attention_mask"],
                      output_names=["logits", "scope"], opset_version=17, dynamo=False,
                      dynamic_axes={k: {0: "b", 1: "t"} for k in ("input_ids", "attention_mask")} | {"logits": {0: "b"}, "scope": {0: "b"}})
    target = OUT / "reader.onnx"
    quantize_dynamic(str(fp32), str(target), weight_type=QuantType.QInt8, per_channel=True,
                     extra_options={"MatMulConstBOnly": True})

    # The same held-out groups as training used for its dev split.
    rows, _ = load_adapted(sorted(RAW.glob("adapted_*.jsonl")))
    rng = random.Random(ck["args"]["seed"])
    groups = sorted({r["group"] for r in rows})
    rng.shuffle(groups)
    held = set(groups[: max(1, len(groups) // 10)])
    dev = [r for r in rows if r["group"] in held]
    opts = ort.SessionOptions()
    opts.intra_op_num_threads = 6
    small = ort.InferenceSession(str(target), opts, providers=["CPUExecutionProvider"])
    big = ort.InferenceSession(str(fp32), opts, providers=["CPUExecutionProvider"])
    sample = random.Random(1).sample(dev, min(600, len(dev)))
    print("fp32 all-slots-right", exact(probs(run(big, tok, sample)[0], 1), sample)[0])
    lg, sc = run(small, tok, dev)
    acc, per = exact(probs(lg, 1), dev)
    print("int8 all-slots-right", acc, "size MB", round(target.stat().st_size / 1e6, 1))

    # One temperature for all slots, fitted on dev by likelihood.
    want = np.array([[INDEX[s][full(r["spec"])[s]] for s in SLOTS] for r in dev])
    off = np.cumsum([0, *SIZES[:-1]])

    def nll(t):
        p = probs(lg, t)
        return -np.log(p[np.arange(len(dev))[:, None], off + want] + 1e-9).mean()

    temp = min(np.arange(0.4, 2.6, 0.05), key=nll)
    meta = {"file": "reader.onnx", "bytes": target.stat().st_size, "slots": SLOTS, "temperature": round(float(temp), 2),
            "matchFloor": 0.5, "mismatchFloor": 0.5, "scopeFloor": 0.5, "languages": LANGS,
            "devExact": round(acc, 4), "parameters": sum(p.numel() for p in model.parameters())}
    (OUT / "meta.json").write_text(json.dumps(meta, ensure_ascii=False), encoding="utf-8")
    (OUT / "vocab.json").write_text(json.dumps(ck["vocab"]["pieces"], ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

    # Dev pairs for choosing thresholds, and tokenizer fixtures for the TypeScript parity test.
    by = {}
    for r in dev:
        by.setdefault(r["lang"], []).append(r)
    (ROOT / "data" / "dev_readings.json").write_text(json.dumps(
        [{"lang": r["lang"], "text": r["text"], "spec": r["spec"]} for l in by for r in by[l][:260]], ensure_ascii=False), encoding="utf-8")
    fix = [r["text"] for l in by for r in by[l][:12]] + ["Tome 1 tableta once al día.", "½ tablet  twice", "日本語テスト 🙂 x"]
    lf, sf = run(small, tok, [{"text": t} for t in fix], size=1)
    (ROOT / "tests" / "parity.json").write_text(json.dumps(
        [{"text": t, "ids": tok.encode(t)[0], "logits": [round(float(v), 3) for v in lf[i][:12]], "scope": round(float(sf[i]), 4)}
         for i, t in enumerate(fix)], ensure_ascii=False), encoding="utf-8")
    print("temperature", meta["temperature"], "| parameters", meta["parameters"])


if __name__ == "__main__":
    main()
