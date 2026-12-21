import { connection } from "next/server";
import { DropError, instamartAddressId } from "@/lib/drop/flows";
import { CAMPUS, compareRunFees, nextHostelRun, runSchedule } from "@/lib/drop/drops";
import { body, json } from "@/lib/drop/http";
import { loadState, nowMs, today, updateState, type DropState, type HostelRunItem } from "@/lib/drop/state";
import { INSTAMART_MIN_ORDER, setInstamartCart, type InstamartCartView, type InstamartRef } from "@/lib/swiggy/instamart";

function view(st: DropState, cart?: InstamartCartView) {
  const next = nextHostelRun(today(), nowMs());
  const total = st.hostelRun.items.reduce((s, i) => s + i.price * i.quantity, 0);
  return {
    items: st.hostelRun.items,
    total: Math.round(total * 100) / 100,
    minOrder: INSTAMART_MIN_ORDER,
    // SIMULATED: the schedule and how many hostelmates are on it (a count, never who).
    next: { ...next, hostelmates: CAMPUS.runHostelmates, schedule: runSchedule() },
    // REAL: the Instamart cart (update_cart) and its fees; the split across the run is the Drop engine's.
    instamartCart: cart ?? null,
    fees: cart && !cart.empty ? compareRunFees(cart.billLines, CAMPUS.runHostelmates + 1) : null,
  };
}

/** Writes the run list into your real Instamart cart (update_cart), so its fees are Swiggy's own. */
async function sync(st: DropState) {
  const cart = await setInstamartCart(
    await instamartAddressId(),
    st.hostelRun.items.map((i) => ({ ...(i.addRef as InstamartRef), quantity: i.quantity })),
  );
  return view(st, cart);
}

// GET /api/run -> the Hostel Run list (Tuesday and Friday 7:30 pm at the gate).
export async function GET() {
  await connection(); // per-request, never prerendered
  return json(async () => view(await loadState()));
}

type Body = {
  action: "add" | "qty" | "sync";
  product?: { id: string; name: string; price: number; quantityLabel?: string; addRef?: InstamartRef };
  productId?: string;
  quantity?: number;
};

// POST /api/run {action:"add"|"qty"|"sync"} -> changes the list and syncs it to the real Instamart cart.
export async function POST(request: Request) {
  const b = await body<Body>(request);
  return json(async () => {
    if (b.action === "add") {
      const p = b.product;
      if (!p?.id || !p.addRef?.spinId || !p.addRef?.skuId || typeof p.price !== "number") throw new DropError("Pick a product from Instamart search");
      const st = await updateState((s) => {
        const hit = s.hostelRun.items.find((i) => i.productId === p.id);
        if (hit) hit.quantity = Math.min(10, hit.quantity + 1);
        else {
          const item: HostelRunItem = { productId: p.id, name: p.name, price: p.price, quantity: 1, quantityLabel: p.quantityLabel, addRef: p.addRef };
          s.hostelRun.items.push(item);
        }
      });
      return sync(st);
    }
    if (b.action === "qty") {
      const q = Math.max(0, Math.min(10, Math.floor(Number(b.quantity) || 0)));
      const st = await updateState((s) => {
        s.hostelRun.items = s.hostelRun.items.map((i) => (i.productId === b.productId ? { ...i, quantity: q } : i)).filter((i) => i.quantity > 0);
      });
      return sync(st);
    }
    if (b.action === "sync") {
      const st = await loadState();
      if (!st.hostelRun.items.length) throw new DropError("Add something to the Hostel Run first");
      return sync(st);
    }
    throw new DropError("Unknown action");
  });
}
