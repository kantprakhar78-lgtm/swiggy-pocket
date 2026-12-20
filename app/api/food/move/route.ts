import { applyMove } from "@/lib/pocket/flows";
import { body, json } from "@/lib/pocket/http";

// POST /api/food/move {checkId, suggestionId} -> take a suggested move on the real carts.
export async function POST(request: Request) {
  const b = await body<{ checkId: string; suggestionId: string }>(request);
  return json(() => applyMove(String(b.checkId ?? ""), String(b.suggestionId ?? "")));
}
