import { connection, type NextRequest } from "next/server";
import { DropError, track } from "@/lib/drop/flows";
import { json } from "@/lib/drop/http";

// GET /api/food/track?orderId=... -> Food track_food_order (at most every 10 s).
export async function GET(request: NextRequest) {
  await connection(); // per-request, never prerendered
  const orderId = request.nextUrl.searchParams.get("orderId") ?? "";
  return json(async () => {
    if (!orderId) throw new DropError("orderId is required");
    return track(orderId);
  });
}
