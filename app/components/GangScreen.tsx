"use client";

import { useCallback, useEffect, useState } from "react";
import type { GroupPlan } from "@/lib/money/onestop";
import type { GangView } from "@/lib/drop/flows";
import { GANG_MAX, GANG_MIN, GANG_THRESHOLD, withGangDiscount } from "@/lib/drop/gang";
import type { FoodCartView } from "@/lib/swiggy/food";
import { api, ApiError, inr } from "./api";
import { useApp } from "./AppContext";
import { Bubble, Button, ErrorNote, Tag } from "./ui";

type Err = { message: string; needsAuth?: boolean; swiggy?: { tool: string; reportId?: string } } | null;
const toErr = (e: unknown): Err =>
  e instanceof ApiError ? { message: e.message, needsAuth: e.needsAuth, swiggy: e.swiggy } : { message: (e as Error)?.message ?? "Something went wrong" };

/** Gang tab: Gang Pass, the group cart, split-pay and the monthly gang recap. */
export function GangScreen() {
  const { dropsVersion, bumpDrops, refreshSnapshot } = useApp();
  const [view, setView] = useState<GangView | null>(null);
  const [err, setErr] = useState<Err>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const load = useCallback(() => {
    api<GangView>("/api/gang")
      .then(setView)
      .catch((e) => setErr(toErr(e)));
  }, []);
  useEffect(load, [load, dropsVersion]);
  const post = async (key: string, path: string, body: unknown) => {
    setBusy(key);
    setErr(null);
    try {
      await api(path, { body });
      load();
      bumpDrops();
      void refreshSnapshot();
    } catch (e) {
      setErr(toErr(e));
    } finally {
      setBusy(null);
    }
  };
  return (
    <div className="space-y-4 px-5 pb-8 pt-1">
      <header>
        <div className="text-[13px] font-semibold text-mute">Gang Pass</div>
        <h1 className="text-[28px] font-extrabold leading-tight">Your gang</h1>
        <div className="text-[13.5px] font-semibold text-swiggy-dark">3+ of you in the same drop: 10% off each.</div>
      </header>
      {!view ? (
        err ? <ErrorNote error={err} onRetry={load} /> : <div className="shimmer h-40 rounded-2xl" />
      ) : !view.gang ? (
        <Register busy={busy === "register"} onRegister={(size) => post("register", "/api/gang", { action: "register", size })} />
      ) : (
        <>
          <GangCard view={view} busy={busy} onJoin={(id) => post("join", "/api/drops", { action: "join", dropId: id })} onLeave={() => post("leave", "/api/gang", { action: "leave" })} />
          <GroupOrder drop={view.drop} gang={view.gang} />
          {view.recap && <Recap recap={view.recap} />}
        </>
      )}
      <ErrorNote error={view ? err : null} />
      <p className="rounded-xl bg-zinc-50 px-3 py-2.5 text-[11.5px] leading-snug text-mute ring-1 ring-line">
        Swiggy MCP has no group-order tool yet, so the gang, its Student Rewards check and its drops are simulated. Menus, prices and coupons in the group cart are real from Swiggy.
      </p>
    </div>
  );
}

function Register({ busy, onRegister }: { busy: boolean; onRegister: (size: number) => void }) {
  const [size, setSize] = useState(6);
  return (
    <section className="rounded-3xl bg-white p-4 shadow-sm ring-1 ring-line">
      <div className="text-[18px] font-extrabold">Register your gang</div>
      <p className="mt-1 text-[13px] text-ink-soft">
        {GANG_MIN} to {GANG_MAX} hostelmates. When {GANG_THRESHOLD} or more of you order in the same gate drop, each of you gets 10% off, funded by the shared delivery trip.
      </p>
      <div className="mt-3 text-[12px] font-bold uppercase tracking-wide text-mute">Gang size, you included</div>
      <div className="mt-1.5 flex gap-1.5">
        {Array.from({ length: GANG_MAX - GANG_MIN + 1 }, (_, i) => GANG_MIN + i).map((n) => (
          <button
            key={n}
            onClick={() => setSize(n)}
            aria-pressed={size === n}
            className={`h-11 flex-1 rounded-xl text-[16px] font-extrabold ring-1 ${size === n ? "bg-swiggy text-white ring-swiggy" : "bg-white text-ink ring-line"}`}
          >
            {n}
          </button>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap gap-1.5">
        {["You", ...Array.from({ length: size - 1 }, (_, i) => `Friend ${i + 1}`)].map((m) => (
          <span key={m} className="rounded-full bg-bubble px-2.5 py-1 text-[12.5px] font-bold">
            {m}
          </span>
        ))}
      </div>
      <Button className="mt-4 w-full !py-3.5 text-[15px]" busy={busy} onClick={() => onRegister(size)}>
        Verify via Student Rewards &amp; register
      </Button>
      <div className="mt-1.5 flex items-center justify-center gap-1.5 text-[11px] text-mute">
        <Tag kind="sim">Student Rewards</Tag> Friends show as Friend 1, Friend 2… never names.
      </div>
    </section>
  );
}

function GangCard({ view, busy, onJoin, onLeave }: { view: GangView; busy: string | null; onJoin: (id: string) => void; onLeave: () => void }) {
  const g = view.gang!;
  const d = view.drop;
  const p = d?.progress;
  return (
    <section className="pop rounded-3xl bg-white p-4 shadow-sm ring-1 ring-swiggy/30">
      <div className="flex items-center justify-between">
        <span className="text-[17px] font-extrabold">Gang of {g.size}</span>
        <span className="flex items-center gap-1.5">
          {g.verified && <span className="rounded-full bg-good/10 px-2 py-0.5 text-[11px] font-bold text-[#3f7a2b] ring-1 ring-good/30">✓ Student Rewards</span>}
          <Tag kind="sim" />
        </span>
      </div>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {["You", ...g.members].map((m) => (
          <span key={m} className="rounded-full bg-bubble px-2.5 py-1 text-[12.5px] font-bold">
            {m}
          </span>
        ))}
      </div>
      {d && p ? (
        <>
          <Bubble className="mt-3" label={<Tag kind="engine" />}>
            {p.qualifies ? (
              <>
                {p.inDrop} of your gang are in the {d.timeLabel} drop: <span className="text-good">10% off for each of you</span>.
              </>
            ) : p.qualifiesWithYou ? (
              <>
                {p.inDrop} of your gang are in the {d.timeLabel} drop. Join before {d.closesLabel} to make it {p.withYou}: 10% off each.
              </>
            ) : (
              <>
                {p.inDrop} of your gang in the {d.timeLabel} drop so far. {GANG_THRESHOLD} get 10% off each.
              </>
            )}
          </Bubble>
          <div className="mt-2 flex items-center gap-1.5" aria-label={`${p.inDrop} of ${GANG_THRESHOLD}`}>
            {Array.from({ length: GANG_THRESHOLD }, (_, i) => (
              <span key={i} className={`h-2.5 flex-1 rounded-full ${i < p.inDrop ? "bg-good" : "bg-zinc-200"}`} />
            ))}
            <span className="ml-1 text-[12px] font-bold text-ink-soft">
              {Math.min(p.inDrop, GANG_THRESHOLD)}/{GANG_THRESHOLD}
            </span>
          </div>
          <div className="mt-1 text-[11.5px] font-semibold text-ink-soft">Funded by the shared delivery trip.</div>
          {!d.you && (
            <Button className="mt-3 w-full" busy={busy === "join"} disabled={!!busy} onClick={() => onJoin(d.id)}>
              Join the {d.timeLabel} drop
            </Button>
          )}
        </>
      ) : (
        <div className="mt-3 text-[13px] text-mute">No drop is open right now.</div>
      )}
      <button className="mt-2 text-[12px] font-bold text-mute" disabled={!!busy} onClick={onLeave}>
        Leave this gang
      </button>
    </section>
  );
}

function Recap({ recap }: { recap: NonNullable<GangView["recap"]> }) {
  const [busy, setBusy] = useState(false);
  const month = new Date(`${recap.month}-01T00:00:00Z`).toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "UTC" });
  const share = async () => {
    setBusy(true);
    try {
      const res = await fetch("/api/gang/recap/image", { cache: "no-store" });
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement("a");
      a.href = url;
      a.download = `gang-recap-${recap.month}.png`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="rounded-3xl bg-ink p-4 text-white">
      <div className="flex items-center justify-between">
        <span className="text-[12px] font-bold uppercase tracking-wide text-white/70">Gang recap · {month}</span>
        <span className="rounded-full bg-amber-50 px-2 py-[3px] text-[10px] font-bold uppercase tracking-wide text-amber-700">Sample data</span>
      </div>
      <div className="mt-2 text-[14px] text-white/80">Ordering together saved your gang</div>
      <div className="text-[44px] font-black leading-none text-good">{inr(recap.total)}</div>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <RecapStat big={`${recap.dropsTogether}`} label="drops joined together" />
        <RecapStat big={inr(recap.feesShared)} label="delivery fees shared" />
        <RecapStat big={inr(recap.gangDiscount)} label="gang discount earned" />
        <RecapStat big={recap.topRestaurant ?? "–"} label={`top restaurant · ${recap.topRestaurantDrops} drops`} small />
      </div>
      <p className="mt-2 text-[11px] text-white/60">Counts and rupees for the whole gang. Nobody is ranked by what they spend.</p>
      <Button className="mt-3 w-full" busy={busy} onClick={share}>
        Share (PNG)
      </Button>
    </section>
  );
}

function RecapStat({ big, label, small }: { big: string; label: string; small?: boolean }) {
  return (
    <div className="rounded-2xl bg-white/10 px-3 py-2.5">
      <div className={`${small ? "text-[16px]" : "text-[22px]"} font-extrabold leading-tight`}>{big}</div>
      <div className="mt-0.5 text-[11.5px] text-white/70">{label}</div>
    </div>
  );
}

const DEMO_CRAVINGS = ["farmhouse pizza", "farmhouse pizza", "butter paneer", "cold coffee", "garlic bread", "dal makhani"];

function GroupOrder({ drop, gang }: { drop: GangView["drop"]; gang: GangView["gang"] }) {
  const { setCart, setTab } = useApp();
  const [open, setOpen] = useState(false);
  const [cravings, setCravings] = useState<string[]>(DEMO_CRAVINGS);
  const [res, setRes] = useState<{ plan: GroupPlan | null; feesSource: "last-cart" | "typical" } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<Err>(null);
  const [requested, setRequested] = useState(false);
  const [added, setAdded] = useState<{ cart: FoodCartView; message?: string; cap: number } | null>(null);

  if (!open) {
    return (
      <section className="rounded-2xl bg-white p-4 ring-1 ring-line">
        <div className="flex items-center justify-between">
          <div className="text-[16px] font-extrabold">Group cart</div>
          <Tag kind="engine" />
        </div>
        <p className="mt-1 text-[13px] text-ink-soft">
          Each friend adds what they want{drop ? ` for the ${drop.timeLabel} drop` : ""}. The AI rebuilds it into the cheapest mix: one restaurant, bigger sizes, combos, the best coupon, one delivery fee.
        </p>
        <Button className="mt-3 w-full" onClick={() => setOpen(true)}>
          Start a group cart
        </Button>
      </section>
    );
  }
  const plan = res?.plan ?? null;
  const people = cravings.map((_, i) => (i === 0 ? "You" : `Friend ${i}`));
  const gangOff = !!gang && cravings.length >= GANG_THRESHOLD;
  const shares = plan ? withGangDiscount(plan.shares, gangOff) : [];

  const optimise = async () => {
    setBusy("optimise");
    setErr(null);
    setRequested(false);
    setAdded(null);
    try {
      setRes(await api("/api/gang/group", { body: { orders: cravings.map((c, i) => ({ person: people[i], craving: c })) } }));
    } catch (e) {
      setErr(toErr(e));
    } finally {
      setBusy(null);
    }
  };

  return (
    <section className="space-y-3 rounded-2xl bg-white p-4 ring-1 ring-line">
      <div className="flex items-center justify-between">
        <div className="text-[16px] font-extrabold">Group cart{drop ? ` · ${drop.timeLabel} drop` : ""}</div>
        <Tag kind="sim">friends</Tag>
      </div>
      <ul className="space-y-1.5">
        {cravings.map((c, i) => (
          <li key={i} className="flex items-center gap-2">
            <span className="w-[64px] shrink-0 text-[12.5px] font-bold text-ink-soft">{people[i]}</span>
            <input
              value={c}
              onChange={(e) => setCravings((xs) => xs.map((x, j) => (j === i ? e.target.value.slice(0, 40) : x)))}
              className="min-w-0 flex-1 rounded-lg bg-zinc-50 px-2.5 py-1.5 text-[13px] ring-1 ring-line outline-none focus:ring-swiggy"
              aria-label={`${people[i]} wants`}
            />
            {cravings.length > 2 && (
              <button className="px-1 text-[14px] text-mute" aria-label={`Remove ${people[i]}`} onClick={() => setCravings((xs) => xs.filter((_, j) => j !== i))}>
                ×
              </button>
            )}
          </li>
        ))}
      </ul>
      {cravings.length < (gang?.size ?? 6) && (
        <button className="text-[12.5px] font-bold text-swiggy" onClick={() => setCravings((xs) => [...xs, ""])}>
          + Add Friend {cravings.length}
        </button>
      )}
      <Button className="w-full" busy={busy === "optimise"} disabled={!!busy || cravings.filter((c) => c.trim()).length < 2} onClick={optimise}>
        ✦ Optimise the group cart
      </Button>
      <ErrorNote error={err} />

      {res && !plan && <div className="text-[13px] text-mute">No single restaurant nearby has everything. Try swapping one craving.</div>}
      {plan && (
        <div className="pop space-y-3">
          <div className="rounded-xl bg-[#FFE7D6] p-3 text-[#282C3F]">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wide text-[#282C3F]/60">Best move</span>
              <Tag kind="engine" />
            </div>
            <div className="mt-1 text-[19px] font-extrabold leading-snug">
              {plan.shares.length} friends, {plan.shares.length} cravings: one restaurant covers all. {inr(plan.separately.allIn)} separately →{" "}
              <span className="text-[#60B246]">{inr(plan.allIn)} combined</span>.
            </div>
            <div className="mt-1 text-[12px]">
              Everything from <b>{plan.restaurant.name}</b> · saves <b className="text-[#60B246]">{inr(plan.saves)}</b>
            </div>
          </div>

          <details className="rounded-xl bg-zinc-50 px-3 py-2 text-[12.5px] ring-1 ring-line">
            <summary className="cursor-pointer font-bold">Separately: {inr(plan.separately.allIn)} with {plan.separately.deliveries} deliveries</summary>
            <ul className="mt-1.5 space-y-0.5">
              {plan.separately.lines.map((l, i) => (
                <li key={i} className="flex justify-between gap-2">
                  <span className="truncate">
                    {people[i]}: {l.name} · {l.restaurant.name}
                  </span>
                  <span>{inr(l.allIn)}</span>
                </li>
              ))}
            </ul>
          </details>

          <div>
            <div className="mb-1 flex items-center justify-between">
              <span className="text-[13px] font-extrabold">How the AI got there</span>
              <Tag kind="live" tool="get_restaurant_menu" />
            </div>
            <ul className="space-y-1 text-[12.5px]">
              {plan.steps.map((st, i) => (
                <li key={i} className="flex justify-between gap-2">
                  <span className="text-ink-soft">{st.text}</span>
                  <span className={`shrink-0 font-bold ${st.saves >= 0 ? "text-[#60B246]" : "text-mute"}`}>
                    {st.saves >= 0 ? `−${inr(st.saves)}` : `+${inr(-st.saves)}`}
                  </span>
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-xl ring-1 ring-line">
            <ul className="divide-y divide-line px-3 text-[13px]">
              {plan.lines.map((l) => (
                <li key={l.itemId} className="flex justify-between gap-2 py-1.5">
                  <span>
                    {l.name} × {l.quantity}
                  </span>
                  <span className="font-semibold">{inr(l.unitPrice * l.quantity)}</span>
                </li>
              ))}
            </ul>
            <div className="space-y-0.5 border-t border-dashed border-line px-3 py-2 text-[12.5px] text-ink-soft">
              {plan.coupon && (
                <div className="flex justify-between">
                  <span className="flex items-center gap-1.5">
                    Coupon {plan.coupon.code} <Tag kind="live" tool="fetch_food_coupons" />
                  </span>
                  <span className="text-[#60B246]">−{inr(plan.coupon.saves)}</span>
                </div>
              )}
              <div className="flex justify-between">
                <span>One set of fees ({res?.feesSource === "last-cart" ? "from your last Swiggy cart" : "estimate"})</span>
                <span>{inr(plan.fees)}</span>
              </div>
              <div className="flex justify-between text-[15px] font-extrabold text-ink">
                <span>All-in</span>
                <span>{inr(plan.allIn)}</span>
              </div>
            </div>
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between">
              <span className="text-[13px] font-extrabold">Split-pay</span>
              <Tag kind="engine" />
            </div>
            <p className="mb-1.5 text-[11.5px] text-mute">
              What each person ordered + an equal share of the fees{gangOff ? ", minus the gang 10% off their food (funded by the shared delivery trip)" : ""}.
            </p>
            <ul className="space-y-1 text-[13px]">
              {shares.map((sh) => (
                <li key={sh.person} className="flex justify-between gap-2">
                  <span className="truncate">
                    <b>{sh.person}</b> · {sh.dishes.join(", ")}
                  </span>
                  <span className="shrink-0 text-right">
                    {gangOff && <span className="mr-1.5 text-[11.5px] text-mute line-through">{inr(sh.total)}</span>}
                    <b>{inr(sh.pay)}</b>
                  </span>
                </li>
              ))}
              <li className="flex justify-between border-t border-dashed border-line pt-1 font-extrabold">
                <span>{gangOff ? `Total after gang ${inr(shares.reduce((s, x) => s + x.gangOff, 0))} off` : "Total"}</span>
                <span>{inr(shares.reduce((s, x) => s + x.pay, 0))}</span>
              </li>
            </ul>
            {!gang && (
              <button className="mt-1 text-[12px] font-bold text-swiggy-dark" onClick={() => setTab("gang")}>
                Register your gang above: 3+ in a drop get 10% off each
              </button>
            )}
            <Button className="mt-2 w-full" tone="dark" disabled={requested} onClick={() => setRequested(true)}>
              {requested ? "UPI requests listed below" : "Send UPI requests"}
            </Button>
            {requested && (
              <div className="pop mt-2 rounded-xl bg-[#FFE7D6] p-3 text-[12.5px] text-[#282C3F]">
                <div className="mb-1 flex items-center justify-between">
                  <b>UPI requests</b>
                  <Tag kind="sim" />
                </div>
                <ul className="space-y-0.5">
                  {shares.slice(1).map((sh) => (
                    <li key={sh.person} className="flex justify-between">
                      <span>{sh.person}</span>
                      <span>{inr(sh.pay)} · request ready</span>
                    </li>
                  ))}
                </ul>
                <p className="mt-1 text-[11px] text-[#282C3F]/70">SIMULATED: nothing is sent. A real version would hand these to a UPI app.</p>
              </div>
            )}
          </div>

          <Button
            className="w-full"
            busy={busy === "add"}
            disabled={!!busy}
            onClick={async () => {
              setBusy("add");
              setErr(null);
              try {
                const r = await api<{ cart: FoodCartView; message?: string; cap: number }>("/api/food/onestop/add", {
                  body: {
                    restaurant: { id: plan.restaurant.id, name: plan.restaurant.name },
                    items: plan.lines.map((l) => ({ itemId: l.itemId, quantity: l.quantity })),
                    coupon: plan.coupon?.code,
                  },
                });
                setAdded(r);
                setCart(r.cart);
              } catch (e) {
                setErr(toErr(e));
              } finally {
                setBusy(null);
              }
            }}
          >
            Add the combined cart to Swiggy
          </Button>
          {added && (
            <div className="pop rounded-xl bg-white p-3 text-[13px] ring-1 ring-line">
              <div className="flex items-center justify-between">
                <b>Your Swiggy cart</b>
                <Tag kind="live" tool="update_food_cart" />
              </div>
              <div className="mt-1 flex justify-between text-[15px] font-extrabold">
                <span>All-in from Swiggy</span>
                <span>{inr(added.cart.bill.toPay)}</span>
              </div>
              {added.message && <div className="mt-1 text-[12px] text-swiggy-dark">{added.message}</div>}
              {added.cart.bill.toPay > added.cap && (
                <p className="mt-1 text-[11.5px] text-mute">Swiggy MCP orders are capped at {inr(added.cap)}, so finish a cart this big in the Swiggy app.</p>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}

