import { PocketError, placeFoodOrder } from "@/lib/pocket/flows";
import { body, isPot, json } from "@/lib/pocket/http";

// POST /api/food/order {confirm: true, pot, toPay} -> Food place_food_order (Cash on delivery).
// A REAL order: only after the user confirmed the cart, total and address on screen,
// only with SWIGGY_ALLOW_ORDER_PLACEMENT=true, never retried.
export async function POST(request: Request) {
  const b = await body<{ confirm: boolean; pot: string; toPay: number }>(request);
  return json(async () => {
    if (b.confirm !== true) throw new PocketError("Confirm the order first");
    if (typeof b.toPay !== "number") throw new PocketError("Missing the total you confirmed");
    return placeFoodOrder(isPot(b.pot) ? b.pot : "meals", b.toPay);
  });
}
