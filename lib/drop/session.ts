import "server-only";
import type { CartCheckResult } from "@/lib/money/cartCheck";
import type { AddressBook, FoodCartView, Menu } from "@/lib/swiggy/food";
import type { InstamartRef } from "@/lib/swiggy/instamart";
import type { SwiggyServer } from "@/lib/swiggy/config";
import { freshJourney, isDemo, visitor } from "@/lib/demo/visitor";

// The user's current journey (chosen address, the latest cart checks, the
// drop they joined). Locally it lives in memory for the dev server's
// lifetime; in demo mode it lives in the visitor's cookie. Nothing here is
// written to disk. Address and menu caches are shared in memory.

export interface CheckRecord {
  id: string;
  createdAt: number;
  cart: FoodCartView;
  result: CartCheckResult;
  /** Instamart products offered by this check, so taking the move needs no second search. */
  imRefs?: Record<string, InstamartRef>;
}

/** The real Swiggy cart attached to a drop when you joined (your order is still placed on your own cart). */
export interface AttachedCart {
  restaurant: string;
  items: Array<{ name: string; quantity: number }>;
  allIn: number;
  itemTotal: number;
  discount: number;
  deliveryFee: number;
  coupon?: string;
}

export interface JoinedDrop {
  id: string;
  time: string;
  /** Your place in the drop when you joined (which rider bundle carries you). */
  position: number;
  cart: AttachedCart | null;
}

export interface Journey {
  selectedAddress: Partial<Record<SwiggyServer, string>>;
  /** Newest last; only the last few are kept. */
  checks: CheckRecord[];
  /** Restaurant of the current food cart, in case Swiggy's cart payload omits it. */
  cartRestaurant?: { id: string; name?: string };
  /** SIMULATED: the gate drop you joined (Swiggy MCP has no shared-delivery tool). */
  joinedDrop?: JoinedDrop;
  /** Real time this visitor first saw today's drops: the on-screen joins count from here. */
  dropsSeenAt?: number;
  /** SIMULATED: the demo skipped ahead to the drop leaving. */
  dropLeft?: boolean;
  /** The last real order placed through place_food_order: LIVE tracking uses it. */
  lastOrder?: { orderId: string; restaurant?: string };
  seq: number;
}

export interface Caches {
  addresses: Partial<Record<SwiggyServer, { book: AddressBook; fetchedAt: number }>>;
  menus: Map<string, { menu: Menu; fetchedAt: number }>;
  /** Fees on the last real cart Swiggy priced: the One-Stop and group estimate. */
  lastCartFees?: { amount: number; deliveryFee?: number; at: number };
}

const g = globalThis as unknown as { __dropJourney?: Journey; __dropCaches?: Caches };

export function journey(): Journey {
  if (isDemo()) return visitor().journey;
  return (g.__dropJourney ??= freshJourney());
}

export function caches(): Caches {
  return (g.__dropCaches ??= { addresses: {}, menus: new Map() });
}

/** A new cart: forget the checks made on the old one. The drop you joined stays. */
export function resetChecks() {
  journey().checks = [];
}

/** Ms since this visitor first saw today's drops (starts the clock on first call). */
export function dropsElapsedMs(): number {
  const j = journey();
  j.dropsSeenAt ??= Date.now();
  return Date.now() - j.dropsSeenAt;
}

/** Back to a fresh journey (local run; in demo mode the visitor's cookie is reset instead). */
export function resetSession() {
  if (isDemo()) visitor().journey = freshJourney();
  else g.__dropJourney = freshJourney();
}
