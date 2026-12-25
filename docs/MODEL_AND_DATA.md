# Model and data

## The model

| | |
|---|---|
| Starts from | [intfloat/multilingual-e5-small](https://huggingface.co/intfloat/multilingual-e5-small), MIT licence |
| Changes | Vocabulary cut from 250,000 to 32,000 pieces. One attention query and one classifier per line of the form, plus one for "is this a dosing direction?" |
| Input | One text, in one language. Never both sides of a label |
| Output | A value and a confidence for each of 19 facts |
| Size | 34.1 million parameters, 35 MB |
| File | `public/model/reader.onnx`, int8 weights, runs on the CPU |

The 19 facts are amount, unit, times per day, hours between doses, every other day or weekly, four times of day (each with its own amount), only if needed, food, number of days, daily limit, route, side of the body, and four warnings (alcohol, driving, crushing, stopping early). They are defined in [`ml/spec.py`](../ml/spec.py).

Everything after the reading is plain code: [`compare.ts`](../src/engine/compare.ts) finds differences, [`rules.ts`](../src/engine/rules.ts) checks printed strengths, cups, patches, drops and leftover English, and [`numbers.ts`](../src/engine/numbers.ts) refuses any label with a number the form has no line for.

## Training text

Labels are correct by construction. The code first picks the facts, then asks for text that states them.

| Source | What it adds |
|---|---|
| Adaption Adaptive Data | 32,421 phrasings kept from 5,433 rows, about 5,000 or more in each of the six languages. One tenth is held out for tuning |
| Code | 6,000 English directions |
| Gemini | 1,210 health texts that are not dosing directions, so the model learns to decline |
| M2M100 | 912 directions in 19 languages the reader does not support, so it declines them |
| Tatoeba | 2,000 everyday sentences in English, Spanish, Chinese and Russian as further "not a direction" examples. All seven languages were used to choose the vocabulary |

Most directions come in pairs that differ by one fact, such as morning and bedtime. The model has to learn the fact, because everything else about the pair is the same.

A phrasing is dropped if it is in the wrong script, repeats another, or contains a number its facts do not explain. During training the code also makes these variants:

- a digit swapped, and the label changed with it
- "once a day" rewritten as plain "every day", with the same label
- Simplified Chinese rewritten in Traditional characters, with the same label
- "take" turned into "do not take", labelled as not a direction

Adaption also gives each dataset a general quality score. The first batch went from 9.0 before to 6.4 after. These rows are short lists of label phrasings and not chat answers, so that score was not used as a guide. The held-out tests were.

## Tests

| Set | Written by | Pairs | Overlap with training |
|---|---|---|---|
| Official | People, for the California State Board of Pharmacy | 1,294 (1,206 wrong) | None of its 15 schedules, in any language |
| Unseen | Gemini, then read back by a second Gemini model. Disagreements were dropped | 932 (462 wrong) | None of its schedules, in any language |
| Real translations, round 1 | M2M100, unedited | 336 (50 wrong) | Everyday directions, so some schedules overlap |
| Real translations, round 2 | M2M100, unedited | 220 (44 wrong) | Same as above |
| Not directions | Gemini, on topics kept out of training | 528 | None |
| Other languages | M2M100, in six languages kept out of training | 144 texts | None |

Confidence thresholds were chosen on held-out training groups only (`bench/calibrate.ts`), never on these sets.

## What could flatter these numbers

- **The English side is easier than it looks.** In the unseen test, the English originals come from the same code that writes the English training rows. Only the translations are new wording.
- **The official test is small and tidy.** It has 15 directions per language, scored against each other. Zero misses there does not mean zero misses in a clinic.
- **Round 1 of the real translations shaped the product.** The teaspoon-to-cup rule, the missing-unit rule and the "every day" rewrite were added after reading it. Round 2 was written and judged afterwards, and its judgements were committed before the reader was run on it. It let 12 of 44 through, and nothing was changed in response to it.
- **One rule was added after the final scoring.** Typing labels by hand showed that a bare "Apply 1 patch once a week" was read as a pill, so it matched "take 1 pill". None of the test sets could show this, because their patches always mention skin and their drops always mention an eye, ear or nose. Now the printed word for a patch or drops settles the form. This changed 1 of 3,310 verdicts, a correct catch in round 1, and none in round 2.
- **The unseen test shaped the training mix once.** It showed left and right confused in Vietnamese. That led to a count of every fact in every language and extra rows for the thin ones. No test text was used.
- **The official test caught one training mistake.** An early version declined Traditional Chinese, which is what the board publishes. That led to the Traditional variants above. No test text was used.
- **A person did not certify the judgements.** The real translations were judged by the project with AI help. In round 2, a line with a leftover English noun, such as "2 puffs", counts as unclear and is not scored.
- **The Gemini baseline saw a sample.** It judged 270 unseen pairs, not all 932, because of the free tier's daily limit. The test was also written and checked by other Gemini models.
- **"Once" is a constructed example.** The other mistakes on the site are unedited translator output.

## Limits

It has not been tested in a clinic or by certified translators. It does not cover tapers, sliding scales, or amounts outside the form such as 20 mL, which it sends to a person. It does not know whether a dose is safe. Please do not use it as the only check on a real label.
