import { isDemo, resetVisitor } from "@/lib/demo/visitor";
import { json } from "@/lib/pocket/http";
import { resetJourney } from "@/lib/pocket/session";
import { pocketSnapshot } from "@/lib/pocket/snapshot";
import { freshState, saveState } from "@/lib/pocket/state";

// POST /api/pocket/reset -> back to the sample month. Real Swiggy carts are
// untouched; in demo mode the visitor's test carts and orders are cleared too.
export async function POST() {
  return json(async () => {
    if (isDemo()) resetVisitor();
    await saveState(freshState());
    resetJourney();
    return pocketSnapshot();
  });
}
