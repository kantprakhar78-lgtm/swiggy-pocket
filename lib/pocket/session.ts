import "server-only";
import type { CartCheckResult } from "@/lib/money/cartCheck";
import type { PotId, SavingKind } from "@/lib/money/types";
import type { AddressBook, FoodCartView, Menu } from "@/lib/swiggy/food";
import type { InstamartRef } from "@/lib/swiggy/instamart";
import type { SwiggyServer } from "@/lib/swiggy/config";
import { isDemo, visitor } from "@/lib/demo/visitor";

// The user's current journey (chosen address, the latest cart checks, savings
// from moves taken on this cart). Locally it lives in memory for the dev
// server's lifetime; in demo mode it lives in the visitor's cookie. Nothing
// here is written to disk. Address and menu caches are shared in memory.

export interface CheckRecord {
  id: string;
  createdAt: number;
  pot: PotId;
  cart: FoodCartView;
  result: CartCheckResult;
  /** Instamart products offered by this check, so taking the move needs no second search. */
  imRefs?: Record<string, InstamartRef>;
}

export interface Journey {
  selectedAddress: Partial<Record<SwiggyServer, string>>;
  /** Newest last; only the last few are kept. */
  checks: CheckRecord[];
  /** Savings from moves taken on the current cart, booked when the order is placed. */
  pendingSavings: Partial<Record<SavingKind, number>>;
  pendingRestaurantId?: string;
  /** Restaurant of the current food cart, in case Swiggy's cart payload omits it. */
  cartRestaurant?: { id: string; name?: string };
  /** SIMULATED: the Hostel Drop this cart joined (Swiggy MCP has no shared-delivery tool). */
  joinedDrop?: { id: string; time: string };
  seq: number;
}

export interface Caches {
  addresses: Partial<Record<SwiggyServer, { book: AddressBook; fetchedAt: number }>>;
  menus: Map<string, { menu: Menu; fetchedAt: number }>;
  /** Fees on the last real cart Swiggy priced: the One-Stop and group estimate. */
  lastCartFees?: { amount: number; deliveryFee?: number; at: number };
}

const g = globalThis as unknown as { __pocketJourney?: Journey; __pocketCaches?: Caches };

export function journey(): Journey {
  if (isDemo()) return visitor().journey;
  return (g.__pocketJourney ??= { selectedAddress: {}, checks: [], pendingSavings: {}, seq: 0 });
}

export function caches(): Caches {
  return (g.__pocketCaches ??= { addresses: {}, menus: new Map() });
}

export function resetJourney() {
  const j = journey();
  j.checks = [];
  j.pendingSavings = {};
  j.pendingRestaurantId = undefined;
  j.joinedDrop = undefined;
}

export function addPendingSaving(restaurantId: string | undefined, kind: SavingKind, amount: number) {
  const j = journey();
  if (j.pendingRestaurantId && restaurantId && j.pendingRestaurantId !== restaurantId) j.pendingSavings = {};
  j.pendingRestaurantId = restaurantId ?? j.pendingRestaurantId;
  if (amount > 0) j.pendingSavings[kind] = Math.round(((j.pendingSavings[kind] ?? 0) + amount) * 100) / 100;
}
