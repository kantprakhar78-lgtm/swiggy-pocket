import { DropError, placeFoodOrder } from "@/lib/drop/flows";
import { body, json } from "@/lib/drop/http";

// POST /api/food/order {confirm: true, toPay} -> Food place_food_order (Cash on delivery).
// With ALLOW_REAL_ORDER unset (the default) it stops at "Order ready to place (demo mode)".
// A REAL order only after the user confirmed the cart, total and address in a dialog; never retried.
export async function POST(request: Request) {
  const b = await body<{ confirm: boolean; toPay: number }>(request);
  return json(async () => {
    if (b.confirm !== true) throw new DropError("Confirm the order first");
    if (typeof b.toPay !== "number") throw new DropError("Missing the total you confirmed");
    return placeFoodOrder(b.toPay);
  });
}
