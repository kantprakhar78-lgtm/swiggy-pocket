import { addDays, dayOfMonth, daysInMonth, monthKey, monthStart } from "./dates";
import { rupees } from "./format";
import type { LedgerEntry, Pot, PotId } from "./types";

/**
 * A day is ON TRACK when, after that day's orders, every pot still holds at
 * least this share of its normal daily amount (limit / days in month) for each
 * day left in the month. 0.5 = "you can still eat on half your usual budget".
 */
export const ON_TRACK_FLOOR_SHARE = 0.5;

export interface PotCheck {
  pot: PotId;
  label: string;
  left: number;
  /** What the pot must still hold for the rest of the month to count as on track. */
  needs: number;
  ok: boolean;
}

export interface DayTrack {
  date: string;
  spent: number;
  onTrack: boolean;
  /** Today with no order yet: not judged, and not counted in the streak. */
  pending: boolean;
  /** The pot closest to (or furthest below) its floor that day. */
  tightest: PotCheck;
}

export interface StreakInfo {
  current: number;
  longest: number;
  days: DayTrack[];
}

/**
 * Checks every pot at the end of `day`, with `extra` added to that day's spend
 * (the cart check uses it to ask "would this order keep me on track?").
 */
export function dayCheck(
  pots: Pot[],
  ledger: LedgerEntry[],
  day: string,
  extra?: { pot: PotId; amount: number },
): { onTrack: boolean; pots: PotCheck[]; tightest: PotCheck } {
  const mk = monthKey(day);
  const total = daysInMonth(day);
  const daysAfter = total - dayOfMonth(day);
  const checks = pots.map((p): PotCheck => {
    const spent =
      ledger.filter((e) => e.pot === p.id && monthKey(e.date) === mk && e.date <= day).reduce((s, e) => s + e.amount, 0) +
      (extra?.pot === p.id ? extra.amount : 0);
    const left = rupees(p.monthlyLimit - spent);
    const needs = rupees(((ON_TRACK_FLOOR_SHARE * p.monthlyLimit) / total) * daysAfter);
    return { pot: p.id, label: p.label, left, needs, ok: left >= needs && left >= 0 };
  });
  // Tightest = smallest headroom relative to the pot's size.
  const tightest = [...checks].sort((a, b) => (a.left - a.needs) / limitOf(pots, a.pot) - (b.left - b.needs) / limitOf(pots, b.pot))[0];
  return { onTrack: checks.every((c) => c.ok), pots: checks, tightest };
}

function limitOf(pots: Pot[], id: PotId): number {
  return pots.find((p) => p.id === id)?.monthlyLimit || 1;
}

/**
 * "On-track streak": consecutive on-track days ending today. Today only joins
 * the streak once it has an order (until then it is pending, not a break).
 */
export function onTrackStreak(pots: Pot[], ledger: LedgerEntry[], today: string): StreakInfo {
  const mk = monthKey(today);
  const byDay = new Map<string, number>();
  for (const e of ledger) {
    if (monthKey(e.date) !== mk || e.date > today) continue;
    byDay.set(e.date, (byDay.get(e.date) ?? 0) + e.amount);
  }

  const days: DayTrack[] = [];
  for (let d = monthStart(today); d <= today; d = addDays(d, 1)) {
    const spent = rupees(byDay.get(d) ?? 0);
    const check = dayCheck(pots, ledger, d);
    const pending = d === today && spent === 0;
    days.push({ date: d, spent, onTrack: check.onTrack, pending, tightest: check.tightest });
  }

  const judged = days.filter((d) => !d.pending);
  let longest = 0;
  let run = 0;
  for (const day of judged) {
    run = day.onTrack ? run + 1 : 0;
    longest = Math.max(longest, run);
  }
  let current = 0;
  for (let i = judged.length - 1; i >= 0 && judged[i].onTrack; i--) current++;

  return { current, longest, days };
}
