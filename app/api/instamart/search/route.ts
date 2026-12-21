import { connection, type NextRequest } from "next/server";
import { instamartAddressId, DropError } from "@/lib/drop/flows";
import { json } from "@/lib/drop/http";
import { searchProducts } from "@/lib/swiggy/instamart";

// GET /api/instamart/search?q=maggi -> Instamart search_products.
export async function GET(request: NextRequest) {
  await connection(); // per-request, never prerendered
  const q = (request.nextUrl.searchParams.get("q") ?? "").trim();
  return json(async () => {
    if (!q) throw new DropError("Type something to search");
    return { products: await searchProducts(await instamartAddressId(), q.slice(0, 80)) };
  });
}
