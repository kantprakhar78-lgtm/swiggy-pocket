"use client";

import { createContext, useContext, useEffect, type ReactNode } from "react";
import { createPortal } from "react-dom";

export type SwiggyEnv = "production" | "staging" | "other" | "demo";
export const EnvContext = createContext<{ food: SwiggyEnv; instamart: SwiggyEnv }>({ food: "production", instamart: "production" });

/** Hosted demo: Swiggy is the built-in test double and nothing reaches Swiggy. */
export function useDemo(): boolean {
  return useContext(EnvContext).food === "demo";
}

/**
 * Provenance labels. Every number or item on screen carries one:
 * LIVE (a real Swiggy MCP tool call), POCKET ENGINE (deterministic maths),
 * SIMULATED (prototype-only), SAMPLE (seeded history), CLAUDE (words only).
 */
export function Tag({
  kind,
  tool,
  server = "food",
  children,
}: {
  kind: "live" | "sim" | "sample" | "engine" | "claude" | "template";
  tool?: string;
  server?: "food" | "instamart";
  children?: ReactNode;
}) {
  const env = useContext(EnvContext)[server];
  const base = "inline-flex items-center gap-1 rounded-full px-2 py-[3px] text-[10px] font-bold uppercase tracking-wide leading-none whitespace-nowrap";
  if (kind === "live") {
    const label = env === "production" ? "Live" : env === "staging" ? "Staging" : env === "demo" ? "Demo" : "Mock";
    const tone = env === "production" ? "bg-emerald-50 text-emerald-700 ring-emerald-600/20" : "bg-zinc-100 text-zinc-600 ring-zinc-400/30";
    return (
      <span
        className={`${base} ring-1 ${tone}`}
        title={
          env === "demo"
            ? `Demo: ${server}.${tool ?? "tool"} on the built-in test double (a real Swiggy MCP call when run locally)`
            : tool
              ? `Real Swiggy MCP call: ${server}.${tool}`
              : "Real Swiggy MCP data"
        }
      >
        <span className={`h-1.5 w-1.5 rounded-full ${env === "production" ? "bg-emerald-500" : "bg-zinc-400"}`} />
        {label}
        {tool && <span className="font-mono normal-case tracking-normal font-medium">· {tool}</span>}
      </span>
    );
  }
  if (kind === "sim")
    return (
      <span className={`${base} bg-violet-50 text-violet-700 ring-1 ring-dashed ring-violet-400/50 border border-dashed border-violet-300`} title="Simulated for the prototype: no Swiggy API for this yet">
        Simulated{children ? <span className="normal-case tracking-normal font-medium">· {children}</span> : null}
      </span>
    );
  if (kind === "sample")
    return (
      <span className={`${base} bg-amber-50 text-amber-700 ring-1 ring-amber-500/30`} title="Seeded sample history so the month has something to show">
        Sample data
      </span>
    );
  if (kind === "engine")
    return (
      <span className={`${base} bg-sky-50 text-sky-700 ring-1 ring-sky-500/25`} title="Computed by Pocket's deterministic TypeScript engine, not by the LLM">
        Pocket engine
      </span>
    );
  if (kind === "claude")
    return (
      <span className={`${base} bg-orange-50 text-orange-700 ring-1 ring-orange-500/25`} title="Text written by Claude from the engine's numbers, then checked: every ₹ must come from the input">
        ✦ Claude · words only
      </span>
    );
  return (
    <span className={`${base} bg-zinc-100 text-zinc-600 ring-1 ring-zinc-400/30`} title="Template text (Claude unavailable or its text failed the ₹ check)">
      Template
    </span>
  );
}

/** Swiggy brand rule: square logo + exactly "Powered by Swiggy" / "Powered by Instamart". */
export function PoweredBy({ brand, compact = false }: { brand: "swiggy" | "instamart"; compact?: boolean }) {
  const text = brand === "swiggy" ? "Powered by Swiggy" : "Powered by Instamart";
  const size = compact ? 24 : 32;
  return (
    <div className="inline-flex items-center gap-2 p-1" aria-label={text} role="img">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={brand === "swiggy" ? "/brand/swiggy-square.jpg" : "/brand/instamart-square.jpg"}
        alt=""
        width={size}
        height={size}
        style={{ width: size, height: size, borderRadius: size * 0.2 }}
      />
      <span className={`${compact ? "text-[14px]" : "text-[16px]"} font-semibold text-ink`}>{text}</span>
    </div>
  );
}

export function Bar({ value, color, marker }: { value: number; color: string; marker?: number }) {
  const pct = Math.max(0, Math.min(100, value * 100));
  return (
    <div className="relative h-2 w-full rounded-full bg-zinc-200/80">
      <div className="h-2 rounded-full transition-all duration-500" style={{ width: `${pct}%`, background: color }} />
      {marker !== undefined && (
        <div className="absolute -top-1 h-4 w-[2px] rounded bg-ink/60" style={{ left: `${Math.max(0, Math.min(100, marker * 100))}%` }} title="Where you should be today" />
      )}
    </div>
  );
}

export function Spinner({ className = "" }: { className?: string }) {
  return <span className={`inline-block h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent ${className}`} aria-hidden />;
}

export function Button({
  children,
  onClick,
  disabled,
  busy,
  tone = "primary",
  className = "",
  type = "button",
}: {
  children: ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  busy?: boolean;
  tone?: "primary" | "ghost" | "dark" | "soft";
  className?: string;
  type?: "button" | "submit";
}) {
  const tones = {
    primary: "bg-swiggy text-white hover:bg-swiggy-dark disabled:bg-orange-300",
    dark: "bg-ink text-white hover:bg-black disabled:bg-zinc-400",
    ghost: "bg-transparent text-swiggy hover:bg-orange-50 disabled:text-zinc-400",
    soft: "bg-orange-50 text-swiggy-dark hover:bg-orange-100 disabled:text-zinc-400",
  } as const;
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled || busy}
      className={`inline-flex items-center justify-center gap-2 rounded-xl px-4 py-3 text-[14px] font-bold transition active:scale-[0.98] disabled:cursor-not-allowed ${tones[tone]} ${className}`}
    >
      {busy && <Spinner />}
      {children}
    </button>
  );
}

export function ErrorNote({ error, onRetry }: { error: { message: string; needsAuth?: boolean; swiggy?: { tool: string; reportId?: string } } | null; onRetry?: () => void }) {
  if (!error) return null;
  return (
    <div className="rounded-xl bg-red-50 px-3 py-2.5 text-[13px] text-red-800 ring-1 ring-red-200 pop" role="alert">
      <div className="font-semibold">{error.needsAuth ? "Connect Swiggy to continue" : "Swiggy said no"}</div>
      <div className="mt-0.5">{error.message}</div>
      {error.swiggy?.tool && (
        <div className="mt-1 font-mono text-[11px] text-red-700/80">
          {error.swiggy.tool}
          {error.swiggy.reportId ? ` · report ${error.swiggy.reportId}` : ""}
        </div>
      )}
      {onRetry && (
        <button className="mt-1.5 text-[12px] font-bold underline" onClick={onRetry}>
          Try again
        </button>
      )}
    </div>
  );
}

export function Sheet({ open, onClose, children, title }: { open: boolean; onClose: () => void; children: ReactNode; title: string }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  const host = typeof document !== "undefined" ? document.getElementById("phone-overlay") : null;
  if (!open || !host) return null;
  return createPortal(
    <div className="absolute inset-0 z-40 flex flex-col justify-end bg-black/40" onClick={onClose}>
      <div
        role="dialog"
        aria-label={title}
        className="slideup max-h-[88%] overflow-y-auto phone-scroll rounded-t-3xl bg-white px-5 pb-6 pt-3"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-zinc-300" />
        <div className="mb-3 text-[18px] font-extrabold">{title}</div>
        {children}
      </div>
    </div>,
    host,
  );
}

export function VegMark({ veg }: { veg?: boolean }) {
  if (veg === undefined) return null;
  return (
    <span
      className={`inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-[3px] border ${veg ? "border-emerald-600" : "border-red-600"}`}
      title={veg ? "Veg" : "Non-veg"}
      aria-label={veg ? "Veg" : "Non-veg"}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${veg ? "bg-emerald-600" : "bg-red-600"}`} />
    </span>
  );
}

export const POT_COLOR: Record<string, string> = {
  meals: "var(--color-meals)",
  treat: "var(--color-treat)",
  instamart: "var(--color-instamart)",
  all: "var(--color-ink)",
};
