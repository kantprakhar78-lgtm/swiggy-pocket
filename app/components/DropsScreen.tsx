"use client";

import { useCallback, useEffect, useState } from "react";
import type { DropCard, DropsView } from "@/lib/drop/flows";
import type { ActiveOrder } from "@/lib/swiggy/food";
import { api, ApiError, inr } from "./api";
import { useApp } from "./AppContext";
import { Bubble, Button, ErrorNote, Tag } from "./ui";
import { useHostelOptIn } from "./useHostelOptIn";

type Err = { message: string; needsAuth?: boolean; swiggy?: { tool: string; reportId?: string } } | null;
const toErr = (e: unknown): Err =>
  e instanceof ApiError ? { message: e.message, needsAuth: e.needsAuth, swiggy: e.swiggy } : { message: (e as Error)?.message ?? "Something went wrong" };

/** Drops home: today's gate drops at the hostel gate. */
export function DropsScreen() {
  const { on } = useHostelOptIn();
  const { snapshot } = useApp();
  return (
    <div className="space-y-4 px-5 pb-8 pt-1">
      <header className="flex items-end justify-between gap-2">
        <div>
          <div className="text-[13px] font-semibold text-mute">{snapshot?.hostel ?? "Hostel 4, Example University, Mumbai"}</div>
          <h1 className="text-[28px] font-extrabold leading-tight">Gate Drops</h1>
        </div>
        <div className="pb-1 text-right text-[13px] font-bold leading-tight text-swiggy-dark">Order together,<br />pay less.</div>
      </header>
      <OptIn />
      {on ? <Drops /> : <Off />}
      <p className="rounded-xl bg-zinc-50 px-3 py-2.5 text-[11.5px] leading-snug text-mute ring-1 ring-line">
        Swiggy MCP has no shared-cart or group-order tool yet, so drop scheduling and join counts are simulated. Carts and fees are real from Swiggy.
      </p>
    </div>
  );
}

function OptIn() {
  const { on, set } = useHostelOptIn();
  return (
    <div className="rounded-2xl bg-white px-4 py-2.5 ring-1 ring-line">
      <div className="flex items-center justify-between gap-3">
        <span id="hostel-drops-label" className="text-[14.5px] font-bold">
          Show me hostel drops
        </span>
        <button
          role="switch"
          aria-checked={on}
          aria-labelledby="hostel-drops-label"
          onClick={() => set(!on)}
          className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${on ? "bg-swiggy" : "bg-zinc-300"}`}
        >
          <span className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-all ${on ? "left-6" : "left-1"}`} />
        </button>
      </div>
      <p className="text-[12px] leading-snug text-mute">Same gate, same time: shared riders, lower fee. Counts only, never who.</p>
    </div>
  );
}

function Off() {
  return (
    <div className="rounded-2xl bg-white p-5 text-center ring-1 ring-line">
      <div className="text-[15px] font-extrabold">Hostel drops are off</div>
      <p className="mt-1 text-[13px] text-ink-soft">Switch on &quot;Show me hostel drops&quot; to see today&apos;s gate drops. You can still order on your own in Food.</p>
    </div>
  );
}

/** Where the simulated joins are now: counts up one join at a time from the server's numbers, then stops. */
function useLiveCount(d: DropCard | null, fetchedAt: number) {
  // 0 until mounted: the count starts from the server's number, then the clock takes over.
  const [now, setNow] = useState(0);
  const ticking = !!d?.ticker && d.ticker.from < d.ticker.to;
  useEffect(() => {
    if (!ticking) return;
    const tick = () => setNow(Date.now());
    tick();
    const t = setInterval(tick, 500);
    return () => clearInterval(t);
  }, [ticking]);
  if (!d) return null;
  let joined = d.joined;
  if (d.ticker) {
    const others = Math.min(d.ticker.to, d.ticker.from + Math.floor((d.ticker.elapsedMs + (now ? Math.max(0, now - fetchedAt) : 0)) / d.ticker.everyMs));
    joined = others + (d.you ? 1 : 0);
  }
  const step = d.ladder[Math.min(joined, d.ladder.length - 1)] ?? { joined, feeEach: d.feeEach, riders: d.riders, nextStep: d.nextStep };
  const done = !d.ticker || joined >= d.ticker.to + (d.you ? 1 : 0);
  return { joined, feeEach: step.feeEach, riders: step.riders, nextStep: step.nextStep, done };
}

function minutesBetween(clock: string | undefined, closes: string): number | null {
  if (!clock) return null;
  const [h, m] = clock.split(":").map(Number);
  const [time, ampm] = closes.split(" ");
  const [ch, cm] = time.split(":").map(Number);
  const close = ((ch % 12) + (ampm === "pm" ? 12 : 0)) * 60 + cm;
  return close - (h * 60 + m);
}

function Drops() {
  const { snapshot, setTab, dropsVersion, refreshSnapshot } = useApp();
  const [data, setData] = useState<{ view: DropsView; at: number } | null>(null);
  const [err, setErr] = useState<Err>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const load = useCallback(() => {
    api<DropsView>("/api/drops")
      .then((view) => setData({ view, at: Date.now() }))
      .catch((e) => setErr(toErr(e)));
  }, []);
  useEffect(load, [load, dropsVersion]);
  const view = data?.view;
  const next = view?.drops.find((d) => d.status === "open") ?? null;
  const live = useLiveCount(next, data?.at ?? 0);

  if (!view) return err ? <ErrorNote error={err} onRetry={load} /> : <div className="shimmer h-64 rounded-2xl" />;

  const act = async (action: "join" | "leave" | "send", dropId?: string) => {
    setBusy(action);
    setErr(null);
    try {
      setData({ view: await api<DropsView>("/api/drops", { body: { action, dropId } }), at: Date.now() });
      void refreshSnapshot();
    } catch (e) {
      setErr(toErr(e));
    } finally {
      setBusy(null);
    }
  };

  if (view.departed) return <Departed view={view} onLeave={() => act("leave")} busy={busy} />;

  const mins = next ? minutesBetween(snapshot?.clock ?? view.clock, next.closesLabel) : null;
  const you = next?.you ?? false;

  return (
    <div className="space-y-3">
      {next && live ? (
        <section className="pop rounded-3xl bg-white p-4 shadow-sm ring-1 ring-swiggy/30" aria-live="polite">
          <div className="flex items-center justify-between">
            <span className="rounded-full bg-swiggy px-2.5 py-1 text-[11px] font-extrabold uppercase tracking-wide text-white">
              {next.timeLabel} {next.label.toLowerCase()} · open
            </span>
            <Tag kind="sim">drop &amp; joins</Tag>
          </div>
          <Bubble className="mt-3" label={<Tag kind="engine" />}>
            {you ? (
              <>
                You&apos;re in the {next.timeLabel} gate drop: {live.joined} orders, fee now <span className="text-good">{inr(live.feeEach)} each</span>.
              </>
            ) : live.done ? (
              <>
                {live.joined} orders joined, fee now <span className="text-good">{inr(live.feeEach)} each</span>. Join before {next.closesLabel}?
              </>
            ) : (
              <>
                {next.timeLabel} gate drop is open: {live.joined} orders joined, fee now <span className="text-good">{inr(live.feeEach)} each</span>.
              </>
            )}
          </Bubble>

          <div className="mt-3 grid grid-cols-3 gap-2 text-center">
            <Stat big={`${live.joined}`} label="orders joined" />
            <Stat big={inr(live.feeEach)} label="fee per person" good />
            <Stat big={`${live.riders}`} label={live.riders === 1 ? "rider" : "riders"} />
          </div>
          <div className="mt-2 text-center text-[13px] font-bold text-ink-soft">
            {live.joined} orders · {live.riders} {live.riders === 1 ? "rider" : "riders"} instead of {live.joined}
          </div>

          {live.nextStep && (
            <div className="mt-2 flex justify-center">
              <span className="rounded-full bg-bubble px-3 py-1.5 text-[13.5px] font-extrabold text-ink">
                {live.nextStep.moreOrders} more {live.nextStep.moreOrders === 1 ? "order" : "orders"} → {inr(live.nextStep.feeEach)} each
              </span>
            </div>
          )}

          <div className="mt-3 flex items-center justify-between rounded-xl bg-zinc-50 px-3 py-2 text-[13px] ring-1 ring-line">
            <span>
              Leaves <b>{next.timeLabel}</b> · {view.gate}
            </span>
            <span className="font-bold text-swiggy-dark">
              Closes {next.closesLabel}
              {mins !== null && mins > 0 ? ` · ${mins} min` : ""}
            </span>
          </div>

          <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11.5px] text-mute">
            {next.feeSource === "cart" ? (
              <>
                Shares your real delivery fee {inr(next.deliveryFee)} <Tag kind="live" tool="get_food_cart" />
              </>
            ) : (
              <>Shares a typical {inr(next.deliveryFee)} delivery fee until you add a dish</>
            )}
          </div>
          <div className="mt-0.5 text-[11.5px] font-semibold text-ink-soft">Funded by delivery savings: up to 4 orders a rider. Never below {inr(5)}.</div>

          {next.gang && <GangLine gang={next.gang} time={next.timeLabel} you={you} />}
          {!next.gang && (
            <button onClick={() => setTab("gang")} className="mt-2 text-[12.5px] font-bold text-swiggy-dark">
              Order with friends? Register your gang: 3+ in a drop get 10% off each →
            </button>
          )}

          {you && view.joined && (
            <div className="mt-3 rounded-xl bg-white px-3 py-2.5 ring-1 ring-line">
              {view.joined.cart ? (
                <>
                  <div className="flex items-center justify-between text-[12px] font-bold uppercase tracking-wide text-mute">
                    Your cart in this drop <Tag kind="live" tool="get_food_cart" />
                  </div>
                  <div className="mt-1 flex justify-between text-[14px] font-bold">
                    <span className="truncate">{view.joined.cart.restaurant}</span>
                    <span>{inr(view.joined.cart.allIn)} all-in</span>
                  </div>
                  <div className="truncate text-[12px] text-mute">{view.joined.cart.items.map((i) => `${i.name} × ${i.quantity}`).join(", ")}</div>
                  <div className="mt-1 text-[11.5px] text-mute">You still place your own order on your own cart, in Food.</div>
                </>
              ) : (
                <div className="flex items-center justify-between gap-2 text-[13px]">
                  <span>No order in this drop yet.</span>
                  <Button tone="soft" className="!px-3 !py-1.5 text-[12.5px]" onClick={() => setTab("food")}>
                    Add food
                  </Button>
                </div>
              )}
            </div>
          )}

          <div className="mt-3 grid gap-2">
            <Button tone={you ? "soft" : "primary"} busy={busy === "join" || busy === "leave"} disabled={!!busy} onClick={() => act(you ? "leave" : "join", next.id)} className="w-full !py-3.5 text-[15px]">
              {you ? `Leave the ${next.timeLabel} drop` : `Join the ${next.timeLabel} drop`}
            </Button>
            {you && (
              <Button tone="dark" busy={busy === "send"} disabled={!!busy} onClick={() => act("send")} className="w-full">
                Demo: skip to {next.timeLabel}, the drop leaves
              </Button>
            )}
          </div>
        </section>
      ) : (
        <section className="rounded-2xl bg-white p-4 text-[14px] font-bold ring-1 ring-line">No drop is open right now.</section>
      )}

      <Insights view={view} />

      <section className="rounded-2xl bg-white p-3 ring-1 ring-line">
        <div className="mb-1 flex items-center justify-between px-1">
          <span className="text-[13px] font-extrabold">Today at {view.gate}</span>
          <Tag kind="sim">schedule</Tag>
        </div>
        <ul className="divide-y divide-line px-1 text-[13px]">
          {view.drops.map((d) => (
            <li key={d.id} className="flex items-center justify-between gap-2 py-2">
              <span>
                <b className="text-[14px]">{d.timeLabel}</b> {d.label.replace(" drop", "").toLowerCase()}
                {d.note ? <span className="text-mute"> · {d.note}</span> : null}
              </span>
              <span className="text-right text-ink-soft">
                {d.status === "closed"
                  ? "Left"
                  : d.id === next?.id && live
                    ? `${live.joined} joined · ${inr(live.feeEach)} each`
                    : d.status === "later"
                      ? `Opens later · closes ${d.closesLabel}`
                      : `${d.joined} joined · closes ${d.closesLabel}`}
              </span>
            </li>
          ))}
        </ul>
        <p className="mt-1 px-1 text-[11px] text-mute">Each drop closes 15 minutes before it leaves. Counts only: never names, rooms or blocks.</p>
      </section>
      <ErrorNote error={err} />
    </div>
  );
}

function Stat({ big, label, good }: { big: string; label: string; good?: boolean }) {
  return (
    <div className="rounded-2xl bg-bubble/60 px-1 py-2.5">
      <div className={`text-[26px] font-black leading-none ${good ? "text-good" : "text-ink"}`}>{big}</div>
      <div className="mt-1 text-[11.5px] font-semibold text-ink-soft">{label}</div>
    </div>
  );
}

function GangLine({ gang, time, you }: { gang: NonNullable<DropCard["gang"]>; time: string; you: boolean }) {
  const text = gang.qualifies
    ? `${gang.inDrop} of your gang are in the ${time} drop: 10% off for each of you.`
    : gang.qualifiesWithYou && !you
      ? `${gang.inDrop} of your gang are in the ${time} drop. Join to make it ${gang.withYou}: 10% off each.`
      : `${gang.inDrop} of your gang in the ${time} drop. 3 get 10% off each.`;
  return (
    <div className="mt-3 rounded-xl bg-bubble px-3 py-2.5 text-[13.5px] font-bold text-ink">
      <div className="flex items-start justify-between gap-2">
        <span>{text}</span>
        <Tag kind="sim">gang</Tag>
      </div>
      {gang.qualifies && gang.discount > 0 && (
        <div className="mt-1 text-[12.5px]">
          Your gang discount: <span className="text-good">{inr(gang.discount)}</span> off your food <Tag kind="engine" />
        </div>
      )}
      <div className="mt-0.5 text-[11px] font-semibold text-ink-soft">Funded by the shared delivery trip.</div>
    </div>
  );
}

function Insights({ view }: { view: DropsView }) {
  const i = view.insights;
  const brands = i.topBrands.map((b) => b.name).join(" and ");
  return (
    <Bubble label={<Tag kind="sample" />}>
      Hostel 4 orders mostly from {brands} ({i.topBrandsShare}% of {i.orders} orders from {i.students} students in {i.weeks} weeks). Busiest on {i.busiestDay}s at{" "}
      {i.peaks.join(" and ")}, so drops leave at 8:30 pm and 10:15 pm.
    </Bubble>
  );
}

/** After the drop leaves: LIVE tracking if a real order was placed, else a simulated tracker. */
function Departed({ view, onLeave, busy }: { view: DropsView; onLeave: () => void; busy: string | null }) {
  const d = view.departed!;
  const [step, setStep] = useState(0);
  const [orders, setOrders] = useState<ActiveOrder[] | null>(null);
  useEffect(() => {
    if (d.liveOrderId) return;
    const t = setInterval(() => setStep((s) => (s + 1 >= d.steps.length ? (clearInterval(t), d.steps.length - 1) : s + 1)), 2500);
    return () => clearInterval(t);
  }, [d.liveOrderId, d.steps.length]);
  useEffect(() => {
    if (!d.liveOrderId) return;
    let live = true;
    const poll = () =>
      api<{ orders: ActiveOrder[]; nextPollMs: number }>(`/api/food/track?orderId=${encodeURIComponent(d.liveOrderId!)}`)
        .then((r) => {
          if (!live) return;
          setOrders(r.orders);
          setTimeout(poll, Math.max(10_000, r.nextPollMs));
        })
        .catch(() => {});
    poll();
    return () => {
      live = false;
    };
  }, [d.liveOrderId]);
  const gangOn = d.gang?.qualifies;
  return (
    <div className="space-y-3">
      <section className="pop rounded-3xl bg-white p-4 shadow-sm ring-1 ring-swiggy/30">
        <div className="flex items-center justify-between">
          <span className="rounded-full bg-ink px-2.5 py-1 text-[11px] font-extrabold uppercase tracking-wide text-white">{d.timeLabel} drop · on its way</span>
          <Tag kind="sim">drop</Tag>
        </div>
        <Bubble className="mt-3" label={<Tag kind="engine" />}>
          {d.orders} orders, {d.riders} riders instead of {d.orders}. Fee <span className="text-good">{inr(d.feeEach)} each</span>
          {gangOn ? ", gang 10% off." : "."}
        </Bubble>
        <div className="mt-3 grid grid-cols-3 gap-2 text-center">
          <Stat big={`${d.orders}`} label="orders" />
          <Stat big={`${d.riders}`} label="riders" />
          <Stat big={inr(d.feeEach)} label="fee each" good />
        </div>
        <div className="mt-2 text-center text-[12.5px] text-ink-soft">
          Delivery alone: {inr(d.deliveryFee)}. In the drop: {inr(d.feeEach)}.
          {gangOn && d.gang && d.gang.discount > 0 ? ` Gang discount ${inr(d.gang.discount)}.` : ""}
        </div>
      </section>

      <section className="rounded-2xl bg-white p-4 ring-1 ring-line">
        <div className="mb-2 flex items-center justify-between">
          <span className="text-[15px] font-extrabold">Tracking</span>
          {d.liveOrderId ? <Tag kind="live" tool="track_food_order" /> : <Tag kind="sim">tracker</Tag>}
        </div>
        {d.liveOrderId ? (
          orders === null ? (
            <div className="shimmer h-12 rounded-xl" />
          ) : orders.length ? (
            <ul className="space-y-1 text-[13.5px]">
              {orders.map((o) => (
                <li key={o.orderId}>
                  <b>{o.status ?? o.title ?? "On its way"}</b>
                  {o.etaText ? ` · ${o.etaText}` : ""}
                </li>
              ))}
            </ul>
          ) : (
            <div className="text-[13px] text-mute">Swiggy shows no active order right now.</div>
          )
        ) : (
          <>
            <ol className="space-y-1.5">
              {d.steps.map((s, i) => (
                <li key={s} className={`flex items-center gap-2 text-[14px] ${i <= step ? "font-bold text-ink" : "text-mute"}`}>
                  <span className={`h-2.5 w-2.5 rounded-full ${i < step ? "bg-good" : i === step ? "bg-swiggy" : "bg-zinc-300"}`} />
                  {s}
                  {s === `Rider ${d.yourRider} of ${d.riders} at the gate` ? <span className="rounded-full bg-bubble px-2 py-0.5 text-[11px]">your order</span> : null}
                </li>
              ))}
            </ol>
            <p className="mt-2 text-[11.5px] text-mute">No real order was placed, so this tracker is simulated. With a real order it shows Swiggy&apos;s own status.</p>
          </>
        )}
        {d.cart && (
          <div className="mt-3 border-t border-dashed border-line pt-2 text-[12.5px] text-ink-soft">
            Your cart: {d.cart.restaurant} · {inr(d.cart.allIn)} all-in
          </div>
        )}
      </section>
      <Button tone="soft" className="w-full" busy={busy === "leave"} onClick={onLeave}>
        Back to today&apos;s drops
      </Button>
    </div>
  );
}
