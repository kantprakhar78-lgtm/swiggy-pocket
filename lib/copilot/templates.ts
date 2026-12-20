// Deterministic fallback copy. Used when there is no API key, the model errors
// or refuses, or its message fails validation. Only uses values from the brief.

import type { CartCheckBrief, CopilotBrief, HomeBrief } from "./brief";

function moveSentence(b: CartCheckBrief): string {
  const m = b.best_move;
  if (!m) return "";
  const after = b.if_best_move_taken
    ? ` and keeps ${b.if_best_move_taken.pot_left_after} in your ${b.pot.name} pot`
    : "";
  switch (m.type) {
    case "swap_dish":
      return ` Swap ${m.from} for ${m.to}: saves ${m.saves}${after}.`;
    case "coupon":
      return m.saves ? ` Apply ${m.code}: saves ${m.saves}${after}.` : ` Try coupon ${m.code} before you pay.`;
    case "instamart_instead":
      return ` Grab ${m.product} on Instamart for ${m.product_price} instead of ${m.instead_of}: saves ${m.saves}.`;
  }
}

function cartTemplate(b: CartCheckBrief): string {
  const pot = b.pot.name;
  let head: string;
  if (b.verdict === "over") {
    head = b.if_ordered_as_is.over_pot_by
      ? `This ${b.cart.to_pay} cart is ${b.if_ordered_as_is.over_pot_by} more than your ${pot} pot has left (${b.pot.left}).`
      : `This ${b.cart.to_pay} cart is more than your ${pot} pot has left (${b.pot.left}).`;
  } else if (b.verdict === "tight") {
    head = `This ${b.cart.to_pay} cart fits, but it's above your safe ${b.pot.safe_per_day_till_month_end} a day for ${pot}.`;
  } else {
    head = `This ${b.cart.to_pay} cart fits your ${pot} pot, you'll still have ${b.if_ordered_as_is.pot_left_after} left.`;
  }
  return head + moveSentence(b);
}

function homeTemplate(b: HomeBrief): string {
  const short = b.pots
    .filter((p) => !p.lasts_the_month && p.runs_out_on)
    .sort((a, z) => z.days_short_of_month_end - a.days_short_of_month_end)[0];
  if (short) {
    const othersLast = b.pots.filter((p) => p !== short).every((p) => p.lasts_the_month);
    if (short.runs_out_on === "today") {
      const days = short.days_short_of_month_end;
      return (
        `Your ${short.name} pot is down to ${short.left} with ${days} ${days === 1 ? "day" : "days"} left in the month. ` +
        `Hold off on ${short.name} orders till it refills${othersLast ? ", your other pots last the month" : ""}.`
      );
    }
    return `Heads up: at this pace your ${short.name} pot runs out on ${short.runs_out_on}. Keep it under ${short.safe_per_day_till_month_end} a day to make it to month end.`;
  }
  return b.on_track_streak_days > 0
    ? `All pots last the month. You're on a ${b.on_track_streak_days}-day on-track streak, keep it going.`
    : `All pots last the month at this pace.`;
}

export function templateMessage(brief: CopilotBrief): string {
  return brief.task === "cart_check" ? cartTemplate(brief) : homeTemplate(brief);
}
