import { json } from "@/lib/pocket/http";
import { resetJourney } from "@/lib/pocket/session";
import { pocketSnapshot } from "@/lib/pocket/snapshot";
import { freshState, saveState } from "@/lib/pocket/state";

// POST /api/pocket/reset -> back to the sample month (Swiggy carts are untouched).
export async function POST() {
  return json(async () => {
    await saveState(freshState());
    resetJourney();
    return pocketSnapshot();
  });
}
