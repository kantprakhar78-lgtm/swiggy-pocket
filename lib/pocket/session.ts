import "server-only";
import type { CartCheckResult } from "@/lib/money/cartCheck";
import type { PotId, SavingKind } from "@/lib/money/types";
import type { CartCheckBrief } from "@/lib/copilot/brief";
import type { AddressBook, FoodCartView, Menu } from "@/lib/swiggy/food";
import type { SwiggyServer } from "@/lib/swiggy/config";

// In-memory state for the signed-in demo user's current journey. Lives for the
// dev server's lifetime; nothing here is written to disk.

export interface CheckRecord {
  id: string;
  createdAt: number;
  pot: PotId;
  cart: FoodCartView;
  result: CartCheckResult;
  brief: CartCheckBrief;
}

export interface PocketSession {
  addresses: Partial<Record<SwiggyServer, { book: AddressBook; fetchedAt: number }>>;
  selectedAddress: Partial<Record<SwiggyServer, string>>;
  menus: Map<string, { menu: Menu; fetchedAt: number }>;
  checks: Map<string, CheckRecord>;
  /** Savings from moves taken on the current cart, booked when the order is placed. */
  pendingSavings: Partial<Record<SavingKind, number>>;
  pendingRestaurantId?: string;
  lastTrackAt: Map<string, number>;
  seq: number;
}

const g = globalThis as unknown as { __pocketSession?: PocketSession };

export function session(): PocketSession {
  return (g.__pocketSession ??= {
    addresses: {},
    selectedAddress: {},
    menus: new Map(),
    checks: new Map(),
    pendingSavings: {},
    lastTrackAt: new Map(),
    seq: 0,
  });
}

export function resetJourney() {
  const s = session();
  s.checks.clear();
  s.pendingSavings = {};
  s.pendingRestaurantId = undefined;
}

export function addPendingSaving(restaurantId: string | undefined, kind: SavingKind, amount: number) {
  const s = session();
  if (s.pendingRestaurantId && restaurantId && s.pendingRestaurantId !== restaurantId) s.pendingSavings = {};
  s.pendingRestaurantId = restaurantId ?? s.pendingRestaurantId;
  if (amount > 0) s.pendingSavings[kind] = Math.round(((s.pendingSavings[kind] ?? 0) + amount) * 100) / 100;
}
