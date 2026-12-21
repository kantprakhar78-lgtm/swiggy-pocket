import { runCartCheck } from "@/lib/drop/flows";
import { body, json } from "@/lib/drop/http";

// POST /api/food/check {drops} -> "Check before you pay". Reads the live cart, menu,
// coupons and Instamart prices over MCP; every figure is computed by the
// deterministic engine (lib/money/cartCheck.ts) and the Drop engine.
export async function POST(request: Request) {
  const b = await body<{ drops: boolean }>(request);
  return json(() => runCartCheck({ drops: b.drops !== false }));
}
