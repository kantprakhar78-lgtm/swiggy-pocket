import "server-only";
import { todayIST } from "@/lib/money/dates";
import { setting } from "@/lib/env";
import { isDemo, visitor } from "@/lib/demo/visitor";
import { readJson, writeJson } from "@/lib/swiggy/store";
import type { Gang } from "./gang";

export interface HostelRunItem {
  productId: string;
  name: string;
  price: number;
  quantity: number;
  quantityLabel?: string;
  addRef?: unknown;
}

/** What Hostel Drop keeps between visits: the Hostel Run list and your gang. No money history. */
export interface DropState {
  version: 1;
  hostelRun: { items: HostelRunItem[] };
  /** Gang Pass. Null until you register one. */
  gang: Gang | null;
}

const FILE = "hostel-drop.json";

/**
 * The demo day and time. Hostel Drop never reads the real clock unless asked
 * to, so every drop count and fee is the same in every take of the video:
 * Saturday 19 December 2026, 7:45 pm IST (the 8:30 pm dinner drop is open).
 */
export const DEMO_DAY = "2026-12-19";
export const DEMO_TIME = "19:45";

const realClock = () => setting("CLOCK") === "real";

/** "Today" in IST. Fixed to DEMO_DAY; DROP_TODAY=YYYY-MM-DD overrides it, DROP_CLOCK=real uses the real date. */
export function today(): string {
  const pinned = setting("TODAY");
  if (pinned && /^\d{4}-\d{2}-\d{2}$/.test(pinned)) return pinned;
  return realClock() ? todayIST() : DEMO_DAY;
}

/** "Now" in ms. Fixed to today() at DEMO_TIME IST; DROP_TIME=HH:MM overrides the time. */
export function nowMs(): number {
  const time = setting("TIME");
  if (realClock() && !setting("TODAY") && !time) return Date.now();
  return Date.parse(`${today()}T${time && /^\d{2}:\d{2}$/.test(time) ? time : DEMO_TIME}:00+05:30`);
}

/** Hour of the day in IST (0-23) for the current clock. */
export function hourIST(ms = nowMs()): number {
  return new Date(ms + 330 * 60_000).getUTCHours();
}

export function freshState(): DropState {
  return { version: 1, hostelRun: { items: [] }, gang: null };
}

async function readState(): Promise<DropState | undefined> {
  if (isDemo()) return visitor().app;
  return readJson<DropState>(FILE);
}

export async function loadState(): Promise<DropState> {
  const s = await readState();
  if (!s || s.version !== 1) return saveState(freshState());
  return s;
}

export async function saveState(s: DropState): Promise<DropState> {
  // Demo mode: the visitor's cookie. Locally: .swiggy/hostel-drop.json (gitignored).
  if (isDemo()) visitor().app = s;
  else await writeJson(FILE, s);
  return s;
}

export async function updateState(fn: (s: DropState) => DropState | void): Promise<DropState> {
  const s = await loadState();
  const next = fn(s) ?? s;
  return saveState(next);
}
