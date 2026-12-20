import { connection } from "next/server";
import { currentCart, setCart } from "@/lib/pocket/flows";
import { body, json } from "@/lib/pocket/http";
import { FOOD_ORDER_CAP } from "@/lib/swiggy/food";

// GET /api/food/cart -> Food get_food_cart.
export async function GET() {
  await connection(); // per-request, never prerendered
  return json(async () => ({ cart: await currentCart(), cap: FOOD_ORDER_CAP }));
}

// POST /api/food/cart {restaurant:{id,name}, items:[{itemId, quantity}]} -> Food update_food_cart
// (the full list; quantities are absolute). An empty list flushes the cart.
export async function POST(request: Request) {
  const b = await body<{ restaurant: { id: string; name?: string }; items: Array<{ itemId: string; quantity: number }> }>(request);
  return json(async () => {
    const restaurant = { id: String(b.restaurant?.id ?? ""), name: b.restaurant?.name };
    const items = (Array.isArray(b.items) ? b.items : [])
      .map((i) => ({ itemId: String(i.itemId), quantity: Math.max(0, Math.min(20, Math.floor(Number(i.quantity) || 0))) }))
      .filter((i) => i.itemId);
    return { cart: await setCart(restaurant, items), cap: FOOD_ORDER_CAP };
  });
}
