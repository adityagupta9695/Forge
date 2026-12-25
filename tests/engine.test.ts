/** The shipped model must agree with everything the website claims. Slow only on first load. */
import { beforeAll, describe, expect, test } from "vitest";
import { patientSlots } from "../src/engine/compare.ts";
import type { Reader } from "../src/engine/reader.ts";
import { parsePairs } from "../src/ui/csv.ts";
import { EXAMPLES, SHEET } from "../src/ui/examples.ts";
import { HERO } from "../src/ui/Hero.tsx";
import { loadReader } from "../bench/load.ts";

let reader: Reader;
beforeAll(async () => { reader = await loadReader(); }, 60_000);

describe("the hero shows real readings", () => {
  test.each(Object.entries(HERO))("%s", async (_, v) => {
    const [r] = await reader.read([`${v.before} once ${v.after}.`]);
    expect(r.slots).toMatchObject(v.slots);
  });
});

describe("every example gives the verdict it promises", () => {
  test.each(EXAMPLES)("$name", async ({ source, target, verdict }) => {
    const r = await reader.check(source, target);
    expect(r.verdict).toBe(verdict);
  }, 20_000);
  test("the word that changed the dose is “once”", async () => {
    const r = await reader.check(EXAMPLES[0].source, EXAMPLES[0].target);
    expect(r.headline).toBe("A patient would take 11 pills a day, not 1.");
    expect(r.findings[0].words).toContain("once");
  }, 20_000);
});

test("text that is not a dosing direction is marked as declined, so no dose is drawn for it", async () => {
  const [rash, dose] = await Promise.all([
    reader.check("Call your doctor if you get a rash.", "Llame a su médico si le sale un sarpullido."),
    reader.check("Take 1 tablet once a day.", "Tome 1 tableta una vez al día."),
  ]);
  expect(rash).toMatchObject({ verdict: "unsure", declined: true });
  expect(dose).toMatchObject({ verdict: "match", declined: false });
}, 20_000);

describe("a bare patch or drop is never mistaken for a pill", () => {
  const same: [string, string][] = [
    ["Apply 1 patch once a week.", "Aplique 1 parche en la piel una vez por semana."],
    ["Apply 1 patch every day.", "每天贴1片贴剂。"],
    ["Apply 1 patch every day.", "하루에 패치 1장을 붙이세요."],
    ["Use 2 drops every day.", "Use 2 gotas al día."],
    ["Use 2 drops every day.", "По 2 капли в день."],
    ["Use 2 drops every day.", "روزی دو قطره استفاده کنید."],
  ];
  test.each(same)("%s / %s is not rejected", async (a, b) => {
    expect((await reader.check(a, b, false)).verdict).not.toBe("mismatch");
  }, 20_000);
  const wrong: [string, string, string | null][] = [
    ["Apply 1 patch once a week.", "Tome 1 pastilla una vez por semana.", null],
    ["Take 1 tablet every day.", "Aplique 1 parche cada día.", "parche"],
    ["Take 5 drops twice a day.", "Tome 5 cucharadas dos veces al día.", "cucharadas"],
  ];
  test.each(wrong)("%s / %s is flagged", async (a, b, word) => {
    const r = await reader.check(a, b);
    expect(r.verdict).toBe("mismatch");
    const unit = r.findings.find((f) => f.id === "unit");
    expect(unit).toBeDefined();
    // No single word carries "pill" there, because the reader assumes pills when nothing else is named.
    if (word) expect(unit!.words).toEqual([word]);
  }, 20_000);
});

describe("a Korean tablespoon is a tablespoon", () => {
  test.each([
    ["Take 1 tablespoon at bedtime.", "match"], ["Take 1 teaspoon at bedtime.", "mismatch"],
  ])("%s", async (source, verdict) => {
    const r = await reader.check(source, "취침 전에 1 테이블스푼을 복용하세요.");
    expect(r.verdict).toBe(verdict);
    if (verdict === "mismatch") expect(r.findings[0]).toMatchObject({ id: "unit", patient: "tablespoon", words: ["테이블스푼"] });
  }, 20_000);
});

test("a health text about injections is still declined, not called a dangerous label", async () => {
  const r = await reader.check("Take 1 tablet twice a day.", "Pregunte a su médico si necesita una inyección contra la gripe.", false);
  expect(r).toMatchObject({ verdict: "unsure", declined: true });
}, 20_000);

test("“nửa” is marked as what is left of one and a half, not as a wrong word", async () => {
  const r = await reader.check("Take 1 and a half tablets in the morning.", "Hãy uống một nửa viên vào buổi sáng.");
  expect(r.findings[0]).toMatchObject({ id: "amount", words: ["nửa"], gap: "the 1 is missing" });
}, 20_000);

test("a spoon that became a cup is drawn as cups, not pills", async () => {
  const cup = await reader.check("Take 1 teaspoon every 8 hours.", "Tome 1 taza cada 8 horas.");
  const spoon = await reader.check("Take 1 teaspoon every 8 hours.", "Tome 1 cucharadita cada 8 horas.");
  expect(patientSlots(cup).unit).toBe("cup");
  expect(patientSlots(spoon).unit).toBe("teaspoon");
}, 20_000);

test("a report is plain data, so the worker can send it to the page", async () => {
  const r = await reader.check(EXAMPLES[0].source, EXAMPLES[0].target);
  expect(structuredClone(r)).toEqual(r);
}, 20_000);

test("no wrong row in the sample sheet is passed as a match", async () => {
  const wrong = /mỗi ngày\.$|杯|каждый день|بعد از ظهر|一半的|استفاده نکنید/;
  const rows = parsePairs(SHEET);
  expect(rows).toHaveLength(12);
  for (const { source, target } of rows) {
    const r = await reader.check(source, target, false);
    if (wrong.test(target)) expect.soft(r.verdict, `${source} => ${target}`).not.toBe("match");
    else expect.soft(r.verdict, `${source} => ${target}`).not.toBe("mismatch");
  }
}, 60_000);
