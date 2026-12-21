import "server-only";
import { setting } from "@/lib/env";
import { CAMPUS, nextHostelRun, runSchedule } from "./drops";
import { friendLabels } from "./gang";
import { orderPlacementEnabled } from "./flows";
import { journey } from "./session";
import { loadState, nowMs, today } from "./state";

/** What every screen needs: the app clock, the hostel, your gang, the drop you joined, flags. No money history. */
export async function appSnapshot() {
  const st = await loadState();
  const day = today();
  const j = journey();
  return {
    today: day,
    /** The app's clock (HH:MM IST): fixed for the demo, Saturday 19 Dec 2026, 7:45 pm. */
    clock: new Date(nowMs() + 330 * 60_000).toISOString().slice(11, 16),
    hostel: CAMPUS.hostel,
    gate: CAMPUS.gate,
    gang: st.gang ? { ...st.gang, members: friendLabels(st.gang.size) } : null,
    joinedDrop: j.joinedDrop ? { id: j.joinedDrop.id, time: j.joinedDrop.time } : null,
    hostelRun: { items: st.hostelRun.items, next: nextHostelRun(day, nowMs()), schedule: runSchedule() },
    flags: {
      orderPlacement: orderPlacementEnabled(),
      pinnedToday: !!setting("TODAY"),
    },
  };
}

export type AppSnapshot = Awaited<ReturnType<typeof appSnapshot>>;
