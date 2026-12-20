// Sample history for a hostel student, so the pots, the budget streak and the
// Recap have something to show before any real order. Every row is
// source: "sample" and the UI labels it as sample data. Nothing below is a
// total: the engine adds the rows up.
//
// Matches the business deck on the demo day, 22 Dec 2026, 8:00 pm:
//   budget ₹4,000 = Meals ₹2,800 + Treat ₹500 + Instamart ₹700
//   December so far (1-21 Dec): Meals ₹2,100 (₹700 left), Treat ₹290
//     (₹210 left), Instamart ₹480 (₹220 left). Both whole weeks so far
//     (7-13, 14-20 Dec) end on budget; 21 Dec is a heavy day.
//   November (the last full month): ₹1,240 saved (swaps ₹420, coupons ₹460,
//     Instamart instead ₹200, drop fees ₹160) and all 4 whole weeks
//     (2-8, 9-15, 16-22, 23-29 Nov) on budget.
// Orders are student-sized (₹120-₹260); the ones after 10 pm are late-night.

import { addDays, dayOfMonth, monthKey, monthStart } from "@/lib/money/dates";
import type { LedgerEntry, MonthSetup, Pot, PotId, SavingKind } from "@/lib/money/types";

export const DEFAULT_POTS: Pot[] = [
  { id: "meals", label: "Meals", monthlyLimit: 2800 },
  { id: "treat", label: "Treat", monthlyLimit: 500 },
  { id: "instamart", label: "Instamart", monthlyLimit: 700 },
];

/** Pre-fill for "Set up your month": allowance on the 1st, half of it for food. */
export const DEFAULT_SETUP: MonthSetup = { allowance: 8000, arrivesOnDay: 1, foodBudget: 4000 };

// [day, time, pot, amount, label, savings]
type Row = [number, string, PotId, number, string, Partial<Record<SavingKind, number>>?];

/** The month before the demo month: a good one. */
export const LAST_MONTH_ROWS: Row[] = [
  [1, "13:10", "meals", 180, "Veg thali", { drop: 20 }],
  [2, "19:40", "instamart", 180, "Maggi, bread, eggs"],
  [3, "20:30", "meals", 160, "Rajma chawal bowl", { coupon: 80 }],
  [5, "13:20", "meals", 190, "Paneer butter masala bowl", { swap: 90, drop: 20 }],
  [6, "23:15", "treat", 130, "Brownie + shake", { instamart: 100 }],
  [7, "20:45", "meals", 175, "Egg biryani", { coupon: 60 }],
  [9, "13:05", "meals", 150, "Chole bhature", { drop: 20 }],
  [11, "20:20", "meals", 210, "Chicken biryani", { swap: 100 }],
  [12, "19:30", "instamart", 160, "Shampoo, soap, toothpaste"],
  [13, "13:15", "meals", 165, "Dal khichdi", { coupon: 80 }],
  [14, "20:35", "meals", 140, "Masala dosa", { drop: 20 }],
  [16, "13:25", "meals", 200, "Chicken thali", { swap: 80, drop: 20 }],
  [18, "20:10", "meals", 170, "Paneer kathi roll x2", { coupon: 100 }],
  [19, "22:30", "treat", 120, "Momos night", { drop: 20 }],
  [20, "20:40", "meals", 185, "Butter chicken bowl", { drop: 20 }],
  [21, "13:00", "meals", 120, "Idli vada", { swap: 80 }],
  [23, "20:25", "meals", 205, "Veg biryani + raita", { swap: 70 }],
  [24, "23:30", "instamart", 150, "Midnight snack box", { instamart: 100 }],
  [25, "22:40", "meals", 190, "Chicken fried rice", { drop: 20 }],
  [27, "21:00", "treat", 200, "Pizza night", { coupon: 60 }],
  [28, "13:10", "meals", 200, "Paneer tikka roll + fries", { coupon: 80 }],
];

/** The demo month, up to the day before the demo day. */
export const THIS_MONTH_ROWS: Row[] = [
  [1, "13:10", "meals", 180, "Veg thali", { drop: 20 }],
  [2, "19:45", "instamart", 240, "Maggi, bread, eggs"],
  [2, "20:30", "meals", 160, "Rajma chawal bowl", { coupon: 80 }],
  [3, "13:20", "meals", 175, "Egg biryani", { swap: 90 }],
  [3, "23:40", "treat", 130, "Brownie + shake", { instamart: 90 }],
  [5, "20:15", "meals", 190, "Paneer butter masala bowl", { coupon: 100 }],
  [8, "13:05", "meals", 150, "Chole bhature", { swap: 100 }],
  [10, "20:40", "meals", 140, "Masala dosa", { coupon: 60 }],
  [12, "13:30", "meals", 165, "Dal khichdi", { drop: 20 }],
  [14, "20:20", "meals", 200, "Chicken thali", { swap: 100 }],
  [15, "22:20", "treat", 160, "Pizza night (split with roommate)", { drop: 20 }],
  [16, "13:15", "meals", 170, "Paneer kathi roll x2", { drop: 20 }],
  [18, "13:00", "meals", 120, "Idli vada"],
  [19, "22:50", "meals", 150, "Chicken roll + momos", { coupon: 80 }],
  [21, "13:10", "meals", 130, "Rajma chawal"],
  [21, "19:30", "instamart", 240, "Toiletries + snacks"],
  [21, "22:15", "meals", 170, "Chicken biryani"],
];

function rows(month: string, list: Row[], before?: number): LedgerEntry[] {
  return list.flatMap(([day, time, pot, amount, label, savings], i) =>
    before !== undefined && day >= before
      ? []
      : [
          {
            id: `sample-${month}-${i + 1}`,
            date: `${month}-${String(day).padStart(2, "0")}`,
            time,
            pot,
            amount,
            label,
            source: "sample" as const,
            ...(savings ? { savings } : {}),
          },
        ],
  );
}

/** Sample history: the whole previous month, plus this month before `today`. */
export function sampleLedger(today: string): LedgerEntry[] {
  const lastMonth = monthKey(addDays(monthStart(today), -1));
  return [...rows(lastMonth, LAST_MONTH_ROWS), ...rows(monthKey(today), THIS_MONTH_ROWS, dayOfMonth(today))];
}
