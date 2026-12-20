import { describe, expect, it } from "vitest";
import { checkCart } from "@/lib/money/cartCheck";
import { forecastAmounts } from "@/lib/money/forecast";
import type { FoodCart, LedgerEntry, Pot } from "@/lib/money/types";
import { cartCheckBrief, homeBrief } from "./brief";
import { templateMessage } from "./templates";
import { parseRupeeAmounts, validateCopilotText } from "./validate";

const treat: Pot = { id: "treat", label: "Treat", monthlyLimit: 1500 };
const ledger: LedgerEntry[] = [
  { id: "1", date: "2026-12-05", pot: "treat", amount: 600, label: "x", source: "sample" },
  { id: "2", date: "2026-12-12", pot: "treat", amount: 540, label: "y", source: "sample" },
];
const cart: FoodCart = {
  restaurantName: "Biryani Blues",
  lines: [{ itemId: "m1", name: "Chicken Dum Biryani", quantity: 1, unitPrice: 1329, lineTotal: 1329, isVeg: false, category: "Biryani" }],
  bill: { itemTotal: 1329, toPay: 1381 },
};
const src = { server: "food" as const, tool: "t" };

function makeBrief(coupons = [{ code: "TRYNEW", percentOff: 20, maxDiscount: 60 }]) {
  const result = checkCart({
    today: "2026-12-19",
    pot: treat,
    ledger,
    cart,
    menu: [{ id: "m2", name: "Egg Biryani", price: 1229, isVeg: false, category: "Biryani" }],
    coupons,
    instamartMatches: {},
    sources: { menu: src, coupons: src, instamart: { server: "instamart", tool: "t" } },
  });
  return cartCheckBrief(result, cart);
}

describe("parseRupeeAmounts", () => {
  it("reads ₹, Rs and rupees forms", () => {
    expect(parseRupeeAmounts("₹1,329 or Rs. 60 or 100 rupees or ₹49.50, -₹21")).toEqual([132900, 6000, 10000, 4950, 2100]);
  });
});

describe("validateCopilotText", () => {
  const brief = makeBrief();

  it("accepts a message that only uses figures from the brief", () => {
    expect(brief.best_move).toMatchObject({ type: "swap_dish_and_coupon", saves: "₹160" });
    expect(brief.other_moves[0]).toMatchObject({ type: "swap_dish", saves: "₹100" });
    const msg = `This ${brief.cart.to_pay} order blows past your Treat pot. Swap to Egg Biryani and save ₹100 🙌`;
    expect(validateCopilotText(msg, brief)).toEqual({ ok: true });
  });

  it("rejects an invented amount", () => {
    const r = validateCopilotText("Swap to Egg Biryani and save ₹120.", brief);
    expect(r).toMatchObject({ ok: false });
  });

  it("rejects a rounded amount", () => {
    expect(validateCopilotText("That's about ₹1,400 on one meal.", brief).ok).toBe(false);
  });

  it("rejects an invented coupon code", () => {
    expect(validateCopilotText("Use code PARTY50 to save ₹100.", brief).ok).toBe(false);
    expect(validateCopilotText("Use TRYNEW to save ₹60.", brief).ok).toBe(true);
  });

  it("rejects bare numbers and percentages that aren't in the brief", () => {
    expect(validateCopilotText("Save 30% by swapping.", brief).ok).toBe(false);
    expect(validateCopilotText("That's 3 days of food.", brief).ok).toBe(false);
  });

  it("rejects k-shorthand, markdown and long messages", () => {
    expect(validateCopilotText("You've got 1.2k left.", brief).ok).toBe(false);
    expect(validateCopilotText("**Swap** to Egg Biryani.", brief).ok).toBe(false);
    expect(validateCopilotText("a".repeat(400), brief).ok).toBe(false);
  });
});

describe("templates", () => {
  it("cart template only uses brief figures and passes validation", () => {
    const brief = makeBrief();
    const text = templateMessage(brief);
    expect(text).toContain("Swap to Egg Biryani and apply TRYNEW: you pay ₹1,221.");
    expect(text).not.toContain("-₹"); // the pot goes negative: don't claim the move "keeps" anything
    expect(validateCopilotText(text, brief)).toEqual({ ok: true });
  });

  it("cart template without any move still validates", () => {
    const result = checkCart({
      today: "2026-12-19",
      pot: treat,
      ledger: [],
      cart,
      menu: [],
      coupons: [],
      instamartMatches: {},
      sources: { menu: src, coupons: src, instamart: { server: "instamart", tool: "t" } },
    });
    const brief = cartCheckBrief(result, cart);
    expect(brief.best_move).toBeNull();
    expect(validateCopilotText(templateMessage(brief), brief)).toEqual({ ok: true });
  });

  it("home template validates", () => {
    const pots = [
      forecastAmounts("meals", "Meals", 4000, 1900, "2026-12-19"),
      forecastAmounts("treat", "Treat", 1500, 1140, "2026-12-19"),
    ];
    const brief = homeBrief(pots, 4);
    const text = templateMessage(brief);
    expect(text).toContain("Treat pot runs out on 25 Dec");
    expect(validateCopilotText(text, brief)).toEqual({ ok: true });
  });

  it("home template says 'today' when a pot is nearly empty", () => {
    const pots = [
      forecastAmounts("meals", "Meals", 4000, 1830, "2026-12-19"),
      forecastAmounts("treat", "Treat", 1500, 1498.45, "2026-12-19"),
    ];
    expect(pots[1].runsOutToday).toBe(true);
    const brief = homeBrief(pots, 9);
    expect(brief.pots[1].runs_out_on).toBe("today");
    const text = templateMessage(brief);
    expect(text).toContain("Your Treat pot is down to ₹1.55 with 12 days left");
    expect(text).toContain("your other pots last the month");
    expect(validateCopilotText(text, brief)).toEqual({ ok: true });
  });
});
