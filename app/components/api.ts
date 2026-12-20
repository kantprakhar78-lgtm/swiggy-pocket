"use client";

// Browser -> Pocket's own route handlers. The browser never talks to Swiggy:
// every MCP call happens server-side.

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly needsAuth = false,
    readonly swiggy?: { server: string; tool: string; reportId?: string },
  ) {
    super(message);
  }
}

export async function api<T>(path: string, init?: { method?: string; body?: unknown; signal?: AbortSignal }): Promise<T> {
  const res = await fetch(path, {
    method: init?.method ?? (init?.body !== undefined ? "POST" : "GET"),
    headers: init?.body !== undefined ? { "content-type": "application/json" } : undefined,
    body: init?.body !== undefined ? JSON.stringify(init.body) : undefined,
    signal: init?.signal,
    cache: "no-store",
  });
  announceCalls(res.headers.get("x-pocket-calls"));
  const data = (await res.json().catch(() => ({}))) as { error?: string; needsAuth?: boolean; swiggy?: ApiError["swiggy"] };
  if (!res.ok) throw new ApiError(data.error ?? `Request failed (${res.status})`, res.status, !!data.needsAuth, data.swiggy);
  return data as T;
}

/**
 * Hosted demo: each response carries its own tool calls (there is no shared
 * server log), as base64url JSON. Hand them to the calls panel.
 */
function announceCalls(header: string | null): void {
  if (!header) return;
  try {
    const b64 = header.replace(/-/g, "+").replace(/_/g, "/");
    const bin = atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4));
    const calls: unknown = JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0))));
    if (Array.isArray(calls)) window.dispatchEvent(new CustomEvent(CALLS_EVENT, { detail: calls }));
  } catch {
    /* a malformed header only costs the panel an entry */
  }
}

export const CALLS_EVENT = "pocket:calls";

export function inr(x: number | null | undefined): string {
  if (x === null || x === undefined || !Number.isFinite(x)) return "–";
  const neg = x < 0;
  const v = Math.abs(Math.round(x * 100) / 100);
  const whole = Number.isInteger(v);
  const s = v.toLocaleString("en-IN", { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: 2 });
  return `${neg ? "-" : ""}₹${s}`;
}

export function shortDay(day: string | null | undefined): string {
  if (!day) return "";
  const d = new Date(`${day}T00:00:00Z`);
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });
}

/** "1 day", "12 days". */
export function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** "today" or "25 Dec". */
export function runsOutDay(f: { runsOutOn: string | null; runsOutToday?: boolean }): string {
  return f.runsOutToday ? "today" : shortDay(f.runsOutOn);
}
