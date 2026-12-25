/** The shipped model must agree with everything the website claims. Slow only on first load. */
import { beforeAll, describe, expect, test } from "vitest";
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
