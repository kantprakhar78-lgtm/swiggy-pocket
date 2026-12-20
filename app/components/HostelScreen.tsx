"use client";

import { useCallback, useEffect, useState } from "react";
import type { InstamartProduct } from "@/lib/money/types";
import type { GroupPlan } from "@/lib/money/onestop";
import type { DropStatus, RunFeeComparison } from "@/lib/pocket/hostel";
import type { FoodCartView } from "@/lib/swiggy/food";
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
  const [mode, setMode] = useState<"drops" | "run">("drops");
  const { on } = useHostelOptIn();
  return (
    <div className="space-y-4 px-5 pb-8 pt-1">
      <header>
        <div className="text-[13px] font-semibold text-mute">Hostel Drops</div>
        <h1 className="text-[26px] font-extrabold leading-tight">Order like a hostel</h1>
      </header>
      <DropsOptIn />
      <div className="grid grid-cols-2 rounded-xl bg-white p-1 ring-1 ring-line" role="tablist">
        {(
          [
            ["drops", "Food drops"],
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
      {!on ? <DropsOff /> : mode === "drops" ? <FoodDrops /> : <HostelRun />}
      <p className="rounded-xl bg-zinc-50 px-3 py-2.5 text-[11.5px] leading-snug text-mute ring-1 ring-line">
        Swiggy MCP has no shared-cart or group-order tool yet, so drops and group joining are simulated. Fees and carts are real from Swiggy.
      </p>
    </div>
  );
}

function DropsOptIn() {
  const { on, set } = useHostelOptIn();
  return (
    <div className="rounded-2xl bg-white px-4 py-3 ring-1 ring-line">
      <div className="flex items-center justify-between gap-3">
        <span id="hostel-drops-label" className="text-[14px] font-bold">Show me hostel drops</span>
        <button
          role="switch"
          aria-checked={on}
          aria-labelledby="hostel-drops-label"
          onClick={() => set(!on)}
          className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${on ? "bg-[#FC8019]" : "bg-zinc-300"}`}
        >
          <span className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-all ${on ? "left-6" : "left-1"}`} />
        </button>
      </div>
      <p className="mt-1 text-[12px] leading-snug text-mute">Orders for the same gate at the same time share one delivery, so the fee drops. Counts only, never who.</p>
    </div>
  );
}

function DropsOff() {
  return (
    <div className="rounded-2xl bg-white p-5 text-center ring-1 ring-line">
      <div className="text-[28px]">🛵</div>
      <div className="mt-1 text-[15px] font-extrabold">Hostel drops are off</div>
      <p className="mt-1 text-[13px] text-ink-soft">Switch on &quot;Show me hostel drops&quot; above to see today&apos;s gate drops and start a group order.</p>
    </div>
  );
}

type DropView = DropStatus & { ticks: Array<{ joined: number; feeEach: number }> };
interface DropsResponse {
  gate: string;
  drops: DropView[];
  joined: { id: string; time: string } | null;
}

/** Counts up through the engine's last few joins, one every few seconds, and stops at the engine's number. */
function useTicks(ticks: Array<{ joined: number; feeEach: number }> | undefined) {
  const [i, setI] = useState(0);
  const n = ticks?.length ?? 0;
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- restart the count when new numbers arrive
    setI(0);
    if (n < 2) return;
    const t = setInterval(() => setI((x) => (x + 1 >= n ? (clearInterval(t), n - 1) : x + 1)), 2500);
    return () => clearInterval(t);
  }, [n, ticks]);
  return ticks && n ? ticks[Math.min(i, n - 1)] : null;
}

function FoodDrops() {
  const [data, setData] = useState<DropsResponse | null>(null);
  const [err, setErr] = useState<Err>(null);
  const [joining, setJoining] = useState(false);
  const load = useCallback(() => {
    api<DropsResponse>("/api/hostel")
      .then(setData)
      .catch((e) => setErr(toErr(e)));
  }, []);
  useEffect(load, [load]);
  const next = data?.drops.find((d) => d.status === "open") ?? null;
  const tick = useTicks(next?.ticks);

  if (!data) return err ? <ErrorNote error={err} /> : <div className="shimmer h-48 rounded-2xl" />;
  const joined = data.joined && next && data.joined.id === next.id;
  const shown = tick ?? (next ? { joined: next.joined, feeEach: next.feeEach } : null);
  const done = !next || !tick || tick.joined === next.joined;

  return (
    <div className="space-y-3">
      <section className="rounded-2xl bg-[#FFE7D6] p-4 text-[#282C3F] ring-1 ring-[#FC8019]/30">
        <div className="flex items-center justify-between">
          <div className="text-[12px] font-bold uppercase tracking-wide text-[#282C3F]/60">Today&apos;s drops · {data.gate}</div>
          <Tag kind="sim" />
        </div>
        {next && shown ? (
          <>
            <div className="mt-2 text-[19px] font-extrabold leading-snug">
              {next.timeLabel} gate drop: <span className="text-[#FC8019]">{shown.joined} orders joined</span>, fee now{" "}
              <span className="text-[#60B246]">{inr(shown.feeEach)} each</span>.{" "}
              {joined ? "You're in." : `Join before ${next.closesLabel}?`}
            </div>
            {done && next.nextStep && (
              <div className="mt-1.5 inline-flex items-center gap-1.5 rounded-full bg-white/80 px-2.5 py-1 text-[12.5px] font-bold">
                {next.nextStep.moreOrders} more orders → {inr(next.nextStep.feeEach)} each
              </div>
            )}
            <div className="mt-2 flex items-center gap-1.5 text-[11.5px] text-[#282C3F]/70">
              {next.feeSource === "cart" ? (
                <>
                  Your cart&apos;s delivery fee {inr(next.deliveryFee)} <Tag kind="live" tool="get_food_cart" />
                </>
              ) : (
                <>Typical delivery fee {inr(next.deliveryFee)} (add a dish to use your real one)</>
              )}
            </div>
            <div className="mt-0.5 text-[10.5px] text-[#282C3F]/60">Funded by delivery savings: one rider trip for the whole gate. Never below {inr(5)}.</div>
            <Button
              className="mt-3 w-full"
              tone={joined ? "soft" : "primary"}
              busy={joining}
              onClick={async () => {
                setJoining(true);
                try {
                  setData(await api<DropsResponse>("/api/hostel", { body: { action: joined ? "leave" : "join", dropId: next.id } }));
                } catch (e) {
                  setErr(toErr(e));
                } finally {
                  setJoining(false);
                }
              }}
            >
              {joined ? `Leave the ${next.timeLabel} drop` : `Join the ${next.timeLabel} drop`}
            </Button>
          </>
        ) : (
          <div className="mt-2 text-[15px] font-bold">No drop open right now.</div>
        )}
        <ul className="mt-3 divide-y divide-[#282C3F]/10 rounded-xl bg-white/70 px-3 text-[12.5px]">
          {data.drops.map((d) => (
            <li key={d.id} className="flex items-center justify-between py-2">
              <span>
                <b>{d.timeLabel}</b> {d.label.toLowerCase()}
                {d.note ? <span className="text-[#282C3F]/60"> · {d.note}</span> : null}
              </span>
              <span className="text-right text-[#282C3F]/75">
                {d.status === "closed"
                  ? "Closed"
                  : d.status === "later"
                    ? `Closes ${d.closesLabel}`
                    : `${d.id === next?.id && shown ? shown.joined : d.joined} joined · ${inr(d.id === next?.id && shown ? shown.feeEach : d.feeEach)} each · closes ${d.closesLabel}`}
              </span>
            </li>
          ))}
        </ul>
        <p className="mt-2 text-[11px] text-[#282C3F]/60">Counts only. Pocket never shows who is in a drop or where they live.</p>
      </section>

      <GroupOrder drop={next} />
      <ErrorNote error={err} />
    </div>
  );
}

const DEMO_CRAVINGS = ["farmhouse pizza", "farmhouse pizza", "butter paneer", "cold coffee", "garlic bread", "dal makhani"];

function GroupOrder({ drop }: { drop: DropView | null }) {
  const { setCart } = usePocket();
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
        <div className="text-[15px] font-extrabold">Ordering with friends?</div>
        <p className="mt-1 text-[13px] text-ink-soft">
          Start a group order{drop ? ` for the ${drop.timeLabel} drop` : ""}. Pocket rebuilds everyone&apos;s cravings into the cheapest single cart.
        </p>
        <Button className="mt-3 w-full" onClick={() => setOpen(true)}>
          Start a group order
        </Button>
      </section>
    );
  }
  const plan = res?.plan ?? null;
  const people = cravings.map((_, i) => `Friend ${i + 1}`);

  const optimise = async () => {
    setBusy("optimise");
    setErr(null);
    setRequested(false);
    setAdded(null);
    try {
      setRes(await api("/api/hostel/group", { body: { orders: cravings.map((c, i) => ({ person: people[i], craving: c })) } }));
    } catch (e) {
      setErr(toErr(e));
    } finally {
      setBusy(null);
    }
  };

  return (
    <section className="space-y-3 rounded-2xl bg-white p-4 ring-1 ring-line">
      <div className="flex items-center justify-between">
        <div className="text-[15px] font-extrabold">Group order{drop ? ` · ${drop.timeLabel} drop` : ""}</div>
        <Tag kind="sim">friends</Tag>
      </div>
      <ul className="space-y-1.5">
        {cravings.map((c, i) => (
          <li key={i} className="flex items-center gap-2">
            <span className="w-[74px] shrink-0 text-[12.5px] font-bold text-ink-soft">{i === 0 ? "You (F1)" : people[i]}</span>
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
      {cravings.length < 6 && (
        <button className="text-[12.5px] font-bold text-swiggy" onClick={() => setCravings((xs) => [...xs, ""])}>
          + Add Friend {cravings.length + 1}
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
            <div className="mt-1 text-[16px] font-extrabold leading-snug">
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
              <span className="text-[13px] font-extrabold">How Pocket got there</span>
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
            <p className="mb-1.5 text-[11.5px] text-mute">Each share follows what that friend ordered, plus an equal share of the fees.</p>
            <ul className="space-y-1 text-[13px]">
              {plan.shares.map((sh, i) => (
                <li key={sh.person} className="flex justify-between gap-2">
                  <span className="truncate">
                    <b>{i === 0 ? "You (Friend 1)" : sh.person}</b> · {sh.dishes.join(", ")}
                  </span>
                  <span className="shrink-0 font-bold">{inr(sh.total)}</span>
                </li>
              ))}
              <li className="flex justify-between border-t border-dashed border-line pt-1 font-extrabold">
                <span>Total</span>
                <span>{inr(plan.shares.reduce((s, x) => s + x.total, 0))}</span>
              </li>
            </ul>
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
                  {plan.shares.slice(1).map((sh) => (
                    <li key={sh.person} className="flex justify-between">
                      <span>{sh.person}</span>
                      <span>{inr(sh.total)} · request ready</span>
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

interface RunView {
  items: HostelRunItem[];
  total: number;
  minOrder: number;
  next: { date: string; weekday: string; isToday: boolean; time: string; gate: string; joiners: number; schedule: string };
  instamartCart?: InstamartCartView;
  fees?: RunFeeComparison;
}

function HostelRun() {
  const { connected, servers, snapshot } = usePocket();
  const [run, setRun] = useState<RunView | null>(null);
  const [q, setQ] = useState("");
  const [products, setProducts] = useState<InstamartProduct[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<Err>(null);
  const [imCart, setImCart] = useState<InstamartCartView | null>(null);
  const [fees, setFees] = useState<RunFeeComparison | null>(null);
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
      if (r.fees) setFees(r.fees);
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
        <div className="text-[13px] text-white/85">
          {run.next.gate} · every {run.next.schedule}
        </div>
        <div className="mt-2 inline-flex rounded-full bg-white/15 px-2.5 py-1 text-[12.5px] font-bold">{run.next.joiners} hostelmates in this run</div>
      </section>

      {suggested && suggested.length > 0 && (
        <section className="rounded-2xl bg-[#FFE7D6] p-3 ring-1 ring-[#FC8019]/30">
          <div className="mb-1.5 flex items-center justify-between px-1">
            <div>
              <div className="text-[14px] font-extrabold text-[#282C3F]">✦ Pocket suggests</div>
              <div className="text-[11.5px] text-[#282C3F]/70">Running low? From your usual Instamart buys.</div>
            </div>
            <span className="flex flex-col items-end gap-1">
              <Tag kind="live" tool="your_go_to_items" server="instamart" />
              <Tag kind="live" tool="search_products" server="instamart" />
            </span>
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
        className="flex items-center gap-2 rounded-2xl bg-white px-4 py-3 ring-1 ring-line focus-within:ring-swiggy"
      >
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Add to the run: maggi, milk, coke…"
          className="flex-1 bg-transparent text-[14px] outline-none placeholder:text-mute"
          aria-label="Search Instamart"
        />
        {busy === "search" ? <Spinner className="text-swiggy" /> : <button className="text-[13px] font-bold text-swiggy">Search</button>}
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
                  <div className="h-11 w-11 rounded-lg bg-[#FFE7D6]" />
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
                  {i.quantityLabel && !i.name.endsWith(i.quantityLabel) ? <span className="font-normal text-mute"> · {i.quantityLabel}</span> : null}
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
            {!fees && <p className="mt-2 text-[11.5px] text-mute">Put the run in your Instamart cart to compare its fees: alone vs shared on the run.</p>}
            <Button className="mt-3 w-full" busy={busy === "sync"} disabled={!!busy} onClick={() => post({ action: "sync" }, "sync")}>
              Put the run in my Instamart cart
            </Button>
          </>
        )}
      </section>

      {fees && fees.lines.length > 0 && <FeeComparison fees={fees} />}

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

function FeeComparison({ fees }: { fees: RunFeeComparison }) {
  return (
    <section className="pop rounded-2xl bg-white p-4 ring-1 ring-line">
      <div className="mb-2 flex items-center justify-between">
        <div className="text-[15px] font-extrabold">Fees: instant vs Hostel Run</div>
        <Tag kind="engine" />
      </div>
      {(() => {
        const trip = fees.lines.filter((l) => l.shared);
        const x = trip.reduce((s, l) => s + l.amount, 0);
        const y = trip.reduce((s, l) => s + l.onRun, 0);
        return trip.length ? (
          <div className="mb-2 text-[14px] font-bold">
            <span>
              Instant delivery fee {inr(x)} vs Hostel Run fee <span className="text-[#60B246]">{inr(y)}</span>
            </span>{" "}
            <Tag kind="sim">run fee</Tag>
          </div>
        ) : null;
      })()}
      <div className="grid grid-cols-[1fr_auto_auto] gap-x-4 gap-y-1 text-[13px]">
        <span className="text-[11px] font-bold uppercase tracking-wide text-mute">Fee</span>
        <span className="text-right text-[11px] font-bold uppercase tracking-wide text-mute">Instant</span>
        <span className="text-right text-[11px] font-bold uppercase tracking-wide text-[#FC8019]">On the run</span>
        {fees.lines.map((l) => (
          <FeeRow key={l.label} label={l.label} note={l.shared ? `one trip for ${fees.people} orders` : "per order, stays yours"} alone={l.amount} run={l.onRun} />
        ))}
        <span className="border-t border-dashed border-line pt-1.5 font-extrabold">Total fees</span>
        <span className="border-t border-dashed border-line pt-1.5 text-right font-extrabold">{inr(fees.aloneTotal)}</span>
        <span className="border-t border-dashed border-line pt-1.5 text-right font-extrabold text-[#FC8019]">{inr(fees.runTotal)}</span>
      </div>
      <div className="mt-2 rounded-lg bg-[#FFE7D6] px-3 py-2 text-[13px] font-bold text-[#282C3F]">
        {fees.youSave > 0 ? <>You save <span className="text-[#60B246]">{inr(fees.youSave)}</span> by joining the run</> : "No saving on fees: delivery is already free on this cart"}
      </div>
      <div className="mt-2 flex items-start justify-between gap-2">
        <p className="text-[11px] leading-snug text-mute">
          Instant fees are your real ones from Instamart; the run fee is Pocket&apos;s drop maths (never below {inr(5)}). The {fees.people - 1} hostelmates on the run are simulated.
        </p>
        <Tag kind="live" tool="update_cart" server="instamart" />
      </div>
    </section>
  );
}

function FeeRow({ label, note, alone, run }: { label: string; note: string; alone: number; run: number }) {
  return (
    <>
      <span>
        {label}
        <span className="block text-[11px] text-mute">{note}</span>
      </span>
      <span className="text-right">{inr(alone)}</span>
      <span className="text-right font-semibold">{inr(run)}</span>
    </>
  );
}
