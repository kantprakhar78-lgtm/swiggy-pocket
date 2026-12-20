import "server-only";
import { summarise } from "@/lib/money/forecast";
import { onTrackStreak } from "@/lib/money/streaks";
import { wrappedStats } from "@/lib/money/wrapped";
import { nextHostelRun } from "./hostel";
import { orderPlacementEnabled } from "./flows";
import { loadState, today } from "./state";

export async function pocketSnapshot() {
  const st = await loadState();
  const day = today();
  const summary = summarise(st.pots, st.ledger, day);
  const streak = onTrackStreak(st.pots, st.ledger, day);
  return {
    today: day,
    pots: summary.pots,
    total: summary.total,
    limits: st.pots,
    streak: { current: streak.current, longest: streak.longest, days: streak.days.slice(-14) },
    wrapped: wrappedStats(st.pots, st.ledger, day),
    recent: [...st.ledger].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0)).slice(0, 8),
    hostelRun: { items: st.hostelRun.items, next: nextHostelRun(day) },
    flags: { orderPlacement: orderPlacementEnabled(), pinnedToday: !!process.env.POCKET_TODAY },
  };
}

export type PocketSnapshot = Awaited<ReturnType<typeof pocketSnapshot>>;
