"use client";

import { useEffect, useRef, useState } from "react";
import type { CallLogEntry } from "@/lib/swiggy/mcp";
import { api, CALLS_EVENT } from "./api";

/**
 * Right-hand panel: every MCP call the server makes, as it happens.
 * Live: polls the server's log. Hosted demo: each visitor's calls come back
 * with their own responses (see api.ts), so it listens for those instead.
 */
export function CallLog({ demo, onClose }: { demo: boolean; onClose?: () => void }) {
  const [entries, setEntries] = useState<CallLogEntry[]>([]);
  const since = useRef(0);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!demo) return;
    const onCalls = (e: Event) => {
      const calls = (e as CustomEvent<CallLogEntry[]>).detail;
      setEntries((prev) => {
        const seen = new Set(prev.map((x) => x.id));
        return [...prev, ...calls.filter((x) => !seen.has(x.id))].slice(-60);
      });
    };
    window.addEventListener(CALLS_EVENT, onCalls);
    return () => window.removeEventListener(CALLS_EVENT, onCalls);
  }, [demo]);

  useEffect(() => {
    if (demo) return;
    let stop = false;
    const tick = async () => {
      try {
        const r = await api<{ entries: CallLogEntry[]; last: number }>(`/api/swiggy/log?since=${since.current}`);
        if (stop) return;
        if (r.last < since.current) {
          // The server restarted and its ids began again: start the panel over.
          since.current = 0;
          setEntries([]);
        } else if (r.entries.length) {
          since.current = r.entries[r.entries.length - 1].id;
          setEntries((e) => {
            const seen = new Set(e.map((x) => x.id));
            return [...e, ...r.entries.filter((x) => !seen.has(x.id))].slice(-60);
          });
        }
      } catch {
        /* dev server restarting */
      }
      if (!stop) setTimeout(tick, 1200);
    };
    void tick();
    return () => {
      stop = true;
    };
  }, [demo]);

  useEffect(() => {
    box.current?.scrollTo({ top: box.current.scrollHeight, behavior: "smooth" });
  }, [entries.length]);

  return (
    <div className="flex h-full flex-col rounded-2xl bg-[#14161f] text-zinc-200 shadow-xl ring-1 ring-black/40">
      <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
        <div>
          <div className="text-[13px] font-bold text-white">{demo ? "Swiggy MCP calls · demo" : "Live Swiggy MCP calls"}</div>
          <div className="text-[11px] text-zinc-400">
            {demo ? "Server-side · Swiggy's tool names, answered by a test double" : "Server-side · mcp.swiggy.com/food and /im"}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-3">
          <span className={`flex items-center gap-1.5 text-[11px] ${demo ? "text-zinc-400" : "text-[#9ad77f]"}`}>
            <span className={`h-2 w-2 animate-pulse rounded-full ${demo ? "bg-zinc-400" : "bg-[#60B246]"}`} /> listening
          </span>
          {onClose && (
            <button
              onClick={onClose}
              className="rounded-full px-2 py-1 text-[11px] font-semibold text-zinc-300 ring-1 ring-white/15 hover:bg-white/10"
              title="Hide the side panels"
            >
              Hide ✕
            </button>
          )}
        </div>
      </div>
      <div ref={box} className="flex-1 space-y-2 overflow-y-auto px-3 py-3 font-mono text-[11.5px] leading-snug">
        {entries.length === 0 && (
          <div className="px-1 py-6 text-center text-zinc-500">
            {demo ? "No calls yet. Open Food and search: each tool call shows up here." : "No calls yet. Connect Swiggy and search for food: each tool call shows up here."}
          </div>
        )}
        {entries.map((e) => (
          <div key={e.id} className="pop rounded-lg bg-white/[0.04] px-2.5 py-2 ring-1 ring-white/5">
            <div className="flex items-center gap-2">
              <span
                className={`rounded px-1.5 py-[1px] text-[10px] font-bold uppercase ${
                  e.server === "food" ? "bg-orange-500/20 text-orange-300" : e.server === "copilot" ? "bg-amber-200/20 text-amber-200" : "bg-[#FFE7D6]/20 text-[#FFE7D6]"
                }`}
              >
                {e.server === "food" ? "food" : e.server === "copilot" ? "copilot" : "im"}
              </span>
              <span className="font-semibold text-white">{e.tool}</span>
              <span className={`rounded px-1 text-[10px] font-bold ${e.ok ? "bg-[#60B246]/20 text-[#9ad77f]" : "bg-red-500/20 text-red-300"}`}>{e.ok ? "OK" : "ERROR"}</span>
              <span className="ml-auto text-zinc-500" title={e.at}>
                {callTime(e.at)} · {e.ms} ms
              </span>
            </div>
            {Object.keys(e.args).length > 0 && <div className="mt-1 break-all text-zinc-400">{compactArgs(e.args)}</div>}
            <div className={`mt-1 ${e.ok ? "text-[#9ad77f]" : "text-red-300"}`}>
              {e.ok ? `→ ${e.summary ?? "ok"}` : `✕ ${e.error}`}
              {e.attempts > 1 && <span className="text-zinc-500"> · {e.attempts} attempts</span>}
            </div>
          </div>
        ))}
      </div>
      <div className="border-t border-white/10 px-4 py-2 text-[10.5px] text-zinc-500">
        {demo
          ? "Invented restaurants, prices and coupons. Nothing here reaches Swiggy."
          : "Addresses, phone numbers and coordinates are masked. Responses are not logged."}
      </div>
    </div>
  );
}

/** "20:01:07" in IST. */
function callTime(at: string): string {
  const d = new Date(at);
  return Number.isNaN(d.getTime()) ? "" : new Date(d.getTime() + 330 * 60_000).toISOString().slice(11, 19);
}

function compactArgs(args: Record<string, unknown>): string {
  const s = Object.entries(args)
    .map(([k, v]) => `${k}=${typeof v === "string" ? v : JSON.stringify(v)}`)
    .join(" ");
  return s.length > 180 ? `${s.slice(0, 177)}…` : s;
}
