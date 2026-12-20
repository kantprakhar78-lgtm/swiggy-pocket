// Builds the JSON brief the copilot LLM sees. Every money value is already a
// formatted "₹..." string produced by formatINR(), so the model never needs to
// compute or reformat an amount, and the validator knows the exact allowed set.

import type { CartCheckResult, Suggestion } from "@/lib/money/cartCheck";
import { shortDate } from "@/lib/money/dates";
import type { PotForecast } from "@/lib/money/forecast";
import { formatINR, rupees } from "@/lib/money/format";
import type { FoodCart } from "@/lib/money/types";

export type CopilotBrief = CartCheckBrief;

export interface CartCheckBrief {
  task: "cart_check";
  verdict: CartCheckResult["verdict"];
  pot: PotBrief;
  cart: {
    restaurant: string | null;
    /** The all-in price: items + delivery + platform + packaging + taxes - coupon. */
    all_in: string;
    items: { name: string; qty: number; price: string }[];
    coupon_already_applied: string | null;
  };
  /** Days in the month after today: "leaves ₹300 for 9 days". */
  days_left_after_today: number;
  if_ordered_as_is: {
    pot_left_after: string;
    over_pot_by: string | null;
    runs_out_on: string | null;
    /** Would this week still count as a week on budget (keeps the budget streak)? */
    keeps_on_track: boolean | null;
  };
  best_move: MoveBrief | null;
  other_moves: MoveBrief[];
  if_best_move_taken: { all_in: string; pot_left_after: string; runs_out_on: string | null; keeps_on_track: boolean | null } | null;
}

interface PotBrief {
  name: string;
  left: string;
  safe_per_day_till_month_end: string;
  /** "today", a short date such as "25 Dec", or null when the pot lasts. */
  runs_out_on: string | null;
  days_short_of_month_end: number;
  lasts_the_month: boolean;
}

type MoveBrief =
  | { type: "swap_dish"; from: string; to: string; saves: string }
  | { type: "coupon"; code: string; title: string | null; saves: string | null }
  | { type: "instamart_instead"; instead_of: string; product: string; product_price: string; saves: string }
  | { type: "instamart_instead_of_whole_cart"; product: string; product_price: string; delivery_cart_to_pay: string; saves: string }
  | { type: "swap_dish_and_coupon"; from: string; to: string; to_short: string; code: string; saves: string }
  | { type: "healthier_swap"; from: string; to: string; tag: string; price_change: string; cheaper: boolean }
  | { type: "join_hostel_drop"; drop_time: string; closes: string; orders_joined: number; fee_each: string; delivery_fee: string; saves: string };

/** "Pizza + Garlic Bread Combo" -> "combo"; other names stay as they are. */
export function shortDishName(name: string): string {
  return /\bcombo\b/i.test(name) ? "combo" : name;
}

function runsOut(f: PotForecast): string | null {
  if (!f.runsOutOn) return null;
  return f.runsOutToday ? "today" : shortDate(f.runsOutOn);
}

function potBrief(f: PotForecast): PotBrief {
  return {
    name: f.label,
    left: formatINR(f.remaining),
    safe_per_day_till_month_end: formatINR(f.safeDailySpend),
    runs_out_on: runsOut(f),
    days_short_of_month_end: f.daysShort,
    lasts_the_month: f.lastsWholeMonth,
  };
}

function moveBrief(s: Suggestion): MoveBrief {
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
      return {
        type: "coupon",
        code: s.code,
        title: s.title ?? null,
        saves: s.savings === null ? null : formatINR(s.savings),
      };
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
    case "drop":
      return {
        type: "join_hostel_drop",
        drop_time: s.dropTime,
        closes: s.closes,
        orders_joined: s.joined,
        fee_each: formatINR(s.feeEach),
        delivery_fee: formatINR(s.deliveryFee),
        saves: formatINR(s.savings ?? 0),
      };
  }
}

export function cartCheckBrief(result: CartCheckResult, cart: FoodCart): CartCheckBrief {
  const over = rupees(result.cartTotal - result.potBefore.remaining);
  const best = result.best;
  return {
    task: "cart_check",
    verdict: result.verdict,
    pot: potBrief(result.potBefore),
    cart: {
      restaurant: cart.restaurantName ?? null,
      all_in: formatINR(result.cartTotal),
      items: cart.lines.map((l) => ({ name: l.name, qty: l.quantity, price: formatINR(l.lineTotal) })),
      coupon_already_applied: cart.appliedCoupon ?? null,
    },
    days_left_after_today: result.daysAfterToday,
    if_ordered_as_is: {
      pot_left_after: formatINR(result.potAfter.remaining),
      over_pot_by: over > 0 ? formatINR(over) : null,
      runs_out_on: runsOut(result.potAfter),
      keeps_on_track: result.onTrackAsIs,
    },
    best_move: best ? moveBrief(best) : null,
    other_moves: result.suggestions.slice(1).map(moveBrief),
    if_best_move_taken:
      best && best.savings !== null && result.potAfterBest
        ? {
            all_in: formatINR(rupees(result.cartTotal - best.savings)),
            pot_left_after: formatINR(result.potAfterBest.remaining),
            runs_out_on: runsOut(result.potAfterBest),
            keeps_on_track: result.onTrackAfterBest,
          }
        : null,
  };
}
