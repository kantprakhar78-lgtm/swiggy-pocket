import { connection, type NextRequest } from "next/server";
import { foodAddressId, menuFor, DropError } from "@/lib/drop/flows";
import { json } from "@/lib/drop/http";

// GET /api/food/menu?restaurantId=... -> Food get_restaurant_menu (first pages, cached).
export async function GET(request: NextRequest) {
  await connection(); // per-request, never prerendered
  const restaurantId = request.nextUrl.searchParams.get("restaurantId") ?? "";
  return json(async () => {
    if (!restaurantId) throw new DropError("restaurantId is required");
    return { menu: await menuFor(restaurantId, await foodAddressId()) };
  });
}
