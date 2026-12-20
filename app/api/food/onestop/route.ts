import { oneStopSearch } from "@/lib/pocket/flows";
import { body, json } from "@/lib/pocket/http";

// POST /api/food/onestop {text:"pizza + butter paneer", budget?:500} -> One-Stop Cart.
// search_restaurants per craving, get_restaurant_menu per candidate, then the
// deterministic engine (lib/money/onestop.ts) keeps restaurants that have everything.
export async function POST(request: Request) {
  const b = await body<{ text: string; budget: number }>(request);
  const budget = typeof b.budget === "number" && b.budget > 0 ? b.budget : null;
  return json(() => oneStopSearch(String(b.text ?? "").slice(0, 200), budget));
}
