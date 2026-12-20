import "server-only";
import { todayIST, monthKey } from "@/lib/money/dates";
import type { LedgerEntry, Pot, PotId } from "@/lib/money/types";
import { isDemo, visitor } from "@/lib/demo/visitor";
import { readJson, writeJson } from "@/lib/swiggy/store";
import { DEFAULT_POTS, sampleLedger } from "./seed";

export interface HostelRunItem {
  productId: string;
  name: string;
  price: number;
  quantity: number;
  quantityLabel?: string;
  addRef?: unknown;
}

export interface PocketState {
  version: 2;
  month: string; // YYYY-MM the sample history was generated for
  pots: Pot[];
  ledger: LedgerEntry[];
  hostelRun: { items: HostelRunItem[] };
}

const FILE = "pocket.json";

/**
 * The demo day. Pocket runs on a fixed date so every forecast, streak and
 * Wrapped figure is the same in every take of the video: 22 December 2026.
 */
export const DEMO_DAY = "2026-12-22";
/** The demo time of day (IST): before the 10 pm late-night rule kicks in. */
export const DEMO_TIME = "21:12";

const realClock = () => process.env.POCKET_CLOCK === "real";

/** "Today" in IST. Fixed to DEMO_DAY; POCKET_TODAY=YYYY-MM-DD overrides it, POCKET_CLOCK=real uses the real date. */
export function today(): string {
  if (process.env.POCKET_TODAY) return process.env.POCKET_TODAY;
  return realClock() ? todayIST() : DEMO_DAY;
}

/** "Now" in ms. Fixed to today() at DEMO_TIME IST; POCKET_TIME=HH:MM overrides the time. */
export function nowMs(): number {
  if (realClock() && !process.env.POCKET_TODAY && !process.env.POCKET_TIME) return Date.now();
  const time = /^\d{2}:\d{2}$/.test(process.env.POCKET_TIME ?? "") ? process.env.POCKET_TIME : DEMO_TIME;
  return Date.parse(`${today()}T${time}:00+05:30`);
}

/** Hour of the day in IST (0-23) for the current clock. */
export function hourIST(ms = nowMs()): number {
  return new Date(ms + 330 * 60_000).getUTCHours();
}

export function freshState(day = today()): PocketState {
  return {
    version: 2,
    month: monthKey(day),
    pots: DEFAULT_POTS.map((p) => ({ ...p })),
    ledger: sampleLedger(day),
    hostelRun: { items: [] },
  };
}

async function readState(): Promise<PocketState | undefined> {
  if (isDemo()) return visitor().pocket;
  return readJson<PocketState>(FILE);
}

export async function loadState(): Promise<PocketState> {
  const s = await readState();
  // New month: start over with fresh sample history but keep the user's limits.
  if (!s || s.version !== 2) return saveState(freshState());
  if (s.month !== monthKey(today())) return saveState({ ...freshState(), pots: s.pots });
  return s;
}

export async function saveState(s: PocketState): Promise<PocketState> {
  // Demo mode: the visitor's cookie. Locally: .swiggy/pocket.json (gitignored).
  if (isDemo()) visitor().pocket = s;
  else await writeJson(FILE, s);
  return s;
}

export async function updateState(fn: (s: PocketState) => PocketState | void): Promise<PocketState> {
  const s = await loadState();
  const next = fn(s) ?? s;
  return saveState(next);
}

export function potById(s: PocketState, id: PotId): Pot {
  const p = s.pots.find((x) => x.id === id);
  if (!p) throw new Error(`unknown pot ${id}`);
  return p;
}
