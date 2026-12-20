import { connection } from "next/server";
import { json } from "@/lib/pocket/http";
import { pocketSnapshot } from "@/lib/pocket/snapshot";

// GET /api/pocket -> pots, forecasts, streak, Wrapped stats (deterministic engine).
export async function GET() {
  await connection(); // per-request, never prerendered
  return json(pocketSnapshot);
}
