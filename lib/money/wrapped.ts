import { monthKey, monthLabel } from "./dates";
import { summarise } from "./forecast";
import { rupees } from "./format";
import { onTrackStreak } from "./streaks";
import type { LedgerEntry, Pot, SavingKind } from "./types";

export interface WrappedStats {
  month: string; // YYYY-MM
  monthLabel: string;
  totalLimit: number;
  totalSpent: number;
  totalSaved: number;
  savedByKind: Record<SavingKind, number>;
  movesCount: Record<SavingKind, number>;
  ordersCount: number;
  /** Orders placed through Swiggy MCP this month (excludes sample history). */
  liveOrdersCount: number;
  currentStreak: number;
  longestStreak: number;
  onTrackDays: number;
  daysSoFar: number;
  potsLeft: { id: string; label: string; remaining: number; limit: number }[];
  /** Savings as a whole-number percentage of total spend + savings (what it would have cost). */
  savedPercent: number;
  /** Sample (simulated) history is part of these numbers. */
  includesSampleHistory: boolean;
}

const KINDS: SavingKind[] = ["swap", "coupon", "instamart", "hostel-split"];

export function wrappedStats(pots: Pot[], ledger: LedgerEntry[], today: string): WrappedStats {
  const mk = monthKey(today);
  const month = ledger.filter((e) => monthKey(e.date) === mk && e.date <= today);
  const savedByKind = Object.fromEntries(KINDS.map((k) => [k, 0])) as Record<SavingKind, number>;
  const movesCount = Object.fromEntries(KINDS.map((k) => [k, 0])) as Record<SavingKind, number>;

  for (const e of month) {
    for (const k of KINDS) {
      const v = e.savings?.[k];
      if (v && v > 0) {
        savedByKind[k] = rupees(savedByKind[k] + v);
        movesCount[k] += 1;
      }
    }
  }

  const totalSpent = rupees(month.reduce((s, e) => s + e.amount, 0));
  const totalSaved = rupees(KINDS.reduce((s, k) => s + savedByKind[k], 0));
  const summary = summarise(pots, ledger, today);
  const streak = onTrackStreak(pots, ledger, today);

  return {
    month: mk,
    monthLabel: monthLabel(today),
    totalLimit: summary.total.limit,
    totalSpent,
    totalSaved,
    savedByKind,
    movesCount,
    ordersCount: month.length,
    liveOrdersCount: month.filter((e) => e.source !== "sample").length,
    currentStreak: streak.current,
    longestStreak: streak.longest,
    onTrackDays: streak.days.filter((d) => !d.pending && d.onTrack).length,
    daysSoFar: streak.days.filter((d) => !d.pending).length,
    potsLeft: summary.pots.map((p) => ({ id: String(p.pot), label: p.label, remaining: p.remaining, limit: p.limit })),
    savedPercent: totalSpent + totalSaved > 0 ? Math.round((totalSaved / (totalSpent + totalSaved)) * 100) : 0,
    includesSampleHistory: month.some((e) => e.source === "sample"),
  };
}
