import { addDays, monthEnd, monthKey, monthLabel, monthStart } from "./dates";
import { rupees } from "./format";
import { budgetStreak } from "./streaks";
import type { LedgerEntry, Pot, SavingKind } from "./types";

// Pocket Recap: what one month looked like. Every figure is added up from the
// ledger here; the breakdown always sums to the total.

export const SAVING_KINDS: SavingKind[] = ["swap", "coupon", "instamart", "drop"];

export interface RecapStats {
  month: string; // YYYY-MM
  monthLabel: string; // "November 2026"
  monthName: string; // "November"
  /** The month is over (a full Recap), or still running ("so far"). */
  complete: boolean;
  totalSaved: number;
  savedByKind: Record<SavingKind, number>;
  /** How many orders used each kind of move: swaps taken, coupons used... */
  movesCount: Record<SavingKind, number>;
  weeksOnBudget: number;
  /** Whole weeks that have ended (the denominator for "4 of 4 weeks"). */
  weeksCounted: number;
  totalSpent: number;
  totalLimit: number;
  ordersCount: number;
  /** Orders placed through Pocket (not sample history). */
  liveOrdersCount: number;
  /** Savings as a whole-number percentage of what it would have cost. */
  savedPercent: number;
  includesSampleHistory: boolean;
}

/** Recap for the month that contains `day`, as of `today` (only rows up to today count). */
export function recapStats(pots: Pot[], ledger: LedgerEntry[], day: string, today: string): RecapStats {
  const mk = monthKey(day);
  const rows = ledger.filter((e) => monthKey(e.date) === mk && e.date <= today);
  const savedByKind = Object.fromEntries(SAVING_KINDS.map((k) => [k, 0])) as Record<SavingKind, number>;
  const movesCount = Object.fromEntries(SAVING_KINDS.map((k) => [k, 0])) as Record<SavingKind, number>;
  for (const e of rows) {
    for (const k of SAVING_KINDS) {
      const v = e.savings?.[k];
      if (v && v > 0) {
        savedByKind[k] = rupees(savedByKind[k] + v);
        movesCount[k] += 1;
      }
    }
  }
  const totalSpent = rupees(rows.reduce((s, e) => s + e.amount, 0));
  const totalSaved = rupees(SAVING_KINDS.reduce((s, k) => s + savedByKind[k], 0));
  const streak = budgetStreak(pots, ledger, day, today);
  return {
    month: mk,
    monthLabel: monthLabel(day),
    monthName: monthLabel(day).split(" ")[0],
    complete: monthEnd(day) < today,
    totalSaved,
    savedByKind,
    movesCount,
    weeksOnBudget: streak.weeksOnBudget,
    weeksCounted: streak.weeks.length,
    totalSpent,
    totalLimit: pots.reduce((s, p) => s + p.monthlyLimit, 0),
    ordersCount: rows.length,
    liveOrdersCount: rows.filter((e) => e.source !== "sample").length,
    savedPercent: totalSpent + totalSaved > 0 ? Math.round((totalSaved / (totalSpent + totalSaved)) * 100) : 0,
    includesSampleHistory: rows.some((e) => e.source === "sample"),
  };
}

/** The previous month's day, for "Pocket Recap · November". */
export function previousMonthDay(today: string): string {
  return addDays(monthStart(today), -1);
}
