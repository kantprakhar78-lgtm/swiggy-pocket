"use client";

import { useEffect, useState } from "react";
import type { PotForecast } from "@/lib/money/forecast";
import type { MonthSetup } from "@/lib/money/types";
import { api, inr, plural, shortDay } from "./api";
import { usePocket } from "./PocketContext";
import { Bar, Button, POT_COLOR, Sheet, Tag } from "./ui";

/** "lasts until 29 Dec", or the month's last day when the pot lasts the month. Never a warning: that waits for checkout. */
function lastsUntil(p: PotForecast, today: string): string {
  if (p.runsOutOn) return p.runsOutToday ? "today" : shortDay(p.runsOutOn);
  const [y, m] = today.split("-").map(Number);
  return shortDay(new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10));
}

/** "21:15" -> "9:15 pm" */
function clock(t?: string): string {
  if (!t) return "";
  const [h, m] = t.split(":").map(Number);
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`;
}

export function HomeScreen() {
  const { snapshot, setTab } = usePocket();
  const [editing, setEditing] = useState(false);

  if (!snapshot) {
    return (
      <div className="space-y-3 p-5">
        <div className="shimmer h-8 w-40 rounded-lg" />
        <div className="shimmer h-28 rounded-2xl" />
        <div className="shimmer h-24 rounded-2xl" />
        <div className="shimmer h-24 rounded-2xl" />
      </div>
    );
  }
  if (!snapshot.setup) {
    return (
      <div className="space-y-4 px-5 pb-6 pt-1">
        <h1 className="text-[26px] font-extrabold leading-tight">Set up your month</h1>
        <p className="text-[13.5px] text-mute">One minute, once a month. After this Pocket keeps count for you: no tracking, no logging.</p>
        <SetupFlow onDone={() => {}} />
      </div>
    );
  }
  const { total, pots, streak, recent } = snapshot;
  const sampleOnly = recent.every((r) => r.source === "sample");
  const weeksThisMonth = streak.weeks.length + (streak.thisWeek ? 1 : 0);

  return (
    <div className="space-y-4 px-5 pb-6 pt-1">
      <header className="flex items-end justify-between">
        <div>
          <div className="text-[13px] font-semibold text-mute">{snapshot.recap.this.monthLabel}</div>
          <h1 className="text-[26px] font-extrabold leading-tight">Your Pocket</h1>
        </div>
        <button className="rounded-full bg-white px-3 py-1.5 text-[12px] font-bold text-ink-soft ring-1 ring-line" onClick={() => setEditing(true)}>
          Edit budgets
        </button>
      </header>

      <section className="rounded-2xl bg-ink p-4 text-white">
        <div className="flex items-center justify-between">
          <div className="text-[12px] font-semibold uppercase tracking-wide text-white/60">Left for food this month</div>
          <Tag kind="engine" />
        </div>
        <div className="mt-1 flex items-baseline gap-2">
          <div className="text-[34px] font-extrabold leading-none">{inr(total.remaining)}</div>
          <div className="text-[13px] text-white/60">of {inr(total.limit)}</div>
        </div>
        <div className="mt-3">
          <Bar value={total.usedRatio} color="#fc8019" />
        </div>
        <div className="mt-2.5 text-[13px] text-white/80">
          Lasts until <b className="text-white">{lastsUntil(total, snapshot.today)}</b> at your usual pace
        </div>
      </section>

      <section className="space-y-2.5">
        <div className="flex items-center justify-between px-1">
          <div className="text-[12px] font-bold uppercase tracking-wide text-mute">Your pots</div>
          <Tag kind="engine" />
        </div>
        {pots.map((p) => (
          <PotCard key={p.pot} p={p} today={snapshot.today} />
        ))}
      </section>

      <section className="rounded-2xl bg-white p-4 ring-1 ring-line">
        <div className="flex items-center justify-between">
          <div className="text-[15px] font-extrabold">🔥 {plural(streak.weeksOnBudget, "week")} on budget</div>
          <Tag kind="engine" />
        </div>
        <div className="mt-1 text-[12px] text-mute">
          A week counts when every pot stays within its share of the month. Orders don&apos;t count, so ordering more never helps. Last month:{" "}
          <b className="text-ink">{plural(streak.lastMonth, "week")}</b>.
        </div>
        <div className="mt-3 flex gap-1.5">
          {streak.weeks.map((w) => (
            <WeekBlock key={w.start} label={`${Number(w.start.slice(8))}–${Number(w.end.slice(8))}`} state={w.onBudget ? "on" : "off"} />
          ))}
          {streak.thisWeek && (
            <WeekBlock label={`${Number(streak.thisWeek.start.slice(8))}–${Number(streak.thisWeek.end.slice(8))}`} state="now" />
          )}
          {weeksThisMonth === 0 && <div className="text-[12px] text-mute">Your first whole week starts on Monday.</div>}
        </div>
        <div className="mt-2 text-[11px] text-mute">Fresh start on the 1st.</div>
      </section>

      <section className="rounded-2xl bg-white p-4 ring-1 ring-line">
        <div className="mb-2 flex items-center justify-between">
          <div className="text-[15px] font-extrabold">Recent</div>
          {sampleOnly && <Tag kind="sample" />}
        </div>
        <ul className="divide-y divide-line">
          {recent.map((e) => {
            const late = !!e.time && Number(e.time.slice(0, 2)) >= 22;
            return (
              <li key={e.id} className="flex items-center gap-3 py-2.5">
                <span className="h-8 w-1.5 shrink-0 rounded-full" style={{ background: POT_COLOR[e.pot] }} />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[13.5px] font-semibold">{e.label}</div>
                  <div className="flex flex-wrap items-center gap-1.5 text-[11.5px] text-mute">
                    {shortDay(e.date)}
                    {e.time ? ` · ${clock(e.time)}` : ""}
                    {late ? " 🌙" : ""} · {e.pot}
                    {e.source !== "sample" ? <Tag kind="live" tool="place_food_order" /> : !sampleOnly && <Tag kind="sample" />}
                    {e.savings &&
                      Object.entries(e.savings).map(([k, v]) => (
                        <span key={k} className="rounded-full bg-[#60B246]/10 px-1.5 text-[10.5px] font-bold text-[#60B246]">
                          saved {inr(v)}
                        </span>
                      ))}
                  </div>
                </div>
                <div className="text-[14px] font-bold">{inr(e.amount)}</div>
              </li>
            );
          })}
        </ul>
      </section>

      <Button className="w-full" onClick={() => setTab("food")}>
        Order food with Pocket
      </Button>

      <Sheet open={editing} onClose={() => setEditing(false)} title="Set up your month">
        <SetupFlow onDone={() => setEditing(false)} />
      </Sheet>
    </div>
  );
}

function WeekBlock({ label, state }: { label: string; state: "on" | "off" | "now" }) {
  return (
    <div className="flex flex-1 flex-col items-center gap-1">
      <div
        className={`flex h-8 w-full items-center justify-center rounded-md text-[12px] font-bold ${
          state === "on" ? "bg-swiggy text-white" : state === "now" ? "border border-dashed border-swiggy/60 bg-white text-swiggy" : "bg-zinc-200 text-mute"
        }`}
        title={state === "now" ? "This week: counts on Sunday" : state === "on" ? "On budget" : "Over a pot's share"}
      >
        {state === "on" ? "✓" : state === "now" ? "…" : "–"}
      </div>
      <div className="text-[9.5px] font-semibold text-mute">{label}</div>
    </div>
  );
}

function PotCard({ p, today }: { p: PotForecast; today: string }) {
  return (
    <div className="rounded-2xl bg-white p-4 ring-1 ring-line">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="h-3 w-3 rounded-full" style={{ background: POT_COLOR[p.pot] }} />
          <span className="text-[15px] font-extrabold">{p.label}</span>
        </div>
        <div className="text-[13px] text-mute">
          <b className="text-[16px] text-ink">{inr(p.remaining)}</b> left of {inr(p.limit)}
        </div>
      </div>
      <div className="mt-2.5">
        <Bar value={p.usedRatio} color={POT_COLOR[p.pot]} />
      </div>
      <div className="mt-2 text-[12px] text-mute">
        Lasts until <b className="text-ink">{lastsUntil(p, today)}</b>
      </div>
    </div>
  );
}

const ORDINAL = (n: number) => `${n}${n % 10 === 1 && n !== 11 ? "st" : n % 10 === 2 && n !== 12 ? "nd" : n % 10 === 3 && n !== 13 ? "rd" : "th"}`;

/** "Set up your month": allowance, the day it arrives, how much goes to food, then the three pots. */
function SetupFlow({ onDone }: { onDone: () => void }) {
  const { snapshot, setSnapshot, bumpMoney } = usePocket();
  const [step, setStep] = useState<1 | 2>(1);
  const [setup, setSetup] = useState<Record<keyof MonthSetup, string>>({ allowance: "8000", arrivesOnDay: "1", foodBudget: "4000" });
  const [pots, setPots] = useState<Record<string, string>>({ meals: "2800", treat: "500", instamart: "700" });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (!snapshot) return;
    const s = snapshot.setup;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- pre-fill from the saved month
    if (s) setSetup({ allowance: String(s.allowance), arrivesOnDay: String(s.arrivesOnDay), foodBudget: String(s.foodBudget) });
    setPots(Object.fromEntries(snapshot.limits.map((p) => [p.id, String(p.monthlyLimit)])));
  }, [snapshot]);

  const food = Number(setup.foodBudget || 0);
  const sum = Object.values(pots).reduce((s, v) => s + Number(v || 0), 0);
  const digits = (v: string) => v.replace(/[^\d]/g, "").slice(0, 6);

  if (step === 1) {
    return (
      <div className="space-y-3">
        <div className="text-[12px] font-bold uppercase tracking-wide text-mute">Step 1 of 2 · Your month</div>
        <Field label="Monthly allowance" value={setup.allowance} onChange={(v) => setSetup((s) => ({ ...s, allowance: digits(v) }))} />
        <label className="flex items-center justify-between gap-3 rounded-xl bg-zinc-50 px-3 py-2.5 ring-1 ring-line">
          <span className="text-[14px] font-bold">It arrives on the</span>
          <select
            className="rounded-lg bg-white px-2 py-1 text-[15px] font-bold ring-1 ring-line outline-none focus:ring-swiggy"
            value={setup.arrivesOnDay}
            onChange={(e) => setSetup((s) => ({ ...s, arrivesOnDay: e.target.value }))}
          >
            {Array.from({ length: 28 }, (_, i) => i + 1).map((d) => (
              <option key={d} value={d}>
                {ORDINAL(d)}
              </option>
            ))}
          </select>
        </label>
        <Field label="Of that, for food" value={setup.foodBudget} onChange={(v) => setSetup((s) => ({ ...s, foodBudget: digits(v) }))} />
        {food > Number(setup.allowance || 0) && <div className="text-[12px] text-swiggy-dark">Food can&apos;t be more than your allowance.</div>}
        <Button className="w-full" disabled={!food || food > Number(setup.allowance || 0)} onClick={() => setStep(2)}>
          Next: split into pots
        </Button>
      </div>
    );
  }
  return (
    <div className="space-y-3">
      <div className="text-[12px] font-bold uppercase tracking-wide text-mute">Step 2 of 2 · Split {inr(food)} into pots</div>
      {(snapshot?.limits ?? []).map((p) => (
        <Field
          key={p.id}
          label={p.label}
          dot={POT_COLOR[p.id]}
          hint={p.id === "meals" ? "Everyday meals" : p.id === "treat" ? "Pizza nights, desserts" : "Snacks, coffee, toiletries"}
          value={pots[p.id] ?? ""}
          onChange={(v) => setPots((s) => ({ ...s, [p.id]: digits(v) }))}
        />
      ))}
      <div className={`text-[12.5px] font-semibold ${sum === food ? "text-[#60B246]" : "text-swiggy-dark"}`}>
        {sum === food ? `Adds up to ${inr(food)} ✓` : `${inr(sum)} of ${inr(food)}: ${sum < food ? `${inr(food - sum)} still to place` : `${inr(sum - food)} too much`}`}
      </div>
      {err && <div className="text-[12px] text-swiggy-dark">{err}</div>}
      <div className="flex gap-2">
        <Button tone="soft" onClick={() => setStep(1)}>
          Back
        </Button>
        <Button
          className="flex-1"
          busy={busy}
          disabled={sum !== food}
          onClick={async () => {
            setBusy(true);
            setErr(null);
            try {
              setSnapshot(
                await api("/api/pocket/setup", {
                  body: {
                    allowance: Number(setup.allowance),
                    arrivesOnDay: Number(setup.arrivesOnDay),
                    foodBudget: food,
                    pots: Object.fromEntries(Object.entries(pots).map(([k, v]) => [k, Number(v || 0)])),
                  },
                }),
              );
              bumpMoney();
              setStep(1);
              onDone();
            } catch (e) {
              setErr((e as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          Save my month
        </Button>
      </div>
      <p className="text-[11.5px] text-mute">That&apos;s it. Pocket counts every Swiggy order for you; you only hear from it at checkout.</p>
    </div>
  );
}

function Field({ label, value, onChange, dot, hint }: { label: string; value: string; onChange: (v: string) => void; dot?: string; hint?: string }) {
  return (
    <label className="flex items-center justify-between gap-3 rounded-xl bg-zinc-50 px-3 py-2.5 ring-1 ring-line">
      <span className="flex flex-col">
        <span className="flex items-center gap-2 text-[14px] font-bold">
          {dot && <span className="h-3 w-3 rounded-full" style={{ background: dot }} />} {label}
        </span>
        {hint && <span className="text-[11px] text-mute">{hint}</span>}
      </span>
      <span className="flex items-center gap-1 text-[15px] font-bold">
        ₹
        <input
          inputMode="numeric"
          aria-label={label}
          className="w-24 rounded-lg bg-white px-2 py-1 text-right ring-1 ring-line outline-none focus:ring-swiggy"
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
      </span>
    </label>
  );
}
