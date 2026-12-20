// Sample month for a hostel student so the forecast, streak and Wrapped have
// something to show before any real order. Every row is source: "sample" and
// the UI labels it as sample history.
//
// Matches the business deck on the demo day, 22 Dec 2026 (rows dated before
// today only; nothing is scaled):
//   budget ₹4,000 = Meals ₹2,800 + Treat ₹500 + Instamart ₹700
//   spent by 22 Dec: Meals ₹2,100 (₹700 left), Treat ₹290 (₹210 left),
//                    Instamart ₹480 (₹220 left)
//   streak: Treat drops below its floor on 4 Dec, so 5-21 Dec = 17 on-track
//           days; the ₹260 combo order on 22 Dec makes it 18 (a ₹400 pizza
//           would leave Meals ₹300, under its ₹406.45 floor, and break it).
//   savings: ₹1,100 here + the hero order's swap (₹100) and coupon (₹40) =
//            ₹1,240 in Wrapped. The engine adds these up; nothing is hard-coded.

import { dayOfMonth, monthKey } from "@/lib/money/dates";
import type { LedgerEntry, Pot, PotId, SavingKind } from "@/lib/money/types";

export const DEFAULT_POTS: Pot[] = [
  { id: "meals", label: "Meals", monthlyLimit: 2800 },
  { id: "treat", label: "Treat", monthlyLimit: 500 },
  { id: "instamart", label: "Instamart", monthlyLimit: 700 },
];

// [day, pot, amount, label, savings]
type Row = [number, PotId, number, string, Partial<Record<SavingKind, number>>?];
export const SAMPLE_ROWS: Row[] = [
  [1, "meals", 180, "Veg thali", { "hostel-split": 30 }],
  [2, "meals", 160, "Rajma chawal bowl", { coupon: 80 }],
  [2, "instamart", 240, "Maggi, bread, eggs"],
  [3, "meals", 175, "Egg biryani", { swap: 90 }],
  [3, "treat", 130, "Brownie + shake", { instamart: 90 }],
  [4, "treat", 160, "Pizza night (split with roommate)", { "hostel-split": 30 }],
  [5, "meals", 190, "Paneer butter masala bowl", { coupon: 100 }],
  [6, "meals", 150, "Chole bhature", { swap: 100 }],
  [8, "meals", 210, "Chicken biryani", { "hostel-split": 30 }],
  [9, "meals", 140, "Masala dosa", { coupon: 60 }],
  [11, "meals", 185, "Butter chicken bowl", { swap: 90 }],
  [12, "meals", 165, "Dal khichdi", { coupon: 80 }],
  [14, "meals", 200, "Chicken thali", { swap: 100 }],
  [15, "instamart", 240, "Toiletries + snacks", { instamart: 90 }],
  [16, "meals", 170, "Paneer kathi roll x2", { "hostel-split": 30 }],
  [18, "meals", 175, "Chicken roll + momos", { coupon: 100 }],
];

export function sampleLedger(today: string): LedgerEntry[] {
  const mk = monthKey(today);
  return SAMPLE_ROWS.flatMap(([day, pot, amount, label, savings], i) =>
    day < dayOfMonth(today)
      ? [
          {
            id: `sample-${i + 1}`,
            date: `${mk}-${String(day).padStart(2, "0")}`,
            pot,
            amount,
            label,
            source: "sample" as const,
            ...(savings ? { savings } : {}),
          },
        ]
      : [],
  );
}
