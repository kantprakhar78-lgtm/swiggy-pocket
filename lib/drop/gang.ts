// Gang Pass: the Drop engine's gang maths. The gang itself is SIMULATED
// (Swiggy has no friends or group tool): members are shown as "Friend 1…7",
// never by name, and the Student Rewards check is a labelled stand-in.
//
// Rule: when 3 or more of a gang order in the same drop, each of them gets
// 10% off their food, funded by the shared delivery trip.

import { dropFeePerPerson } from "./drops";

export const GANG_MIN = 4;
export const GANG_MAX = 8;
/** Gang members in one drop (you included) for the discount to apply. */
export const GANG_THRESHOLD = 3;
export const GANG_RATE = 0.1;

export interface Gang {
  /** Members including you: 4-8. */
  size: number;
  /** SIMULATED: "Verified via Student Rewards". */
  verified: boolean;
}

/** "Friend 1" … "Friend 7": the only way a member is ever shown. */
export function friendLabels(size: number): string[] {
  return Array.from({ length: Math.max(0, size - 1) }, (_, i) => `Friend ${i + 1}`);
}

export function clampGangSize(n: number): number {
  return Math.max(GANG_MIN, Math.min(GANG_MAX, Math.floor(Number(n) || GANG_MIN)));
}

export interface GangProgress {
  /** Gang members in this drop, you included when you've joined. */
  inDrop: number;
  /** In the drop once you join. */
  withYou: number;
  qualifies: boolean;
  qualifiesWithYou: boolean;
  rate: number;
}

/** friendsIn: SIMULATED count of your gang (not you) in the drop. */
export function gangProgress(gang: Gang | null, friendsIn: number, youIn: boolean): GangProgress | null {
  if (!gang) return null;
  const friends = Math.max(0, Math.min(gang.size - 1, Math.floor(friendsIn)));
  const inDrop = friends + (youIn ? 1 : 0);
  const withYou = friends + 1;
  return {
    inDrop,
    withYou,
    qualifies: inDrop >= GANG_THRESHOLD,
    qualifiesWithYou: withYou >= GANG_THRESHOLD,
    rate: GANG_RATE,
  };
}

/** 10% off the food, rounded to the rupee; 0 below the threshold. */
export function gangDiscountOn(food: number, membersInDrop: number): number {
  return membersInDrop >= GANG_THRESHOLD ? Math.round(Math.max(0, food) * GANG_RATE) : 0;
}

/**
 * Split-pay for a group cart: each share is what that person ordered plus an
 * equal share of the fees (from lib/money/onestop splitShares), minus the gang
 * discount on their food when the group is 3+ strong. In paise, so the
 * discounts add up exactly.
 */
export function withGangDiscount<T extends { items: number; total: number }>(shares: T[], applies: boolean): Array<T & { gangOff: number; pay: number }> {
  return shares.map((s) => {
    const off = applies ? Math.round(s.items * GANG_RATE) : 0;
    return { ...s, gangOff: off, pay: s.total - off };
  });
}

// ---------------------------------------------------------------------------
// Monthly gang recap
// ---------------------------------------------------------------------------

export interface GangDropRow {
  date: string;
  drop: "lunch" | "dinner" | "late";
  /** Gang members in that drop (a count). */
  members: number;
  /** Orders in the whole drop. */
  dropOrders: number;
  restaurant: string;
  /** The gang's food in that drop, after coupons. */
  food: number;
  deliveryFee: number;
}

export interface GangRecap {
  month: string;
  dropsTogether: number;
  /** Delivery fees the gang didn't pay thanks to the drops: members x (fee - fee each). */
  feesShared: number;
  gangDiscount: number;
  /** Most frequent restaurant in the gang's drops (ties: alphabetical). */
  topRestaurant: string | null;
  topRestaurantDrops: number;
  total: number;
}

export function gangRecap(rows: GangDropRow[], month: string): GangRecap {
  const inMonth = rows.filter((r) => r.date.startsWith(month));
  let fees = 0;
  let discount = 0;
  const byPlace = new Map<string, number>();
  for (const r of inMonth) {
    fees += r.members * (r.deliveryFee - dropFeePerPerson(r.deliveryFee, r.dropOrders));
    discount += gangDiscountOn(r.food, r.members);
    byPlace.set(r.restaurant, (byPlace.get(r.restaurant) ?? 0) + 1);
  }
  const top = [...byPlace.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0];
  return {
    month,
    dropsTogether: inMonth.length,
    feesShared: fees,
    gangDiscount: discount,
    topRestaurant: top?.[0] ?? null,
    topRestaurantDrops: top?.[1] ?? 0,
    total: fees + discount,
  };
}
