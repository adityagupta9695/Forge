import type { Verdict } from "../engine/types.ts";

/**
 * Every machine translation here is the unedited output of facebook/m2m100_418M (see data/mt_wild.json).
 * The official one is from the California Board of Pharmacy. tests/engine.test.ts checks each verdict.
 */
export const EXAMPLES: { name: string; source: string; target: string; verdict: Verdict; origin: string }[] = [
  {
    name: "Once means eleven", source: "Take 1 tablet once a day.", target: "Tome 1 tableta once al día.", verdict: "mismatch",
    origin: "Spanish. The English word “once” was left in place. In Spanish, “once” is the number eleven.",
  },
  {
    name: "Every other day", source: "Take 1 tablet every other day.", target: "每天服用一片药片。", verdict: "mismatch",
    origin: "Chinese, unedited output from an open translation model. It says every day, which doubles the dose.",
  },
  {
    name: "Teaspoon to cup", source: "Take 1 teaspoon every 8 hours.", target: "Tome 1 taza cada 8 horas.", verdict: "mismatch",
    origin: "Spanish, unedited output from the same model. A “taza” is a cup, which holds 48 teaspoons.",
  },
  {
    name: "One and a half", source: "Take 1 and a half tablets in the morning.", target: "Hãy uống một nửa viên vào buổi sáng.", verdict: "mismatch",
    origin: "Vietnamese, unedited output from the same model. The “one” is gone, so the patient takes half a tablet.",
  },
  {
    name: "Official label", source: "Take 1 pill in the morning and 1 pill at bedtime", target: "아침에 1 알 , 취침 전 1 알씩 복용하십시오", verdict: "match",
    origin: "Korean, translated by people and published by the California Board of Pharmacy.",
  },
  {
    name: "Not a dose", source: "Call your doctor if you get a rash.", target: "Llame a su médico si le sale un sarpullido.", verdict: "unsure",
    origin: "Spanish. The translation is right, but this isn’t a dosing direction, so Readback says so instead of guessing.",
  },
];

/** Real machine translations and official ones, mixed, the way a clinic's list would arrive. */
export const SHEET = `original,translation
Take 1 tablet once a day.,Tome 1 tableta una vez al día.
Take 1 tablet every other day.,Hãy uống 1 viên mỗi ngày.
Take 2 teaspoons 4 times a day.,每天服用2杯4次。
Take 1 capsule every 8 hours for 10 days.,Tome 1 cápsula cada 8 horas durante 10 días.
Take 1 tablet every other day in the morning.,Принимайте 1 таблетку каждый день утром.
Take 1 pill at bedtime,Принимать по 1 таблетке перед сном
Take 4 tablets once weekly.,Tome 4 comprimidos una vez por semana.
Take 1 tablet at noon.,یک قرص در بعد از ظهر مصرف کنید.
"Take 1 pill in the morning, 1 pill at noon and 1 pill at bedtime","Uống 1 viên vào buổi sáng, 1 viên vào buổi trưa, và 1 viên trước khi đi ngủ"
Take 1 and a half tablets in the morning.,早上服用一半的药片。
Take 1 pill in the morning,早上服一粒藥丸
Take 1 tablet once a day. Do not crush or chew.,1 قرص را یک بار در روز مصرف کنید و از آن استفاده نکنید.
`;
