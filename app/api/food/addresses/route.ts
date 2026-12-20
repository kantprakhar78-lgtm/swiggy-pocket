import { connection, type NextRequest } from "next/server";
import { foodAddresses, selectFoodAddress } from "@/lib/pocket/flows";
import { body, json } from "@/lib/pocket/http";

// GET /api/food/addresses -> Food get_addresses (cached), with the selected one.
export async function GET(request: NextRequest) {
  await connection(); // per-request, never prerendered
  return json(async () => {
    const { book, selectedId } = await foodAddresses(request.nextUrl.searchParams.get("refresh") === "1");
    return { addresses: book.addresses, selectedId };
  });
}

// POST /api/food/addresses {id} -> choose the delivery address.
export async function POST(request: Request) {
  const b = await body<{ id: string }>(request);
  return json(async () => {
    await selectFoodAddress(String(b.id ?? ""));
    const { book, selectedId } = await foodAddresses();
    return { addresses: book.addresses, selectedId };
  });
}
