"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { PocketSnapshot } from "@/lib/pocket/snapshot";
import type { ServerStatus } from "@/lib/swiggy/mcp";
import type { FoodCartView, PlacedOrder } from "@/lib/swiggy/food";
import type { Restaurant } from "@/lib/money/types";
import { api } from "./api";

export type Tab = "home" | "food" | "hostel" | "wrapped";

interface PocketCtx {
  snapshot: PocketSnapshot | null;
  refreshSnapshot: () => Promise<void>;
  setSnapshot: (s: PocketSnapshot) => void;
  servers: ServerStatus[] | null;
  refreshServers: () => Promise<void>;
  connected: (server: "food" | "instamart") => boolean;
  tab: Tab;
  setTab: (t: Tab) => void;
  restaurant: Restaurant | null;
  setRestaurant: (r: Restaurant | null) => void;
  cart: FoodCartView | null;
  setCart: (c: FoodCartView | null) => void;
  lastOrder: PlacedOrder | null;
  setLastOrder: (o: PlacedOrder | null) => void;
  /** Bumped after anything that changes money, so the home nudge re-asks Claude. */
  moneyVersion: number;
  bumpMoney: () => void;
}

const Ctx = createContext<PocketCtx | null>(null);

export function usePocket(): PocketCtx {
  const c = useContext(Ctx);
  if (!c) throw new Error("usePocket outside provider");
  return c;
}

export function PocketProvider({ children }: { children: ReactNode }) {
  const [snapshot, setSnapshot] = useState<PocketSnapshot | null>(null);
  const [servers, setServers] = useState<ServerStatus[] | null>(null);
  const [tab, setTab] = useState<Tab>("home");
  const [restaurant, setRestaurant] = useState<Restaurant | null>(null);
  const [cart, setCart] = useState<FoodCartView | null>(null);
  const [lastOrder, setLastOrder] = useState<PlacedOrder | null>(null);
  const [moneyVersion, setMoneyVersion] = useState(0);

  const refreshSnapshot = useCallback(async () => {
    setSnapshot(await api<PocketSnapshot>("/api/pocket"));
  }, []);
  const refreshServers = useCallback(async () => {
    const r = await api<{ servers: ServerStatus[] }>("/api/swiggy/status");
    setServers(r.servers);
  }, []);

  useEffect(() => {
    let live = true;
    // Sequential on purpose: status opens the Swiggy sessions one after the other.
    api<PocketSnapshot>("/api/pocket")
      .then((s) => live && setSnapshot(s))
      .then(() => api<{ servers: ServerStatus[] }>("/api/swiggy/status"))
      .then((r) => live && setServers(r.servers))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);

  const value = useMemo<PocketCtx>(
    () => ({
      snapshot,
      refreshSnapshot,
      setSnapshot,
      servers,
      refreshServers,
      connected: (s) => !!servers?.find((x) => x.server === s)?.connected,
      tab,
      setTab,
      restaurant,
      setRestaurant,
      cart,
      setCart,
      lastOrder,
      setLastOrder,
      moneyVersion,
      bumpMoney: () => setMoneyVersion((v) => v + 1),
    }),
    [snapshot, refreshSnapshot, servers, refreshServers, tab, restaurant, cart, lastOrder, moneyVersion],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
