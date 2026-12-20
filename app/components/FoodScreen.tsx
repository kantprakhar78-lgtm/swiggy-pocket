"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { CartCheckResult, Suggestion } from "@/lib/money/cartCheck";
import type { MenuItem, PotId, Restaurant } from "@/lib/money/types";
import type { Address, FoodCartView, Menu, PlacedOrder, ActiveOrder } from "@/lib/swiggy/food";
import type { DropStatus } from "@/lib/pocket/hostel";
import type { OneStopResult } from "@/lib/money/onestop";
import { api, ApiError, inr, plural, runsOutDay } from "./api";
import { usePocket } from "./PocketContext";
import { useHostelOptIn } from "./useHostelOptIn";
import { Bar, Button, ErrorNote, POT_COLOR, PoweredBy, Sheet, Spinner, Tag, useDemo, VegMark } from "./ui";

type View = "search" | "menu" | "cart" | "check" | "tracking";
type Err = { message: string; needsAuth?: boolean; swiggy?: { tool: string; reportId?: string } } | null;

function toErr(e: unknown): Err {
  if (e instanceof ApiError) return { message: e.message, needsAuth: e.needsAuth, swiggy: e.swiggy };
  return { message: (e as Error)?.message ?? "Something went wrong" };
}

export function FoodScreen() {
  const { connected, servers } = usePocket();
  if (!servers) return <Loading label="Checking your Swiggy connection" />;
  if (!connected("food")) return <ConnectCard />;
  return <FoodFlow />;
}

function Loading({ label }: { label: string }) {
  return (
    <div className="flex items-center justify-center gap-2 p-10 text-[13px] text-mute">
      <Spinner /> {label}
    </div>
  );
}

export function ConnectCard({ what = "order food" }: { what?: string }) {
  return (
    <div className="space-y-4 p-5">
      <div className="rounded-3xl bg-white p-6 text-center ring-1 ring-line">
        <div className="mx-auto mb-3 flex justify-center">
          <PoweredBy brand="swiggy" />
        </div>
        <h2 className="text-[20px] font-extrabold">Connect your Swiggy account</h2>
        <p className="mt-2 text-[13.5px] leading-relaxed text-ink-soft">
          Pocket needs your Swiggy sign-in to {what}. You&apos;ll log in on Swiggy&apos;s own page with your phone number and OTP; Pocket never sees your
          password or OTP.
        </p>
        <a href="/api/swiggy/connect" className="mt-5 block rounded-xl bg-swiggy py-3 text-[15px] font-bold text-white hover:bg-swiggy-dark">
          Sign in with Swiggy
        </a>
      </div>
    </div>
  );
}

function FoodFlow() {
  const { cart, setCart, restaurant, setRestaurant, lastOrder } = usePocket();
  const [view, setView] = useState<View>(lastOrder ? "tracking" : restaurant ? "menu" : "search");
  const [err, setErr] = useState<Err>(null);

  // Load the live cart once (a cart might already exist from the Swiggy app).
  useEffect(() => {
    if (cart) return;
    api<{ cart: FoodCartView }>("/api/food/cart")
      .then((r) => setCart(r.cart))
      .catch((e) => setErr(toErr(e)));
  }, [cart, setCart]);

  const go = (v: View) => {
    setView(v);
    setErr(null);
    document.getElementById("phone-scroll")?.scrollTo({ top: 0 });
  };

  return (
    <div className="pb-28">
      {view === "search" && (
        <SearchView
          onPick={(r) => {
            setRestaurant(r);
            go("menu");
          }}
          onAdded={(r, c) => {
            setRestaurant(r);
            setCart(c);
            go("cart");
          }}
        />
      )}
      {view === "menu" && restaurant && <MenuView restaurant={restaurant} onBack={() => go("search")} onCart={() => go("cart")} />}
      {view === "cart" && <CartView onBack={() => go(restaurant ? "menu" : "search")} onChecked={() => go("check")} />}
      {view === "check" && <CheckView onBack={() => go("cart")} onPlaced={() => go("tracking")} />}
      {view === "tracking" && <TrackingView onDone={() => go("search")} />}
      {err && (
        <div className="px-5">
          <ErrorNote error={err} />
        </div>
      )}
      {(view === "menu" || view === "search") && cart && !cart.empty && <CartBar cart={cart} onOpen={() => go("cart")} />}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Address + search
// ---------------------------------------------------------------------------

function AddressChip() {
  const [data, setData] = useState<{ addresses: Address[]; selectedId?: string } | null>(null);
  const [open, setOpen] = useState(false);
  const [err, setErr] = useState<Err>(null);
  useEffect(() => {
    api<{ addresses: Address[]; selectedId?: string }>("/api/food/addresses")
      .then(setData)
      .catch((e) => setErr(toErr(e)));
  }, []);
  const sel = data?.addresses.find((a) => a.id === data.selectedId);
  return (
    <>
      <button className="flex w-full items-center gap-2 text-left" onClick={() => data && setOpen(true)}>
        <svg width="20" height="20" viewBox="0 0 24 24" className="shrink-0 text-swiggy" fill="currentColor" aria-hidden>
          <path d="M12 2a7 7 0 0 0-7 7c0 5 7 13 7 13s7-8 7-13a7 7 0 0 0-7-7Zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5Z" />
        </svg>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1 text-[15px] font-extrabold">
            {sel ? sel.label : data ? "Add an address in Swiggy" : "Loading address…"}
            <span className="text-[11px]">▾</span>
          </div>
          <div className="pii truncate text-[12px] text-mute">{sel?.line ?? ""}</div>
        </div>
        <Tag kind="live" tool="get_addresses" />
      </button>
      {err && <ErrorNote error={err} />}
      <Sheet open={open} onClose={() => setOpen(false)} title="Deliver to">
        <div className="space-y-2">
          {data?.addresses.map((a) => (
            <button
              key={a.id}
              className={`w-full rounded-xl px-3 py-2.5 text-left ring-1 ${a.id === data.selectedId ? "bg-orange-50 ring-swiggy" : "bg-white ring-line"}`}
              onClick={async () => {
                setData(await api("/api/food/addresses", { body: { id: a.id } }));
                setOpen(false);
              }}
            >
              <div className="text-[14px] font-bold">{a.label}</div>
              <div className="pii text-[12px] text-mute">{a.line}</div>
            </button>
          ))}
        </div>
      </Sheet>
    </>
  );
}

const QUICK = ["biryani", "pizza", "rolls", "thali", "momos", "cold coffee"];

function SearchView({ onPick, onAdded }: { onPick: (r: Restaurant) => void; onAdded: (r: Restaurant, c: FoodCartView) => void }) {
  const [q, setQ] = useState("");
  const [results, setResults] = useState<Restaurant[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<Err>(null);
  const [lastQuery, setLastQuery] = useState("");

  const search = async (query: string) => {
    if (!query.trim()) return;
    setBusy(true);
    setErr(null);
    setLastQuery(query);
    try {
      setResults((await api<{ restaurants: Restaurant[] }>(`/api/food/restaurants?q=${encodeURIComponent(query)}`)).restaurants);
    } catch (e) {
      setErr(toErr(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4 px-5 pt-1">
      <AddressChip />
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void search(q);
        }}
        className="flex items-center gap-2 rounded-2xl bg-white px-4 py-3 ring-1 ring-line focus-within:ring-swiggy"
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-mute" aria-hidden>
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-3.5-3.5" />
        </svg>
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search for 'biryani' or a restaurant"
          className="flex-1 bg-transparent text-[14.5px] outline-none placeholder:text-mute"
          aria-label="Search restaurants"
        />
        {busy && <Spinner className="text-swiggy" />}
      </form>
      <div className="flex flex-wrap gap-2">
        {QUICK.map((x) => (
          <button
            key={x}
            onClick={() => {
              setQ(x);
              void search(x);
            }}
            className="rounded-full bg-white px-3 py-1.5 text-[12.5px] font-semibold ring-1 ring-line hover:ring-swiggy"
          >
            {x}
          </button>
        ))}
      </div>
      <OneStopBox onAdded={onAdded} />
      <ErrorNote error={err} onRetry={() => search(lastQuery)} />
      {results && (
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <div className="text-[13px] font-bold text-mute">
              {results.length} open near you for &ldquo;{lastQuery}&rdquo;
            </div>
            <Tag kind="live" tool="search_restaurants" />
          </div>
          {results.map((r) => (
            <button key={r.id} onClick={() => onPick(r)} className="pop flex w-full gap-3 rounded-2xl bg-white p-3 text-left ring-1 ring-line hover:ring-swiggy">
              <Thumb src={r.imageUrl} alt={r.name} />
              <div className="min-w-0 flex-1">
                <div className="truncate text-[15px] font-extrabold">{r.name}</div>
                <div className="mt-0.5 flex items-center gap-1.5 text-[12.5px] font-semibold">
                  {r.rating !== undefined && <span className="rounded bg-[#60B246] px-1 text-[11px] text-white">★ {r.rating}</span>}
                  {r.etaMinutes !== undefined && <span>{r.etaMinutes} mins</span>}
                  {r.distanceKm !== undefined && <span className="text-mute">· {r.distanceKm} km</span>}
                </div>
                <div className="truncate text-[12px] text-mute">{r.cuisines?.join(", ")}</div>
                <div className="flex items-center gap-2 text-[12px] text-mute">
                  {r.costForTwo !== undefined && <span>{inr(r.costForTwo)} for two</span>}
                  {r.areaName && <span className="truncate">· {r.areaName}</span>}
                </div>
                {r.offerText && <div className="mt-0.5 truncate text-[11.5px] font-bold text-swiggy-dark">{r.offerText}</div>}
              </div>
            </button>
          ))}
          <div className="flex justify-center pt-1">
            <PoweredBy brand="swiggy" compact />
          </div>
        </section>
      )}
      {!results && !busy && (
        <div className="rounded-2xl bg-white/60 p-4 text-[13px] leading-relaxed text-ink-soft ring-1 ring-line">
          Pick something, add it to your cart and Pocket checks it against your budget before you pay.
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// One-Stop Cart: several cravings, one restaurant, one delivery fee
// ---------------------------------------------------------------------------

const WORDS: Record<number, string> = { 2: "two", 3: "three", 4: "four", 5: "five", 6: "six" };

type OneStopData = OneStopResult & { feesSource: "last-cart" | "typical" };

function OneStopBox({ onAdded }: { onAdded: (r: Restaurant, c: FoodCartView) => void }) {
  const [text, setText] = useState("");
  const [budget, setBudget] = useState("");
  const [data, setData] = useState<OneStopData | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<Err>(null);

  const find = async () => {
    if (!text.trim()) return;
    setBusy("find");
    setErr(null);
    try {
      setData(await api<OneStopData>("/api/food/onestop", { body: { text, budget: Number(budget) || undefined } }));
    } catch (e) {
      setErr(toErr(e));
    } finally {
      setBusy(null);
    }
  };
  const best = data?.best ?? null;
  const asked = data ? data.cravings.map((c, i) => (i === 0 ? c[0].toUpperCase() + c.slice(1) : c)).join(" + ") : "";

  return (
    <section className="rounded-2xl bg-[#FFE7D6] p-3.5 ring-1 ring-[#FC8019]/30">
      <div className="text-[14.5px] font-extrabold text-[#282C3F]">What are you craving?</div>
      <div className="text-[11.5px] text-[#282C3F]/70">Several things? Pocket finds one restaurant that has them all: one delivery fee.</div>
      <form
        className="mt-2 space-y-2"
        onSubmit={(e) => {
          e.preventDefault();
          void find();
        }}
      >
        <input
          value={text}
          onChange={(e) => setText(e.target.value.slice(0, 120))}
          placeholder="pizza + butter paneer + cold coffee"
          className="w-full rounded-xl bg-white px-3 py-2.5 text-[14px] ring-1 ring-line outline-none placeholder:text-mute focus:ring-swiggy"
          aria-label="What are you craving?"
        />
        <div className="flex gap-2">
          <label className="flex flex-1 items-center gap-1 rounded-xl bg-white px-3 py-2 text-[13px] ring-1 ring-line">
            <span className="text-mute">under ₹</span>
            <input
              inputMode="numeric"
              value={budget}
              onChange={(e) => setBudget(e.target.value.replace(/[^\d]/g, "").slice(0, 5))}
              placeholder="optional"
              className="w-full bg-transparent outline-none placeholder:text-mute"
              aria-label="Budget (optional)"
            />
          </label>
          <Button className="!py-2" busy={busy === "find"} disabled={!!busy || !text.trim()} type="submit">
            Find one place
          </Button>
        </div>
      </form>
      <ErrorNote error={err} />
      {data && (
        <div className="pop mt-3 space-y-2">
          {best ? (
            <div className="rounded-xl bg-white p-3 ring-1 ring-line">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10.5px] font-extrabold uppercase tracking-wide text-swiggy">One-Stop Cart</span>
                <Tag kind="engine" />
              </div>
              <div className="mt-1 text-[15px] font-extrabold leading-snug">
                {asked}? {best.restaurant.name} has {data.cravings.length === 2 ? "both" : "them all"}: {inr(best.allIn)} all-in, one delivery fee instead of{" "}
                {WORDS[data.separate?.deliveries ?? data.cravings.length] ?? data.separate?.deliveries ?? data.cravings.length}.
              </div>
              <ul className="mt-1.5 space-y-0.5 text-[12.5px]">
                {best.dishes.map((d) => (
                  <li key={d.itemId} className="flex justify-between">
                    <span>{d.name}</span>
                    <span className="font-semibold">{inr(d.price)}</span>
                  </li>
                ))}
                <li className="flex justify-between text-ink-soft">
                  <span>Fees, one order ({data.feesSource === "last-cart" ? "as on your last Swiggy cart" : "estimate"})</span>
                  <span>{inr(best.fees)}</span>
                </li>
              </ul>
              {data.separate && (
                <div className="mt-1.5 text-[12.5px] text-mute">
                  From separate places: <b className="text-ink">{inr(data.separate.allIn)}</b> with {data.separate.deliveries} delivery fees
                  {data.saves && data.saves > 0 ? (
                    <>
                      {" "}
                      · <b className="text-[#60B246]">save {inr(data.saves)}</b>
                    </>
                  ) : null}
                </div>
              )}
              {data.overBudget && data.budget && <div className="mt-1 text-[12px] font-semibold text-swiggy-dark">That&apos;s over your {inr(data.budget)}. Drop one craving?</div>}
              <div className="mt-1 flex flex-wrap items-center gap-1">
                <Tag kind="live" tool="search_restaurants" />
                <Tag kind="live" tool="get_restaurant_menu" />
              </div>
              <Button
                className="mt-2 w-full"
                busy={busy === "add"}
                disabled={!!busy}
                onClick={async () => {
                  setBusy("add");
                  setErr(null);
                  try {
                    const r = await api<{ cart: FoodCartView }>("/api/food/onestop/add", {
                      body: { restaurant: { id: best.restaurant.id, name: best.restaurant.name }, items: best.dishes.map((d) => ({ itemId: d.itemId, quantity: 1 })) },
                    });
                    onAdded(best.restaurant, r.cart);
                  } catch (e) {
                    setErr(toErr(e));
                  } finally {
                    setBusy(null);
                  }
                }}
              >
                Add all to cart
              </Button>
              <div className="mt-1 text-center text-[11px] text-mute">The real all-in comes from Swiggy once it&apos;s in your cart.</div>
            </div>
          ) : data.pair ? (
            <div className="rounded-xl bg-white p-3 text-[13px] ring-1 ring-line">
              <div className="font-extrabold">No single place has everything nearby.</div>
              <div className="mt-1">
                Best two: <b>{data.pair.first.restaurant.name}</b> ({data.pair.first.dishes.map((d) => d.name).join(", ")}) +{" "}
                <b>{data.pair.second.restaurant.name}</b> ({data.pair.second.dishes.map((d) => d.name).join(", ")}): {inr(data.pair.allIn)} all-in, one extra fee of{" "}
                {inr(data.pair.extraFee)}.
              </div>
            </div>
          ) : (
            <div className="rounded-xl bg-white p-3 text-[13px] text-mute ring-1 ring-line">
              {data.missing.length ? `Nothing open nearby has ${data.missing.join(", ")}.` : "No match nearby. Try fewer or simpler cravings."}
            </div>
          )}
        </div>
      )}
    </section>
  );
}

function Thumb({ src, alt, size = 72 }: { src?: string; alt: string; size?: number }) {
  return src ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt={alt} width={size} height={size} className="shrink-0 rounded-xl object-cover" style={{ width: size, height: size }} />
  ) : (
    <div className="flex shrink-0 items-center justify-center rounded-xl bg-orange-50 text-[22px]" style={{ width: size, height: size }} aria-hidden>
      🍽️
    </div>
  );
}

// ---------------------------------------------------------------------------
// Menu
// ---------------------------------------------------------------------------

function MenuView({ restaurant, onBack, onCart }: { restaurant: Restaurant; onBack: () => void; onCart: () => void }) {
  const { cart, setCart } = usePocket();
  const [menu, setMenu] = useState<Menu | null>(null);
  const [err, setErr] = useState<Err>(null);
  const [pending, setPending] = useState<string | null>(null);
  const [replace, setReplace] = useState<{ itemId: string } | null>(null);

  const [attempt, setAttempt] = useState(0);
  const load = useCallback(() => {
    setErr(null);
    setAttempt((a) => a + 1);
  }, []);
  useEffect(() => {
    let live = true;
    api<{ menu: Menu }>(`/api/food/menu?restaurantId=${encodeURIComponent(restaurant.id)}`)
      .then((r) => live && setMenu(r.menu))
      .catch((e) => live && setErr(toErr(e)));
    return () => {
      live = false;
    };
  }, [restaurant.id, attempt]);

  const cartHere = cart && !cart.empty && cart.restaurantId === restaurant.id ? cart : null;
  const qty = (id: string) => cartHere?.lines.find((l) => l.itemId === id)?.quantity ?? 0;

  const change = async (itemId: string, delta: number, force = false) => {
    if (!force && cart && !cart.empty && cart.restaurantId && cart.restaurantId !== restaurant.id) {
      setReplace({ itemId });
      return;
    }
    const base = cartHere ? cartHere.lines.map((l) => ({ itemId: l.itemId, quantity: l.quantity })) : [];
    const hit = base.find((b) => b.itemId === itemId);
    if (hit) hit.quantity = Math.max(0, hit.quantity + delta);
    else if (delta > 0) base.push({ itemId, quantity: delta });
    setPending(itemId);
    setErr(null);
    try {
      const r = await api<{ cart: FoodCartView }>("/api/food/cart", { body: { restaurant: { id: restaurant.id, name: restaurant.name }, items: base } });
      setCart(r.cart);
    } catch (e) {
      setErr(toErr(e));
    } finally {
      setPending(null);
    }
  };

  return (
    <div className="space-y-4 px-5 pt-1">
      <button onClick={onBack} className="text-[13px] font-bold text-mute">
        ← Back to search
      </button>
      <div className="rounded-2xl bg-white p-4 ring-1 ring-line">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h2 className="truncate text-[20px] font-extrabold">{restaurant.name}</h2>
            <div className="text-[12.5px] text-mute">{restaurant.cuisines?.slice(0, 3).join(", ")}</div>
            <div className="mt-1 text-[12.5px] font-semibold">
              {restaurant.rating !== undefined && <>★ {restaurant.rating} · </>}
              {restaurant.etaMinutes !== undefined && <>{restaurant.etaMinutes} mins · </>}
              {restaurant.distanceKm !== undefined && <>{restaurant.distanceKm} km</>}
            </div>
          </div>
          <Tag kind="live" tool="get_restaurant_menu" />
        </div>
        <HostelStrip restaurantId={restaurant.id} />
      </div>

      <ErrorNote error={err} onRetry={menu ? undefined : load} />
      {!menu && !err && <Loading label="Loading the menu from Swiggy" />}
      {menu?.restaurant.isOpen === false && (
        <div className="rounded-xl bg-amber-50 p-3 text-[13px] font-semibold text-amber-800 ring-1 ring-amber-200">This restaurant is closed right now.</div>
      )}
      {menu &&
        menu.categories.map((cat) => {
          const items = menu.items.filter((i) => i.category === cat);
          if (!items.length) return null;
          return (
            <section key={cat}>
              <div className="mb-2 text-[16px] font-extrabold">{cat}</div>
              <div className="divide-y divide-line rounded-2xl bg-white ring-1 ring-line">
                {items.map((it) => (
                  <MenuRow key={it.id} it={it} qty={qty(it.id)} busy={pending === it.id} disabled={!!pending} onChange={(d) => change(it.id, d)} />
                ))}
              </div>
            </section>
          );
        })}
      {menu && (
        <div className="flex flex-col items-center gap-1 pb-2">
          {menu.hasMore && <div className="text-[11.5px] text-mute">Showing the first {menu.categories.length} categories.</div>}
          <PoweredBy brand="swiggy" compact />
        </div>
      )}
      {cartHere && (
        <Button className="w-full" onClick={onCart}>
          Review cart and check with Pocket
        </Button>
      )}

      <Sheet open={!!replace} onClose={() => setReplace(null)} title="Start a new cart?">
        <p className="text-[14px] text-ink-soft">
          Your Swiggy cart has dishes from <b>{cart?.restaurantName ?? "another restaurant"}</b>. A Swiggy cart holds one restaurant, so adding this
          replaces it.
        </p>
        <div className="mt-4 flex gap-2">
          <Button tone="soft" className="flex-1" onClick={() => setReplace(null)}>
            Keep it
          </Button>
          <Button
            className="flex-1"
            onClick={() => {
              const id = replace!.itemId;
              setReplace(null);
              void change(id, 1, true);
            }}
          >
            Replace cart
          </Button>
        </div>
      </Sheet>
    </div>
  );
}

function MenuRow({ it, qty, busy, disabled, onChange }: { it: MenuItem; qty: number; busy: boolean; disabled: boolean; onChange: (d: number) => void }) {
  const outOfStock = it.inStock === false;
  return (
    <div className="flex gap-3 p-3">
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <VegMark veg={it.isVeg} />
          {it.isBestseller && <span className="text-[10.5px] font-bold text-swiggy-dark">★ Bestseller</span>}
        </div>
        <div className="mt-0.5 text-[14.5px] font-bold leading-snug">{it.name}</div>
        <div className="text-[14px] font-semibold">{inr(it.price)}</div>
        {it.description && <div className="mt-0.5 line-clamp-2 text-[11.5px] text-mute">{it.description}</div>}
      </div>
      <div className="flex w-[96px] shrink-0 flex-col items-center justify-end gap-1">
        {it.imageUrl && <Thumb src={it.imageUrl} alt={it.name} size={84} />}
        {outOfStock ? (
          <span className="text-[11px] font-bold text-mute">Out of stock</span>
        ) : it.needsCustomisation && qty === 0 ? (
          <span className="text-center text-[10.5px] font-semibold leading-tight text-mute">Has size options: add in the Swiggy app</span>
        ) : qty === 0 ? (
          <button
            disabled={disabled}
            onClick={() => onChange(1)}
            aria-label={`Add ${it.name}`}
            className="w-full rounded-lg bg-white py-1.5 text-[14px] font-extrabold text-[#3f7a2b] shadow ring-1 ring-line disabled:opacity-60"
          >
            {busy ? <Spinner className="h-3.5 w-3.5" /> : "ADD"}
          </button>
        ) : (
          <div className="flex w-full items-center justify-between rounded-lg bg-white py-1 shadow ring-1 ring-line">
            <button disabled={disabled} onClick={() => onChange(-1)} className="px-2.5 text-[18px] font-bold text-[#3f7a2b]" aria-label={`Remove one ${it.name}`}>
              −
            </button>
            <span className="text-[14px] font-extrabold text-[#3f7a2b]">{busy ? <Spinner className="h-3.5 w-3.5" /> : qty}</span>
            <button
              disabled={disabled || it.needsCustomisation}
              onClick={() => onChange(1)}
              className="px-2.5 text-[18px] font-bold text-[#3f7a2b] disabled:text-zinc-300"
              aria-label={`Add one ${it.name}`}
            >
              +
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function HostelStrip({ restaurantId }: { restaurantId: string }) {
  const [drop, setDrop] = useState<DropStatus | null>(null);
  const { cart } = usePocket();
  const { on } = useHostelOptIn();
  useEffect(() => {
    if (!on) return;
    api<{ drops: DropStatus[] }>("/api/hostel")
      .then((r) => setDrop(r.drops.find((d) => d.status === "open") ?? null))
      .catch(() => setDrop(null));
  }, [restaurantId, cart?.bill.deliveryFee, on]);
  if (!on || !drop) return null;
  return (
    <div className="mt-3 rounded-xl bg-[#FFE7D6] p-3 text-[#282C3F] ring-1 ring-[#FC8019]/30">
      <div className="flex items-start justify-between gap-2">
        <div className="text-[13px] font-semibold leading-snug">
          {drop.timeLabel} gate drop: <b className="text-[#FC8019]">{drop.joined} orders joined</b>, fee now <b>{inr(drop.feeEach)} each</b>. Join before {drop.closesLabel}?
        </div>
        <Tag kind="sim" />
      </div>
      <div className="mt-1 text-[11.5px] text-[#282C3F]/70">Check with Pocket at checkout to see what joining saves on this cart, or open the Drops tab.</div>
    </div>
  );
}

function CartBar({ cart, onOpen }: { cart: FoodCartView; onOpen: () => void }) {
  return (
    <div className="sticky bottom-3 z-20 px-4 pt-3">
      <button onClick={onOpen} className="slideup flex w-full items-center justify-between rounded-2xl bg-[#60B246] px-4 py-3 text-white shadow-lg">
        <span className="text-left">
          <span className="block text-[12px] font-semibold opacity-90">
            {cart.itemCount} item{cart.itemCount === 1 ? "" : "s"} · {cart.restaurantName ?? "Swiggy cart"}
          </span>
          <span className="block text-[16px] font-extrabold">{inr(cart.bill.toPay)}</span>
        </span>
        <span className="text-[14px] font-extrabold">View cart →</span>
      </button>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Cart
// ---------------------------------------------------------------------------

function PotPicker({ pot, setPot }: { pot: PotId; setPot: (p: PotId) => void }) {
  const { snapshot } = usePocket();
  return (
    <div>
      <div className="mb-1.5 text-[12px] font-bold uppercase tracking-wide text-mute">Pay from pot</div>
      <div className="grid grid-cols-2 gap-2">
        {(["meals", "treat"] as const).map((p) => {
          const f = snapshot?.pots.find((x) => x.pot === p);
          return (
            <button
              key={p}
              onClick={() => setPot(p)}
              className={`rounded-xl px-3 py-2 text-left ring-2 transition ${pot === p ? "bg-white" : "bg-zinc-50 ring-transparent"}`}
              style={pot === p ? { boxShadow: `0 0 0 2px ${POT_COLOR[p]}` } : undefined}
            >
              <div className="text-[14px] font-extrabold">{p === "meals" ? "Meals" : "Treat"}</div>
              <div className="text-[11.5px] text-mute">{f ? `${inr(f.remaining)} left` : ""}</div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function Bill({ cart }: { cart: FoodCartView }) {
  const rows: Array<[string, number | undefined, string?]> = [
    ["Item total", cart.bill.itemTotal],
    ["Delivery fee", cart.bill.deliveryFee],
    ["Platform fee", cart.bill.platformFee],
    ["Packaging", cart.bill.packagingFee],
    ["Taxes", cart.bill.taxesAndCharges],
  ];
  return (
    <div className="space-y-1 text-[13px]">
      {rows.map(([k, v]) =>
        v === undefined ? null : (
          <div key={k} className="flex justify-between text-ink-soft">
            <span>{k}</span>
            <span>{inr(v)}</span>
          </div>
        ),
      )}
      {cart.appliedCoupon && cart.bill.discount ? (
        <div className="flex justify-between font-semibold text-good">
          <span>Coupon {cart.appliedCoupon}</span>
          <span>-{inr(cart.bill.discount)}</span>
        </div>
      ) : null}
      <div className="flex justify-between border-t border-dashed border-line pt-1.5 text-[15px] font-extrabold">
        <span>All-in</span>
        <span>{inr(cart.bill.toPay)}</span>
      </div>
    </div>
  );
}

const g = { pot: "meals" as PotId, checkId: null as string | null };

function CartView({ onBack, onChecked }: { onBack: () => void; onChecked: () => void }) {
  const { cart, setCart } = usePocket();
  const { on: drops } = useHostelOptIn();
  const [pot, setPotState] = useState<PotId>(g.pot);
  const setPot = (p: PotId) => {
    g.pot = p;
    setPotState(p);
  };
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<Err>(null);

  useEffect(() => {
    api<{ cart: FoodCartView }>("/api/food/cart")
      .then((r) => setCart(r.cart))
      .catch((e) => setErr(toErr(e)));
  }, [setCart]);

  if (!cart) return <Loading label="Reading your Swiggy cart" />;
  return (
    <div className="space-y-4 px-5 pt-1">
      <button onClick={onBack} className="text-[13px] font-bold text-mute">
        ← Back to menu
      </button>
      <div className="flex items-center justify-between">
        <h2 className="text-[22px] font-extrabold">Your cart</h2>
        <Tag kind="live" tool="get_food_cart" />
      </div>
      {cart.empty ? (
        <div className="rounded-2xl bg-white p-5 text-[14px] text-mute ring-1 ring-line">Your Swiggy cart is empty.</div>
      ) : (
        <>
          <div className="rounded-2xl bg-white p-4 ring-1 ring-line">
            <div className="mb-2 text-[15px] font-extrabold">{cart.restaurantName}</div>
            <ul className="space-y-2">
              {cart.lines.map((l) => (
                <li key={l.itemId} className="flex items-center gap-2 text-[13.5px]">
                  <VegMark veg={l.isVeg} />
                  <span className="flex-1 font-semibold">{l.name}</span>
                  <span className="text-mute">× {l.quantity}</span>
                  <span className="w-16 text-right font-bold">{inr(l.lineTotal)}</span>
                </li>
              ))}
            </ul>
            <div className="mt-3 border-t border-line pt-3">
              <Bill cart={cart} />
            </div>
            {cart.modifierIssue && <div className="mt-2 text-[12px] text-amber-700">Swiggy flagged a customisation: {cart.modifierIssue}</div>}
            <div className="mt-2 flex justify-center">
              <PoweredBy brand="swiggy" compact />
            </div>
          </div>
          <PotPicker pot={pot} setPot={setPot} />
          <ErrorNote error={err} />
          <Button
            className="w-full !py-3.5 text-[15px]"
            tone="dark"
            busy={busy}
            onClick={async () => {
              setBusy(true);
              setErr(null);
              try {
                const r = await api<CheckData>("/api/food/check", { body: { pot, drops } });
                checkStore.data = r;
                onChecked();
              } catch (e) {
                setErr(toErr(e));
              } finally {
                setBusy(false);
              }
            }}
          >
            ✦ Check with Pocket before paying
          </Button>
          <div className="text-center text-[11.5px] text-mute">Reads your live cart, the menu, Swiggy coupons, Instamart prices and tonight&apos;s drops.</div>
        </>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Cart check
// ---------------------------------------------------------------------------

interface CheckData {
  id: string;
  pot: PotId;
  cart: FoodCartView;
  result: CartCheckResult;
  imAvailable: boolean;
  notes: string[];
}
const checkStore: { data: CheckData | null } = { data: null };

interface CopilotReply {
  text: string;
  source: "llm" | "template";
}

function CheckView({ onBack, onPlaced }: { onBack: () => void; onPlaced: () => void }) {
  const { cart, setCart, snapshot, setLastOrder, refreshSnapshot, bumpMoney } = usePocket();
  const { on: drops } = useHostelOptIn();
  const [data, setData] = useState<CheckData | null>(checkStore.data);
  const [copilot, setCopilot] = useState<CopilotReply | null>(null);
  const [copilotFailed, setCopilotFailed] = useState(false);
  const [taken, setTaken] = useState<Record<string, { ok: boolean; message: string; saved?: number }>>({});
  const [busyMove, setBusyMove] = useState<string | null>(null);
  const [rechecking, setRechecking] = useState(false);
  const [err, setErr] = useState<Err>(null);
  const [confirm, setConfirm] = useState(false);
  const savedTotal = Object.values(taken).reduce((s, t) => s + (t.ok ? (t.saved ?? 0) : 0), 0);

  useEffect(() => {
    if (!data) return;
    let live = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reset while Claude writes
    setCopilot(null);
    setCopilotFailed(false);
    api<CopilotReply>("/api/copilot/cart", { body: { checkId: data.id } })
      .then((r) => live && setCopilot(r))
      .catch(() => live && setCopilotFailed(true));
    return () => {
      live = false;
    };
  }, [data]);

  if (!data) return <Loading label="No cart check yet" />;
  const { result } = data;
  const potLabel = data.pot === "meals" ? "Meals" : "Treat";
  const over = result.cartTotal - result.potBefore.remaining;
  const headline =
    over > 0
      ? `${inr(result.cartTotal)} all-in is ${inr(over)} more than your ${potLabel} pot has left`
      : `${inr(result.cartTotal)} all-in leaves ${inr(result.potAfter.remaining)} for ${plural(result.daysAfterToday, "day")}`;

  const recheck = async () => {
    setRechecking(true);
    setErr(null);
    try {
      const r = await api<CheckData>("/api/food/check", { body: { pot: data.pot, drops } });
      checkStore.data = r;
      setData(r);
      setCart(r.cart);
      setTaken({});
    } catch (e) {
      setErr(toErr(e));
    } finally {
      setRechecking(false);
    }
  };

  const take = async (s: Suggestion) => {
    setBusyMove(s.id);
    setErr(null);
    try {
      const r = await api<{ ok: boolean; message: string; saved?: number; cart: FoodCartView }>("/api/food/move", { body: { checkId: data.id, suggestionId: s.id } });
      setTaken((t) => {
        const next = { ...t, [s.id]: { ok: r.ok, message: r.message, saved: r.saved } };
        // The combined move already did its swap and coupon: don't offer them again.
        if (s.kind === "swap+coupon" && r.ok) {
          next[s.swap.id] = { ok: true, message: "Included in the best move." };
          next[s.coupon.id] = { ok: true, message: "Included in the best move." };
        }
        return next;
      });
      setCart(r.cart);
    } catch (e) {
      setErr(toErr(e));
    } finally {
      setBusyMove(null);
    }
  };

  const liveCart = cart ?? data.cart;

  return (
    <div className="space-y-4 px-5 pt-1">
      <button onClick={onBack} className="text-[13px] font-bold text-mute">
        ← Back to cart
      </button>
      <div className="flex items-center justify-between">
        <h2 className="text-[22px] font-extrabold">Pocket check</h2>
        <Tag kind="engine" />
      </div>

      <section className="pop rounded-2xl bg-ink p-4 text-white">
        <div className="flex items-center justify-between">
          <div className="text-[11.5px] font-bold uppercase tracking-wide text-white/60">All-in price</div>
          <Tag kind="live" tool="get_food_cart" />
        </div>
        <div className="mt-1 text-[40px] font-black leading-none">{inr(result.cartTotal)}</div>
        <div className="mt-1.5 text-[15px] font-bold leading-snug">{headline}</div>
        <div className="mt-1 text-[12px] text-white/70">
          {result.onTrackAsIs === false
            ? "As is, this week goes over budget."
            : result.onTrackAsIs
              ? "As is, this week stays on budget."
              : ""}
        </div>
        <div className="mt-3 rounded-xl bg-white p-3 text-ink">
          <Bill cart={data.cart} />
        </div>
        <div className="mt-3 space-y-2 text-[12.5px]">
          <PotLine label="After this order" f={result.potAfter} pot={data.pot} />
          {result.potAfterBest && result.best && result.best.kind !== "drop" && <PotLine label="After the best move" f={result.potAfterBest} pot={data.pot} highlight />}
        </div>
      </section>

      {result.suggestions[0] ? (
        <section className="space-y-2">
          <div className="flex items-center justify-between">
            <div className="text-[15px] font-extrabold">Best move</div>
            <Tag kind="engine" />
          </div>
          <MoveCard
            s={result.suggestions[0]}
            best
            taken={taken[result.suggestions[0].id]}
            busy={busyMove === result.suggestions[0].id}
            disabled={!!busyMove || !!taken[result.suggestions[0].id]}
            onTake={() => take(result.suggestions[0])}
          />
        </section>
      ) : (
        <div className="rounded-2xl bg-white p-4 text-[13px] text-mute ring-1 ring-line">
          Nothing cheaper worth suggesting on this menu, and no coupon applies. This cart is already lean.
        </div>
      )}

      <section className="rounded-2xl bg-gradient-to-br from-[#FFE7D6] to-white p-4 ring-1 ring-[#FC8019]/30">
        <div className="mb-1.5 flex items-center justify-between">
          <div className="text-[12px] font-extrabold uppercase tracking-wide text-swiggy-dark">Pocket copilot</div>
          {copilot && <Tag kind={copilot.source === "llm" ? "claude" : "template"} />}
        </div>
        {copilot ? (
          <p className="pop text-[14.5px] font-medium leading-snug">{copilot.text}</p>
        ) : copilotFailed ? (
          <p className="text-[13px] text-mute">Copilot is offline; the numbers above are all you need.</p>
        ) : (
          <div className="space-y-1.5 py-1">
            <div className="shimmer h-3.5 w-full rounded" />
            <div className="shimmer h-3.5 w-2/3 rounded" />
          </div>
        )}
      </section>

      {result.suggestions.length > 1 && (
        <section className="space-y-2.5">
          <div className="flex items-center justify-between">
            <div className="text-[15px] font-extrabold">Other moves</div>
            {savedTotal > 0 && <span className="pop rounded-full bg-[#60B246] px-2.5 py-1 text-[12px] font-bold text-white">Saved {inr(savedTotal)}</span>}
          </div>
          {result.suggestions.slice(1).map((s) => (
            <MoveCard key={s.id} s={s} best={false} taken={taken[s.id]} busy={busyMove === s.id} disabled={!!busyMove || !!taken[s.id]} onTake={() => take(s)} />
          ))}
        </section>
      )}
      {data.notes.map((n) => (
        <div key={n} className="text-[11.5px] text-mute">
          {n}
        </div>
      ))}

      <ErrorNote error={err} />

      <div className="rounded-2xl bg-white p-4 ring-1 ring-line">
        <div className="mb-2 flex items-center justify-between">
          <div className="text-[14px] font-extrabold">Live cart now</div>
          <Tag kind="live" tool="get_food_cart" />
        </div>
        <Bill cart={liveCart} />
      </div>

      <div className="flex gap-2">
        <Button tone="soft" className="flex-1" busy={rechecking} onClick={recheck}>
          Re-check
        </Button>
        <Button className="flex-[2]" disabled={liveCart.empty} onClick={() => setConfirm(true)}>
          Place order · {inr(liveCart.bill.toPay)} all-in
        </Button>
      </div>

      <ConfirmOrder
        open={confirm}
        onClose={() => setConfirm(false)}
        cart={liveCart}
        pot={data.pot}
        enabled={!!snapshot?.flags.orderPlacement}
        onPlaced={async (order) => {
          setLastOrder(order);
          setConfirm(false);
          setCart(null);
          await refreshSnapshot();
          bumpMoney();
          onPlaced();
        }}
      />
    </div>
  );
}

function PotLine({ label, f, pot, highlight }: { label: string; f: CartCheckResult["potBefore"]; pot: PotId; highlight?: boolean }) {
  return (
    <div className={highlight ? "rounded-lg bg-white/10 p-2 ring-1 ring-[#60B246]" : ""}>
      <div className="flex justify-between font-semibold">
        <span>{label}</span>
        <span className="shrink-0 text-right">
          {f.remaining < 0 ? (
            <>over by {inr(-f.remaining)}</>
          ) : (
            <>
              {inr(f.remaining)} left
              {f.lastsWholeMonth ? " · lasts the month" : f.runsOutOn ? ` · runs out ${runsOutDay(f)}` : ""}
            </>
          )}
        </span>
      </div>
      <div className="mt-1">
        <Bar value={f.usedRatio} color={POT_COLOR[pot]} />
      </div>
    </div>
  );
}

function MoveCard({
  s,
  best,
  taken,
  busy,
  disabled,
  onTake,
}: {
  s: Suggestion;
  best: boolean;
  taken?: { ok: boolean; message: string; saved?: number };
  busy: boolean;
  disabled: boolean;
  onTake: () => void;
}) {
  let icon = "🔁";
  let title = "";
  let detail = "";
  let action = "Apply";
  let saving = "";
  let pill = "";
  let simulated = false;
  if (s.kind === "swap" && s.healthier) {
    icon = "🥗";
    pill = s.healthier;
    title = `Swap to ${s.toName}`;
    detail = `instead of ${s.fromName} (${inr(s.fromPrice)} → ${inr(s.toPrice)}): a ${s.healthier} pick at a similar price`;
    action = "Swap";
    saving = s.savings !== null ? (s.savings >= 0 ? `Save ${inr(s.savings)}` : `${inr(-s.savings)} more`) : "";
  } else if (s.kind === "drop") {
    icon = "🛵";
    simulated = true;
    title = `Join the ${s.dropTime} drop`;
    detail = `${s.joined} orders joined at the gate · delivery ${inr(s.deliveryFee)} → ${inr(s.feeEach)} each · closes ${s.closes}`;
    action = "Join";
    saving = s.savings !== null ? `${inr(s.savings)} cheaper` : "";
  } else if (s.kind === "swap") {
    icon = "🔁";
    title = `Swap to ${s.toName}`;
    detail = `instead of ${s.fromName} (${inr(s.fromPrice)} → ${inr(s.toPrice)}${s.quantity > 1 ? ` × ${s.quantity}` : ""})`;
    action = "Swap";
    saving = s.savings !== null ? `Save ${inr(s.savings)}` : "";
  } else if (s.kind === "swap+coupon") {
    icon = "✨";
    title = `Swap to ${s.swap.toName} + ${s.coupon.code}`;
    detail = `instead of ${s.swap.fromName} (${inr(s.swap.fromPrice)} → ${inr(s.swap.toPrice)}), then coupon ${s.coupon.code} on the cheaper cart`;
    action = "Do both";
    saving = s.savings !== null ? `Save ${inr(s.savings)}` : "";
  } else if (s.kind === "coupon") {
    icon = "🏷️";
    title = `Apply coupon ${s.code}`;
    detail = [s.title, s.description].filter(Boolean).join(" · ");
    saving =
      s.savings === null ? "Swiggy shows the saving when applied" : s.basis === "server" ? `Save ${inr(s.savings)}` : `Save up to ${inr(s.savings)}`;
  } else if (s.kind === "instamart") {
    icon = "🛒";
    title = `${s.productName} on Instamart`;
    detail =
      s.scope === "cart"
        ? `${inr(s.productPrice)} vs ${inr(s.dishLineTotal)} delivery cart${s.quantityLabel ? ` (${s.quantityLabel})` : ""}. Replaces the whole cart; rides your Hostel Run.`
        : `${inr(s.productPrice)}${s.quantityLabel ? ` for ${s.quantityLabel}` : ""} instead of ${s.forName} at ${inr(s.dishLineTotal)}. Rides your Hostel Run.`;
    action = "Move";
    saving = s.savings !== null ? `Save ${inr(s.savings)}` : "";
  }
  return (
    <div className={`pop rounded-2xl bg-white p-3.5 ring-1 ${best ? "ring-2 ring-swiggy" : "ring-line"}`}>
      <div className="flex items-start gap-3">
        <div className="text-[22px] leading-none" aria-hidden>
          {icon}
        </div>
        <div className="min-w-0 flex-1">
          {best && <div className="mb-0.5 text-[10.5px] font-extrabold uppercase tracking-wide text-swiggy">Best move</div>}
          <div className="text-[14.5px] font-extrabold leading-snug">
            {title}
            {pill && <span className="ml-1.5 rounded-full bg-[#60B246]/15 px-2 py-0.5 align-middle text-[10.5px] font-bold uppercase text-[#60B246]">{pill}</span>}
          </div>
          {detail && <div className="mt-0.5 text-[12px] leading-snug text-mute">{detail}</div>}
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            {saving && <span className="text-[13px] font-extrabold text-good">{saving}</span>}
            <Tag kind="live" tool={s.source.tool} server={s.source.server} />
            {simulated && <Tag kind="sim">drop</Tag>}
          </div>
          {s.kind === "coupon" && s.basis !== "server" && s.savings !== null && (
            <div className="mt-1 text-[10.5px] text-mute">Estimate from Swiggy&apos;s coupon terms; the real discount comes back from apply_food_coupon.</div>
          )}
        </div>
        <div className="shrink-0">
          {taken ? (
            <span className={`text-[12px] font-bold ${taken.ok ? "text-good" : "text-bad"}`}>{taken.ok ? "✓ Done" : "Not applied"}</span>
          ) : (
            <Button tone={best ? "primary" : "soft"} className="!px-3 !py-2 text-[13px]" busy={busy} disabled={disabled} onClick={onTake}>
              {action}
            </Button>
          )}
        </div>
      </div>
      {taken && (
        <div className={`mt-2 rounded-lg px-2.5 py-1.5 text-[12px] ${taken.ok ? "bg-[#60B246]/10 text-[#282C3F]" : "bg-red-50 text-red-800"}`}>
          {taken.message}
          {taken.ok && taken.saved !== undefined && taken.saved > 0 && s.kind !== "drop" && <> Saved <b>{inr(taken.saved)}</b>, measured from Swiggy&apos;s own totals.</>}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Confirm + place (real order, explicit confirmation)
// ---------------------------------------------------------------------------

function ConfirmOrder({
  open,
  onClose,
  cart,
  pot,
  enabled,
  onPlaced,
}: {
  open: boolean;
  onClose: () => void;
  cart: FoodCartView;
  pot: PotId;
  enabled: boolean;
  onPlaced: (o: PlacedOrder) => void;
}) {
  const [addr, setAddr] = useState<Address | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<Err>(null);
  const [uncertain, setUncertain] = useState<string | null>(null);
  const [ready, setReady] = useState<string | null>(null);
  const demo = useDemo();
  useEffect(() => {
    if (!open) return;
    api<{ addresses: Address[]; selectedId?: string }>("/api/food/addresses")
      .then((r) => setAddr(r.addresses.find((a) => a.id === r.selectedId) ?? null))
      .catch(() => setAddr(null));
  }, [open]);
  const overCap = cart.bill.toPay > 1000;
  const cod = cart.availablePaymentMethods.length === 0 || cart.availablePaymentMethods.some((m) => /cash|cod/i.test(m));

  return (
    <Sheet open={open} onClose={onClose} title="Confirm your order">
      <div className="space-y-3 text-[13.5px]">
        <div className="rounded-xl bg-zinc-50 p-3 ring-1 ring-line">
          <div className="flex items-center justify-between">
            <div className="text-[11.5px] font-bold uppercase tracking-wide text-mute">Deliver to</div>
            <Tag kind="live" tool="get_addresses" />
          </div>
          <div className="font-bold">{addr?.label ?? "…"}</div>
          <div className="pii text-[12.5px] text-ink-soft">{addr?.line}</div>
        </div>
        <div className="rounded-xl bg-zinc-50 p-3 ring-1 ring-line">
          <div className="mb-1 flex items-center justify-between gap-2">
            <span className="font-bold">{cart.restaurantName}</span>
            <Tag kind="live" tool="get_food_cart" />
          </div>
          {cart.lines.map((l) => (
            <div key={l.itemId} className="flex justify-between text-ink-soft">
              <span>
                {l.name} × {l.quantity}
              </span>
              <span>{inr(l.lineTotal)}</span>
            </div>
          ))}
          <div className="mt-2 border-t border-line pt-2">
            <Bill cart={cart} />
          </div>
        </div>
        <div className="rounded-xl bg-zinc-50 p-3 text-[12.5px] text-ink-soft ring-1 ring-line">
          <b className="text-ink">Cash on delivery.</b> You can pay in the Swiggy app any time until delivery, or on delivery. Charged to your{" "}
          <b className="text-ink">{pot === "meals" ? "Meals" : "Treat"}</b> pot.
        </div>
        {overCap && <div className="text-[12.5px] font-semibold text-bad">Swiggy MCP orders are capped at ₹1,000. Remove something first.</div>}
        {!cod && <div className="text-[12.5px] font-semibold text-bad">Cash on delivery isn&apos;t offered for this cart. Pay in the Swiggy app.</div>}
        {!enabled && !ready && (
          <div className="rounded-lg bg-[#FFE7D6] p-2.5 text-[12px] text-[#282C3F]">
            Real ordering is off (<code className="font-mono">ALLOW_REAL_ORDER=false</code>), so this stops at &quot;Order ready to place&quot;. Nothing is ordered.
          </div>
        )}
        {ready && (
          <div className="pop rounded-xl bg-[#60B246]/10 p-3 text-[#282C3F] ring-1 ring-[#60B246]/40">
            <div className="text-[15px] font-extrabold">Order ready to place (demo mode)</div>
            <div className="mt-0.5 text-[12.5px]">{ready}</div>
          </div>
        )}
        <ErrorNote error={err} />
        {uncertain && <div className="rounded-lg bg-amber-50 p-2.5 text-[12.5px] text-amber-900 ring-1 ring-amber-200">{uncertain}</div>}
        <div className="flex items-center justify-center">
          <PoweredBy brand="swiggy" compact />
        </div>
        <Button
          className="w-full !py-3.5 text-[15px]"
          busy={busy}
          disabled={overCap || !cod || cart.empty || !!uncertain || !!ready}
          onClick={async () => {
            setBusy(true);
            setErr(null);
            try {
              const r = await api<{ status: "placed" | "uncertain" | "ready"; order?: PlacedOrder; message: string }>("/api/food/order", {
                body: { confirm: true, pot, toPay: cart.bill.toPay },
              });
              if (r.status === "placed" && r.order) onPlaced(r.order);
              else if (r.status === "ready") setReady("Nothing was ordered or charged. Set ALLOW_REAL_ORDER=true locally to place real orders.");
              else setUncertain(r.message);
            } catch (e) {
              setErr(toErr(e));
            } finally {
              setBusy(false);
            }
          }}
        >
          {ready ? "Ready" : `Place order for ${inr(cart.bill.toPay)}`}
        </Button>
        <div className="text-center text-[11px] text-mute">
          {demo || !enabled
            ? "Demo mode: no order is placed."
            : "This places a real Swiggy order. It is sent once and never retried."}
        </div>
      </div>
    </Sheet>
  );
}

// ---------------------------------------------------------------------------
// Tracking
// ---------------------------------------------------------------------------

function TrackingView({ onDone }: { onDone: () => void }) {
  const { lastOrder, setLastOrder, setRestaurant } = usePocket();
  const demo = useDemo();
  const [orders, setOrders] = useState<ActiveOrder[] | null>(null);
  const [err, setErr] = useState<Err>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!lastOrder?.orderId) return;
    let stop = false;
    const tick = async () => {
      let wait = 15_000;
      try {
        const r = await api<{ orders: ActiveOrder[]; nextPollMs: number }>(`/api/food/track?orderId=${encodeURIComponent(lastOrder.orderId!)}`);
        setOrders(r.orders);
        wait = Math.max(10_000, r.nextPollMs);
      } catch (e) {
        setErr(toErr(e));
      }
      if (!stop) timer.current = setTimeout(tick, wait);
    };
    void tick();
    return () => {
      stop = true;
      if (timer.current) clearTimeout(timer.current);
    };
  }, [lastOrder?.orderId]);

  if (!lastOrder) return null;
  const o = orders?.[0];
  return (
    <div className="space-y-4 px-5 pt-1">
      <div className="pop rounded-3xl bg-[#60B246] p-5 text-white">
        <div className="flex items-center justify-between gap-2">
          <div className="text-[13px] font-semibold opacity-90">Order {lastOrder.status?.toLowerCase() ?? "placed"}</div>
          <span className="rounded-full bg-white/95 p-[1px]">
            <Tag kind="live" tool="place_food_order" />
          </span>
        </div>
        <div className="mt-1 text-[22px] font-extrabold leading-tight">{lastOrder.restaurantName ?? "Your order"}</div>
        <div className="mt-1 text-[13px] opacity-90">
          {lastOrder.items.map((i) => `${i.name} × ${i.quantity}`).join(", ")}
          {lastOrder.totalAmount !== undefined && <> · {inr(lastOrder.totalAmount)}</>}
        </div>
        {lastOrder.estimatedDelivery && <div className="mt-1 text-[13px] font-bold">{lastOrder.estimatedDelivery}</div>}
        <div className="mt-2 text-[12px] opacity-90">
          {demo ? "Demo order on the test double: nothing was sent to Swiggy." : "Pay in the Swiggy app any time until delivery, or on delivery."}
        </div>
      </div>
      <div className="rounded-2xl bg-white p-4 ring-1 ring-line">
        <div className="mb-2 flex items-center justify-between">
          <div className="text-[15px] font-extrabold">Live status</div>
          <Tag kind="live" tool="track_food_order" />
        </div>
        {o ? (
          <>
            <div className="text-[15px] font-bold">{o.status ?? o.title}</div>
            {o.subtitle && <div className="text-[12.5px] text-mute">{o.subtitle}</div>}
            {o.etaText && <div className="mt-1 text-[13px] font-semibold text-swiggy-dark">{o.etaText}</div>}
            {o.progress !== undefined && (
              <div className="mt-2">
                <Bar value={o.progress / 100} color="#1ba672" />
              </div>
            )}
          </>
        ) : orders ? (
          <div className="text-[13px] text-mute">Swiggy hasn&apos;t published a status yet.</div>
        ) : (
          <Loading label="Asking Swiggy for the status" />
        )}
        <div className="mt-2 text-[11px] text-mute">Refreshes every 15 s.</div>
        <ErrorNote error={err} />
        <div className="mt-2 flex items-center justify-between">
          <PoweredBy brand="swiggy" compact />
          {lastOrder.orderId && !demo && (
            <a className="text-[12.5px] font-bold text-swiggy" href={`https://www.swiggy.com/track-order/${encodeURIComponent(lastOrder.orderId)}`} target="_blank" rel="noreferrer">
              Open in Swiggy ↗
            </a>
          )}
        </div>
      </div>
      <div className="rounded-2xl bg-white p-4 text-[13px] text-ink-soft ring-1 ring-line">
        Booked in your Pocket. Check the Pocket tab for the new forecast, and Recap for what you saved.
      </div>
      <Button
        tone="soft"
        className="w-full"
        onClick={() => {
          setLastOrder(null);
          setRestaurant(null);
          onDone();
        }}
      >
        Done
      </Button>
    </div>
  );
}
