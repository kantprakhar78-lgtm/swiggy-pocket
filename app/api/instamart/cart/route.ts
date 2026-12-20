import { connection } from "next/server";
import { instamartAddressId, PocketError } from "@/lib/pocket/flows";
import { body, json } from "@/lib/pocket/http";
import { addToInstamartCart, getInstamartCart, INSTAMART_MIN_ORDER } from "@/lib/swiggy/instamart";

// GET /api/instamart/cart -> Instamart get_cart.
export async function GET() {
  await connection(); // per-request, never prerendered
  return json(async () => ({ cart: await getInstamartCart(), minOrder: INSTAMART_MIN_ORDER }));
}

// POST /api/instamart/cart {spinId, skuId, quantity} -> add to the Instamart cart (update_cart with the full list).
export async function POST(request: Request) {
  const b = await body<{ spinId: string; skuId: string; quantity: number }>(request);
  return json(async () => {
    if (!b.spinId || !b.skuId) throw new PocketError("spinId and skuId are required");
    const qty = Math.max(1, Math.min(10, Math.floor(Number(b.quantity) || 1)));
    const cart = await addToInstamartCart(await instamartAddressId(), { spinId: b.spinId, skuId: b.skuId }, qty);
    return { cart, minOrder: INSTAMART_MIN_ORDER };
  });
}
