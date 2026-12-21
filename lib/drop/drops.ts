// Gate Drops: the Drop engine. Swiggy's MCP servers have no group-order,
// shared-cart or scheduled-delivery tool, so the social layer is SIMULATED
// (and labelled so on screen): the drop schedule, how many orders joined, the
// gang members in a drop, the Hostel Run. The money on top of it is
// deterministic, and the fee it shares out is a real Swiggy delivery fee.
//
// Privacy rule: a drop is a COUNT and nothing else. No names, initials,
// avatars, rooms or blocks exist here, so none can reach the screen.

import { addDays } from "../money/dates";
import { rupees } from "../money/format";

// ---------------------------------------------------------------------------
// Campus config (one per campus; this is the demo campus)
// ---------------------------------------------------------------------------

export interface DropSlot {
  id: "lunch" | "dinner" | "late";
  label: string;
  /** When the drop leaves for the gate, HH:MM IST. */
  time: string;
  note?: string;
  /** SIMULATED: how many orders a drop like this ends with by closing time. */
  usualOrders: number;
  /** SIMULATED: gang members (besides you) who usually order in this drop. */
  usualGang: number;
}

export interface CampusConfig {
  name: string;
  hostel: string;
  /** The one approved gate point. */
  gate: string;
  drops: DropSlot[];
  /** Orders one rider carries in a drop. */
  ordersPerRider: number;
  /** Hostel Run (Instamart): days of the week (0 = Sunday) and time. */
  runDays: number[];
  runTime: string;
  /** SIMULATED: hostelmates in a Hostel Run. */
  runHostelmates: number;
}

export const CAMPUS: CampusConfig = {
  name: "Example University",
  hostel: "Hostel 4, Example University, Mumbai",
  gate: "Main gate, Hostel 4",
  drops: [
    { id: "lunch", label: "Lunch drop", time: "13:30", usualOrders: 22, usualGang: 0 },
    { id: "dinner", label: "Dinner drop", time: "20:30", usualOrders: 14, usualGang: 2 },
    { id: "late", label: "Late drop", time: "22:15", note: "before curfew", usualOrders: 12, usualGang: 1 },
  ],
  ordersPerRider: 4,
  runDays: [2, 5], // Tuesday, Friday
  runTime: "19:30",
  runHostelmates: 21,
};

/** A drop closes this long before it leaves. */
export const CLOSE_BEFORE_MINUTES = 15;
/** Joining opens this long before a drop closes. */
export const OPEN_FOR_MINUTES = 150;
/** SIMULATED joins on screen: one every this many seconds, up to the drop's usual size. */
export const JOIN_EVERY_MS = 3000;

// ---------------------------------------------------------------------------
// Fee per person and riders
// ---------------------------------------------------------------------------

/** The fee never falls below this per person. */
export const DROP_FEE_FLOOR = 5;
/**
 * A gate drop is one scheduled run of riders to one gate. Its delivery cost is
 * a pool of this many single delivery fees (₹105.30 at a ₹39 fee), shared by
 * every order in it, so the fee each falls as the drop fills. The rest of what
 * separate orders would have paid is the delivery saving that funds it.
 */
export const DROP_POOL_FEES = 2.7;
/** "Next step" milestones: every this many orders. */
export const DROP_STEP = 10;
/** Used before there is a cart to read the real fee from (the test double's delivery fee). */
export const TYPICAL_DELIVERY_FEE = 39;

/**
 * What each order pays for delivery in a drop: the drop's pool (DROP_POOL_FEES
 * real delivery fees) split across the orders in it, rounded up to the rupee,
 * never below the floor and never more than ordering alone.
 * ₹39: 9 orders -> ₹12, 14 -> ₹8, 20 -> ₹6.
 */
export function dropFeePerPerson(deliveryFee: number, orders: number): number {
  if (!(deliveryFee > 0)) return 0;
  const n = Math.max(1, Math.floor(orders));
  const poolPaise = Math.round(deliveryFee * DROP_POOL_FEES * 100);
  return Math.min(deliveryFee, Math.max(DROP_FEE_FLOOR, Math.ceil(poolPaise / (n * 100))));
}

/** Riders a drop needs: bundles of at most CAMPUS.ordersPerRider orders. "14 orders · 4 riders instead of 14". */
export function ridersFor(orders: number, perRider = CAMPUS.ordersPerRider): number {
  return Math.max(1, Math.ceil(Math.max(1, orders) / perRider));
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

export interface LadderStep {
  joined: number;
  feeEach: number;
  riders: number;
  nextStep: { moreOrders: number; feeEach: number } | null;
}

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
  /** SIMULATED: orders in the drop right now (a count, never who), yours included once you join. */
  joined: number;
  /** You are in this drop. */
  you: boolean;
  /** The delivery fee being shared and where it came from. */
  deliveryFee: number;
  feeSource: "cart" | "typical";
  feeEach: number;
  riders: number;
  nextStep: { moreOrders: number; feeEach: number } | null;
  /**
   * SIMULATED joins still to come before closing, for the screen to count
   * through: other orders go from `from` to `to`, one every `everyMs`, and stop.
   */
  ticker: { from: number; to: number; everyMs: number; elapsedMs: number } | null;
  /** Fee, riders and next step for every count the ticker can reach (and one more, for you). */
  ladder: LadderStep[];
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
 * SIMULATED orders joined at the app's clock: most people join close to the
 * cut-off, so the count follows (time elapsed / joining window)^2 of the
 * drop's usual size. 7:45 pm, 8:30 pm dinner drop: 14 x 0.8^2 = 9.
 */
export function simulatedJoined(slot: DropSlot, day: string, nowMs: number): number {
  const close = at(day, minus(slot.time, CLOSE_BEFORE_MINUTES));
  const open = close - OPEN_FOR_MINUTES * 60_000;
  const p = Math.max(0, Math.min(1, (nowMs - open) / (close - open)));
  return Math.round(slot.usualOrders * p * p);
}

export interface DropsOptions {
  /** The drop you joined, if any. */
  joinedId?: string | null;
  /** Real ms since this visitor first saw today's drops: drives the on-screen joins. */
  elapsedMs?: number;
}

/** Other orders in an open drop after `elapsedMs` of simulated joins: from the clock's count up to the usual size (you included), then it stops. */
export function othersJoined(slot: DropSlot, day: string, nowMs: number, you: boolean, elapsedMs: number): { from: number; to: number; now: number } {
  const to = Math.max(0, slot.usualOrders - (you ? 1 : 0));
  const from = Math.min(to, simulatedJoined(slot, day, nowMs));
  const now = Math.min(to, from + Math.floor(Math.max(0, elapsedMs) / JOIN_EVERY_MS));
  return { from, to, now };
}

function ladderFor(fee: number, upTo: number): LadderStep[] {
  return Array.from({ length: upTo + 1 }, (_, i) => {
    const n = Math.max(1, i);
    return { joined: i, feeEach: dropFeePerPerson(fee, n), riders: ridersFor(n), nextStep: nextFeeStep(fee, n) };
  });
}

export function dropsAt(
  day: string,
  nowMs: number,
  fee: { amount: number; source: "cart" | "typical" },
  opts: DropsOptions = {},
  campus = CAMPUS,
): DropStatus[] {
  return campus.drops.map((slot) => {
    const closes = minus(slot.time, CLOSE_BEFORE_MINUTES);
    const closeMs = at(day, closes);
    const openMs = closeMs - OPEN_FOR_MINUTES * 60_000;
    const status = nowMs >= closeMs ? "closed" : nowMs < openMs ? "later" : "open";
    const you = opts.joinedId === slot.id;
    let joined: number;
    let ticker: DropStatus["ticker"] = null;
    if (status === "open") {
      const o = othersJoined(slot, day, nowMs, you, opts.elapsedMs ?? 0);
      joined = o.now + (you ? 1 : 0);
      ticker = { from: o.from, to: o.to, everyMs: JOIN_EVERY_MS, elapsedMs: Math.max(0, opts.elapsedMs ?? 0) };
    } else {
      joined = status === "closed" ? slot.usualOrders : 0;
    }
    const n = Math.max(1, joined);
    return {
      id: slot.id,
      label: slot.label,
      note: slot.note,
      gate: campus.gate,
      date: day,
      timeLabel: clockLabel(slot.time),
      closesLabel: clockLabel(closes),
      closesAt: new Date(closeMs).toISOString(),
      status,
      joined,
      you,
      deliveryFee: fee.amount,
      feeSource: fee.source,
      feeEach: dropFeePerPerson(fee.amount, n),
      riders: ridersFor(n),
      nextStep: nextFeeStep(fee.amount, n),
      ticker,
      ladder: ladderFor(fee.amount, slot.usualOrders + 1),
      simulated: true,
    };
  });
}

/** The next drop you can still join (open now), if any. */
export function nextOpenDrop(drops: DropStatus[]): DropStatus | null {
  return drops.find((d) => d.status === "open") ?? null;
}

export function slotById(id: string, campus = CAMPUS): DropSlot | undefined {
  return campus.drops.find((d) => d.id === id);
}

// ---------------------------------------------------------------------------
// After the drop leaves: riders and a simulated tracker
// ---------------------------------------------------------------------------

export interface DropDeparture {
  timeLabel: string;
  orders: number;
  riders: number;
  feeEach: number;
  deliveryFee: number;
  /** Which rider carries your order (bundles fill in joining order). */
  yourRider: number;
  /** SIMULATED tracker steps, in order. */
  steps: string[];
}

/** The drop as it leaves: "14 orders, 4 riders instead of 14". Your order rides with bundle ceil(position / 4). */
export function departure(slot: DropSlot, deliveryFee: number, position: number, campus = CAMPUS): DropDeparture {
  const orders = slot.usualOrders;
  const riders = ridersFor(orders);
  const yourRider = Math.min(riders, Math.max(1, Math.ceil(Math.max(1, position) / campus.ordersPerRider)));
  const steps = [
    `${riders} riders picking up`,
    ...Array.from({ length: riders }, (_, i) => `Rider ${i + 1} of ${riders} at the gate`),
    `All ${riders} riders delivered at ${campus.gate}`,
  ];
  return { timeLabel: clockLabel(slot.time), orders, riders, feeEach: dropFeePerPerson(deliveryFee, orders), deliveryFee, yourRider, steps };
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

/** "Tuesday 7:30 pm and Friday 7:30 pm" */
export function runSchedule(campus = CAMPUS): string {
  return campus.runDays.map((d) => `${WEEKDAYS[d]} ${clockLabel(campus.runTime)}`).join(" and ");
}

/**
 * "Usually needed" for the Hostel Run: the first few of the student's go-to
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
