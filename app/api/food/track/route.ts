import { connection, type NextRequest } from "next/server";
import { PocketError, track } from "@/lib/pocket/flows";
import { json } from "@/lib/pocket/http";

// GET /api/food/track?orderId=... -> Food track_food_order (at most every 10 s).
export async function GET(request: NextRequest) {
  await connection(); // per-request, never prerendered
  const orderId = request.nextUrl.searchParams.get("orderId") ?? "";
  return json(async () => {
    if (!orderId) throw new PocketError("orderId is required");
    return track(orderId);
  });
}
