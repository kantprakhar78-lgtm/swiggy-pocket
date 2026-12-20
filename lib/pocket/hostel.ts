// Hostel Mode. Swiggy's MCP servers have no group-order or scheduled-delivery
// tools, so the social layer here is SIMULATED (and labelled so in the UI):
// - how many hostelmates are ordering from a restaurant right now (a count,
//   never who);
// - the twice-weekly Hostel Run slot.
// The money maths on top of it is deterministic, and the fee it splits is the
// real delivery charge from the live Swiggy cart.

import { addDays } from "../money/dates";
import { rupees } from "../money/format";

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
/** One rider carries at most this many orders from the same restaurant. */
export const RIDER_CAPACITY = 4;

/**
 * SIMULATED. Privacy rule: a group is a COUNT and nothing else. No names,
 * initials, avatars, rooms or blocks ever leave the server, because there are
 * none to leave: the type has no field for them.
 */
export interface HostelGroup {
  simulated: true;
  restaurantId: string;
  /** Orders in the group from this restaurant right now. */
  orders: number;
  /** Riders the group needs: ceil(orders / RIDER_CAPACITY). */
  riders: number;
  /** When the shared order locks (end of the current 10-minute window). */
  closesAt: string;
  minutesLeft: number;
}

export function ridersFor(orders: number): number {
  return Math.ceil(Math.max(0, orders) / RIDER_CAPACITY);
}

export function hostelGroup(restaurantId: string, nowMs: number): HostelGroup {
  const windowMs = JOIN_WINDOW_MINUTES * 60_000;
  const slot = Math.floor(nowMs / windowMs);
  // Stable per restaurant, so a recording shows the same group every take.
  const orders = 10 + (hash(restaurantId) % 8); // 10..17
  const closes = (slot + 1) * windowMs;
  return {
    simulated: true,
    restaurantId,
    orders,
    riders: ridersFor(orders),
    closesAt: new Date(closes).toISOString(),
    minutesLeft: Math.max(1, Math.ceil((closes - nowMs) / 60_000)),
  };
}

export interface FeeSplit {
  deliveryFee: number;
  /** Orders sharing your rider (and your fee): at most RIDER_CAPACITY. */
  ordersInBundle: number;
  /** deliveryFee / ordersInBundle, to the paisa. */
  yourShare: number;
  /** deliveryFee - yourShare, rounded down to the rupee (never overstated). */
  youSave: number;
}

/** Splits the real delivery fee across the orders in your rider bundle (max 4). */
export function splitDeliveryFee(deliveryFee: number, groupOrders: number): FeeSplit {
  const ordersInBundle = Math.max(1, Math.min(RIDER_CAPACITY, Math.floor(groupOrders)));
  const yourShare = deliveryFee > 0 ? rupees(deliveryFee / ordersInBundle) : 0;
  return {
    deliveryFee: rupees(deliveryFee),
    ordersInBundle,
    yourShare,
    youSave: Math.max(0, Math.floor(rupees(deliveryFee - yourShare))),
  };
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

/**
 * "Pocket suggests" for the Hostel Run: the first few of the student's go-to
 * Instamart items (Swiggy's your_go_to_items, most frequent first) that are in
 * stock and not already on the run list. Deterministic, no LLM.
 */
export function restockSuggestions<T extends { id: string; name: string; inStock?: boolean }>(
  goTo: T[],
  onList: Array<{ productId: string; name: string }>,
  n = 3,
): T[] {
  const taken = new Set(onList.flatMap((i) => [i.productId, i.name.toLowerCase()]));
  return goTo.filter((p) => p.inStock !== false && !taken.has(p.id) && !taken.has(p.name.toLowerCase())).slice(0, n);
}
