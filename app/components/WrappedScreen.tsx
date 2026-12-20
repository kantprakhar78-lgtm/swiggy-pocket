"use client";

import { useState } from "react";
import type { RecapStats } from "@/lib/money/recap";
import { inr, plural } from "./api";
import { usePocket } from "./PocketContext";
import { Button, Tag } from "./ui";

// Every row is engine-computed from the ledger; the rows add up to the total.
const ROWS: Array<{ kind: keyof RecapStats["savedByKind"]; label: string; count: (n: number) => string }> = [
  { kind: "drop", label: "Fees saved through drops", count: (n) => plural(n, "drop") },
  { kind: "swap", label: "Swaps taken", count: (n) => plural(n, "swap") },
  { kind: "coupon", label: "Coupons used", count: (n) => plural(n, "coupon") },
  { kind: "instamart", label: "Instamart instead of delivery", count: (n) => plural(n, "time") },
];

export function WrappedScreen() {
  const { snapshot } = usePocket();
  const [which, setWhich] = useState<"last" | "this">("last");
  const [sharing, setSharing] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  if (!snapshot) return <div className="shimmer m-5 h-[520px] rounded-3xl" />;
  const w = snapshot.recap[which];
  const other = snapshot.recap[which === "last" ? "this" : "last"];

  const share = async () => {
    setSharing(true);
    setNote(null);
    try {
      const res = await fetch(`/api/wrapped/image?month=${which}`, { cache: "no-store" });
      if (!res.ok) throw new Error();
      const blob = await res.blob();
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `pocket-recap-${w.month}.png`;
      a.click();
      setNote("Saved the card as a PNG. Post it to your story.");
    } catch {
      setNote("Couldn't make the image right now.");
    } finally {
      setSharing(false);
    }
  };

  return (
    <div className="space-y-4 px-5 pb-8 pt-1">
      <header className="flex items-end justify-between">
        <div>
          <div className="text-[13px] font-semibold text-mute">Pocket Recap</div>
          <h1 className="text-[26px] font-extrabold leading-tight">
            Pocket Recap · {w.monthName}
            {w.complete ? "" : " so far"}
          </h1>
        </div>
        <Tag kind="engine" />
      </header>

      <div className="flex rounded-full bg-zinc-100 p-1 text-[13px] font-bold" role="tablist" aria-label="Month">
        {(["last", "this"] as const).map((k) => (
          <button
            key={k}
            role="tab"
            aria-selected={which === k}
            onClick={() => setWhich(k)}
            className={`flex-1 rounded-full py-1.5 transition ${which === k ? "bg-white text-ink shadow-sm" : "text-mute"}`}
          >
            {snapshot.recap[k].monthName}
            {snapshot.recap[k].complete ? "" : " so far"}
          </button>
        ))}
      </div>

      <div className="pop relative overflow-hidden rounded-[28px] bg-[#282C3F] p-6 text-white shadow-xl">
        <div className="absolute -right-16 -top-16 h-56 w-56 rounded-full bg-[#FC8019]/70 blur-2xl" aria-hidden />
        <div className="absolute -bottom-20 -left-10 h-56 w-56 rounded-full bg-[#FFE7D6]/25 blur-2xl" aria-hidden />
        <div className="relative">
          <div className="text-[12px] font-extrabold uppercase tracking-[0.2em] text-[#FFE7D6]">Swiggy Pocket · Recap</div>
          <div className="mt-6 text-[15px] font-semibold text-white/80">{w.complete ? `In ${w.monthName} Pocket saved you` : "This month so far, Pocket saved you"}</div>
          <div className="text-[56px] font-black leading-none tracking-tight text-[#60B246]">{inr(w.totalSaved)} saved</div>
          <div className="mt-1 text-[14px] text-white/80">{w.savedPercent}% off what you would have paid</div>

          <div className="mt-5 rounded-2xl bg-white/10 p-3">
            <div className="text-[24px] font-black leading-none">🔥 {plural(w.weeksOnBudget, "week")} on budget</div>
            <div className="mt-1 text-[11.5px] text-white/75">
              {w.weeksCounted ? `of ${w.weeksCounted} whole ${w.weeksCounted === 1 ? "week" : "weeks"}${w.complete ? "" : " finished so far"}` : "the first whole week isn't over yet"}
            </div>
          </div>

          <div className="mt-5 space-y-2">
            {ROWS.map((r) => (
              <div key={r.kind} className="flex items-baseline justify-between gap-2 text-[13.5px]">
                <span className="text-white/85">
                  {r.label} <span className="text-white/55">· {r.count(w.movesCount[r.kind])}</span>
                </span>
                <span className="font-bold text-[#60B246]">{inr(w.savedByKind[r.kind])}</span>
              </div>
            ))}
            <div className="flex justify-between border-t border-white/15 pt-2 text-[14px] font-extrabold">
              <span>Total</span>
              <span className="text-[#60B246]">{inr(w.totalSaved)}</span>
            </div>
          </div>
          <div className="mt-6 text-[13px] font-semibold text-[#FFE7D6]">flex more, spend less</div>
        </div>
      </div>

      <div className="rounded-2xl bg-[#FFE7D6] p-3.5 text-[13px] text-[#282C3F]">
        <b>Fresh start on the 1st.</b>{" "}
        {w.complete
          ? `Pots refill and the week count starts again. ${other.monthName} so far: ${inr(other.totalSaved)} saved, ${plural(other.weeksOnBudget, "week")} on budget.`
          : "Pots refill and the week count starts again next month."}
      </div>

      {w.includesSampleHistory && (
        <div className="flex items-start gap-2 text-[12px] text-mute">
          <Tag kind="sample" />
          <span>Built from the seeded sample history; orders placed through Pocket ({w.liveOrdersCount} so far) are real.</span>
        </div>
      )}

      <Button className="w-full" busy={sharing} onClick={share}>
        Share (download PNG)
      </Button>
      {note && <div className="text-center text-[12px] text-mute">{note}</div>}
    </div>
  );
}
