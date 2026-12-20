import { addAllToCart, PocketError } from "@/lib/pocket/flows";
import { body, json } from "@/lib/pocket/http";
import { FOOD_ORDER_CAP } from "@/lib/swiggy/food";

// POST /api/food/onestop/add {restaurant:{id,name}, items:[{itemId,quantity}], coupon?}
// -> "Add all to cart": update_food_cart with every dish, then apply_food_coupon.
export async function POST(request: Request) {
  const b = await body<{ restaurant: { id: string; name?: string }; items: Array<{ itemId: string; quantity: number }>; coupon?: string }>(request);
  return json(async () => {
    const id = String(b.restaurant?.id ?? "");
    if (!id) throw new PocketError("restaurant is required");
    const items = (Array.isArray(b.items) ? b.items : [])
      .map((i) => ({ itemId: String(i.itemId), quantity: Math.max(0, Math.min(20, Math.floor(Number(i.quantity) || 0))) }))
      .filter((i) => i.itemId && i.quantity > 0);
    const coupon = typeof b.coupon === "string" && /^[A-Z0-9]{3,20}$/i.test(b.coupon) ? b.coupon : undefined;
    return { ...(await addAllToCart({ id, name: b.restaurant?.name }, items, coupon)), cap: FOOD_ORDER_CAP };
  });
}
