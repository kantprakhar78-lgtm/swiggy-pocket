import { describe, expect, it } from "vitest";
import { summarise } from "@/lib/money/forecast";
import { previousMonthDay, recapStats } from "@/lib/money/recap";
import { budgetStreak, keepsWeekOnBudget } from "@/lib/money/streaks";
import { DEFAULT_POTS, LAST_MONTH_ROWS, THIS_MONTH_ROWS, sampleLedger } from "./seed";

const DAY = "2026-12-22";
const ledger = sampleLedger(DAY);

describe("seed matches the business deck on 22 Dec 2026", () => {
  it("has a ₹4,000 budget split 2,800 / 500 / 700", () => {
    expect(DEFAULT_POTS.map((p) => p.monthlyLimit)).toEqual([2800, 500, 700]);
  });

  it("uses student-sized orders of ₹120-260, some after 10 pm", () => {
    for (const [, , , amount] of [...LAST_MONTH_ROWS, ...THIS_MONTH_ROWS]) expect(amount >= 120 && amount <= 260).toBe(true);
    const late = THIS_MONTH_ROWS.filter(([, time]) => Number(time.slice(0, 2)) >= 22);
    expect(late.length).toBeGreaterThanOrEqual(3);
  });

  it("has spent 2,100 / 290 / 480 by 22 Dec (700 / 210 / 220 left)", () => {
    const s = summarise(DEFAULT_POTS, ledger, DAY);
    expect(s.pots.map((p) => [p.spent, p.remaining])).toEqual([
      [2100, 700],
      [290, 210],
      [480, 220],
    ]);
  });

  it("November Recap: ₹1,240 saved, 4 weeks on budget, computed from the rows", () => {
    const r = recapStats(DEFAULT_POTS, ledger, previousMonthDay(DAY), DAY);
    expect(r.monthName).toBe("November");
    expect(r.complete).toBe(true);
    expect(r.totalSaved).toBe(1240);
    expect(Object.values(r.savedByKind).reduce((a, b) => a + b, 0)).toBe(r.totalSaved);
    expect(r.weeksOnBudget).toBe(4);
    expect(r.weeksCounted).toBe(4);
  });

  it("December so far: 2 whole weeks finished, both on budget", () => {
    const s = budgetStreak(DEFAULT_POTS, ledger, DAY);
    expect(s.weeks.map((w) => [w.start, w.onBudget])).toEqual([
      ["2026-12-07", true],
      ["2026-12-14", true],
    ]);
    expect(s.weeksOnBudget).toBe(2);
  });

  it("the ₹260 combo keeps this week on budget; the ₹400 pizza doesn't", () => {
    expect(keepsWeekOnBudget(DEFAULT_POTS, ledger, DAY, { pot: "meals", amount: 260 })).toBe(true);
    expect(keepsWeekOnBudget(DEFAULT_POTS, ledger, DAY, { pot: "meals", amount: 400 })).toBe(false);
  });

  it("a budget streak never rewards ordering more", () => {
    const more = [...ledger, ...ledger.filter((e) => e.date.startsWith("2026-11")).map((e) => ({ ...e, id: `${e.id}-x` }))];
    expect(budgetStreak(DEFAULT_POTS, more, previousMonthDay(DAY), DAY).weeksOnBudget).toBeLessThanOrEqual(4);
  });
});
