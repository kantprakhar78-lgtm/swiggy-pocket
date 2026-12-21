import { connection } from "next/server";
import { DropError, gangView, leaveGang, registerGang } from "@/lib/drop/flows";
import { body, json } from "@/lib/drop/http";

// GET /api/gang -> your Gang Pass: members (shown as "Friend 1…7" only), your
// gang in the next drop, and the monthly gang recap. The gang, its Student
// Rewards check and its members' drops are SIMULATED.
export async function GET() {
  await connection(); // per-request, never prerendered
  return json(gangView);
}

// POST /api/gang {action:"register", size} | {action:"leave"}
export async function POST(request: Request) {
  const b = await body<{ action: string; size: number }>(request);
  return json(async () => {
    if (b.action === "register") return registerGang(Number(b.size));
    if (b.action === "leave") return leaveGang();
    throw new DropError("Unknown action");
  });
}
