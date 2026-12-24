import { describe, expect, test } from "vitest";
import { calm, expand, readable } from "../src/engine/prepare.ts";

describe("pharmacy shorthand", () => {
  test.each([
    ["1 tab PO BID", "Take 1 tablet by mouth twice a day"],
    ["2 caps q8h prn", "Take 2 capsules every 8 hours as needed"],
    ["Take 1 tab PO QHS", "Take 1 tablet by mouth at bedtime"],
    ["1 gtt OU TID", "Take 1 drop in both eyes 3 times a day"],
    ["Take 1 tablet twice a day.", "Take 1 tablet twice a day."],
    ["Tome 1 tableta al día.", "Tome 1 tableta al día."],
  ])("%s", (a, b) => expect(expand(a)).toBe(b));
});

test("labels printed in capitals are read as normal text", () => {
  expect(calm("TOME 1 TABLETA DOS VECES AL DÍA")).toBe("Tome 1 tableta dos veces al día");
  expect(calm("Tome 1 tableta. NO MASTIQUE.")).toBe("Tome 1 tableta. NO MASTIQUE.");
  expect(calm("每天一次,每次1片")).toBe("每天一次,每次1片");
});

test("text with no words is not a direction", () => {
  expect(readable("1 2 .")).toBe(false);
  expect(readable("Tome 1")).toBe(true);
  expect(readable("睡前")).toBe(true);
  expect(readable("1日2回1錠を服用してください。")).toBe(false);
  expect(readable("दिन में दो बार 1 गोली लें।")).toBe(false);
  expect(readable("Tomar ½ tableta, 5 µg")).toBe(true);
});
