import { describe, expect, test } from "vitest";
import { differences, judge } from "../src/engine/compare.ts";
import { ruleFindings, strengths } from "../src/engine/rules.ts";
import { dailyTotal, day, timesPerDay } from "../src/engine/schedule.ts";
import type { Meta, Reading, Slots } from "../src/engine/types.ts";
import { parsePairs, toCsv } from "../src/ui/csv.ts";
import { json } from "../bench/load.ts";

const meta = { ...json<Meta>("public/model/meta.json"), matchFloor: 0.9, mismatchFloor: 0.7, scopeFloor: 0.5 };
const names = Object.keys(meta.slots);
const reading = (s: Slots, confidence = 0.99, scope = 0.99): Reading => ({
  text: "", scope, slots: { ...Object.fromEntries(names.map((n) => [n, "none"])), ...s }, confidence: Object.fromEntries(names.map((n) => [n, confidence])),
});
const daily = { amount: "1", unit: "pill", per_day: "1" };

describe("schedule", () => {
  test("eleven times a day is eleven doses", () => {
    expect(day(reading({ ...daily, per_day: "11" }).slots)).toHaveLength(11);
    expect(dailyTotal(reading({ ...daily, per_day: "11" }).slots)).toBe(11);
  });
  test("each time of day keeps its own amount", () => {
    const s = reading({ amount: "varies", unit: "pill", morning: "2", bedtime: "1" }).slots;
    expect(day(s)).toEqual([{ hour: 8, units: 2 }, { hour: 22, units: 1 }]);
    expect(dailyTotal(s)).toBe(3);
  });
  test("every 8 hours is three doses", () => expect(timesPerDay(reading({ interval_h: "8" }).slots)).toBe(3));
});

describe("comparison", () => {
  const ids = (a: Slots, b: Slots) => differences(reading(a), reading(b)).filter((f) => f.severity !== "note").map((f) => f.id);
  test("identical readings have no findings", () => expect(ids(daily, daily)).toEqual([]));
  test("different wording for the same schedule is only a note", () => {
    expect(ids({ amount: "1", per_day: "3" }, { amount: "1", interval_h: "8" })).toEqual([]);
    expect(ids({ amount: "1", per_day: "1", bedtime: "1" }, { amount: "1", bedtime: "1" })).toEqual([]);
  });
  test("weekly becoming daily is critical", () => {
    const f = differences(reading({ amount: "4", cadence: "weekly" }), reading({ amount: "4", per_day: "1" }));
    expect(f[0]).toMatchObject({ id: "frequency", severity: "critical", prescribed: "once a week", patient: "once a day" });
  });
  test("swapped morning and bedtime amounts are caught", () => {
    expect(ids({ amount: "varies", morning: "2", bedtime: "1" }, { amount: "varies", morning: "1", bedtime: "2" })).toEqual(["amount_morning", "amount_bedtime"]);
  });
  test("a dropped or reversed warning is caught", () => {
    expect(ids({ ...daily, alcohol: "avoid" }, daily)).toEqual(["alcohol"]);
    expect(ids({ ...daily, alcohol: "avoid" }, { ...daily, alcohol: "allowed" })).toEqual(["alcohol"]);
  });
  test("eye and ear, left and right, teaspoon and tablespoon", () => {
    expect(ids({ amount: "1", route: "eye" }, { amount: "1", route: "ear" })).toEqual(["route"]);
    expect(ids({ amount: "1", side: "left" }, { amount: "1", side: "right" })).toEqual(["side"]);
    expect(ids({ amount: "1", unit: "teaspoon" }, { amount: "1", unit: "tablespoon" })).toEqual(["unit"]);
  });
  test("a missing drop or puff is reported, a missing word for pill is not", () => {
    expect(ids({ amount: "2", unit: "puff" }, { amount: "2" })).toEqual(["unit"]);
    expect(ids({ amount: "2", unit: "pill" }, { amount: "2" })).toEqual([]);
  });
  test("leaving out “by mouth” is not an error", () => expect(ids({ ...daily, route: "mouth" }, daily)).toEqual([]));
});

describe("verdict", () => {
  test("a match needs confidence in every fact", () => {
    expect(judge(reading(daily), reading(daily), meta).verdict).toBe("match");
    expect(judge(reading(daily), reading(daily, 0.6), meta).verdict).toBe("unsure");
  });
  test("a shaky difference goes to a person instead of being called", () => {
    expect(judge(reading(daily), reading({ ...daily, per_day: "2" }, 0.5), meta).verdict).toBe("unsure");
  });
  test("text that is not a direction is declined even when nothing differs", () => {
    expect(judge(reading(daily), reading(daily, 0.99, 0.1), meta).verdict).toBe("unsure");
  });
});

describe("exact rules", () => {
  test("strengths compare across scripts and digits", () => {
    expect(strengths("Take 500 mg")).toEqual(["500 mg"]);
    expect(strengths("服用500毫克")).toEqual(["500 mg"]);
    expect(strengths("۵۰۰ میلی‌گرم مصرف کنید")).toEqual(["500 mg"]);
    expect(strengths("Принимать 2,5 мг")).toEqual(["2.5 mg"]);
  });
  test("a lost zero is critical", () => {
    expect(ruleFindings("Take 500 mg once a day.", "Tome 50 mg una vez al día.")[0]).toMatchObject({ id: "strength", severity: "critical", patient: "50 mg" });
  });
  test("a spoon that became a cup is critical in every language", () => {
    for (const cup of ["Tome 1 taza cada 8 horas.", "每8小时喝1杯。", "8 시간마다 1 잔을 섭취하십시오.", "Hãy uống 1 tách mỗi 8 giờ.", "Принимайте 1 стакан.", "یک فنجان مصرف کنید."])
      expect(ruleFindings("Take 1 teaspoon every 8 hours.", cup)[0]).toMatchObject({ id: "cup", severity: "critical" });
    expect(ruleFindings("Take 5 mL with a full glass of water.", "Tome 5 ml con un vaso de agua.")).toEqual([]);
    expect(ruleFindings("Take 1 tablet with water.", "Tome 1 tableta con un vaso de agua.")).toEqual([]);
  });
  test("English left behind is reported, but Spanish “once” is not mistaken for it", () => {
    expect(ruleFindings("", "Tome 1 tablet cada día")[0]).toMatchObject({ id: "leftover", words: ["tablet"] });
    expect(ruleFindings("", "Tome 1 tableta once al día.")).toEqual([]);
  });
});

describe("sheets", () => {
  test("quoted commas, headers and tabs", () => {
    expect(parsePairs('source,translation\n"Take 1, then rest","Tome 1, luego descanse"')).toEqual([{ source: "Take 1, then rest", target: "Tome 1, luego descanse" }]);
    expect(parsePairs("Take 1\tTome 1")).toEqual([{ source: "Take 1", target: "Tome 1" }]);
  });
  test("exports cannot smuggle spreadsheet formulas", () => expect(toCsv([["=SUM(A1)"]])).toContain("\"'=SUM(A1)\""));
});
