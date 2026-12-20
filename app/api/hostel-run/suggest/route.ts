import { connection } from "next/server";
import { instamartAddressId } from "@/lib/pocket/flows";
import { restockSuggestions } from "@/lib/pocket/hostel";
import { json } from "@/lib/pocket/http";
import { loadState } from "@/lib/pocket/state";
import { goToItems } from "@/lib/swiggy/instamart";

// GET /api/hostel-run/suggest -> "Pocket suggests": 3 restock picks from the
// student's Instamart history (your_go_to_items), minus what's already on the run.
export async function GET() {
  await connection(); // per-request, never prerendered
  return json(async () => {
    const goTo = await goToItems(await instamartAddressId());
    const st = await loadState();
    return { products: restockSuggestions(goTo, st.hostelRun.items) };
  });
}
