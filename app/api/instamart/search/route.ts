import { connection, type NextRequest } from "next/server";
import { instamartAddressId, PocketError } from "@/lib/pocket/flows";
import { json } from "@/lib/pocket/http";
import { searchProducts } from "@/lib/swiggy/instamart";

// GET /api/instamart/search?q=maggi -> Instamart search_products.
export async function GET(request: NextRequest) {
  await connection(); // per-request, never prerendered
  const q = (request.nextUrl.searchParams.get("q") ?? "").trim();
  return json(async () => {
    if (!q) throw new PocketError("Type something to search");
    return { products: await searchProducts(await instamartAddressId(), q.slice(0, 80)) };
  });
}
