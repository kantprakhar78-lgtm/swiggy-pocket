// Sample month for a hostel student so the forecast, streak and Wrapped have
// something to show before any real order. Every row is source: "sample" and
// the UI labels it as sample history.

import { dayOfMonth, monthKey } from "@/lib/money/dates";
import type { LedgerEntry, Pot, PotId, SavingKind } from "@/lib/money/types";

export const DEFAULT_POTS: Pot[] = [
  { id: "meals", label: "Meals", monthlyLimit: 4000 },
  { id: "treat", label: "Treat", monthlyLimit: 1500 },
  { id: "instamart", label: "Instamart", monthlyLimit: 1500 },
];

// [day, pot, amount, label, savings]. Tuned for "today" = 19 Dec: Meals and
// Instamart last the month, Treat runs out about six days early with ₹360 left,
// and the month is ~₹440 under the pro-rata line, so a ₹360 order keeps the
// on-track streak alive but a ₹480 one breaks it.
type Row = [number, PotId, number, string, Partial<Record<SavingKind, number>>?];
const BASE_ELAPSED = 18;
const ROWS: Row[] = [
  [1, "meals", 189, "Veg thali"],
  [2, "instamart", 312, "Maggi, bread, eggs"],
  [3, "meals", 249, "Chicken biryani"],
  [4, "treat", 420, "Pizza night (split with roommate)"],
  [5, "meals", 149, "Rajma chawal bowl"],
  [6, "meals", 159, "Masala dosa combo", { swap: 40 }],
  [8, "meals", 199, "Egg fried rice"],
  [9, "treat", 180, "Cold coffee + brownie"],
  [9, "instamart", 248, "Snacks restock"],
  [10, "meals", 169, "Chole bhature"],
  [11, "treat", 160, "Momos"],
  [12, "meals", 189, "Paneer thali", { coupon: 60 }],
  [13, "treat", 120, "Sundae", { instamart: 90 }],
  [14, "meals", 179, "Butter chicken bowl"],
  [15, "instamart", 320, "Toiletries"],
  [16, "meals", 169, "Dal khichdi", { coupon: 50 }],
  [17, "treat", 260, "Midnight Maggi + shake", { "hostel-split": 30 }],
  [18, "meals", 179, "Chicken roll x2"],
];

export function sampleLedger(today: string): LedgerEntry[] {
  const elapsed = dayOfMonth(today) - 1; // only days before today
  if (elapsed <= 0) return [];
  const scale = elapsed / BASE_ELAPSED;
  const mk = monthKey(today);
  return ROWS.map(([day, pot, amount, label, savings], i) => {
    const d = Math.min(elapsed, Math.max(1, Math.round(day * scale)));
    return {
      id: `sample-${i + 1}`,
      date: `${mk}-${String(d).padStart(2, "0")}`,
      pot,
      amount: Math.round(amount * Math.min(scale, 1.6)),
      label,
      source: "sample" as const,
      ...(savings ? { savings } : {}),
    };
  });
}
