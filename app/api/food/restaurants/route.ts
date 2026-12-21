import { connection, type NextRequest } from "next/server";
import { foodAddressId, DropError } from "@/lib/drop/flows";
import { json } from "@/lib/drop/http";
import { searchRestaurants } from "@/lib/swiggy/food";

// GET /api/food/restaurants?q=biryani -> Food search_restaurants (open ones).
export async function GET(request: NextRequest) {
  await connection(); // per-request, never prerendered
  const q = (request.nextUrl.searchParams.get("q") ?? "").trim();
  return json(async () => {
    if (!q) throw new DropError("Type something to search");
    return { restaurants: await searchRestaurants(await foodAddressId(), q.slice(0, 80)) };
  });
}
