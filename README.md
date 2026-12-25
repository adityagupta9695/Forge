# Readback

**Checks a translated medicine label by reading it the way the patient will.**

![Readback flags "Tome 1 tableta once al día": a patient would take 11 pills a day, not 1](docs/img/check.png)

*Once* is an English word. It is also the Spanish word for eleven. Leave it in a translated label and "1 tablet once a day" becomes eleven tablets a day.

In a study of 76 Spanish labels from 13 pharmacy label programs, [half had errors](https://psnet.ahrq.gov/issue/accuracy-computer-generated-spanish-language-medicine-labels) (Sharif and Tse, *Pediatrics*, 2010). Translation has improved a lot since then, but the mistakes that remain are quiet ones. The sentence reads well and the dose is wrong.

Readback is for the person about to hand over that label: a pharmacist, a clinic nurse, or a volunteer who does not read the language.

## What it does

1. **Reads each side alone.** A small language model reads the original, then the translation. It never sees both together, so it cannot assume they agree.
2. **Writes down the facts.** Each reading fills the same 19-line form: how much, how often, which times, how long, which eye, what to avoid.
3. **Compares with plain code.** Ordinary rules compare the two forms and name the fact and the word that changed.
4. **Says when it isn't sure.** Shaky readings and text that is not a dosing direction go to a human translator.

Pharmacies already use this idea for risky medicines. Two people work out the dose separately, then compare.

It works in Spanish, Chinese, Korean, Russian, Vietnamese and Persian. The model is a 35 MB file that runs inside the browser, so label text never leaves the device and it keeps working offline.

![How Readback works](docs/architecture.svg)

## Does it work?

<!-- results:start -->
| Test | Method | Dangerous labels let through | Good labels rejected | Sent to a person |
|---|---|---|---|---|
| **Official human translations** | **Readback** | 0 of 1206 (0.0%) | 5 of 88 (5.7%) | 0.1% |
|  | Same digits on both sides | 56 of 1206 (4.6%) | 15 of 88 (17.0%) | 0.0% |
|  | Meaning similarity (LaBSE) | 107 of 1206 (8.9%) | 20 of 88 (22.7%) | 0.0% |
| **Unseen directions** | **Readback** | 0 of 462 (0.0%) | 1 of 470 (0.2%) | 0.0% |
|  | Gemini 3.5 Flash | 0 of 125 (0.0%) | 2 of 145 (1.4%) | 0.0% |
|  | Same digits on both sides | 110 of 462 (23.8%) | 103 of 470 (21.9%) | 0.0% |
|  | Meaning similarity (LaBSE) | 147 of 462 (31.8%) | 31 of 470 (6.6%) | 0.0% |
| **Real machine translations** | **Readback** | 5 of 42 (11.9%) | 2 of 178 (1.1%) | 13.2% |
|  | Same digits on both sides | 28 of 42 (66.7%) | 58 of 178 (32.6%) | 0.0% |
|  | Meaning similarity (LaBSE) | 41 of 42 (97.6%) | 4 of 178 (2.2%) | 0.0% |

Readback also declined 528 of 528 health texts that were not dosing directions. It takes under 50 ms per label on a laptop.
<!-- results:end -->

Each row is scored on the same pairs. "Let through" is the number that matters most: a dangerous label called fine. The full tables, by language and with every round, are in [docs/BENCHMARK.md](docs/BENCHMARK.md).

**The three tests**

- **Official human translations.** The California State Board of Pharmacy publishes 15 standard directions translated by people. Every direction is checked against every translation in the same language. None of those schedules appear in training.
- **Unseen directions.** New directions and wording from a different AI system than the training data. Each wrong label differs from the right one by a single fact.
- **Real machine translations.** Unedited output from an open translation model, with no planted errors. A fixed seed drew the directions, and the judgements were committed before Readback was run on them.

## What to know before trusting it

- **It is a prototype and a second check.** It is not a translator and not medical advice. No clinic has tested it.
- **It still misses real mistakes.** In the third test it let 5 of 42 through. Two had lost the amount or changed what a daily limit counts, one said "inhale 3 pots" for "3 puffs", and two moved noon to the afternoon. An earlier round let 12 of 44 through. That is why a match is not a green light on its own.
- **Zero misses in the second test needed a fix.** It first let 2 of 462 through, both on one Korean word for tablespoon. A rule now reads that word.
- **A large cloud model did slightly better.** Gemini 3.5 Flash missed none of the 125 wrong labels in its sample. That test was written and checked by other Gemini models, which may help it. Readback's case is that it is private, free, offline and close behind.
- **It reads fixed dosing directions only.** Tapers, sliding scales and discharge notes should be declined.
- **It cannot tell if a dose is right for a patient or a drug.** It only checks that two labels agree.
- **The machine translation set was judged with AI help**, not by certified translators.
- In the United States, [45 CFR 92.201](https://www.ecfr.gov/current/title-45/subtitle-A/subchapter-A/part-92/subpart-C/section-92.201) calls for a qualified human translator to review machine translation of critical text. Readback helps decide what that person should look at first.

More on the data, the training and the choices that could flatter these numbers: [docs/MODEL_AND_DATA.md](docs/MODEL_AND_DATA.md).

## Run it

You need Node 22 or newer. The trained model is in the repo, so there are no keys and nothing else to download.

```bash
npm install
npm run dev          # the site, at http://localhost:5173
npm test             # engine, rules, and a check that Python and TypeScript read alike
npm run benchmark    # rebuild every table above from data/pairs.json
npm run check -- "Take 1 tablet once a day." "Tome 1 tableta once al día."
```

The last command exits with 0 for a match, 1 for do not use and 3 for ask a translator, so it can guard a label pipeline.

## Deploy it

It is a static site with no server, database or environment variables.

- **Vercel:** import the repo and press Deploy. `vercel.json` sets the build, the security headers and the caching.
- **Anywhere else:** run `npm run build` and serve `dist/`.

## Train it again

You don't need this to use Readback, because the trained model is in the repo.

Training needs Python 3.12, an NVIDIA GPU (8 GB is enough) and an Adaption key. Copy `.env.example` to `.env` and fill in `ADAPTION_API_KEY`. The test sets are already in `data/`, so leave them as they are.

**1. Set up**

```bash
python -m venv .venv
source .venv/bin/activate          # Windows: .venv\Scripts\activate, then set PYTHONUTF8=1
pip install -r ml/requirements.txt
```

**2. Get everyday sentences from Tatoeba.** They are used to choose the vocabulary, and as examples of text that is not a direction.

```bash
mkdir -p ml/raw/tatoeba
for l in spa cmn kor rus vie pes eng; do
  curl -L -o ml/raw/tatoeba/$l.tsv.bz2 https://downloads.tatoeba.org/exports/per_language/$l/${l}_sentences.tsv.bz2
done
```

**3. Get training phrasings from Adaption.** The first three commands write the requests. `submit` shows the price, and only spends credits when you add `--go`. Both batches cost about 55 credits in total.

```bash
python ml/adaption_corpus.py plan
python ml/adaption_corpus.py plan --rows 500 --seed 8 --file plan2.jsonl
python ml/adaption_corpus.py topup --seed 21 --floor 24 --file plan2.jsonl
python ml/adaption_corpus.py submit --max-rows 1300 --go
python ml/adaption_corpus.py submit --file plan2.jsonl --max-rows 5000 --go
python ml/adaption_corpus.py fetch --id <dataset id>     # once for each batch, when it has finished
```

Don't run `plan` or `topup` again after submitting. Those files hold the correct answers for the text you paid for.

**4. Train, export and set the thresholds**

```bash
python ml/train.py --name final --epochs 5
python ml/export.py --name final
python ml/pairs.py
npx tsx bench/calibrate.ts         # export resets the confidence thresholds, and this sets them
```

**5. Score it**

```bash
python ml/baselines.py local
npm run benchmark
npm test
```

Adaption writes new text each time, so a retrained model will be close to this one but not identical.

<details>
<summary>Rebuilding the test sets</summary>

Only do this if you want new tests. The Gemini steps need `GEMINI_API_KEY`. Run them after step 3 and before step 4, so that training can leave out every schedule in the tests.

```bash
python ml/build_gold.py            # official translations
python ml/gemini_sets.py scope     # health texts that are not directions
python ml/gemini_sets.py test      # unseen directions
python ml/other_languages.py       # directions in languages it should decline
```

Then, in step 5, also run `python ml/baselines.py llm` before the benchmark to score Gemini on the new test.

The real machine translations come from `ml/mt_wild.py`. Their judgements in `ml/mt_review.py` belong to those exact sentences, so new translations have to be judged again by hand.

</details>

## Where things are

| Path | What is in it |
|---|---|
| `src/engine` | Tokenizer, reader, comparison rules. The same code runs in the browser, the command line and the benchmark |
| `src/ui` | The site |
| `ml` | Direction schema, data building, training, export, baselines |
| `data` | Test sets and baseline answers |
| `bench` | Scoring and threshold calibration |
| `public/model` | The trained model |

## Credits

The model starts from [multilingual-e5-small](https://huggingface.co/intfloat/multilingual-e5-small) (MIT). Training phrasings were written with [Adaption](https://adaptionlabs.ai) Adaptive Data. The off-topic text and the unseen test were written with Gemini. Official translations come from the [California State Board of Pharmacy](https://pharmacy.ca.gov/publications/translations.shtml). Real machine translations come from [M2M100](https://huggingface.co/facebook/m2m100_418M) (MIT).

[DoseGuard](https://devpost.com/software/doseguard) explored checking photographed prescriptions with cloud models and back-translation. Readback takes a different route: one small model on the device, a blind reading of each side, and published miss rates.

Code is under the [MIT License](LICENSE). Built by Aditya Gupta.
