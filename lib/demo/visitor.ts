import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";
import { createHmac, timingSafeEqual } from "node:crypto";
import { deflateRawSync, inflateRawSync } from "node:zlib";
import { cookies } from "next/headers";
import type { PocketState } from "@/lib/pocket/state";
import type { Journey } from "@/lib/pocket/session";
import type { CallLogEntry } from "@/lib/swiggy/mcp";
import { freshFakeState, type FakeSwiggyState } from "./fake-swiggy.mjs";

// Demo mode (POCKET_DEMO=1) is the hosted, public version: Swiggy is replaced
// by the in-process test double, and everything one visitor does lives in a
// compressed cookie in their own browser. No server-side storage, so it works
// on serverless hosts, and no visitor can see or change another's data.

export function isDemo(): boolean {
  const v = process.env.POCKET_DEMO;
  return v === "1" || v === "true";
}

export interface VisitorState {
  v: 1;
  /** Budget pots, ledger, Hostel Run list. Undefined until first read: a fresh sample month. */
  pocket?: PocketState;
  journey: Journey;
  swiggy: FakeSwiggyState;
}

export function freshJourney(): Journey {
  return { selectedAddress: {}, checks: [], pendingSavings: {}, seq: 0 };
}

export function freshVisitor(): VisitorState {
  return { v: 1, journey: freshJourney(), swiggy: freshFakeState() };
}

interface Visit {
  state: VisitorState;
  calls: CallLogEntry[];
}

const als = new AsyncLocalStorage<Visit>();

/** This request's visitor state (demo mode only). */
export function visitor(): VisitorState {
  const visit = als.getStore();
  if (!visit) throw new Error("No visitor state outside a demo request");
  return visit.state;
}

export function resetVisitor(): void {
  const visit = als.getStore();
  if (visit) visit.state = freshVisitor();
}

/** Runs fn as one visitor's request (withVisitor uses it; tests call it directly). */
export function runAsVisitor<T>(state: VisitorState, fn: () => Promise<T>): Promise<{ result: T; state: VisitorState; calls: CallLogEntry[] }> {
  const visit: Visit = { state, calls: [] };
  return als.run(visit, async () => ({ result: await fn(), state: visit.state, calls: visit.calls }));
}

/** Tool calls made during this request; returned to the browser for the call log panel. */
export function recordVisitCall(entry: Omit<CallLogEntry, "id">): void {
  const visit = als.getStore();
  if (!visit) return;
  // Ids only need to be unique within one browser tab's panel.
  visit.calls.push({ ...entry, id: Date.now() * 1000 + visit.calls.length });
}

// ---------------------------------------------------------------------------
// Cookie codec: JSON -> deflate -> base64url, signed when POCKET_SECRET is set,
// split over a few cookies (each cookie is capped at ~4 KB by browsers).
// ---------------------------------------------------------------------------

const COOKIE = "pocket_demo";
const CHUNK = 3800;
const MAX_CHUNKS = 3;

function sign(payload: string): string {
  const secret = process.env.POCKET_SECRET;
  if (!secret) return "";
  return createHmac("sha256", secret).update(payload).digest("base64url").slice(0, 22);
}

export function encodeVisitor(state: VisitorState): string {
  const payload = deflateRawSync(Buffer.from(JSON.stringify(state)), { level: 9 }).toString("base64url");
  return `${sign(payload)}.${payload}`;
}

export function decodeVisitor(raw: string | undefined): VisitorState {
  if (!raw) return freshVisitor();
  try {
    const dot = raw.indexOf(".");
    const sig = raw.slice(0, dot);
    const payload = raw.slice(dot + 1);
    const want = sign(payload);
    if (want && (sig.length !== want.length || !timingSafeEqual(Buffer.from(sig), Buffer.from(want)))) return freshVisitor();
    const s = JSON.parse(inflateRawSync(Buffer.from(payload, "base64url")).toString()) as VisitorState;
    if (s?.v !== 1 || !s.journey || !s.swiggy?.foodCart || !Array.isArray(s.swiggy.imCart) || !Array.isArray(s.journey.checks)) {
      return freshVisitor();
    }
    return s;
  } catch {
    return freshVisitor();
  }
}

/** Keeps the cookie small: drop old checks and orders first. */
export function encodeWithinLimit(state: VisitorState): string {
  let encoded = encodeVisitor(state);
  if (encoded.length <= CHUNK * MAX_CHUNKS) return encoded;
  state.journey.checks = state.journey.checks.slice(-1);
  state.swiggy.orders = state.swiggy.orders.slice(-2);
  encoded = encodeVisitor(state);
  if (encoded.length <= CHUNK * MAX_CHUNKS) return encoded;
  state.journey.checks = [];
  if (state.pocket) state.pocket.ledger = state.pocket.ledger.slice(-40);
  return encodeVisitor(state);
}

async function readCookie(): Promise<string | undefined> {
  const jar = await cookies();
  const parts: string[] = [];
  for (let i = 0; i < MAX_CHUNKS; i++) {
    const c = jar.get(`${COOKIE}_${i}`);
    if (!c) break;
    parts.push(c.value);
  }
  return parts.length ? parts.join("") : undefined;
}

async function writeCookie(encoded: string): Promise<void> {
  const jar = await cookies();
  const chunks = encoded.match(new RegExp(`.{1,${CHUNK}}`, "g")) ?? [];
  const opts = {
    path: "/",
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.VERCEL === "1",
    maxAge: 60 * 60 * 24 * 30,
  };
  chunks.forEach((value, i) => jar.set(`${COOKIE}_${i}`, value, opts));
  for (let i = chunks.length; i < MAX_CHUNKS; i++) if (jar.has(`${COOKIE}_${i}`)) jar.delete(`${COOKIE}_${i}`);
}

/**
 * Runs a route handler with this visitor's state. Writes the cookie back only
 * if the state changed (so parallel read-only requests can't undo a change),
 * and returns the request's tool calls in the `x-pocket-calls` header.
 * Outside demo mode it just runs the handler.
 */
export async function withVisitor(handler: () => Promise<Response>): Promise<Response> {
  if (!isDemo()) return handler();
  const raw = await readCookie();
  const state = decodeVisitor(raw);
  const before = JSON.stringify(state);
  const visit = await runAsVisitor(state, handler);
  const res = visit.result;
  if (JSON.stringify(visit.state) !== before || !raw) await writeCookie(encodeWithinLimit(visit.state));
  if (visit.calls.length) {
    res.headers.set("x-pocket-calls", Buffer.from(JSON.stringify(visit.calls)).toString("base64url"));
  }
  return res;
}
