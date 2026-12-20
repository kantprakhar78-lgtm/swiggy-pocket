import { connection } from "next/server";
import { instamartAddressId } from "@/lib/pocket/flows";
import { restockSuggestions } from "@/lib/pocket/hostel";
import { json } from "@/lib/pocket/http";
import { loadState } from "@/lib/pocket/state";
import { goToItems, searchProducts } from "@/lib/swiggy/instamart";

// GET /api/hostel-run/suggest -> "Pocket suggests": 3 restock picks from the
// student's Instamart history (your_go_to_items), minus what's already on the run.
// Each pick is then looked up with search_products, so its price and Add come from
// a fresh search result (one search at a time).
export async function GET() {
  await connection(); // per-request, never prerendered
  return json(async () => {
    const addressId = await instamartAddressId();
    const st = await loadState();
    const picks = restockSuggestions(await goToItems(addressId), st.hostelRun.items);
    const products = [];
    for (const p of picks) {
      const found = await searchProducts(addressId, p.name);
      const hit = found.find((x) => x.id === p.id || x.name === p.name) ?? found.find((x) => x.inStock !== false);
      if (hit) products.push(hit);
    }
    return { products };
  });
}
