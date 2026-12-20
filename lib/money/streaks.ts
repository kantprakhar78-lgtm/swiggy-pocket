import { addDays, dayOfMonth, daysInMonth, monthEnd, monthKey, monthStart } from "./dates";
import { rupees } from "./format";
import type { LedgerEntry, Pot, PotId } from "./types";

// BUDGET STREAK: whole weeks (Monday to Sunday, inside one month) in which the
// student stayed within their pots. Never counts orders, so ordering more can
// never earn anything.
//
// A week is ON BUDGET when, at the end of it, no pot has spent more than its
// share of the month so far: spent(1st..Sunday) <= limit x days elapsed /
// days in the month. The month starts fresh on the 1st.

export interface PotPace {
  pot: PotId;
  label: string;
  spent: number;
  /** The most the pot could have spent by that day and still be on pace. */
  pace: number;
  ok: boolean;
}

export interface WeekCheck {
  start: string; // Monday
  end: string; // Sunday
  onBudget: boolean;
  pots: PotPace[];
}

export interface BudgetStreak {
  month: string; // YYYY-MM
  /** Whole weeks of the month that have finished (by `today`). */
  weeks: WeekCheck[];
  /** How many of those were on budget: "4 weeks on budget". */
  weeksOnBudget: number;
  /** Whole weeks in the whole month (finished or not). */
  wholeWeeksInMonth: number;
  /** The week `today` is in, if it is a whole week of this month: on pace so far? */
  thisWeek: (WeekCheck & { inProgress: true }) | null;
}

function isMonday(day: string): boolean {
  return new Date(`${day}T00:00:00Z`).getUTCDay() === 1;
}

/** Monday-to-Sunday weeks that lie entirely inside the month of `day`. */
export function wholeWeeks(day: string): Array<{ start: string; end: string }> {
  const out: Array<{ start: string; end: string }> = [];
  const last = monthEnd(day);
  for (let d = monthStart(day); d <= last; d = addDays(d, 1)) {
    if (isMonday(d) && addDays(d, 6) <= last) out.push({ start: d, end: addDays(d, 6) });
  }
  return out;
}

/** Month-to-date spend of each pot at the end of `day` (plus `extra`), against its pace. */
export function paceCheck(pots: Pot[], ledger: LedgerEntry[], day: string, extra?: { pot: PotId; amount: number }): PotPace[] {
  const mk = monthKey(day);
  return pots.map((p) => {
    const spent = rupees(
      ledger.filter((e) => e.pot === p.id && monthKey(e.date) === mk && e.date <= day).reduce((s, e) => s + e.amount, 0) +
        (extra?.pot === p.id ? extra.amount : 0),
    );
    const pace = rupees((p.monthlyLimit * dayOfMonth(day)) / daysInMonth(day));
    return { pot: p.id, label: p.label, spent, pace, ok: spent <= pace };
  });
}

export function weekCheck(pots: Pot[], ledger: LedgerEntry[], week: { start: string; end: string }): WeekCheck {
  const checks = paceCheck(pots, ledger, week.end);
  return { ...week, onBudget: checks.every((c) => c.ok), pots: checks };
}

/**
 * The weekly budget streak for the month of `day`, as of `asOf` (default: the
 * same day). Only weeks that ended before `asOf` count; pass a later `asOf`
 * for a finished month.
 */
export function budgetStreak(pots: Pot[], ledger: LedgerEntry[], day: string, asOf = day): BudgetStreak {
  const all = wholeWeeks(day);
  const weeks = all.filter((w) => w.end < asOf).map((w) => weekCheck(pots, ledger, w));
  const current = all.find((w) => w.start <= asOf && asOf <= w.end);
  return {
    month: monthKey(day),
    weeks,
    weeksOnBudget: weeks.filter((w) => w.onBudget).length,
    wholeWeeksInMonth: all.length,
    thisWeek: current ? { ...weekCheck(pots, ledger, current), inProgress: true } : null,
  };
}

/**
 * Cart check: with `extra` spent today, can this week still end on budget
 * (if nothing else is spent this week)? A week that runs past the month is
 * judged on the month's last day.
 */
export function keepsWeekOnBudget(pots: Pot[], ledger: LedgerEntry[], today: string, extra: { pot: PotId; amount: number }): boolean {
  const dow = new Date(`${today}T00:00:00Z`).getUTCDay(); // 0 = Sunday
  const sunday = addDays(today, (7 - dow) % 7);
  const end = sunday > monthEnd(today) ? monthEnd(today) : sunday;
  return paceCheck(pots, ledger, end, extra).every((c) => c.ok);
}
