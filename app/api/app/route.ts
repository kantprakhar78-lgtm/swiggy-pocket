import { connection } from "next/server";
import { json } from "@/lib/drop/http";
import { appSnapshot } from "@/lib/drop/snapshot";

// GET /api/app -> the app clock, hostel, gang and joined drop (no money history).
export async function GET() {
  await connection(); // per-request, never prerendered
  return json(appSnapshot);
}
