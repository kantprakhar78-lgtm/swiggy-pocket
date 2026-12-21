import { connection } from "next/server";
import { DropError, dropsView, joinDrop, leaveDrop, sendDrop } from "@/lib/drop/flows";
import { body, json } from "@/lib/drop/http";

// GET /api/drops -> today's Gate Drops at the hostel gate.
// SIMULATED: the schedule and how many orders joined (a count only, never who).
// REAL: the delivery fee being shared (get_food_cart) and the cart you attach.
export async function GET() {
  await connection(); // per-request, never prerendered
  return json(dropsView);
}

// POST /api/drops {action:"join"|"leave"|"send", dropId}
// join: SIMULATED join that attaches your real Food cart (get_food_cart).
// send: demo control, skips ahead to the drop leaving the gate.
export async function POST(request: Request) {
  const b = await body<{ action: string; dropId: string }>(request);
  return json(async () => {
    if (b.action === "join") await joinDrop(String(b.dropId ?? ""));
    else if (b.action === "leave") leaveDrop();
    else if (b.action === "send") sendDrop();
    else throw new DropError("Unknown action");
    return dropsView();
  });
}
