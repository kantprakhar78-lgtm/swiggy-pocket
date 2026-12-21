import { isDemo, resetVisitor } from "@/lib/demo/visitor";
import { json } from "@/lib/drop/http";
import { resetSession } from "@/lib/drop/session";
import { appSnapshot } from "@/lib/drop/snapshot";
import { freshState, saveState } from "@/lib/drop/state";

// POST /api/app/reset -> back to 7:45 pm with no drop joined and no gang. Real
// Swiggy carts are untouched; in demo mode the visitor's test carts and orders are cleared too.
export async function POST() {
  return json(async () => {
    if (isDemo()) resetVisitor();
    await saveState(freshState());
    resetSession();
    return appSnapshot();
  });
}
