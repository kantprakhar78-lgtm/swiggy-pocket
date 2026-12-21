"use client";

import { useCallback, useEffect, useState } from "react";
import type { InstamartProduct } from "@/lib/money/types";
import type { RunFeeComparison } from "@/lib/drop/drops";
import type { HostelRunItem } from "@/lib/drop/state";
import type { InstamartCartView } from "@/lib/swiggy/instamart";
import { api, ApiError, inr, shortDay } from "./api";
import { useApp } from "./AppContext";
import { ConnectCard } from "./FoodScreen";
import { Button, ErrorNote, PoweredBy, Spinner, Tag } from "./ui";

type Err = { message: string; needsAuth?: boolean; swiggy?: { tool: string; reportId?: string } } | null;
const toErr = (e: unknown): Err =>
  e instanceof ApiError ? { message: e.message, needsAuth: e.needsAuth, swiggy: e.swiggy } : { message: (e as Error)?.message ?? "Something went wrong" };

/** Run tab: the Instamart Hostel Run, twice a week at the same gate. */
export function RunScreen() {
  return (
    <div className="space-y-4 px-5 pb-8 pt-1">
      <header>
        <div className="text-[13px] font-semibold text-mute">Instamart</div>
        <h1 className="text-[28px] font-extrabold leading-tight">Hostel Run</h1>
        <div className="text-[13.5px] font-semibold text-swiggy-dark">The week&apos;s basics, one trip to the gate.</div>
      </header>
      <HostelRun />
      <p className="rounded-xl bg-zinc-50 px-3 py-2.5 text-[11.5px] leading-snug text-mute ring-1 ring-line">
        Swiggy MCP has no scheduled-delivery tool yet, so the run schedule and hostelmate count are simulated. Products, prices and your Instamart cart are real from Swiggy.
      </p>
    </div>
  );
}

interface RunView {
  items: HostelRunItem[];
  total: number;
  minOrder: number;
  next: { date: string; weekday: string; isToday: boolean; time: string; gate: string; hostelmates: number; schedule: string };
  instamartCart: InstamartCartView | null;
  fees: RunFeeComparison | null;
}

function HostelRun() {
  const { connected, servers } = useApp();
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
    api<{ products: InstamartProduct[] }>("/api/run/suggest")
      .then((r) => setSuggested(r.products))
      .catch(() => setSuggested([]));
  }, [listKey, servers, connected]);

  const load = useCallback(() => {
    api<RunView>("/api/run")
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
      const r = await api<RunView>("/api/run", { body });
      setRun(r);
      setImCart(r.instamartCart);
      setFees(r.fees);
    } catch (e) {
      setErr(toErr(e));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-3">
      <section className="rounded-2xl bg-[#282C3F] p-4 text-white">
        <div className="flex items-center justify-between">
          <div className="text-[12px] font-bold uppercase tracking-wide text-white/70">Next Hostel Run</div>
          <span className="rounded-full bg-white/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide">Simulated · schedule</span>
        </div>
        <div className="mt-1 text-[24px] font-extrabold leading-tight">
          {run.next.isToday ? "Today" : run.next.weekday}, {shortDay(run.next.date)} · {run.next.time}
        </div>
        <div className="text-[13px] text-white/85">
          {run.next.gate} · every {run.next.schedule}
        </div>
        <div className="mt-2 inline-flex rounded-full bg-swiggy px-3 py-1 text-[13.5px] font-extrabold">{run.next.hostelmates} hostelmates in this run</div>
      </section>

      {suggested && suggested.length > 0 && (
        <section className="rounded-2xl bg-[#FFE7D6] p-3 ring-1 ring-[#FC8019]/30">
          <div className="mb-1.5 flex items-center justify-between px-1">
            <div>
              <div className="text-[15px] font-extrabold text-[#282C3F]">Usually needed</div>
              <div className="text-[11.5px] text-[#282C3F]/70">From your Instamart history, priced by a fresh search.</div>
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
            {run.total < run.minOrder && <div className="mt-1 text-[12px] font-semibold text-amber-700">Instamart&apos;s minimum order is {inr(run.minOrder)}.</div>}
            <p className="mt-2 flex items-center gap-1.5 text-[11.5px] text-mute">
              Every change goes straight into your real Instamart cart <Tag kind="live" tool="update_cart" server="instamart" />
            </p>
            {!fees && (
              <Button className="mt-2 w-full" tone="soft" busy={busy === "sync"} disabled={!!busy} onClick={() => post({ action: "sync" }, "sync")}>
                Compare fees: instant vs Hostel Run
              </Button>
            )}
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
          <p className="mt-2 text-[11px] text-mute">Your real Instamart cart is ready. Hostel Drop doesn&apos;t check out groceries; finish in the Swiggy app.</p>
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
          <div className="mb-2 text-[18px] font-extrabold leading-snug">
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
          Instant fees are your real ones from Instamart; the run fee is the Drop engine&apos;s maths (never below {inr(5)}). The {fees.people - 1} hostelmates on the run are simulated.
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
