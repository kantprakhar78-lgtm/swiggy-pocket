import { groupOptimise } from "@/lib/pocket/flows";
import { body, json } from "@/lib/pocket/http";

// POST /api/hostel/group {orders:[{person:"Friend 1", craving:"farmhouse pizza"}...]}
// -> the group optimiser. Friends are SIMULATED (Swiggy MCP has no shared cart);
// restaurants, menus, prices and coupons are real search_restaurants,
// get_restaurant_menu and fetch_food_coupons results. Fees are an estimate.
export async function POST(request: Request) {
  const b = await body<{ orders: Array<{ person: string; craving: string }> }>(request);
  return json(() =>
    groupOptimise(
      (Array.isArray(b.orders) ? b.orders : []).map((o) => ({ person: String(o?.person ?? ""), craving: String(o?.craving ?? "") })),
    ),
  );
}
