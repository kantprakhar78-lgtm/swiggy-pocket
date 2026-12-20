// Builds the JSON brief the copilot LLM sees. Every money value is already a
// formatted "₹..." string produced by formatINR(), so the model never needs to
// compute or reformat an amount, and the validator knows the exact allowed set.

import type { CartCheckResult, Suggestion } from "@/lib/money/cartCheck";
import { shortDate } from "@/lib/money/dates";
import type { PotForecast } from "@/lib/money/forecast";
import { formatINR, rupees } from "@/lib/money/format";
import type { FoodCart } from "@/lib/money/types";

export type CopilotBrief = CartCheckBrief | HomeBrief;

export interface CartCheckBrief {
  task: "cart_check";
  verdict: CartCheckResult["verdict"];
  pot: PotBrief;
  cart: {
    restaurant: string | null;
    to_pay: string;
    items: { name: string; qty: number; price: string }[];
    coupon_already_applied: string | null;
  };
  if_ordered_as_is: { pot_left_after: string; over_pot_by: string | null; runs_out_on: string | null };
  best_move: MoveBrief | null;
  other_moves: MoveBrief[];
  if_best_move_taken: { to_pay: string; pot_left_after: string; runs_out_on: string | null } | null;
}

export interface HomeBrief {
  task: "home_nudge";
  pots: PotBrief[];
  on_track_streak_days: number;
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
  | { type: "instamart_instead"; instead_of: string; product: string; product_price: string; saves: string };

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
      return { type: "swap_dish", from: s.fromName, to: s.toName, saves: formatINR(s.savings ?? 0) };
    case "coupon":
      return {
        type: "coupon",
        code: s.code,
        title: s.title ?? null,
        saves: s.savings === null ? null : formatINR(s.savings),
      };
    case "instamart":
      return {
        type: "instamart_instead",
        instead_of: s.forName,
        product: s.productName,
        product_price: formatINR(s.productPrice),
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
      to_pay: formatINR(result.cartTotal),
      items: cart.lines.map((l) => ({ name: l.name, qty: l.quantity, price: formatINR(l.lineTotal) })),
      coupon_already_applied: cart.appliedCoupon ?? null,
    },
    if_ordered_as_is: {
      pot_left_after: formatINR(result.potAfter.remaining),
      over_pot_by: over > 0 ? formatINR(over) : null,
      runs_out_on: runsOut(result.potAfter),
    },
    best_move: best ? moveBrief(best) : null,
    other_moves: result.suggestions.slice(1).map(moveBrief),
    if_best_move_taken:
      best && best.savings !== null && result.potAfterBest
        ? {
            to_pay: formatINR(rupees(result.cartTotal - best.savings)),
            pot_left_after: formatINR(result.potAfterBest.remaining),
            runs_out_on: runsOut(result.potAfterBest),
          }
        : null,
  };
}

export function homeBrief(pots: PotForecast[], streakDays: number): HomeBrief {
  return { task: "home_nudge", pots: pots.map(potBrief), on_track_streak_days: streakDays };
}
