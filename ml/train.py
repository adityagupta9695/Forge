"""Train the blind reader.

    python ml/train.py --name base --epochs 6
"""
from __future__ import annotations

import argparse
import json
import math
import random
import re
import time

import numpy as np
import torch
from opencc import OpenCC
from torch import nn
from transformers import AutoModel

from corpus import DATA, RAW, ROOT, english_rows, load_adapted
from model import SIZES, Reader, split
from spec import LANGS, SLOTS, TIMES, full
from tokenizer import PAD, Tokenizer
from vocab import build, general

BASE = "intfloat/multilingual-e5-small"
CKPT = ROOT / "ml" / "checkpoints"
INDEX = {s: {c: i for i, c in enumerate(cs)} for s, cs in SLOTS.items()}
SWAP = {"amount": ["2", "3", "4", "5", "10", "11"], "per_day": ["2", "3", "4", "5", "6", "11"],
        "interval_h": ["4", "6", "8", "12"], "days": ["3", "5", "7", "10", "14", "21", "30"],
        "max_per_day": ["2", "3", "4", "6", "8"]}


PERSIAN = str.maketrans("0123456789", "۰۱۲۳۴۵۶۷۸۹")


def swap_digit(row: dict, rng: random.Random) -> dict | None:
    """Change one digit string that maps to exactly one slot, and change the label with it."""
    f = full(row["spec"])
    nums = [str(int(d)) for d in re.findall(r"\d+", row["text"])]
    options = []
    for slot, vals in SWAP.items():
        v = f[slot]
        if v not in vals or nums.count(v) != 1:
            continue
        if sum(f[s] == v for s in SWAP if s != slot) or (slot != "amount" and any(f[t] == v for t in TIMES)):
            continue
        options.append((slot, v, vals))
    if not options:
        return None
    slot, v, vals = rng.choice(options)
    new = rng.choice([x for x in vals if x != v])
    spec = dict(row["spec"])
    spec[slot] = new
    if slot == "amount":
        spec.update({t: new for t in TIMES if f[t] == v})


    def put(m: re.Match) -> str:
        if str(int(m[0])) != v:
            return m[0]
        return new.translate(PERSIAN) if m[0] >= "۰" else new

    return {**row, "text": re.sub(r"\d+", put, row["text"]), "spec": spec}


# "Once a day" is often written as plain "every day", with no count at all.
DAILY = {
    "es": (r"\b(una|1) (sola )?vez (al|por|cada) día\b", ["cada día", "todos los días", "al día", "a diario"]),
    "zh": (r"(每天|每日|一天|一日) ?[一1] ?次", ["每天", "每日"]),
    "ko": (r"(하루에|하루|매일|1일) ?(한|1) ?(번|회)", ["매일", "하루에"]),
    "ru": (r"\b(один|1) раз в (день|сутки)\b", ["каждый день", "ежедневно", "в день"]),
    "vi": (r"\b(một|1) lần (mỗi|một) ngày\b|\bmỗi ngày (một|1) lần\b|\bngày (một|1) lần\b", ["mỗi ngày", "hàng ngày", "hằng ngày"]),
    "fa": (r"(روزی|روزانه|هر روز) (یک|۱|1) ?بار|(یک|۱|1) ?بار (در|هر) روز", ["هر روز", "روزانه", "در روز"]),
}


def daily_twin(row: dict, rng: random.Random) -> dict | None:
    """Same meaning, same label, with the word for "once" left out."""
    if row["lang"] not in DAILY or full(row["spec"])["per_day"] != "1":
        return None
    pattern, plain = DAILY[row["lang"]]
    text, n = re.subn(pattern, rng.choice(plain), row["text"], count=1, flags=re.I)
    return {**row, "text": text} if n else None


# "Do not take 1 tablet twice a day" is not the same direction with a small change. It is not a direction to take anything.
NEGATE = {
    "en": (r"^(Take|Put|Apply|Inhale|Use|Give|Place|Swallow|Spray)\b", lambda m: "Do not " + m[0].lower()),
    "es": (r"^(Tome|Tomar|Ponga|Póngase|Aplique|Inhale|Use|Utilice|Administre|Coloque|Ingiera)\b", lambda m: "No " + m[0].lower()),
    "ru": (r"^(Принимайте|Принимать|Закапывайте|Наклеивайте|Вдыхайте|Используйте|Капайте|Рассасывайте)\b", lambda m: "Не " + m[0].lower()),
    "vi": (r"^(Uống|Nhỏ|Dùng|Hít|Dán|Ngậm|Xịt)\b", lambda m: "Không " + m[0].lower()),
    "zh": (r"(服用|口服|吸入|滴入|贴)", lambda m: "不要" + m[0]),
    "ko": (r"(하십시오|하세요)", lambda m: "하지 마십시오"),
    "fa": (r"(مصرف|میل|استفاده) (کنید|نمایید|شود)", lambda m: m[1] + (" نشود" if m[2] == "شود" else " نکنید")),
}


def negated(row: dict) -> dict | None:
    pattern, put = NEGATE[row["lang"]]
    text, n = re.subn(pattern, put, row["text"], count=1)
    return {**row, "text": text, "spec": None} if n else None


def batches(rows, tok, size, rng, shuffle=True):
    order = list(range(len(rows)))
    if shuffle:
        rng.shuffle(order)
        order = [i for k in range(0, len(order), size * 40)
                 for i in sorted(order[k : k + size * 40], key=lambda i: len(rows[i]["text"]))]
    chunks = [order[k : k + size] for k in range(0, len(order), size)]
    if shuffle:
        rng.shuffle(chunks)
    for c in chunks:
        enc = [tok.encode(rows[i]["text"])[0] for i in c]
        m = max(map(len, enc))
        ids = torch.tensor([e + [PAD] * (m - len(e)) for e in enc])
        lab = torch.tensor([[INDEX[s][v] for s, v in full(rows[i]["spec"] or {}).items()] for i in c])
        inside = torch.tensor([float(rows[i]["spec"] is not None) for i in c])
        yield ids, (ids != PAD).long(), lab, inside


@torch.no_grad()
def predict(model, rows, tok, size=128):
    model.eval()
    out, sc = [], []
    for ids, mask, _, _ in batches(rows, tok, size, random.Random(0), shuffle=False):
        with torch.autocast("cuda", torch.float16):
            lg, scope, _ = model(ids.cuda(), mask.cuda())
        out.append(torch.cat([x.softmax(-1) for x in split(lg.float())], -1).cpu())
        sc.append(scope.float().sigmoid().cpu())
    return torch.cat(out).numpy(), torch.cat(sc).numpy()


def exact(prob, rows) -> tuple[float, dict[str, float]]:
    ok = np.ones(len(rows), bool)
    per, k = {}, 0
    for s, n in zip(SLOTS, SIZES):
        want = np.array([INDEX[s][full(r["spec"])[s]] for r in rows])
        hit = prob[:, k : k + n].argmax(1) == want
        per[s] = float(hit.mean())
        ok &= hit
        k += n
    return float(ok.mean()), per


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--name", default="base")
    ap.add_argument("--epochs", type=int, default=6)
    ap.add_argument("--layers", type=int, default=12)
    ap.add_argument("--vocab", type=int, default=32000)
    ap.add_argument("--english", type=int, default=6000)
    ap.add_argument("--lr", type=float, default=1.2e-4)
    ap.add_argument("--seed", type=int, default=0)
    a = ap.parse_args()
    rng = random.Random(a.seed)
    torch.manual_seed(a.seed)
    t0 = time.time()

    rows, stats = load_adapted(sorted(RAW.glob("adapted_*.jsonl")))
    print("adaption corpus", stats)
    groups = sorted({r["group"] for r in rows})
    rng.shuffle(groups)
    held = set(groups[: max(1, len(groups) // 10)])
    dev = [r for r in rows if r["group"] in held]
    tr = [r for r in rows if r["group"] not in held] + english_rows(a.english, a.seed + 11)
    # The corpus is written in Simplified Chinese, but many labels are in Traditional.
    to_traditional = OpenCC("s2t").convert
    tr += [{**r, "text": t} for r in tr if r["lang"] == "zh" and (t := to_traditional(r["text"])) != r["text"] and rng.random() < 0.6]
    neg_path = DATA / "out_of_scope.json"
    neg = json.loads(neg_path.read_text(encoding="utf-8")) if neg_path.exists() else []
    neg = [{"text": n["text"], "lang": n["lang"], "spec": None} for n in neg if n["split"] == "train"]
    neg += [{"text": n["text"], "lang": n["lang"], "spec": None} for n in json.loads((DATA / "other_languages.json").read_text(encoding="utf-8"))
            if n["split"] == "train" and n["lang"] != "ja"]  # Japanese is spotted by its kana, in code
    gen = [{"text": t, "lang": l, "spec": None} for l in [*LANGS, "en"] for t in general(l, 500, 70000)]
    print(f"train {len(tr)} | dev {len(dev)} | negatives {len(neg)}+{len(gen)}")

    voc = build([r["text"] for r in tr + neg], BASE, a.vocab)
    tok = Tokenizer(voc["pieces"])
    enc = AutoModel.from_pretrained(BASE, add_pooling_layer=False)
    enc.embeddings.word_embeddings = nn.Embedding.from_pretrained(
        enc.embeddings.word_embeddings.weight[torch.tensor(voc["ids"])].clone(), freeze=False, padding_idx=PAD)
    enc.config.vocab_size = len(voc["ids"])
    enc.encoder.layer = enc.encoder.layer[: a.layers]
    enc.config.num_hidden_layers = a.layers
    model = Reader(enc, enc.config.hidden_size).cuda()

    head = [p for n, p in model.named_parameters() if not n.startswith("encoder")]
    opt = torch.optim.AdamW([{"params": model.encoder.parameters(), "lr": a.lr}, {"params": head, "lr": a.lr * 6}],
                            weight_decay=0.01)
    steps = a.epochs * math.ceil((len(tr) * 1.5 + len(neg) * 2 + len(gen)) / 64)
    sched = torch.optim.lr_scheduler.OneCycleLR(opt, [a.lr, a.lr * 6], total_steps=steps + 10, pct_start=0.1)
    scaler = torch.amp.GradScaler()
    ce = nn.CrossEntropyLoss(label_smoothing=0.03, reduction="none")
    for ep in range(a.epochs):
        model.train()
        aug = [x for r in rng.sample(tr, len(tr)) if (x := swap_digit(r, rng))][: len(tr) // 2]
        aug += [x for r in tr if rng.random() < 0.6 and (x := daily_twin(r, rng))]
        aug += [x for r in tr if rng.random() < 0.08 and (x := negated(r))]
        tot, n = 0.0, 0
        for ids, mask, lab, inside in batches(tr + aug + neg * 2 + gen, tok, 64, rng):
            ids, mask, lab, inside = ids.cuda(), mask.cuda(), lab.cuda(), inside.cuda()
            with torch.autocast("cuda", torch.float16):
                lg, scope, _ = model(ids, mask)
                per = sum(ce(x.float(), lab[:, i]) for i, x in enumerate(split(lg)))
                loss = (per * inside).sum() / inside.sum().clamp(min=1) + nn.functional.binary_cross_entropy_with_logits(
                    scope.float(), inside)
            opt.zero_grad(set_to_none=True)
            scaler.scale(loss).backward()
            scaler.unscale_(opt)
            nn.utils.clip_grad_norm_(model.parameters(), 1.0)
            scaler.step(opt)
            scaler.update()
            if sched.last_epoch < steps + 9:
                sched.step()
            tot, n = tot + loss.item(), n + 1
        p, s = predict(model, dev, tok)
        acc, per_slot = exact(p, dev)
        worst = sorted(per_slot.items(), key=lambda kv: kv[1])[:4]
        print(f"epoch {ep + 1} loss {tot / n:.3f} dev all-slots-right {acc:.4f} worst {worst} [{time.time() - t0:.0f}s]", flush=True)
    by_lang = {l: round(exact(p[[i for i, r in enumerate(dev) if r['lang'] == l]], [r for r in dev if r["lang"] == l])[0], 4)
               for l in sorted({r["lang"] for r in dev})}
    print("dev by language", by_lang)
    CKPT.mkdir(parents=True, exist_ok=True)
    torch.save({"state": model.state_dict(), "config": enc.config.to_dict(), "vocab": voc, "args": vars(a),
                "corpus": stats, "held": sorted(held), "dev_exact": acc, "dev_by_lang": by_lang}, CKPT / f"{a.name}.pt")


if __name__ == "__main__":
    main()
