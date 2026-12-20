// Hostel Mode. Swiggy's MCP servers have no group-order or scheduled-delivery
// tools, so the social layer here is SIMULATED (and labelled so in the UI):
// - who else in the hostel is ordering from a restaurant right now;
// - the twice-weekly Hostel Run slot.
// The money maths on top of it is deterministic, and the fee it splits is the
// real delivery charge from the live Swiggy cart.

import { addDays } from "../money/dates";
import { rupees } from "../money/format";

const NAMES = [
  "Aarav", "Ishita", "Kabir", "Meera", "Rohan", "Sana", "Vihaan", "Ananya", "Dev", "Tara",
  "Arjun", "Nisha", "Yash", "Riya", "Kunal", "Zoya",
];
const ROOMS = ["A-1", "A-2", "B-1", "B-3", "C-2", "C-4", "D-1"];

/** FNV-1a: a stable hash so the same restaurant + time window always shows the same group. */
function hash(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

export const JOIN_WINDOW_MINUTES = 10;

export interface HostelGroup {
  simulated: true;
  restaurantId: string;
  mates: Array<{ name: string; block: string; joinedMinutesAgo: number }>;
  /** When the shared order locks (end of the current 10-minute window). */
  closesAt: string;
  minutesLeft: number;
}

export function hostelGroup(restaurantId: string, nowMs: number): HostelGroup {
  const windowMs = JOIN_WINDOW_MINUTES * 60_000;
  const slot = Math.floor(nowMs / windowMs);
  const h = hash(`${restaurantId}:${slot}`);
  const count = 2 + (h % 4); // 2..5 hostelmates
  const mates = Array.from({ length: count }, (_, i) => {
    const k = hash(`${h}:${i}`);
    return {
      name: NAMES[k % NAMES.length],
      block: ROOMS[(k >>> 8) % ROOMS.length],
      joinedMinutesAgo: 1 + ((k >>> 16) % 8),
    };
  }).filter((m, i, all) => all.findIndex((x) => x.name === m.name) === i);
  const closes = (slot + 1) * windowMs;
  return {
    simulated: true,
    restaurantId,
    mates,
    closesAt: new Date(closes).toISOString(),
    minutesLeft: Math.max(1, Math.ceil((closes - nowMs) / 60_000)),
  };
}

export interface FeeSplit {
  deliveryFee: number;
  people: number;
  yourShare: number;
  youSave: number;
}

/** Splits the real delivery fee evenly, rounding your share up to the rupee. */
export function splitDeliveryFee(deliveryFee: number, mates: number): FeeSplit {
  const people = mates + 1;
  const yourShare = deliveryFee > 0 ? Math.ceil(deliveryFee / people) : 0;
  return { deliveryFee: rupees(deliveryFee), people, yourShare, youSave: rupees(Math.max(0, deliveryFee - yourShare)) };
}

/** Hostel Run slots: Tuesdays and Fridays, 7:30 pm at the hostel gate. */
export const HOSTEL_RUN_DAYS = [2, 5] as const; // getUTCDay(): Tue, Fri
export const HOSTEL_RUN_TIME = "7:30 pm";

export function nextHostelRun(today: string): { date: string; weekday: string; isToday: boolean } {
  for (let i = 0; i < 7; i++) {
    const d = addDays(today, i);
    const dow = new Date(`${d}T00:00:00Z`).getUTCDay();
    if ((HOSTEL_RUN_DAYS as readonly number[]).includes(dow)) {
      return { date: d, weekday: dow === 2 ? "Tuesday" : "Friday", isToday: i === 0 };
    }
  }
  throw new Error("unreachable");
}

/** SIMULATED: how many hostelmates have joined a given Hostel Run. */
export function hostelRunJoiners(runDate: string): number {
  return 8 + (hash(`run:${runDate}`) % 15);
}
