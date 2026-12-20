// Hostel Drops. Swiggy's MCP servers have no group-order, shared-cart or
// scheduled-delivery tool, so the social layer is SIMULATED (and labelled so
// in the UI): how many orders have joined a drop, the drop and Hostel Run
// schedules, the friends in a group order. The money on top of it is
// deterministic, and the fee it shares out is a real Swiggy delivery fee.
//
// Privacy rule: a drop is a COUNT and nothing else. No names, initials,
// avatars, rooms or blocks exist here, so none can reach the screen.

import { addDays } from "../money/dates";
import { rupees } from "../money/format";

/** FNV-1a: a stable hash, so the same day always shows the same simulation. */
function hash(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

// ---------------------------------------------------------------------------
// Campus config (one per campus; this is the demo campus)
// ---------------------------------------------------------------------------

export interface DropSlot {
  id: "lunch" | "dinner" | "late";
  label: string;
  /** Drop time at the gate, HH:MM IST. */
  time: string;
  note?: string;
  /** SIMULATED: how many orders a drop like this usually ends with. */
  usualOrders: number;
}

export interface CampusConfig {
  name: string;
  /** The one approved gate point. */
  gate: string;
  drops: DropSlot[];
  /** Hostel Run (Instamart): days of the week (0 = Sunday) and time. */
  runDays: number[];
  runTime: string;
}

export const CAMPUS: CampusConfig = {
  name: "Example University",
  gate: "Main gate, Hostel 4",
  drops: [
    { id: "lunch", label: "Lunch drop", time: "13:30", usualOrders: 22 },
    { id: "dinner", label: "Dinner drop", time: "20:30", usualOrders: 17 },
    { id: "late", label: "Late drop", time: "22:15", note: "before curfew", usualOrders: 12 },
  ],
  runDays: [2, 5], // Tuesday, Friday
  runTime: "19:30",
};

/** A drop closes this long before it reaches the gate. */
export const CLOSE_BEFORE_MINUTES = 15;
/** Joining opens this long before a drop closes. */
const OPEN_FOR_MINUTES = 180;

// ---------------------------------------------------------------------------
// Fee per person
// ---------------------------------------------------------------------------

/** The fee never falls below this per person. */
export const DROP_FEE_FLOOR = 5;
/** A gate drop costs about this many single deliveries (one batched run of riders to one gate). */
export const DROP_TRIPS = 3;
/** "Next step" milestones: every this many orders. */
export const DROP_STEP = 10;
/**
 * Used before there is a cart to read the real fee from. In the hosted demo it
 * is the test double's delivery fee; the cart check always uses your cart's.
 */
export const TYPICAL_DELIVERY_FEE = 39;

/**
 * What each order pays for delivery on a drop: the real delivery fee, times
 * the trips a drop costs, shared by the orders joined, rounded to the rupee,
 * never below the floor and never more than ordering alone. The gap to the
 * real cost is "funded by delivery savings" (fewer trips).
 */
export function dropFeePerPerson(deliveryFee: number, orders: number): number {
  if (!(deliveryFee > 0)) return 0;
  const n = Math.max(1, Math.floor(orders));
  return Math.min(deliveryFee, Math.max(DROP_FEE_FLOOR, Math.round((DROP_TRIPS * deliveryFee) / n)));
}

/** The next milestone that lowers the fee: "6 more orders → ₹6 each". Null at the floor. */
export function nextFeeStep(deliveryFee: number, orders: number): { moreOrders: number; feeEach: number } | null {
  const now = dropFeePerPerson(deliveryFee, orders);
  for (let target = (Math.floor(orders / DROP_STEP) + 1) * DROP_STEP; target <= orders + 10 * DROP_STEP; target += DROP_STEP) {
    const fee = dropFeePerPerson(deliveryFee, target);
    if (fee < now) return { moreOrders: target - orders, feeEach: fee };
    if (fee <= DROP_FEE_FLOOR) return null;
  }
  return null;
}

// ---------------------------------------------------------------------------
// Drop schedule at a moment
// ---------------------------------------------------------------------------

export interface DropStatus {
  id: DropSlot["id"];
  label: string;
  note?: string;
  gate: string;
  date: string;
  /** "8:30 pm" */
  timeLabel: string;
  /** Joining closes 15 minutes before the drop: "8:15 pm". */
  closesLabel: string;
  closesAt: string; // ISO
  status: "open" | "closed" | "later";
  /** SIMULATED: orders joined so far (a count, never who). */
  joined: number;
  /** SIMULATED: where the count usually stops by closing time. */
  expected: number;
  /** The delivery fee being shared and where it came from. */
  deliveryFee: number;
  feeSource: "cart" | "typical";
  feeEach: number;
  nextStep: { moreOrders: number; feeEach: number } | null;
  simulated: true;
}

function at(day: string, hhmm: string): number {
  return Date.parse(`${day}T${hhmm}:00+05:30`);
}

/** "20:30" -> "8:30 pm" */
export function clockLabel(hhmm: string): string {
  const [h, m] = hhmm.split(":").map(Number);
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`;
}

function minus(hhmm: string, minutes: number): string {
  const [h, m] = hhmm.split(":").map(Number);
  const t = h * 60 + m - minutes;
  return `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
}

/**
 * SIMULATED join count: most people join close to the cut-off, so the count
 * follows (time elapsed / joining window)^2 of the drop's usual size.
 */
export function simulatedJoined(slot: DropSlot, day: string, nowMs: number): number {
  const close = at(day, minus(slot.time, CLOSE_BEFORE_MINUTES));
  const open = close - OPEN_FOR_MINUTES * 60_000;
  const p = Math.max(0, Math.min(1, (nowMs - open) / (close - open)));
  return Math.round(slot.usualOrders * p * p);
}

export function dropsAt(day: string, nowMs: number, fee: { amount: number; source: "cart" | "typical" }, campus = CAMPUS): DropStatus[] {
  return campus.drops.map((slot) => {
    const closes = minus(slot.time, CLOSE_BEFORE_MINUTES);
    const closeMs = at(day, closes);
    const openMs = closeMs - OPEN_FOR_MINUTES * 60_000;
    const joined = simulatedJoined(slot, day, nowMs);
    return {
      id: slot.id,
      label: slot.label,
      note: slot.note,
      gate: campus.gate,
      date: day,
      timeLabel: clockLabel(slot.time),
      closesLabel: clockLabel(closes),
      closesAt: new Date(closeMs).toISOString(),
      status: nowMs >= closeMs ? "closed" : nowMs < openMs ? "later" : "open",
      joined,
      expected: slot.usualOrders,
      deliveryFee: fee.amount,
      feeSource: fee.source,
      feeEach: dropFeePerPerson(fee.amount, Math.max(1, joined)),
      nextStep: nextFeeStep(fee.amount, Math.max(1, joined)),
      simulated: true,
    };
  });
}

/** The next drop you can still join (open now), if any. */
export function nextOpenDrop(drops: DropStatus[]): DropStatus | null {
  return drops.find((d) => d.status === "open") ?? null;
}

// ---------------------------------------------------------------------------
// Hostel Run (Instamart): twice a week at the same gate
// ---------------------------------------------------------------------------

export interface HostelRunSlot {
  date: string;
  weekday: string;
  isToday: boolean;
  time: string; // "7:30 pm"
  gate: string;
}

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** The next run that hasn't left yet. */
export function nextHostelRun(today: string, nowMs: number, campus = CAMPUS): HostelRunSlot {
  for (let i = 0; i < 8; i++) {
    const d = addDays(today, i);
    const dow = new Date(`${d}T00:00:00Z`).getUTCDay();
    if (!campus.runDays.includes(dow)) continue;
    if (i === 0 && nowMs >= at(d, campus.runTime)) continue; // today's run has left
    return { date: d, weekday: WEEKDAYS[dow], isToday: i === 0, time: clockLabel(campus.runTime), gate: campus.gate };
  }
  throw new Error("no Hostel Run day configured");
}

/** SIMULATED: how many hostelmates are in a given Hostel Run (a count only). */
export function hostelRunJoiners(runDate: string): number {
  return 10 + (hash(`hostel-run:${runDate}`) % 15); // 10..24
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

/**
 * Hostel Run fee comparison. Input: the bill lines of the real Instamart cart
 * (update_cart). Trip fees (delivery, small-order, late-night, surge) become
 * one drop at the gate, so each person pays the drop fee for them (the same
 * formula as food drops, SIMULATED run size). Per-order fees (handling,
 * platform, packaging) stay yours.
 */
const SHARED_FEE = /delivery|small.?(order|cart)|late.?night|surge|rain/i;
const PER_ORDER_FEE = /handling|platform|packaging|convenience/i;

export interface RunFeeLine {
  label: string;
  /** Instant delivery: what this cart pays alone. */
  amount: number;
  /** On the Hostel Run. */
  onRun: number;
  shared: boolean;
}

export interface RunFeeComparison {
  lines: RunFeeLine[];
  /** Orders on the run: you + the hostelmates in it. */
  people: number;
  aloneTotal: number;
  runTotal: number;
  /** aloneTotal - runTotal, rounded down to the rupee (never overstated). */
  youSave: number;
}

/** "₹25" -> 25, "FREE" -> 0, anything else -> null. */
function feeAmount(value: string): number | null {
  if (/free/i.test(value)) return 0;
  const m = value.replace(/,/g, "").match(/(?:₹|rs\.?)\s*(\d+(?:\.\d+)?)/i);
  return m ? Number(m[1]) : null;
}

export function compareRunFees(billLines: Array<{ label: string; value: string }>, people: number): RunFeeComparison {
  const n = Math.max(1, Math.floor(people));
  const lines: RunFeeLine[] = [];
  for (const l of billLines) {
    const shared = SHARED_FEE.test(l.label);
    if (!shared && !PER_ORDER_FEE.test(l.label)) continue; // item total, discounts...
    const amount = feeAmount(l.value);
    if (amount === null) continue;
    lines.push({ label: l.label, amount, onRun: shared ? dropFeePerPerson(amount, n) : amount, shared });
  }
  const aloneTotal = rupees(lines.reduce((s, l) => s + l.amount, 0));
  const runTotal = rupees(lines.reduce((s, l) => s + l.onRun, 0));
  return { lines, people: n, aloneTotal, runTotal, youSave: Math.max(0, Math.floor(rupees(aloneTotal - runTotal))) };
}
