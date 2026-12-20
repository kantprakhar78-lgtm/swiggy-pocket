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
  version: 1;
  month: string; // YYYY-MM the sample history was generated for
  pots: Pot[];
  ledger: LedgerEntry[];
  hostelRun: { items: HostelRunItem[] };
}

const FILE = "pocket.json";

/** "Today" in IST. POCKET_TODAY=YYYY-MM-DD pins it, e.g. for a re-recordable demo. */
export function today(): string {
  return process.env.POCKET_TODAY || todayIST();
}

export function freshState(day = today()): PocketState {
  return {
    version: 1,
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
  if (!s || s.version !== 1) return saveState(freshState());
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
