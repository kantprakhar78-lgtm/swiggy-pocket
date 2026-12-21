import { oneStopSearch } from "@/lib/drop/flows";
import { body, json } from "@/lib/drop/http";

// POST /api/food/onestop {text:"pizza + butter paneer", maxTotal?:500} -> One-Stop Cart.
// search_restaurants per craving, get_restaurant_menu per candidate, then the
// deterministic engine (lib/money/onestop.ts) keeps restaurants that have everything.
export async function POST(request: Request) {
  const b = await body<{ text: string; maxTotal: number }>(request);
  const maxTotal = typeof b.maxTotal === "number" && b.maxTotal > 0 ? b.maxTotal : null;
  return json(() => oneStopSearch(String(b.text ?? "").slice(0, 200), maxTotal));
}
