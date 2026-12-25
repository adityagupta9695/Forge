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

Everything after the reading is plain code: [`compare.ts`](../src/engine/compare.ts) finds differences, [`rules.ts`](../src/engine/rules.ts) checks printed strengths, cups, spoons, patches, drops, stray injections and leftover English, and [`numbers.ts`](../src/engine/numbers.ts) refuses any label with a number the form has no line for.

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
| Real translations, round 3 | M2M100, unedited | 220 (42 wrong) | None of the held-out test schedules. Its directions come from the code that also writes training rows, so some schedules overlap |
| Not directions | Gemini, on topics kept out of training | 528 | None |
| Other languages | M2M100, in six languages kept out of training | 144 texts | None |

Confidence thresholds were chosen on held-out training groups only (`bench/calibrate.ts`), never on these sets.

## What could flatter these numbers

- **The English side is easier than it looks.** In the unseen test, the English originals come from the same code that writes the English training rows. Only the translations are new wording.
- **The official test is small and tidy.** It has 15 directions per language, scored against each other. Zero misses there does not mean zero misses in a clinic.
- **Rounds 1 and 2 of the real translations shaped the product.** The teaspoon-to-cup rule, the missing-unit rule and the "every day" rewrite were added after reading round 1. Round 2 was judged before the reader saw it, and let 12 of 44 through with 9 of 176 good labels rejected. Its mistakes then led to the injection rule, the lost-patch rule and a fix for "every 5 minutes", so it counts as development data now.
- **Round 3 is the clean one, and it is not a like-for-like repeat.** A fixed seed drew 36 directions from the generator and 4 from a list the form has no line for. The judgements were committed first, then the new rules, and only then was the reader run. It let 5 of 42 through and rejected 2 of 178 good labels. The engine from before those rules would have let 7 through, so most of the gap between rounds 2 and 3 comes from different directions, not from the rules. Nothing was changed in response to round 3.
- **The unseen test led to one rule.** It first let 2 of 462 through and rejected 5 of 470 good labels. Both misses and four of the rejections were the Korean loanword 테이블스푼, "tablespoon", which training had shown once. The printed spoon now settles the unit in every language, as it already did for patches and drops. Across all 32,421 training phrasings that rule never disagrees with the label.
- **One rule came from typing labels by hand.** Typing labels by hand showed that a bare "Apply 1 patch once a week" was read as a pill, so it matched "take 1 pill". None of the test sets could show this, because their patches always mention skin and their drops always mention an eye, ear or nose. Now the printed word for a patch or drops settles the form. This changed 1 of 3,310 verdicts, a correct catch in round 1.
- **The unseen test shaped the training mix once.** It showed left and right confused in Vietnamese. That led to a count of every fact in every language and extra rows for the thin ones. For Vietnamese, "left" went from no rows to 77. On 432 Vietnamese phrasings that neither version trained on, the share with all 19 facts right rose from 69% to 90%. No test text was used.
- **The official test caught one training mistake.** An early version declined Traditional Chinese, which is what the board publishes. That led to the Traditional variants above. No test text was used.
- **A person did not certify the judgements.** The real translations were judged by the project with AI help. In rounds 2 and 3, a line with a leftover English noun, such as "2 puffs", counts as unclear and is not scored.
- **The Gemini baseline saw a sample.** It judged 270 unseen pairs, not all 932, because of the free tier's daily limit. The test was also written and checked by other Gemini models.
- **The "once" label was written for this project.** The mistake itself is real: the [2010 study](https://psnet.ahrq.gov/issue/accuracy-computer-generated-spanish-language-medicine-labels) describes "once a day" being read as eleven times a day. Unless the site says otherwise, its other mistakes are unedited translator output.

## Known gaps

- Spanish "al atardecer" (at dusk) never appears in training, so an evening dose written that way is not read as evening. Persian "شب" can mean evening or bedtime, and the reader may pick the wrong one. In every label tried, both led to a rejection or a doubt, not to a missed error.
- "Noon" that became "afternoon" is sometimes read as the same time of day.
- A label that keeps its numbers but swaps a noun, such as "3 pots" for "3 puffs", can still pass.

## Limits

It has not been tested in a clinic or by certified translators. It does not cover tapers, sliding scales, or amounts outside the form such as 20 mL, which it sends to a person. It does not know whether a dose is safe. Please do not use it as the only check on a real label.
