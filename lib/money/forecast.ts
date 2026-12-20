import { addDays, dayOfMonth, daysBetween, daysInMonth, monthEnd, monthKey } from "./dates";
import { rupees } from "./format";
import type { LedgerEntry, Pot, PotId } from "./types";

export interface PotForecast {
  pot: PotId | "all";
  label: string;
  limit: number;
  spent: number;
  remaining: number;
  /** Share of the limit already spent, 0..1+ */
  usedRatio: number;
  /** Average spend per day so far this month (today counts as a day). */
  dailyBurn: number;
  /** What can be spent per day from today to month end without running out. */
  safeDailySpend: number;
  daysLeftInMonth: number; // including today
  /** null when the pot lasts the whole month. */
  runsOutOn: string | null;
  /** runsOutOn is today (empty already, or less left than a day's usual spend). */
  runsOutToday: boolean;
  /** Days between running out and month end (0 if it lasts). */
  daysShort: number;
  lastsWholeMonth: boolean;
  /** Projected leftover at month end at the current pace (negative = shortfall). */
  projectedMonthEnd: number;
}

export function spentInMonth(ledger: LedgerEntry[], pot: PotId | "all", today: string): number {
  const mk = monthKey(today);
  return rupees(
    ledger
      .filter((e) => monthKey(e.date) === mk && e.date <= today && (pot === "all" || e.pot === pot))
      .reduce((s, e) => s + e.amount, 0),
  );
}

/**
 * Forecast for one pot. Pure function of (pot, ledger, today[, extra spend today]).
 * `extraToday` lets the cart check ask "what if I place this order now?".
 */
export function forecastPot(pot: Pot, ledger: LedgerEntry[], today: string, extraToday = 0): PotForecast {
  return forecastAmounts(pot.id, pot.label, pot.monthlyLimit, spentInMonth(ledger, pot.id, today) + extraToday, today);
}

export function forecastAmounts(
  id: PotId | "all",
  label: string,
  limit: number,
  spentRaw: number,
  today: string,
): PotForecast {
  const spent = rupees(spentRaw);
  const remaining = rupees(limit - spent);
  const elapsed = dayOfMonth(today);
  const total = daysInMonth(today);
  const daysLeftInMonth = total - elapsed + 1;
  const dailyBurn = rupees(spent / elapsed);
  const safeDailySpend = rupees(Math.max(0, remaining) / daysLeftInMonth);
  // Pace for the days after today.
  const projectedMonthEnd = rupees(remaining - dailyBurn * (total - elapsed));

  let runsOutOn: string | null = null;
  if (remaining <= 0) {
    runsOutOn = today;
  } else if (dailyBurn > 0) {
    const daysCovered = Math.floor(remaining / dailyBurn);
    const date = addDays(today, daysCovered);
    if (date < monthEnd(today)) runsOutOn = date;
  }
  const daysShort = runsOutOn ? daysBetween(runsOutOn, monthEnd(today)) : 0;

  return {
    pot: id,
    label,
    limit,
    spent,
    remaining,
    usedRatio: limit > 0 ? spent / limit : 0,
    dailyBurn,
    safeDailySpend,
    daysLeftInMonth,
    runsOutOn,
    runsOutToday: runsOutOn === today,
    daysShort,
    lastsWholeMonth: runsOutOn === null,
    projectedMonthEnd,
  };
}

export interface PocketSummary {
  today: string;
  pots: PotForecast[];
  total: PotForecast;
}

export function summarise(pots: Pot[], ledger: LedgerEntry[], today: string): PocketSummary {
  const forecasts = pots.map((p) => forecastPot(p, ledger, today));
  const limit = pots.reduce((s, p) => s + p.monthlyLimit, 0);
  const total = forecastAmounts("all", "All pots", limit, spentInMonth(ledger, "all", today), today);
  return { today, pots: forecasts, total };
}
