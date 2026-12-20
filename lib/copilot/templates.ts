// Deterministic fallback copy. Used when there is no API key, the model errors
// or refuses, or its message fails validation. Only uses values from the brief.

import type { CartCheckBrief, CopilotBrief } from "./brief";

function days(n: number): string {
  return `${n} ${n === 1 ? "day" : "days"}`;
}

function moveSentence(b: CartCheckBrief): string {
  const m = b.best_move;
  if (!m) return "";
  const best = b.if_best_move_taken;
  // Only say what the move "keeps" in the pot when the pot stays positive.
  const keeps = best && !best.pot_left_after.startsWith("-");
  const after = keeps ? ` and keeps ${best.pot_left_after} in your ${b.pot.name} pot` : "";
  switch (m.type) {
    case "swap_dish_and_coupon":
      if (best && best.keeps_on_track && b.if_ordered_as_is.keeps_on_track === false) {
        return ` The ${best.all_in} ${m.to_short} + coupon keeps you on track.`;
      }
      return best
        ? ` Swap to ${m.to} and apply ${m.code}: you pay ${best.all_in}${keeps ? ` and keep ${best.pot_left_after} in your ${b.pot.name} pot` : ""}.`
        : ` Swap to ${m.to} and apply ${m.code}: saves ${m.saves}.`;
    case "swap_dish":
      return ` Swap ${m.from} for ${m.to}: saves ${m.saves}${after}.`;
    case "coupon":
      return m.saves ? ` Apply ${m.code}: saves ${m.saves}${after}.` : ` Try coupon ${m.code} before you pay.`;
    case "instamart_instead_of_whole_cart":
      return ` ${m.product} on Instamart ${m.product_price} vs ${m.delivery_cart_to_pay} delivery cart: saves ${m.saves}.`;
    case "instamart_instead":
      return ` Grab ${m.product} on Instamart for ${m.product_price} instead of ${m.instead_of}: saves ${m.saves}.`;
    case "healthier_swap":
      return m.cheaper
        ? ` ${m.to} is ${m.tag} and ${m.price_change} cheaper than ${m.from}.`
        : ` ${m.to} is ${m.tag} for just ${m.price_change} more than ${m.from}.`;
    case "join_hostel_drop":
      return ` ${m.saves} cheaper if you join the ${m.drop_time} drop (closes ${m.closes}).`;
  }
}

function cartTemplate(b: CartCheckBrief): string {
  const pot = b.pot.name;
  let head: string;
  if (b.verdict === "over") {
    head = b.if_ordered_as_is.over_pot_by
      ? `This ${b.cart.all_in} cart is ${b.if_ordered_as_is.over_pot_by} more than your ${pot} pot has left (${b.pot.left}).`
      : `This ${b.cart.all_in} cart is more than your ${pot} pot has left (${b.pot.left}).`;
  } else if (b.days_left_after_today > 0) {
    head = `${b.cart.all_in} all-in leaves ${b.if_ordered_as_is.pot_left_after} for ${days(b.days_left_after_today)}.`;
  } else {
    head = `${b.cart.all_in} all-in leaves ${b.if_ordered_as_is.pot_left_after} in your ${pot} pot for the month.`;
  }
  return head + moveSentence(b);
}

export function templateMessage(brief: CopilotBrief): string {
  return cartTemplate(brief);
}
