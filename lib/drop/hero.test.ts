import { describe, expect, it } from "vitest";
import { cartCheckBrief } from "@/lib/copilot/brief";
import { templateMessage } from "@/lib/copilot/templates";
import { validateCopilotText } from "@/lib/copilot/validate";
import { checkCart, type DropOffer } from "@/lib/money/cartCheck";
import type { Coupon, FoodCart, MenuItem } from "@/lib/money/types";

// The deck's hero moment, with Campus Pizza Lab's numbers from the test double.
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
// The 8:30 pm drop once the joins reach 14 (you included).
const drop: DropOffer = { id: "dinner", timeLabel: "8:30 pm", closesLabel: "8:15 pm", joined: 14, feeEach: 8, riders: 4, gang: null };
const input = { cart, menu, coupons, instamartMatches: {}, sources: { menu: src, coupons: src, instamart: src }, drop };
const result = checkCart(input);

describe("hero: Large Farmhouse Pizza, ₹400 all-in", () => {
  it("best move: the combo + HOSTEL40 = ₹260", () => {
    expect(result.cartTotal).toBe(400);
    expect(result.best?.kind).toBe("swap+coupon");
    expect(result.best?.savings).toBe(140);
    expect(result.bestAllIn).toBe(260);
  });

  it("join the 8:30 pm drop: ₹39 delivery -> ₹8 each = ₹31 cheaper", () => {
    expect(result.drop).toMatchObject({ dropTime: "8:30 pm", savings: 31, feeEach: 8, deliveryFee: 39, riders: 4, gang: null });
  });

  it("offers a lighter pizza within ₹30", () => {
    const lighter = result.suggestions.find((s) => s.kind === "swap" && s.healthier);
    expect(lighter).toMatchObject({ toName: "Whole Wheat Veggie Pizza", healthier: "lighter", savings: 12 });
  });

  it("the template says the deck's sentence, and it passes the ₹ check", () => {
    const brief = cartCheckBrief(result, cart);
    const text = templateMessage(brief);
    expect(text).toBe("₹400 all-in. The ₹260 combo + coupon HOSTEL40 gets you the same meal, and the 8:30 pm drop saves another ₹31 on delivery.");
    expect(validateCopilotText(text, brief).ok).toBe(true);
  });

  it("Gang Pass: 3 in the drop -> 10% off the food after the coupon (₹201 -> ₹20)", () => {
    const withGang = checkCart({ ...input, drop: { ...drop, gang: { inDrop: 3, rate: 0.1 } } });
    // On the ₹400 cart as it is: 10% of ₹341.
    expect(withGang.drop?.gang).toEqual({ inDrop: 3, discount: 34 });
    const combo: FoodCart = { ...cart, lines: [{ itemId: "m_1221", name: "Pizza + Garlic Bread Combo", quantity: 1, unitPrice: 241, lineTotal: 241 }], bill: { ...cart.bill, itemTotal: 241, discount: 40, toPay: 260 }, appliedCoupon: "HOSTEL40" };
    expect(checkCart({ ...input, cart: combo, drop: { ...drop, gang: { inDrop: 3, rate: 0.1 } } }).drop?.gang).toEqual({ inDrop: 3, discount: 20 });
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
    expect(text).toBe("₹280 all-in. Midnight Snack Box on Instamart is ₹140 instead of ₹280.");
    expect(validateCopilotText(text, brief).ok).toBe(true);
  });
});
