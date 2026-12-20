"use client";

import { useState } from "react";
import { inr } from "./api";
import { usePocket } from "./PocketContext";
import { Button, Tag } from "./ui";

const KIND_LABEL: Record<string, string> = {
  swap: "Smarter swaps",
  coupon: "Coupons",
  instamart: "Instamart instead",
  "hostel-split": "Hostel splits",
};

export function WrappedScreen() {
  const { snapshot } = usePocket();
  const [sharing, setSharing] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  if (!snapshot) return <div className="shimmer m-5 h-[520px] rounded-3xl" />;
  const w = snapshot.wrapped;
  const kinds = Object.entries(w.savedByKind).filter(([, v]) => v > 0);

  const share = async () => {
    setSharing(true);
    setNote(null);
    try {
      const res = await fetch("/api/wrapped/image", { cache: "no-store" });
      const blob = await res.blob();
      const file = new File([blob], `pocket-wrapped-${w.month}.png`, { type: "image/png" });
      const nav = navigator as Navigator & { canShare?: (d: { files: File[] }) => boolean };
      if (nav.canShare?.({ files: [file] })) {
        await nav.share({ files: [file], title: "My Pocket Wrapped" });
      } else {
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = file.name;
        a.click();
        setNote("Saved the card as a PNG. Post it to your story.");
      }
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
          <div className="text-[13px] font-semibold text-mute">Pocket Wrapped · month-end preview</div>
          <h1 className="text-[26px] font-extrabold leading-tight">{w.monthLabel}</h1>
        </div>
        <Tag kind="engine" />
      </header>

      <div className="pop relative overflow-hidden rounded-[28px] bg-[#1c1f2b] p-6 text-white shadow-xl">
        <div className="absolute -right-16 -top-16 h-56 w-56 rounded-full bg-swiggy/70 blur-2xl" aria-hidden />
        <div className="absolute -bottom-20 -left-10 h-56 w-56 rounded-full bg-[#FC8019]/50 blur-2xl" aria-hidden />
        <div className="relative">
          <div className="text-[12px] font-extrabold uppercase tracking-[0.2em] text-orange-200">Swiggy Pocket · Wrapped</div>
          <div className="mt-6 text-[15px] font-semibold text-white/80">This month Pocket saved you</div>
          <div className="text-[56px] font-black leading-none tracking-tight">{inr(w.totalSaved)}</div>
          <div className="mt-1 text-[14px] text-white/80">{w.savedPercent}% off what you would have paid</div>

          <div className="mt-6 grid grid-cols-2 gap-3">
            <Stat big={`${w.currentStreak}`} label={w.currentStreak === 1 ? "day on-track streak" : "days on-track streak"} />
            <Stat big={`${w.onTrackDays}/${w.daysSoFar}`} label="days on budget" />
            <Stat big={`${w.ordersCount}`} label="orders tracked" />
            <Stat big={inr(Math.max(0, w.totalLimit - w.totalSpent))} label="still in your pots" />
          </div>

          {kinds.length > 0 && (
            <div className="mt-5 space-y-1.5">
              {kinds.map(([k, v]) => (
                <div key={k} className="flex justify-between text-[13.5px]">
                  <span className="text-white/80">
                    {KIND_LABEL[k] ?? k} · {w.movesCount[k as keyof typeof w.movesCount]}×
                  </span>
                  <span className="font-bold">{inr(v)}</span>
                </div>
              ))}
            </div>
          )}
          <div className="mt-6 text-[13px] font-semibold text-orange-200">flex more, spend less</div>
        </div>
      </div>

      {w.includesSampleHistory && (
        <div className="flex items-start gap-2 text-[12px] text-mute">
          <Tag kind="sample" />
          <span>Includes the seeded sample history; orders placed through Pocket ({w.liveOrdersCount} so far) are real.</span>
        </div>
      )}

      <Button className="w-full" busy={sharing} onClick={share}>
        Share my Wrapped
      </Button>
      {note && <div className="text-center text-[12px] text-mute">{note}</div>}
    </div>
  );
}

function Stat({ big, label }: { big: string; label: string }) {
  return (
    <div className="rounded-2xl bg-white/10 p-3 backdrop-blur">
      <div className="text-[24px] font-black leading-none">{big}</div>
      <div className="mt-1 text-[11.5px] text-white/75">{label}</div>
    </div>
  );
}
