// Deterministic fallback copy. Used when there is no API key, the model errors
// or refuses, or its message fails validation. Only uses values from the brief.

import type { CartCheckBrief, CopilotBrief } from "./brief";

/** The best move as a clause: "The ₹260 combo + coupon HOSTEL40 gets you the same meal". */
function moveClause(b: CartCheckBrief): string | null {
  const m = b.best_move;
  if (!m) return null;
  const after = b.if_best_move_taken?.all_in;
  switch (m.type) {
    case "swap_dish_and_coupon":
      // A combo of the same dish is "the same meal"; any other swap says what it is.
      if (after && m.to_short === "combo") return `The ${after} combo + coupon ${m.code} gets you the same meal`;
      return after ? `Swap to ${m.to} and apply ${m.code}: ${after}` : `Swap to ${m.to} and apply ${m.code} to save ${m.saves}`;
    case "swap_dish":
      return after ? `Swap ${m.from} for ${m.to} and it's ${after}` : `Swap ${m.from} for ${m.to} to save ${m.saves}`;
    case "coupon":
      return after ? `Coupon ${m.code} takes it to ${after}` : `Try coupon ${m.code} before you pay`;
    case "instamart_instead_of_whole_cart":
      return `${m.product} on Instamart is ${m.product_price} instead of ${m.delivery_cart_to_pay}`;
    case "instamart_instead":
      return `Grab ${m.product} on Instamart for ${m.product_price} instead of ${m.instead_of}`;
    case "healthier_swap":
      return m.cheaper ? `${m.to} is ${m.tag} and ${m.price_change} cheaper` : `${m.to} is ${m.tag} for just ${m.price_change} more`;
  }
}

function cartTemplate(b: CartCheckBrief): string {
  const head = `${b.cart.all_in} all-in.`;
  const move = moveClause(b);
  const d = b.next_drop;
  if (move && d) return `${head} ${move}, and the ${d.drop_time} drop saves another ${d.saves} on delivery.`;
  if (move) return `${head} ${move}.`;
  if (d) return `${head} Join the ${d.drop_time} gate drop and delivery is ${d.fee_each} instead of ${d.delivery_fee}.`;
  return `${head} This is already the best price on this cart.`;
}

export function templateMessage(brief: CopilotBrief): string {
  return cartTemplate(brief);
}
