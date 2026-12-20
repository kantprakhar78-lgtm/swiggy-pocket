"use client";

import { useCallback, useEffect, useState } from "react";
import type { InstamartProduct } from "@/lib/money/types";
import type { FeeSplit, HostelGroup } from "@/lib/pocket/hostel";
import type { HostelRunItem } from "@/lib/pocket/state";
import type { InstamartCartView } from "@/lib/swiggy/instamart";
import { api, ApiError, inr, shortDay } from "./api";
import { ConnectCard } from "./FoodScreen";
import { usePocket } from "./PocketContext";
import { Button, ErrorNote, PoweredBy, Spinner, Tag } from "./ui";
import { useHostelOptIn } from "./useHostelOptIn";

type Err = { message: string; needsAuth?: boolean; swiggy?: { tool: string; reportId?: string } } | null;
const toErr = (e: unknown): Err =>
  e instanceof ApiError ? { message: e.message, needsAuth: e.needsAuth, swiggy: e.swiggy } : { message: (e as Error)?.message ?? "Something went wrong" };

export function HostelScreen() {
  const [mode, setMode] = useState<"together" | "run">("together");
  return (
    <div className="space-y-4 px-5 pb-8 pt-1">
      <header>
        <div className="text-[13px] font-semibold text-mute">Hostel Mode</div>
        <h1 className="text-[26px] font-extrabold leading-tight">Order like a hostel</h1>
      </header>
      <GroupOptIn />
      <div className="grid grid-cols-2 rounded-xl bg-white p-1 ring-1 ring-line" role="tablist">
        {(
          [
            ["together", "Order together"],
            ["run", "Hostel Run"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            role="tab"
            aria-selected={mode === id}
            onClick={() => setMode(id)}
            className={`rounded-lg py-2 text-[13.5px] font-bold ${mode === id ? "bg-ink text-white" : "text-mute"}`}
          >
            {label}
          </button>
        ))}
      </div>
      {mode === "together" ? <Together /> : <HostelRun />}
    </div>
  );
}

function GroupOptIn() {
  const { on, decided, set } = useHostelOptIn();
  return (
    <div className="rounded-2xl bg-white px-4 py-3 ring-1 ring-line">
      <div className="flex items-center justify-between gap-3">
        <span id="hostel-groups-label" className="text-[14px] font-bold">Show me hostel group orders</span>
        <button
          role="switch"
          aria-checked={on}
          aria-labelledby="hostel-groups-label"
          onClick={() => set(!on)}
          className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${on ? "bg-[#FC8019]" : "bg-zinc-300"}`}
        >
          <span className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-all ${on ? "left-6" : "left-1"}`} />
        </button>
      </div>
      {!decided && (
        <p className="mt-1 text-[12px] leading-snug text-mute">Off by default. Shows counts only, never names or rooms.</p>
      )}
    </div>
  );
}

function Together() {
  const { restaurant, cart, setTab } = usePocket();
  const { on } = useHostelOptIn();
  const restaurantId = cart && !cart.empty && cart.restaurantId ? cart.restaurantId : restaurant?.id;
  const name = cart && !cart.empty && cart.restaurantName ? cart.restaurantName : restaurant?.name;
  const [data, setData] = useState<{ group: HostelGroup; split: FeeSplit | null } | null>(null);
  const [joined, setJoined] = useState(false);
  const [err, setErr] = useState<Err>(null);

  useEffect(() => {
    if (!restaurantId || !on) return;
    api<{ group: HostelGroup; split: FeeSplit | null }>(`/api/hostel?restaurantId=${encodeURIComponent(restaurantId)}`)
      .then(setData)
      .catch((e) => setErr(toErr(e)));
  }, [restaurantId, on]);

  if (!on) {
    return (
      <div className="rounded-2xl bg-white p-5 text-center ring-1 ring-line">
        <div className="text-[28px]">🛵</div>
        <div className="mt-1 text-[15px] font-extrabold">Group orders are off</div>
        <p className="mt-1 text-[13px] text-ink-soft">Switch on &quot;Show me hostel group orders&quot; above to share one rider and split the delivery fee.</p>
      </div>
    );
  }
  if (!restaurantId) {
    return (
      <div className="rounded-2xl bg-white p-5 text-center ring-1 ring-line">
        <div className="text-[28px]">🛵</div>
        <div className="mt-1 text-[15px] font-extrabold">See how many are ordering with you</div>
        <p className="mt-1 text-[13px] text-ink-soft">Pick a restaurant in Food. Pocket shows how many hostelmates order from it and splits the delivery fee by rider.</p>
        <Button className="mt-3 w-full" onClick={() => setTab("food")}>
          Find food
        </Button>
      </div>
    );
  }
  if (!data) return err ? <ErrorNote error={err} /> : <div className="shimmer h-40 rounded-2xl" />;
  const { group, split } = data;
  return (
    <div className="space-y-3">
      <section className="rounded-2xl bg-[#FFE7D6] p-4 text-[#282C3F] ring-1 ring-[#FC8019]/30">
        <div className="flex items-center justify-between">
          <div className="text-[12px] font-bold uppercase tracking-wide text-[#282C3F]/60">Ordering now</div>
          <Tag kind="sim" />
        </div>
        <div className="mt-2 flex items-baseline gap-2">
          <span className="text-[40px] font-extrabold leading-none text-[#FC8019]">{group.orders}</span>
          <span className="text-[15px] font-bold">hostelmates</span>
        </div>
        <div className="mt-1 text-[14px] leading-snug">
          {group.orders} hostelmates ordering from <b>{name}</b> · group locks in <b>{group.minutesLeft} min</b>
        </div>
        <div className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-white/70 px-2.5 py-1 text-[12.5px] font-bold">
          🛵 {group.orders} hostelmates · {group.riders} riders instead of {group.orders}
        </div>
        <p className="mt-2 text-[11.5px] text-[#282C3F]/70">Counts only. Pocket never shows who is ordering or where they live.</p>
        {joined && <div className="pop mt-2 rounded-lg bg-[#FC8019] px-3 py-1.5 text-[12.5px] font-bold text-white">You&apos;re in: your order rides with {split ? split.ordersInBundle - 1 : 3} others.</div>}
      </section>

      <section className="rounded-2xl bg-white p-4 ring-1 ring-line">
        <div className="mb-2 flex items-center justify-between">
          <div className="text-[15px] font-extrabold">Split the delivery fee</div>
          <Tag kind="engine" />
        </div>
        {split && split.deliveryFee > 0 ? (
          <>
            <div className="space-y-1 text-[13px]">
              <div className="flex justify-between text-ink-soft">
                <span className="flex items-center gap-1.5">
                  Delivery fee on your cart <Tag kind="live" tool="get_food_cart" />
                </span>
                <span>{inr(split.deliveryFee)}</span>
              </div>
              <div className="flex justify-between text-ink-soft">
                <span>Orders on your rider (max 4)</span>
                <span>{split.ordersInBundle}</span>
              </div>
              <div className="flex justify-between border-t border-dashed border-line pt-1.5 text-[15px] font-extrabold">
                <span>Your share</span>
                <span>{inr(split.yourShare)}</span>
              </div>
            </div>
            <div className="mt-2 rounded-lg bg-[#FFE7D6] px-3 py-2 text-[13px] font-bold text-[#282C3F]">You save {inr(split.youSave)}</div>
            <p className="mt-1.5 text-[11.5px] text-mute">Swiggy One / Student Rewards member? You still split small-order and platform fees.</p>
          </>
        ) : (
          <div className="text-[13px] text-mute">
            {split ? "Your cart has free delivery already." : "Add a dish from this restaurant to see your real delivery fee split."}
          </div>
        )}
        <Button className="mt-3 w-full" tone={joined ? "soft" : "primary"} onClick={() => setJoined((j) => !j)}>
          {joined ? "Leave the group" : "Join the group order"}
        </Button>
        <p className="mt-2 text-[11px] leading-snug text-mute">
          Swiggy MCP has no shared-cart or group-order tool yet, so the group and joining are simulated. One rider carries up to 4 orders. The fee is your real one from
          Swiggy; the split is Pocket&apos;s maths. Your own order is still placed on your own cart.
        </p>
      </section>
    </div>
  );
}

interface RunView {
  items: HostelRunItem[];
  total: number;
  minOrder: number;
  next: { date: string; weekday: string; isToday: boolean; time: string; joiners: number };
  instamartCart?: InstamartCartView;
}

function HostelRun() {
  const { connected, servers, snapshot } = usePocket();
  const [run, setRun] = useState<RunView | null>(null);
  const [q, setQ] = useState("");
  const [products, setProducts] = useState<InstamartProduct[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<Err>(null);
  const [imCart, setImCart] = useState<InstamartCartView | null>(null);
  const [suggested, setSuggested] = useState<InstamartProduct[] | null>(null);
  const listKey = run?.items.map((i) => i.productId).join(",");

  useEffect(() => {
    if (servers && !connected("instamart")) return;
    api<{ products: InstamartProduct[] }>("/api/hostel-run/suggest")
      .then((r) => setSuggested(r.products))
      .catch(() => setSuggested([]));
  }, [listKey, servers, connected]);

  const load = useCallback(() => {
    api<RunView>("/api/hostel-run")
      .then(setRun)
      .catch((e) => setErr(toErr(e)));
  }, []);
  useEffect(load, [load]);

  if (servers && !connected("instamart")) return <ConnectCard what="plan an Instamart Hostel Run" />;
  if (!run) return <div className="shimmer h-40 rounded-2xl" />;

  const search = async (query: string) => {
    if (!query.trim()) return;
    setBusy("search");
    setErr(null);
    try {
      setProducts((await api<{ products: InstamartProduct[] }>(`/api/instamart/search?q=${encodeURIComponent(query)}`)).products);
    } catch (e) {
      setErr(toErr(e));
    } finally {
      setBusy(null);
    }
  };
  const post = async (body: unknown, key: string) => {
    setBusy(key);
    setErr(null);
    try {
      const r = await api<RunView>("/api/hostel-run", { body });
      setRun(r);
      if (r.instamartCart) setImCart(r.instamartCart);
    } catch (e) {
      setErr(toErr(e));
    } finally {
      setBusy(null);
    }
  };
  const imPot = snapshot?.pots.find((p) => p.pot === "instamart");

  return (
    <div className="space-y-3">
      <section className="rounded-2xl bg-[#282C3F] p-4 text-white">
        <div className="flex items-center justify-between">
          <div className="text-[12px] font-bold uppercase tracking-wide text-white/70">Next Hostel Run</div>
          <span className="rounded-full bg-white/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide">Simulated schedule</span>
        </div>
        <div className="mt-1 text-[20px] font-extrabold leading-tight">
          {run.next.isToday ? "Today" : run.next.weekday}, {shortDay(run.next.date)} · {run.next.time}
        </div>
        <div className="text-[13px] text-white/85">Hostel gate drop · every Tuesday and Friday · {run.next.joiners} hostelmates in</div>
      </section>

      {suggested && suggested.length > 0 && (
        <section className="rounded-2xl bg-[#FFE7D6] p-3 ring-1 ring-[#FC8019]/30">
          <div className="mb-1.5 flex items-center justify-between px-1">
            <div>
              <div className="text-[14px] font-extrabold text-[#282C3F]">✦ Pocket suggests</div>
              <div className="text-[11.5px] text-[#282C3F]/70">Running low? From your usual Instamart buys.</div>
            </div>
            <Tag kind="live" tool="your_go_to_items" server="instamart" />
          </div>
          <ul className="space-y-1.5">
            {suggested.map((p) => (
              <li key={p.id} className="flex items-center gap-2 rounded-xl bg-white px-3 py-2">
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[13.5px] font-semibold">{p.name}</div>
                  <div className="text-[12px] text-mute">
                    {p.quantityLabel ? `${p.quantityLabel} · ` : ""}
                    <b className="text-ink">{inr(p.price)}</b>
                  </div>
                </div>
                <Button tone="soft" className="!px-3 !py-1.5 text-[12.5px]" disabled={!!busy} busy={busy === p.id} onClick={() => post({ action: "add", product: p }, p.id)}>
                  Add
                </Button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void search(q);
        }}
        className="flex items-center gap-2 rounded-2xl bg-white px-4 py-3 ring-1 ring-line focus-within:ring-pink-600"
      >
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Add to the run: maggi, milk, coke…"
          className="flex-1 bg-transparent text-[14px] outline-none placeholder:text-mute"
          aria-label="Search Instamart"
        />
        {busy === "search" ? <Spinner className="text-pink-700" /> : <button className="text-[13px] font-bold text-pink-700">Search</button>}
      </form>
      <ErrorNote error={err} />

      {products && (
        <section className="rounded-2xl bg-white p-3 ring-1 ring-line">
          <div className="mb-2 flex items-center justify-between px-1">
            <div className="text-[13px] font-bold text-mute">{products.length} on Instamart</div>
            <Tag kind="live" tool="search_products" server="instamart" />
          </div>
          <ul className="divide-y divide-line">
            {products.slice(0, 6).map((p) => (
              <li key={p.id} className="flex items-center gap-3 px-1 py-2">
                {p.imageUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={p.imageUrl} alt="" width={44} height={44} className="h-11 w-11 rounded-lg object-cover" />
                ) : (
                  <div className="h-11 w-11 rounded-lg bg-pink-50" />
                )}
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[13.5px] font-semibold">{p.name}</div>
                  <div className="text-[12px] text-mute">
                    {p.quantityLabel} · <b className="text-ink">{inr(p.price)}</b>
                    {p.mrp && p.mrp > p.price ? <span className="ml-1 line-through">{inr(p.mrp)}</span> : null}
                  </div>
                </div>
                <Button
                  tone="soft"
                  className="!px-3 !py-1.5 text-[12.5px]"
                  disabled={p.inStock === false || !!busy}
                  busy={busy === p.id}
                  onClick={() => post({ action: "add", product: p }, p.id)}
                >
                  {p.inStock === false ? "Out" : "Add"}
                </Button>
              </li>
            ))}
          </ul>
          <div className="mt-1 flex justify-center">
            <PoweredBy brand="instamart" compact />
          </div>
        </section>
      )}

      <section className="rounded-2xl bg-white p-4 ring-1 ring-line">
        <div className="mb-2 flex items-center justify-between">
          <div className="text-[15px] font-extrabold">Your run list</div>
          <span className="text-[12px] text-mute">{run.items.length} items</span>
        </div>
        {run.items.length === 0 ? (
          <div className="text-[13px] text-mute">Nothing yet. Search Instamart above and add the week&apos;s basics.</div>
        ) : (
          <ul className="space-y-2">
            {run.items.map((i) => (
              <li key={i.productId} className="flex items-center gap-2 text-[13.5px]">
                <span className="min-w-0 flex-1 truncate font-semibold">
                  {i.name}
                  {i.quantityLabel ? <span className="font-normal text-mute"> · {i.quantityLabel}</span> : null}
                </span>
                <div className="flex items-center rounded-lg ring-1 ring-line">
                  <button className="px-2 font-bold" disabled={!!busy} onClick={() => post({ action: "qty", productId: i.productId, quantity: i.quantity - 1 }, "qty")} aria-label="Less">
                    −
                  </button>
                  <span className="w-5 text-center font-bold">{i.quantity}</span>
                  <button className="px-2 font-bold" disabled={!!busy} onClick={() => post({ action: "qty", productId: i.productId, quantity: i.quantity + 1 }, "qty")} aria-label="More">
                    +
                  </button>
                </div>
                <span className="w-14 text-right font-bold">{inr(i.price * i.quantity)}</span>
              </li>
            ))}
          </ul>
        )}
        {run.items.length > 0 && (
          <>
            <div className="mt-3 flex justify-between border-t border-dashed border-line pt-2 text-[14px] font-extrabold">
              <span>Run total (search prices)</span>
              <span>{inr(run.total)}</span>
            </div>
            {imPot && (
              <div className="mt-1 flex items-center justify-between text-[12px] text-mute">
                <span>Instamart pot after this run</span>
                <span className="flex items-center gap-1.5">
                  <b className={imPot.remaining - run.total < 0 ? "text-bad" : "text-ink"}>{inr(imPot.remaining - run.total)}</b> <Tag kind="engine" />
                </span>
              </div>
            )}
            {run.total < run.minOrder && <div className="mt-1 text-[12px] font-semibold text-amber-700">Instamart&apos;s minimum order is {inr(run.minOrder)}.</div>}
            <Button className="mt-3 w-full !bg-[#c2185b] hover:!bg-[#a3144c]" busy={busy === "sync"} disabled={!!busy} onClick={() => post({ action: "sync" }, "sync")}>
              Put the run in my Instamart cart
            </Button>
          </>
        )}
      </section>

      {imCart && (
        <section className="pop rounded-2xl bg-white p-4 ring-1 ring-line">
          <div className="mb-2 flex items-center justify-between">
            <div className="text-[15px] font-extrabold">Instamart cart</div>
            <Tag kind="live" tool="update_cart" server="instamart" />
          </div>
          <ul className="space-y-1 text-[13px]">
            {imCart.lines.map((l) => (
              <li key={`${l.spinId}`} className="flex justify-between">
                <span className="truncate">
                  {l.name} × {l.quantity}
                </span>
                <span className="font-semibold">{inr(l.lineTotal)}</span>
              </li>
            ))}
          </ul>
          <div className="mt-2 space-y-0.5 border-t border-line pt-2 text-[12.5px] text-ink-soft">
            {imCart.billLines.map((b) => (
              <div key={b.label} className="flex justify-between">
                <span>{b.label}</span>
                <span>{b.value}</span>
              </div>
            ))}
          </div>
          {(imCart.toPay ?? imCart.total) !== undefined && (
            <div className="mt-1 flex justify-between text-[15px] font-extrabold">
              <span>To pay</span>
              <span>{inr(imCart.toPay ?? imCart.total)}</span>
            </div>
          )}
          {imCart.warning && <div className="mt-1 text-[12px] text-amber-700">{imCart.warning}</div>}
          <p className="mt-2 text-[11px] text-mute">Your real Instamart cart is ready. Pocket doesn&apos;t check out groceries; finish in the Swiggy app.</p>
          <div className="mt-1 flex justify-center">
            <PoweredBy brand="instamart" compact />
          </div>
        </section>
      )}
    </div>
  );
}
