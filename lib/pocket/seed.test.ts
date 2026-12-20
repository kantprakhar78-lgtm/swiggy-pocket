import { describe, expect, it } from "vitest";
import { summarise } from "@/lib/money/forecast";
import { onTrackStreak } from "@/lib/money/streaks";
import type { LedgerEntry } from "@/lib/money/types";
import { wrappedStats } from "@/lib/money/wrapped";
import { DEFAULT_POTS, SAMPLE_ROWS, sampleLedger } from "./seed";

const DAY = "2026-12-22";
const ledger = sampleLedger(DAY);
const order = (amount: number, savings?: LedgerEntry["savings"]): LedgerEntry => ({
  id: "hero",
  date: DAY,
  pot: "meals",
  amount,
  label: "Campus Pizza Lab",
  source: "swiggy-food-order",
  ...(savings ? { savings } : {}),
});

describe("seed matches the business deck on 22 Dec 2026", () => {
  it("has a ₹4,000 budget split 2,800 / 500 / 700", () => {
    expect(DEFAULT_POTS.map((p) => p.monthlyLimit)).toEqual([2800, 500, 700]);
  });

  it("uses student-sized orders of ₹120-260", () => {
    for (const [, , amount] of SAMPLE_ROWS) expect(amount >= 120 && amount <= 260).toBe(true);
  });

  it("has spent 2,100 / 290 / 480 by 22 Dec", () => {
    const s = summarise(DEFAULT_POTS, ledger, DAY);
    expect(s.pots.map((p) => [p.spent, p.remaining])).toEqual([
      [2100, 700],
      [290, 210],
      [480, 220],
    ]);
  });

  it("is on a 17-day streak before the demo order", () => {
    expect(onTrackStreak(DEFAULT_POTS, ledger, DAY).current).toBe(17);
  });

  it("the ₹260 combo makes it 18; the ₹400 pizza breaks it", () => {
    expect(onTrackStreak(DEFAULT_POTS, [...ledger, order(260)], DAY).current).toBe(18);
    expect(onTrackStreak(DEFAULT_POTS, [...ledger, order(400)], DAY).current).toBe(0);
  });

  it("Wrapped after the hero order: ₹1,240 saved, 18-day streak", () => {
    const w = wrappedStats(DEFAULT_POTS, [...ledger, order(260, { swap: 100, coupon: 40 })], DAY);
    expect(w.totalSaved).toBe(1240);
    expect(w.savedByKind).toEqual({ swap: 480, coupon: 460, instamart: 180, "hostel-split": 120 });
    expect(w.currentStreak).toBe(18);
  });
});
