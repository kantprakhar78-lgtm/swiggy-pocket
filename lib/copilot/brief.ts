// Builds the JSON brief the copilot LLM sees. Every money value is already a
// formatted "₹..." string produced by formatINR(), so the model never needs to
// compute or reformat an amount, and the validator knows the exact allowed set.

import type { CartCheckResult, DropSuggestion, Suggestion } from "@/lib/money/cartCheck";
import { formatINR, rupees } from "@/lib/money/format";
import type { FoodCart } from "@/lib/money/types";

export type CopilotBrief = CartCheckBrief;

export interface CartCheckBrief {
  task: "cart_check";
  cart: {
    restaurant: string | null;
    /** The all-in price: items + delivery + platform + packaging + taxes - coupon. */
    all_in: string;
    items: { name: string; qty: number; price: string }[];
    coupon_already_applied: string | null;
  };
  best_move: MoveBrief | null;
  if_best_move_taken: { all_in: string } | null;
  /** The next gate drop: what joining it takes off the delivery fee. */
  next_drop: DropBrief | null;
  other_moves: MoveBrief[];
}

interface DropBrief {
  drop_time: string;
  closes: string;
  orders_with_you: number;
  riders: number;
  fee_each: string;
  delivery_fee: string;
  saves: string;
  /** Gang Pass: gang members in the drop with you and the 10% off each gets (null below 3). */
  gang: { members_in_drop: number; your_discount: string | null } | null;
}

type MoveBrief =
  | { type: "swap_dish"; from: string; to: string; saves: string }
  | { type: "coupon"; code: string; title: string | null; saves: string | null }
  | { type: "instamart_instead"; instead_of: string; product: string; product_price: string; saves: string }
  | { type: "instamart_instead_of_whole_cart"; product: string; product_price: string; delivery_cart_to_pay: string; saves: string }
  | { type: "swap_dish_and_coupon"; from: string; to: string; to_short: string; code: string; saves: string }
  | { type: "healthier_swap"; from: string; to: string; tag: string; price_change: string; cheaper: boolean };

/** "Pizza + Garlic Bread Combo" -> "combo"; other names stay as they are. */
export function shortDishName(name: string): string {
  return /\bcombo\b/i.test(name) ? "combo" : name;
}

function moveBrief(s: Exclude<Suggestion, DropSuggestion>): MoveBrief {
  switch (s.kind) {
    case "swap":
      if (s.healthier && (s.savings ?? 0) < 20) {
        return {
          type: "healthier_swap",
          from: s.fromName,
          to: s.toName,
          tag: s.healthier,
          price_change: formatINR(Math.abs(s.savings ?? 0)),
          cheaper: (s.savings ?? 0) >= 0,
        };
      }
      return { type: "swap_dish", from: s.fromName, to: s.toName, saves: formatINR(s.savings ?? 0) };
    case "coupon":
      return { type: "coupon", code: s.code, title: s.title ?? null, saves: s.savings === null ? null : formatINR(s.savings) };
    case "instamart":
      if (s.scope === "cart") {
        return {
          type: "instamart_instead_of_whole_cart",
          product: s.productName,
          product_price: formatINR(s.productPrice),
          delivery_cart_to_pay: formatINR(s.dishLineTotal),
          saves: formatINR(s.savings ?? 0),
        };
      }
      return {
        type: "instamart_instead",
        instead_of: s.forName,
        product: s.productName,
        product_price: formatINR(s.productPrice),
        saves: formatINR(s.savings ?? 0),
      };
    case "swap+coupon":
      return {
        type: "swap_dish_and_coupon",
        from: s.swap.fromName,
        to: s.swap.toName,
        to_short: shortDishName(s.swap.toName),
        code: s.coupon.code,
        saves: formatINR(s.savings ?? 0),
      };
  }
}

function dropBrief(d: DropSuggestion): DropBrief {
  return {
    drop_time: d.dropTime,
    closes: d.closes,
    orders_with_you: d.joined,
    riders: d.riders,
    fee_each: formatINR(d.feeEach),
    delivery_fee: formatINR(d.deliveryFee),
    saves: formatINR(d.savings ?? 0),
    gang: d.gang ? { members_in_drop: d.gang.inDrop, your_discount: d.gang.discount > 0 ? formatINR(d.gang.discount) : null } : null,
  };
}

const notDrop = (s: Suggestion): s is Exclude<Suggestion, DropSuggestion> => s.kind !== "drop";

export function cartCheckBrief(result: CartCheckResult, cart: FoodCart): CartCheckBrief {
  const moves = result.suggestions.filter(notDrop);
  const best = moves[0] ?? null;
  return {
    task: "cart_check",
    cart: {
      restaurant: cart.restaurantName ?? null,
      all_in: formatINR(result.cartTotal),
      items: cart.lines.map((l) => ({ name: l.name, qty: l.quantity, price: formatINR(l.lineTotal) })),
      coupon_already_applied: cart.appliedCoupon ?? null,
    },
    best_move: best ? moveBrief(best) : null,
    if_best_move_taken: best && best.savings !== null ? { all_in: formatINR(rupees(result.cartTotal - best.savings)) } : null,
    next_drop: result.drop ? dropBrief(result.drop) : null,
    other_moves: moves.slice(1).map(moveBrief),
  };
}
