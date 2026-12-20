import { describe, expect, it } from "vitest";
import { cartCheckBrief } from "@/lib/copilot/brief";
import { templateMessage } from "@/lib/copilot/templates";
import { validateCopilotText } from "@/lib/copilot/validate";
import { checkCart } from "@/lib/money/cartCheck";
import type { Coupon, FoodCart, MenuItem } from "@/lib/money/types";
import { DEFAULT_POTS, sampleLedger } from "./seed";

// The deck's hero moment on 22 Dec 2026, with Campus Pizza Lab's numbers from the test double.
const DAY = "2026-12-22";
const src = { server: "food" as const, tool: "t" };
const menu: MenuItem[] = [
  { id: "m_1201", name: "Large Farmhouse Pizza", price: 341, isVeg: true, category: "Pizzas" },
  { id: "m_1211", name: "Margherita Pizza", price: 199, isVeg: true, category: "Pizzas", needsCustomisation: true },
  { id: "m_1212", name: "Chicken Tikka Pizza", price: 329, isVeg: false, category: "Pizzas" },
  { id: "m_1213", name: "Whole Wheat Veggie Pizza", price: 329, isVeg: true, category: "Pizzas", tags: ["lighter"] },
  { id: "m_1221", name: "Pizza + Garlic Bread Combo", price: 241, isVeg: true, category: "Combos" },
  { id: "m_1231", name: "Garlic Bread", price: 99, isVeg: true, category: "Sides" },
];
const cart: FoodCart = {
  restaurantId: "r_103",
  restaurantName: "Campus Pizza Lab",
  lines: [{ itemId: "m_1201", name: "Large Farmhouse Pizza", quantity: 1, unitPrice: 341, lineTotal: 341, isVeg: true, category: "Pizzas" }],
  bill: { itemTotal: 341, deliveryFee: 39, platformFee: 10, packagingFee: 6, taxesAndCharges: 4, toPay: 400 },
};
const coupons: Coupon[] = [
  { code: "HOSTEL40", title: "Get ₹40 off", flatOff: 40, minOrder: 149, applicable: true },
  { code: "FLAT100", title: "FLAT ₹100 OFF", flatOff: 100, minOrder: 599, applicable: false },
];

const input = {
  today: DAY,
  pot: DEFAULT_POTS[0],
  pots: DEFAULT_POTS,
  ledger: sampleLedger(DAY),
  cart,
  menu,
  coupons,
  instamartMatches: {},
  sources: { menu: src, coupons: src, instamart: src },
};
const result = checkCart(input);

describe("hero: Large Farmhouse Pizza on 22 Dec", () => {
  it("₹400 all-in leaves ₹300 for 9 days and breaks this week's budget", () => {
    expect(result.cartTotal).toBe(400);
    expect(result.potAfter.remaining).toBe(300);
    expect(result.daysAfterToday).toBe(9);
    expect(result.onTrackAsIs).toBe(false);
  });

  it("best move: swap to the combo + HOSTEL40 = ₹260, keeps you on track", () => {
    expect(result.best?.kind).toBe("swap+coupon");
    expect(result.best?.savings).toBe(140);
    expect(result.potAfterBest?.remaining).toBe(440);
    expect(result.onTrackAfterBest).toBe(true);
  });

  it("the template says the deck's sentence, and it passes the ₹ check", () => {
    const brief = cartCheckBrief(result, cart);
    const text = templateMessage(brief);
    expect(text).toBe("₹400 all-in leaves ₹300 for 9 days. The ₹260 combo + coupon keeps you on track.");
    expect(validateCopilotText(text, brief).ok).toBe(true);
  });
});

describe("hero: the other moves", () => {
  it("offers the 8:30 pm drop (₹39 delivery -> ₹8 each = ₹31 cheaper) and a lighter pizza, below the combo", () => {
    const withDrop = checkCart({
      ...input,
      drop: { id: "dinner", timeLabel: "8:30 pm", closesLabel: "8:15 pm", joined: 14, feeEach: 8 },
    });
    expect(withDrop.best?.kind).toBe("swap+coupon");
    const drop = withDrop.suggestions.find((s) => s.kind === "drop");
    expect(drop?.savings).toBe(31);
    const lighter = withDrop.suggestions.find((s) => s.kind === "swap" && s.healthier);
    expect(lighter).toMatchObject({ toName: "Whole Wheat Veggie Pizza", healthier: "lighter", savings: 12 });
  });
});

describe("late-night snack cart: Instamart instead", () => {
  it("offers the snack box against the whole ₹280 delivery cart", () => {
    const snackCart: FoodCart = {
      restaurantId: "r_105",
      restaurantName: "Night Owl Cafe",
      lines: [
        { itemId: "m_1401", name: "Cold Coffee", quantity: 1, unitPrice: 129, lineTotal: 129, isVeg: true },
        { itemId: "m_1411", name: "Peri Peri Fries", quantity: 1, unitPrice: 92, lineTotal: 92, isVeg: true },
      ],
      bill: { itemTotal: 221, deliveryFee: 39, taxesAndCharges: 20, toPay: 280 },
    };
    const r = checkCart({
      today: DAY,
      pot: DEFAULT_POTS[1],
      pots: DEFAULT_POTS,
      ledger: sampleLedger(DAY),
      cart: snackCart,
      menu: [],
      coupons: [],
      instamartMatches: {},
      instamartCartMatches: [{ id: "p_9", name: "Midnight Snack Box", price: 140 }],
      sources: { menu: src, coupons: src, instamart: src },
    });
    expect(r.best).toMatchObject({ kind: "instamart", scope: "cart", productPrice: 140, dishLineTotal: 280, savings: 140 });
    const brief = cartCheckBrief(r, snackCart);
    const text = templateMessage(brief);
    expect(text).toContain("Midnight Snack Box on Instamart ₹140 vs ₹280 delivery cart: saves ₹140.");
    expect(validateCopilotText(text, brief).ok).toBe(true);
  });
});
