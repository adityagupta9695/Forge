import { beforeAll, describe, expect, test } from "vitest";
import { loadReader } from "../bench/load.ts";
import { isNumber, stated } from "../src/engine/numbers.ts";
import type { Reader } from "../src/engine/reader.ts";

describe("numbers a text states", () => {
  test.each([
    ["Tome 7,5 ml", [7.5]], ["۱ و ۱/۲ قرص", [0.5, 1]], ["每二十四小时三次", [24, 3]], ["吸入一点五喷", [1.5]], ["Tome seis tabletas", [6]],
    ["Take 500 mg", []], ["20 دقیقه", [20]], ["برای بیست و یک روز", []], ["Take 1 1/2 tablets", [1.5]],
  ])("%s", (text, want) => expect(stated(text)).toEqual(want));
});

test("an English word with no line is never compared as a number", () => {
  expect(["5", "2.5", "½"].every(isNumber)).toBe(true);
  expect(["minutes", "units", "month", "od"].some(isNumber)).toBe(false);
});

describe("a number the form has no line for is never waved through", () => {
  let reader: Reader;
  beforeAll(async () => { reader = await loadReader(); }, 60_000);
  test.each([
    ["Take 1 tablet every 3 hours.", "Tome 1 tableta cada 2 horas.", "not a match"],
    ["Take 20 mL at bedtime.", "Tome 30 ml a la hora de acostarse.", "not a match"],
    ["Take 6 tablets once a day.", "Tome 8 tabletas una vez al día.", "mismatch"],
    ["Take 20 mL at bedtime.", "Tome 20 ml a la hora de acostarse.", "unsure"],
    ["Take 1 tablet once a month.", "Tome 1 tableta una vez a la semana.", "unsure"],
    ["Take 5 tablets once a week.", "Tome seis tabletas una vez por semana.", "unsure"],
    ["Take 2 and a half tablets once a day.", "Tome 2 tabletas una vez al día.", "unsure"],
    ["Take 12 units before meals.", "Tome 15 unidades antes de las comidas.", "mismatch"],
    ["Take 12 units before meals.", "Tome 12 unidades antes de las comidas.", "unsure"],
    ["Inject 10 units once a day.", "Inyecte 10 unidades una vez al día.", "unsure"],
    ["Take 1 tablet every 45 minutes.", "Tome 1 tableta cada 45 minutos.", "unsure"],
    ["Take 1 tablet every 45 minutes.", "Tome 1 tableta cada 15 minutos.", "mismatch"],
  ])("%s / %s", async (source, target, verdict) => {
    const r = await reader.check(source, target, false);
    if (verdict === "not a match") expect(r.verdict).not.toBe("match");
    else expect(r.verdict).toBe(verdict);
  }, 20_000);
});
