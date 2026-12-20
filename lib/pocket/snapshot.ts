import "server-only";
import { summarise } from "@/lib/money/forecast";
import { previousMonthDay, recapStats } from "@/lib/money/recap";
import { budgetStreak } from "@/lib/money/streaks";
import { nextHostelRun } from "./hostel";
import { orderPlacementEnabled } from "./flows";
import { loadState, nowMs, today } from "./state";

export async function pocketSnapshot() {
  const st = await loadState();
  const day = today();
  const summary = summarise(st.pots, st.ledger, day);
  const streak = budgetStreak(st.pots, st.ledger, day);
  const lastMonth = previousMonthDay(day);
  return {
    today: day,
    /** The app's clock (HH:MM IST): fixed for the demo, so the status bar matches the forecasts. */
    clock: new Date(nowMs() + 330 * 60_000).toISOString().slice(11, 16),
    setup: st.setup ?? null,
    pots: summary.pots,
    total: summary.total,
    limits: st.pots,
    /** Budget streak: whole weeks within every pot. This month, plus last month's for "last month: 4". */
    streak: {
      weeksOnBudget: streak.weeksOnBudget,
      weeks: streak.weeks,
      thisWeek: streak.thisWeek,
      lastMonth: budgetStreak(st.pots, st.ledger, lastMonth, day).weeksOnBudget,
    },
    recap: {
      last: recapStats(st.pots, st.ledger, lastMonth, day),
      this: recapStats(st.pots, st.ledger, day, day),
    },
    recent: [...st.ledger]
      .filter((e) => e.date <= day)
      .sort((a, b) => `${b.date} ${b.time ?? ""}`.localeCompare(`${a.date} ${a.time ?? ""}`))
      .slice(0, 8),
    hostelRun: { items: st.hostelRun.items, next: nextHostelRun(day, nowMs()) },
    flags: {
      orderPlacement: orderPlacementEnabled(),
      pinnedToday: !!process.env.POCKET_TODAY,
    },
  };
}

export type PocketSnapshot = Awaited<ReturnType<typeof pocketSnapshot>>;
