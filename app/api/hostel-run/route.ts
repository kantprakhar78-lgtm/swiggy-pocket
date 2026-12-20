import { connection } from "next/server";
import { instamartAddressId, PocketError } from "@/lib/pocket/flows";
import { compareRunFees, hostelRunJoiners, nextHostelRun } from "@/lib/pocket/hostel";
import { body, json } from "@/lib/pocket/http";
import { loadState, nowMs, today, updateState, type HostelRunItem } from "@/lib/pocket/state";
import { INSTAMART_MIN_ORDER, setInstamartCart, type InstamartRef } from "@/lib/swiggy/instamart";

async function view() {
  const st = await loadState();
  const next = nextHostelRun(today(), nowMs());
  const total = st.hostelRun.items.reduce((s, i) => s + i.price * i.quantity, 0);
  return {
    items: st.hostelRun.items,
    total: Math.round(total * 100) / 100,
    minOrder: INSTAMART_MIN_ORDER,
    next: { ...next, joiners: hostelRunJoiners(next.date), schedule: "Tuesday 7:30 pm and Friday 7:30 pm" },
  };
}

// GET /api/hostel-run -> the Hostel Run list. The schedule and joiners are SIMULATED.
export async function GET() {
  await connection(); // per-request, never prerendered
  return json(view);
}

type Body = {
  action: "add" | "qty" | "sync";
  product?: { id: string; name: string; price: number; quantityLabel?: string; addRef?: InstamartRef };
  productId?: string;
  quantity?: number;
};

// POST /api/hostel-run {action: "add" | "qty" | "sync"}.
// "sync" writes the list into your real Instamart cart (update_cart) and compares
// its fees alone vs shared on the Hostel Run.
export async function POST(request: Request) {
  const b = await body<Body>(request);
  return json(async () => {
    if (b.action === "add") {
      const p = b.product;
      if (!p?.id || !p.addRef?.spinId || !p.addRef?.skuId || typeof p.price !== "number") throw new PocketError("Pick a product from Instamart search");
      await updateState((st) => {
        const hit = st.hostelRun.items.find((i) => i.productId === p.id);
        if (hit) hit.quantity = Math.min(10, hit.quantity + 1);
        else {
          const item: HostelRunItem = { productId: p.id, name: p.name, price: p.price, quantity: 1, quantityLabel: p.quantityLabel, addRef: p.addRef };
          st.hostelRun.items.push(item);
        }
      });
      return view();
    }
    if (b.action === "qty") {
      const q = Math.max(0, Math.min(10, Math.floor(Number(b.quantity) || 0)));
      await updateState((st) => {
        st.hostelRun.items = st.hostelRun.items
          .map((i) => (i.productId === b.productId ? { ...i, quantity: q } : i))
          .filter((i) => i.quantity > 0);
      });
      return view();
    }
    if (b.action === "sync") {
      const st = await loadState();
      if (!st.hostelRun.items.length) throw new PocketError("Add something to the Hostel Run first");
      const cart = await setInstamartCart(
        await instamartAddressId(),
        st.hostelRun.items.map((i) => ({ ...(i.addRef as InstamartRef), quantity: i.quantity })),
      );
      const v = await view();
      // Real fees from the Instamart cart; the split across the run is Pocket's maths
      // (you + the simulated hostelmates on this run).
      return { ...v, instamartCart: cart, fees: compareRunFees(cart.billLines, v.next.joiners + 1) };
    }
    throw new PocketError("Unknown action");
  });
}
