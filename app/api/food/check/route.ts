import { runCartCheck } from "@/lib/pocket/flows";
import { body, isPot, json } from "@/lib/pocket/http";

// POST /api/food/check {pot} -> AI cart check. Reads the live cart, menu, coupons
// and Instamart prices over MCP; the verdict and every suggestion are computed by
// the deterministic engine (lib/money/cartCheck.ts).
export async function POST(request: Request) {
  const b = await body<{ pot: string; drops: boolean }>(request);
  return json(() => runCartCheck(isPot(b.pot) ? b.pot : "meals", { drops: b.drops !== false }));
}
