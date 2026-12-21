import { describe, expect, it } from "vitest";
import { addDays, daysInMonth, monthEnd, todayIST } from "./dates";
import { formatINR, rupees } from "./format";
import { bestCoupon, checkCart, couponSavings, findInstamartAlternatives, findSwaps } from "./cartCheck";
import { instamartQueryFor, meaningfulTokens } from "./text";
import type { FoodCart, MenuItem } from "./types";

const src = { server: "food" as const, tool: "test_tool" };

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
  it("returns ranked suggestions and the all-in price after the best move", () => {
    const cart = cartOf([{ itemId: "m1", name: "Chicken Dum Biryani", quantity: 1, unitPrice: 329, lineTotal: 329, isVeg: false, category: "Biryani" }], 381);
    const r = checkCart({
      cart,
      menu,
      coupons: [{ code: "TRYNEW", percentOff: 20, maxDiscount: 60 }],
      instamartMatches: {},
      sources: { menu: src, coupons: src, instamart: { server: "instamart", tool: "t" } },
    });
    expect(r.cartTotal).toBe(381);
    expect(r.suggestions.map((s) => s.kind)).toEqual(["swap+coupon", "swap", "coupon"]);
    expect(r.best?.savings).toBe(145.8); // swap 100 + 20% of the cheaper cart's 229 (45.8, under the 60 cap)
    expect(r.bestAllIn).toBe(235.2);
    expect(r.suggestions[1].savings).toBe(100);
    expect(r.suggestions[2].savings).toBe(60); // 20% of 329 capped at 60
    expect(r.drop).toBeNull();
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
