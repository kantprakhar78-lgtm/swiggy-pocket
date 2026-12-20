import { addDays, dayOfMonth, daysInMonth, monthKey, monthStart } from "./dates";
import { rupees } from "./format";
import type { LedgerEntry, Pot } from "./types";

export interface DayTrack {
  date: string;
  spent: number;
  cumulative: number;
  /** Pro-rata budget line: (sum of pot limits / days in month) * day of month. */
  budgetLine: number;
  onTrack: boolean;
}

export interface StreakInfo {
  current: number;
  longest: number;
  days: DayTrack[];
}

/**
 * "On-track streak": consecutive days, ending today, on which the month's
 * cumulative spend stayed at or under the pro-rata budget line. A single
 * pricey day doesn't break it if you were under the line before it.
 */
export function onTrackStreak(pots: Pot[], ledger: LedgerEntry[], today: string): StreakInfo {
  const limit = pots.reduce((s, p) => s + p.monthlyLimit, 0);
  const perDay = limit / daysInMonth(today);
  const mk = monthKey(today);
  const byDay = new Map<string, number>();
  for (const e of ledger) {
    if (monthKey(e.date) !== mk || e.date > today) continue;
    byDay.set(e.date, (byDay.get(e.date) ?? 0) + e.amount);
  }

  const days: DayTrack[] = [];
  let cumulative = 0;
  for (let d = monthStart(today); d <= today; d = addDays(d, 1)) {
    const spent = rupees(byDay.get(d) ?? 0);
    cumulative = rupees(cumulative + spent);
    const budgetLine = rupees(perDay * dayOfMonth(d));
    days.push({ date: d, spent, cumulative, budgetLine, onTrack: cumulative <= budgetLine });
  }

  let longest = 0;
  let run = 0;
  for (const day of days) {
    run = day.onTrack ? run + 1 : 0;
    longest = Math.max(longest, run);
  }
  let current = 0;
  for (let i = days.length - 1; i >= 0 && days[i].onTrack; i--) current++;

  return { current, longest, days };
}
