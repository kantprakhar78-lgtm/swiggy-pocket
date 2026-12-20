import { describe, expect, it } from "vitest";
import { addDays, daysInMonth, monthEnd, todayIST } from "./dates";
import { forecastAmounts, forecastPot, summarise } from "./forecast";
import { formatINR, rupees } from "./format";
import { bestCoupon, checkCart, couponSavings, findInstamartAlternatives, findSwaps, verdictFor } from "./cartCheck";
import { onTrackStreak } from "./streaks";
import { wrappedStats } from "./wrapped";
import { instamartQueryFor, meaningfulTokens } from "./text";
import type { FoodCart, LedgerEntry, MenuItem, Pot } from "./types";

const treat: Pot = { id: "treat", label: "Treat", monthlyLimit: 1500 };
const meals: Pot = { id: "meals", label: "Meals", monthlyLimit: 4000 };
const src = { server: "food" as const, tool: "test_tool" };

function entry(date: string, pot: LedgerEntry["pot"], amount: number, extra: Partial<LedgerEntry> = {}): LedgerEntry {
  return { id: `${date}-${pot}-${amount}`, date, pot, amount, label: "x", source: "sample", ...extra };
}

describe("dates", () => {
  it("computes IST day and month bounds", () => {
    // 20:00 UTC on 18 Dec is 01:30 IST on 19 Dec
    expect(todayIST(new Date("2026-12-18T20:00:00Z"))).toBe("2026-12-19");
    expect(daysInMonth("2026-02-10")).toBe(28);
    expect(daysInMonth("2028-02-10")).toBe(29);
    expect(monthEnd("2026-12-19")).toBe("2026-12-31");
    expect(addDays("2026-12-30", 3)).toBe("2027-01-02");
  });
});

describe("format", () => {
  it("formats rupees the same way every time", () => {
    expect(formatINR(1299)).toBe("₹1,299");
    expect(formatINR(49.5)).toBe("₹49.50");
    expect(formatINR(150000)).toBe("₹1,50,000");
    expect(rupees(0.1 + 0.2)).toBe(0.3);
  });
});

describe("forecast", () => {
  it("projects the day a pot runs out at the current pace", () => {
    // ₹1,140 of ₹1,500 spent by 19 Dec -> ₹60/day, ₹360 left -> 6 more days -> 25 Dec
    const f = forecastAmounts("treat", "Treat", 1500, 1140, "2026-12-19");
    expect(f.dailyBurn).toBe(60);
    expect(f.remaining).toBe(360);
    expect(f.runsOutOn).toBe("2026-12-25");
    expect(f.daysShort).toBe(6);
    expect(f.lastsWholeMonth).toBe(false);
    expect(f.daysLeftInMonth).toBe(13);
    expect(f.safeDailySpend).toBe(27.69);
  });

  it("says the pot lasts when the pace is slow enough", () => {
    const f = forecastAmounts("meals", "Meals", 4000, 1900, "2026-12-19");
    expect(f.runsOutOn).toBeNull();
    expect(f.lastsWholeMonth).toBe(true);
    expect(f.projectedMonthEnd).toBeGreaterThan(0);
  });

  it("handles an empty or overspent pot", () => {
    expect(forecastAmounts("treat", "Treat", 1500, 0, "2026-12-19").lastsWholeMonth).toBe(true);
    const over = forecastAmounts("treat", "Treat", 1500, 1600, "2026-12-19");
    expect(over.runsOutOn).toBe("2026-12-19");
    expect(over.safeDailySpend).toBe(0);
  });

  it("only counts this month's entries up to today", () => {
    const ledger = [
      entry("2026-11-30", "treat", 999),
      entry("2026-12-02", "treat", 100),
      entry("2026-12-20", "treat", 500),
    ];
    expect(forecastPot(treat, ledger, "2026-12-19").spent).toBe(100);
    expect(forecastPot(treat, ledger, "2026-12-19", 50).spent).toBe(150);
  });

  it("summarises all pots", () => {
    const s = summarise([meals, treat], [entry("2026-12-02", "treat", 100), entry("2026-12-03", "meals", 200)], "2026-12-19");
    expect(s.total.limit).toBe(5500);
    expect(s.total.spent).toBe(300);
    expect(s.pots.map((p) => p.pot)).toEqual(["meals", "treat"]);
  });
});

const menu: MenuItem[] = [
  { id: "m1", name: "Chicken Dum Biryani", price: 329, isVeg: false, category: "Biryani" },
  { id: "m2", name: "Egg Biryani", price: 229, isVeg: false, category: "Biryani" },
  { id: "m3", name: "Veg Biryani", price: 199, isVeg: true, category: "Biryani" },
  { id: "m4", name: "Raita", price: 49, isVeg: true, category: "Sides" },
  { id: "m5", name: "Paneer Biryani", price: 279, isVeg: true, category: "Biryani" },
  { id: "m6", name: "Mutton Biryani", price: 429, isVeg: false, category: "Biryani" },
  { id: "m7", name: "Coke 500ml", price: 60, isVeg: true, category: "Beverages" },
];

function cartOf(lines: FoodCart["lines"], toPay: number, extra: Partial<FoodCart> = {}): FoodCart {
  const itemTotal = rupees(lines.reduce((s, l) => s + l.lineTotal, 0));
  return { lines, bill: { itemTotal, toPay }, ...extra };
}

describe("cart check: swaps", () => {
  it("picks the cheaper dish that shares a word, biggest saving first", () => {
    const cart = cartOf([{ itemId: "m1", name: "Chicken Dum Biryani", quantity: 1, unitPrice: 329, lineTotal: 329, isVeg: false, category: "Biryani" }], 380);
    const swaps = findSwaps(cart, menu, src);
    expect(swaps).toHaveLength(1);
    // Egg Biryani shares "biryani" and is also non-veg: preferred over the cheaper Veg Biryani
    expect(swaps[0]).toMatchObject({ toItemId: "m2", savings: 100, matchedOn: ["biryani"] });
  });

  it("never swaps veg for non-veg and respects the price floor", () => {
    const cart = cartOf([{ itemId: "m5", name: "Paneer Biryani", quantity: 2, unitPrice: 279, lineTotal: 558, isVeg: true, category: "Biryani" }], 600);
    const swaps = findSwaps(cart, menu, src);
    expect(swaps[0]).toMatchObject({ toItemId: "m3", savings: 160 }); // (279-199)*2
    // Raita is far below 40% of the dish: never offered
    expect(swaps.some((s) => s.toItemId === "m4")).toBe(false);
  });

  it("skips savings under the minimum", () => {
    const cart = cartOf([{ itemId: "m2", name: "Egg Biryani", quantity: 1, unitPrice: 229, lineTotal: 229, isVeg: false }], 260);
    const swaps = findSwaps(cart, [{ id: "x", name: "Egg Biryani Lite", price: 215 }], src);
    expect(swaps).toHaveLength(0);
  });
});

describe("cart check: coupons", () => {
  it("prefers the server-computed discount", () => {
    expect(couponSavings({ code: "A", discountAmount: 75, percentOff: 50 }, 400)).toEqual({ savings: 75, basis: "server" });
  });

  it("computes flat and capped percent discounts", () => {
    expect(couponSavings({ code: "F", flatOff: 100, minOrder: 299 }, 350)).toEqual({ savings: 100, basis: "flat" });
    expect(couponSavings({ code: "P", percentOff: 50, maxDiscount: 100 }, 350)).toEqual({ savings: 100, basis: "percent" });
    expect(couponSavings({ code: "P", percentOff: 20 }, 350)).toEqual({ savings: 70, basis: "percent" });
  });

  it("drops coupons that miss the minimum order or are not applicable", () => {
    const cart = cartOf([{ itemId: "a", name: "A", quantity: 1, unitPrice: 200, lineTotal: 200 }], 230);
    const best = bestCoupon(cart, [
      { code: "BIG", flatOff: 150, minOrder: 499 },
      { code: "NOPE", flatOff: 120, applicable: false },
      { code: "SMALL", flatOff: 40 },
    ], src);
    expect(best?.code).toBe("SMALL");
  });

  it("skips the coupon that is already applied", () => {
    const cart = cartOf([{ itemId: "a", name: "A", quantity: 1, unitPrice: 200, lineTotal: 200 }], 230, { appliedCoupon: "small" });
    expect(bestCoupon(cart, [{ code: "SMALL", flatOff: 40 }], src)).toBeNull();
  });
});

describe("cart check: instamart", () => {
  it("matches on shared words and requires a real saving", () => {
    const cart = cartOf([{ itemId: "c1", name: "Classic Cold Coffee", quantity: 2, unitPrice: 149, lineTotal: 298 }], 330);
    const alts = findInstamartAlternatives(cart, {
      c1: [
        { id: "p1", name: "Nescafe Cold Coffee Can 180ml", price: 45 },
        { id: "p2", name: "Amul Kool Coffee 6 pack", price: 180 },
        { id: "p3", name: "Tea bags", price: 10 },
      ],
    }, { server: "instamart", tool: "t" });
    expect(alts).toHaveLength(1);
    expect(alts[0]).toMatchObject({ productId: "p1", savings: 253 });
  });
});

describe("cart check: end to end", () => {
  it("returns verdict, ranked suggestions and the pot after the best move", () => {
    const ledger = [entry("2026-12-05", "treat", 600), entry("2026-12-12", "treat", 540)]; // 1140 spent
    const cart = cartOf([{ itemId: "m1", name: "Chicken Dum Biryani", quantity: 1, unitPrice: 329, lineTotal: 329, isVeg: false, category: "Biryani" }], 381);
    const r = checkCart({
      today: "2026-12-19",
      pot: treat,
      ledger,
      cart,
      menu,
      coupons: [{ code: "TRYNEW", percentOff: 20, maxDiscount: 60 }],
      instamartMatches: {},
      sources: { menu: src, coupons: src, instamart: { server: "instamart", tool: "t" } },
    });
    expect(r.verdict).toBe("over"); // 381 > 360 remaining
    expect(r.suggestions.map((s) => s.kind)).toEqual(["swap+coupon", "swap", "coupon"]);
    expect(r.best?.savings).toBe(145.8); // swap 100 + 20% of the cheaper cart's 229 (45.8, under the 60 cap)
    expect(r.potAfterBest?.spent).toBe(1375.2); // 1140 + 381 - 145.8
    expect(r.suggestions[1].savings).toBe(100);
    expect(r.suggestions[2].savings).toBe(60); // 20% of 329 capped at 60
    expect(r.potAfter.spent).toBe(1521);
  });

  it("verdict thresholds", () => {
    const f = forecastAmounts("meals", "Meals", 4000, 1900, "2026-12-19"); // 2100 left, ~161.5/day safe
    expect(verdictFor(100, f)).toBe("fits");
    expect(verdictFor(300, f)).toBe("tight");
    expect(verdictFor(2500, f)).toBe("over");
  });
});

describe("streaks and wrapped", () => {
  const pots = [meals, treat, { id: "instamart" as const, label: "Instamart", monthlyLimit: 1500 }];
  // 7000 / 31 = 225.81 per day budget line

  it("counts on-track days ending today; today waits for an order", () => {
    // Floor for Meals (4000 limit): 0.5 * 4000/31 per day left. Day 1: 1935.48 -> 2000 left is fine.
    const ledger = [
      entry("2026-12-01", "meals", 2000), // 2000 left >= 1935.48: on track
      entry("2026-12-02", "meals", 200), // 1800 left < 1870.97: off track
      entry("2026-12-03", "treat", 50), // Meals 1800 >= 1806.45? no: still off
    ];
    const s = onTrackStreak(pots, ledger, "2026-12-06");
    // day 4: 1800 >= 1741.94 on; 5 on; 6 has no order yet -> pending, not counted
    expect(s.days.map((d) => d.onTrack)).toEqual([true, false, false, true, true, true]);
    expect(s.days.at(-1)?.pending).toBe(true);
    expect(s.current).toBe(2);
    expect(s.longest).toBe(2);
  });

  it("adds up savings by kind", () => {
    const ledger = [
      entry("2026-12-03", "meals", 250, { savings: { swap: 80, coupon: 50 } }),
      entry("2026-12-04", "treat", 120, { savings: { instamart: 100 }, source: "swiggy-food-order" }),
    ];
    const w = wrappedStats(pots, ledger, "2026-12-10");
    expect(w.totalSaved).toBe(230);
    expect(w.movesCount).toEqual({ swap: 1, coupon: 1, instamart: 1, "hostel-split": 0 });
    expect(w.liveOrdersCount).toBe(1);
    expect(w.savedPercent).toBe(38); // 230 / (370 + 230)
    expect(w.includesSampleHistory).toBe(true);
  });
});

describe("text", () => {
  it("extracts meaningful words", () => {
    expect(meaningfulTokens("Classic Chicken Dum Biryani (Full)")).toEqual(["chicken", "dum", "biryani"]);
    expect(instamartQueryFor("Classic Cold Coffee 300ml")).toBe("cold coffee");
  });
});

describe("looksPackaged", () => {
  it("flags drinks and desserts Instamart sells, not cooked dishes", async () => {
    const { looksPackaged } = await import("./text");
    expect(looksPackaged("Coke (300 ml)")).toBe(true);
    expect(looksPackaged("Classic Cold Coffee")).toBe(true);
    expect(looksPackaged("Chocolate Brownie")).toBe(true);
    expect(looksPackaged("Chicken Dum Biryani")).toBe(false);
    expect(looksPackaged("Paneer Butter Masala")).toBe(false);
  });
});

describe("snack and late-night rules", () => {
  it("spots snack/drink lines and late night", async () => {
    const { isSnackOrDrink, isLateNight } = await import("./text");
    expect(isSnackOrDrink("Peri Peri Fries", "Snacks")).toBe(true);
    expect(isSnackOrDrink("Cold Coffee")).toBe(true);
    expect(isSnackOrDrink("Large Farmhouse Pizza", "Pizzas")).toBe(false);
    expect([21, 22, 23, 0, 3, 4].map(isLateNight)).toEqual([false, true, true, true, true, false]);
  });
});
