import { connection, type NextRequest } from "next/server";
import { currentCart, PocketError } from "@/lib/pocket/flows";
import { hostelGroup, splitDeliveryFee } from "@/lib/pocket/hostel";
import { json } from "@/lib/pocket/http";
import { nowMs } from "@/lib/pocket/state";
import { SwiggyAuthRequired } from "@/lib/swiggy/mcp";

// GET /api/hostel?restaurantId=... -> Hostel Mode for Food.
// The group (a count only, never names) is SIMULATED (no group orders in Swiggy MCP); the fee being
// split is the real delivery charge from your live Swiggy cart.
export async function GET(request: NextRequest) {
  await connection(); // per-request, never prerendered
  const restaurantId = request.nextUrl.searchParams.get("restaurantId") ?? "";
  return json(async () => {
    if (!restaurantId) throw new PocketError("restaurantId is required");
    const group = hostelGroup(restaurantId, nowMs());
    let deliveryFee: number | null = null;
    try {
      const cart = await currentCart();
      if (!cart.empty && cart.restaurantId === restaurantId && cart.bill.deliveryFee !== undefined) deliveryFee = cart.bill.deliveryFee;
    } catch (err) {
      if (!(err instanceof SwiggyAuthRequired)) throw err;
    }
    return { group, split: deliveryFee === null ? null : splitDeliveryFee(deliveryFee, group.orders) };
  });
}
