// Seeded sample history for the demo hostel, labelled SAMPLE DATA on screen.
// Counts only: an order is a day, an hour, a restaurant and an anonymous
// student number. Nothing here names anyone.
//
// The deck's picture: about 60 students in Hostel 4; most orders come from a
// few brands; the busiest windows are Saturday 8–9 pm and 10 pm–12 am.

import { addDays } from "../money/dates";
import type { GangDropRow } from "./gang";
import type { HostelOrder } from "./insights";

export const HOSTEL_STUDENTS = 60;

/** Restaurants in the test double, weighted like a real hostel's orders (two meal-box brands lead). */
const BRANDS: Array<[string, number]> = [
  ["Meal Box Co.", 30],
  ["Bowl Street", 24],
  ["Campus Bites", 12],
  ["Hostel Gate Biryani Co.", 9],
  ["Campus Pizza Lab", 8],
  ["Night Owl Cafe", 6],
  ["Roll Junction", 5],
  ["Punjabi Tadka", 4],
  ["Dum Pukht Express", 2],
];

/** Orders per hour on an ordinary day, and on a Saturday. */
const WEEKDAY_HOURS: Record<number, number> = { 13: 2, 14: 1, 20: 3, 21: 2, 22: 2, 23: 2, 0: 1 };
const SATURDAY_HOURS: Record<number, number> = { 0: 2, 13: 3, 14: 2, 19: 3, 20: 10, 21: 4, 22: 8, 23: 8 };
/** Sunday..Friday scale on WEEKDAY_HOURS. */
const DAY_SCALE = [1.2, 0.8, 0.8, 0.9, 0.9, 1.2];

/** mulberry32: a tiny seeded PRNG, so the sample is the same on every run. */
function prng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The 4 weeks of orders before `today` (exclusive). */
export function hostelOrders(today: string, weeks = 4): HostelOrder[] {
  const rand = prng(20261219);
  const total = BRANDS.reduce((s, [, w]) => s + w, 0);
  const pick = () => {
    let x = rand() * total;
    for (const [name, w] of BRANDS) if ((x -= w) < 0) return name;
    return BRANDS[0][0];
  };
  const rows: HostelOrder[] = [];
  let n = 0;
  for (let i = weeks * 7; i >= 1; i--) {
    const date = addDays(today, -i);
    const dow = new Date(`${date}T00:00:00Z`).getUTCDay();
    const hours = dow === 6 ? SATURDAY_HOURS : WEEKDAY_HOURS;
    const scale = dow === 6 ? 1 : DAY_SCALE[dow];
    for (const [h, w] of Object.entries(hours)) {
      const count = Math.round(w * scale);
      for (let k = 0; k < count; k++) rows.push({ date, hour: Number(h), restaurant: pick(), student: (n++ * 7) % HOSTEL_STUDENTS });
    }
  }
  return rows;
}

/**
 * Your gang's drops this month (December 2026, before the demo day). The
 * recap card adds these up; the numbers on it are computed, not typed in.
 */
export const GANG_DROPS: GangDropRow[] = [
  { date: "2026-12-02", drop: "dinner", members: 3, dropOrders: 14, restaurant: "Meal Box Co.", food: 612, deliveryFee: 39 },
  { date: "2026-12-04", drop: "late", members: 3, dropOrders: 11, restaurant: "Night Owl Cafe", food: 498, deliveryFee: 39 },
  { date: "2026-12-05", drop: "dinner", members: 4, dropOrders: 16, restaurant: "Campus Bites", food: 905, deliveryFee: 39 },
  { date: "2026-12-08", drop: "dinner", members: 3, dropOrders: 13, restaurant: "Meal Box Co.", food: 587, deliveryFee: 39 },
  { date: "2026-12-11", drop: "dinner", members: 3, dropOrders: 15, restaurant: "Bowl Street", food: 640, deliveryFee: 39 },
  { date: "2026-12-12", drop: "late", members: 4, dropOrders: 12, restaurant: "Campus Bites", food: 820, deliveryFee: 39 },
  { date: "2026-12-13", drop: "lunch", members: 3, dropOrders: 20, restaurant: "Meal Box Co.", food: 560, deliveryFee: 39 },
  { date: "2026-12-16", drop: "dinner", members: 5, dropOrders: 14, restaurant: "Meal Box Co.", food: 1035, deliveryFee: 39 },
  { date: "2026-12-18", drop: "dinner", members: 3, dropOrders: 14, restaurant: "Bowl Street", food: 612, deliveryFee: 39 },
];
