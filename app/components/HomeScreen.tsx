"use client";

import { useEffect, useState } from "react";
import type { PotForecast } from "@/lib/money/forecast";
import type { HomeBrief } from "@/lib/copilot/brief";
import { api, inr, plural, runsOutDay, shortDay } from "./api";
import { usePocket } from "./PocketContext";
import { Bar, Button, POT_COLOR, Sheet, Spinner, Tag } from "./ui";

interface CopilotReply {
  text: string;
  source: "llm" | "template";
  fallbackReason?: string;
  brief: HomeBrief;
}

export function HomeScreen() {
  const { snapshot, moneyVersion, setTab } = usePocket();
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
  const { total, pots, streak, recent } = snapshot;
  const sampleOnly = recent.every((r) => r.source === "sample");

  return (
    <div className="space-y-4 px-5 pb-6 pt-1">
      <header className="flex items-end justify-between">
        <div>
          <div className="text-[13px] font-semibold text-mute">{snapshot.wrapped.monthLabel}</div>
          <h1 className="text-[26px] font-extrabold leading-tight">Your Pocket</h1>
        </div>
        <button className="rounded-full bg-white px-3 py-1.5 text-[12px] font-bold text-ink-soft ring-1 ring-line" onClick={() => setEditing(true)}>
          Edit budgets
        </button>
      </header>

      <CopilotNudge version={moneyVersion} />

      <section className="rounded-2xl bg-ink p-4 text-white">
        <div className="flex items-center justify-between">
          <div className="text-[12px] font-semibold uppercase tracking-wide text-white/60">Left this month</div>
          <Tag kind="engine" />
        </div>
        <div className="mt-1 flex items-baseline gap-2">
          <div className="text-[34px] font-extrabold leading-none">{inr(total.remaining)}</div>
          <div className="text-[13px] text-white/60">of {inr(total.limit)}</div>
        </div>
        <div className="mt-3">
          <Bar value={total.usedRatio} color="#fc8019" marker={(daysIn(snapshot.today) - total.daysLeftInMonth + 1) / daysIn(snapshot.today)} />
        </div>
        <div className="mt-2.5 text-[13px] font-semibold">
          {total.lastsWholeMonth ? (
            <span className="text-emerald-300">Money lasts the whole month at this pace</span>
          ) : (
            <span className="text-orange-200">
              Money lasts until <b className="text-white">{runsOutDay(total)}</b> · {plural(total.daysShort, "day")} short
            </span>
          )}
        </div>
        <div className="mt-1 text-[12px] text-white/60">Safe to spend: {inr(total.safeDailySpend)} a day till month end</div>
      </section>

      <section className="space-y-2.5">
        <div className="flex items-center justify-between px-1">
          <div className="text-[12px] font-bold uppercase tracking-wide text-mute">Your pots</div>
          <Tag kind="engine" />
        </div>
        {pots.map((p) => (
          <PotCard key={p.pot} p={p} />
        ))}
      </section>

      <section className="rounded-2xl bg-white p-4 ring-1 ring-line">
        <div className="flex items-center justify-between">
          <div className="text-[15px] font-extrabold">
            {streak.current > 0 ? `🔥 ${streak.current}-day on-track streak` : "Streak on pause: an on-track day restarts it"}
          </div>
          <Tag kind="engine" />
        </div>
        <div className="mt-1 text-[12px] text-mute">A day counts when every pot still has at least half its usual daily amount for each day left. Today counts once you order. Best: {streak.longest} days.</div>
        <div className="mt-3 flex gap-1.5">
          {streak.days.map((d) => (
            <div key={d.date} className="flex flex-1 flex-col items-center gap-1">
              <div
                className={`h-7 w-full rounded-md ${d.pending ? "border border-dashed border-swiggy/60 bg-white" : d.onTrack ? "bg-swiggy" : "bg-zinc-200"}`}
                title={d.pending ? `${shortDay(d.date)}: today, counts once you order` : `${shortDay(d.date)}: ${d.tightest.label} ${inr(d.tightest.left)} left, needs ${inr(d.tightest.needs)}`}
              />
              <div className="text-[9px] font-semibold text-mute">{Number(d.date.slice(8))}</div>
            </div>
          ))}
        </div>
      </section>

      <section className="rounded-2xl bg-white p-4 ring-1 ring-line">
        <div className="mb-2 flex items-center justify-between">
          <div className="text-[15px] font-extrabold">Recent</div>
          {sampleOnly && <Tag kind="sample" />}
        </div>
        <ul className="divide-y divide-line">
          {recent.map((e) => (
            <li key={e.id} className="flex items-center gap-3 py-2.5">
              <span className="h-8 w-1.5 shrink-0 rounded-full" style={{ background: POT_COLOR[e.pot] }} />
              <div className="min-w-0 flex-1">
                <div className="truncate text-[13.5px] font-semibold">{e.label}</div>
                <div className="flex flex-wrap items-center gap-1.5 text-[11.5px] text-mute">
                  {shortDay(e.date)} · {e.pot}
                  {e.source !== "sample" ? <Tag kind="live" tool="place_food_order" /> : !sampleOnly && <Tag kind="sample" />}
                  {e.savings &&
                    Object.entries(e.savings).map(([k, v]) => (
                      <span key={k} className="rounded-full bg-emerald-50 px-1.5 text-[10.5px] font-bold text-emerald-700">
                        saved {inr(v)}
                      </span>
                    ))}
                </div>
              </div>
              <div className="text-[14px] font-bold">{inr(e.amount)}</div>
            </li>
          ))}
        </ul>
      </section>

      <Button className="w-full" onClick={() => setTab("food")}>
        Order food with Pocket
      </Button>

      <EditBudgets open={editing} onClose={() => setEditing(false)} />
    </div>
  );
}

function daysIn(day: string) {
  const [y, m] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

function PotCard({ p }: { p: PotForecast }) {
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
      <div className="mt-2 flex items-center justify-between text-[12px]">
        {p.lastsWholeMonth ? (
          <span className="font-semibold text-good">Lasts the month</span>
        ) : (
          <span className="font-semibold text-bad">
            Runs out {runsOutDay(p)} · {plural(p.daysShort, "day")} short
          </span>
        )}
        <span className="text-mute">{inr(p.safeDailySpend)}/day safe</span>
      </div>
    </div>
  );
}

function CopilotNudge({ version }: { version: number }) {
  const [reply, setReply] = useState<CopilotReply | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reset while re-asking
    setReply(null);
    api<CopilotReply>("/api/copilot/home")
      .then((r) => live && setReply(r))
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [version]);
  return (
    <section className="rounded-2xl bg-gradient-to-br from-[#fff4ea] to-white p-4 ring-1 ring-orange-200">
      <div className="mb-1.5 flex items-center justify-between">
        <div className="flex items-center gap-1.5 text-[12px] font-extrabold uppercase tracking-wide text-swiggy-dark">✦ Pocket copilot</div>
        {reply && <Tag kind={reply.source === "llm" ? "claude" : "template"} />}
      </div>
      {reply ? (
        <p className="pop text-[14.5px] font-medium leading-snug">{reply.text}</p>
      ) : failed ? (
        <p className="text-[13px] text-mute">Copilot is offline right now.</p>
      ) : (
        <div className="space-y-1.5 py-1">
          <div className="shimmer h-3.5 w-full rounded" />
          <div className="shimmer h-3.5 w-3/4 rounded" />
          <div className="flex items-center gap-2 pt-1 text-[11px] text-mute">
            <Spinner className="h-3 w-3" /> Claude is writing from the engine&apos;s numbers
          </div>
        </div>
      )}
    </section>
  );
}

function EditBudgets({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { snapshot, setSnapshot, bumpMoney } = usePocket();
  const [vals, setVals] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load current limits when opened
    if (open && snapshot) setVals(Object.fromEntries(snapshot.limits.map((p) => [p.id, String(p.monthlyLimit)])));
  }, [open, snapshot]);
  return (
    <Sheet open={open} onClose={onClose} title="Monthly budgets">
      <div className="space-y-3">
        {snapshot?.limits.map((p) => (
          <label key={p.id} className="flex items-center justify-between gap-3 rounded-xl bg-zinc-50 px-3 py-2.5 ring-1 ring-line">
            <span className="flex items-center gap-2 text-[14px] font-bold">
              <span className="h-3 w-3 rounded-full" style={{ background: POT_COLOR[p.id] }} /> {p.label}
            </span>
            <span className="flex items-center gap-1 text-[15px] font-bold">
              ₹
              <input
                inputMode="numeric"
                className="w-24 rounded-lg bg-white px-2 py-1 text-right ring-1 ring-line outline-none focus:ring-swiggy"
                value={vals[p.id] ?? ""}
                onChange={(e) => setVals((v) => ({ ...v, [p.id]: e.target.value.replace(/[^\d]/g, "") }))}
              />
            </span>
          </label>
        ))}
        {err && <div className="text-[12px] text-red-700">{err}</div>}
        <Button
          className="w-full"
          busy={busy}
          onClick={async () => {
            setBusy(true);
            setErr(null);
            try {
              const limits = Object.fromEntries(Object.entries(vals).map(([k, v]) => [k, Number(v || 0)]));
              setSnapshot(await api("/api/pocket/pots", { body: { limits } }));
              bumpMoney();
              onClose();
            } catch (e) {
              setErr((e as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          Save budgets
        </Button>
      </div>
    </Sheet>
  );
}
