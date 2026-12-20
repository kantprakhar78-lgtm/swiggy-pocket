import { connection, type NextRequest } from "next/server";
import { foodAddressId, PocketError } from "@/lib/pocket/flows";
import { json } from "@/lib/pocket/http";
import { searchRestaurants } from "@/lib/swiggy/food";

// GET /api/food/restaurants?q=biryani -> Food search_restaurants (open ones).
export async function GET(request: NextRequest) {
  await connection(); // per-request, never prerendered
  const q = (request.nextUrl.searchParams.get("q") ?? "").trim();
  return json(async () => {
    if (!q) throw new PocketError("Type something to search");
    return { restaurants: await searchRestaurants(await foodAddressId(), q.slice(0, 80)) };
  });
}
