import { connection } from "next/server";
import { currentCart } from "@/lib/pocket/flows";
import { CAMPUS, dropFeePerPerson, dropsAt, TYPICAL_DELIVERY_FEE } from "@/lib/pocket/hostel";
import { body, json } from "@/lib/pocket/http";
import { journey } from "@/lib/pocket/session";
import { nowMs, today } from "@/lib/pocket/state";
import { SwiggyAuthRequired } from "@/lib/swiggy/mcp";

// GET /api/hostel -> today's Hostel Drops at the campus gate.
// SIMULATED: the schedule and how many orders joined (a count only, never who).
// The fee being shared is the real delivery fee of your Swiggy cart when you have one.
export async function GET() {
  await connection(); // per-request, never prerendered
  return json(view);
}

// POST /api/hostel {action:"join"|"leave", dropId} -> SIMULATED: join or leave a drop
// (kept in your session; Swiggy MCP has no shared-delivery tool).
export async function POST(request: Request) {
  const b = await body<{ action: string; dropId: string }>(request);
  return json(async () => {
    const drop = dropsAt(today(), nowMs(), { amount: TYPICAL_DELIVERY_FEE, source: "typical" }).find((d) => d.id === b.dropId);
    if (b.action === "join" && drop?.status === "open") journey().joinedDrop = { id: drop.id, time: drop.timeLabel };
    if (b.action === "leave") journey().joinedDrop = undefined;
    return view();
  });
}

async function view() {
  {
    let fee = { amount: TYPICAL_DELIVERY_FEE, source: "typical" as "cart" | "typical" };
    try {
      const cart = await currentCart();
      if (!cart.empty && cart.bill.deliveryFee) fee = { amount: cart.bill.deliveryFee, source: "cart" };
    } catch (err) {
      if (!(err instanceof SwiggyAuthRequired)) throw err;
    }
    const drops = dropsAt(today(), nowMs(), fee).map((d) => ({
      ...d,
      // The last few joins, so the screen can count up to the engine's number (and stop there).
      ticks:
        d.status === "open"
          ? Array.from({ length: Math.min(4, d.joined) + 1 }, (_, i) => {
              const n = d.joined - Math.min(4, d.joined) + i;
              return { joined: n, feeEach: dropFeePerPerson(fee.amount, Math.max(1, n)) };
            })
          : [],
    }));
    return { gate: CAMPUS.gate, campus: CAMPUS.name, drops, joined: journey().joinedDrop ?? null };
  }
}
