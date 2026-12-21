"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { AppSnapshot } from "@/lib/drop/snapshot";
import type { ServerStatus } from "@/lib/swiggy/mcp";
import type { FoodCartView, PlacedOrder } from "@/lib/swiggy/food";
import type { Restaurant } from "@/lib/money/types";
import { api } from "./api";

export type Tab = "drops" | "food" | "gang" | "run";

interface AppCtx {
  snapshot: AppSnapshot | null;
  refreshSnapshot: () => Promise<void>;
  setSnapshot: (s: AppSnapshot) => void;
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
  /** Bumped after a cart or drop changes, so the Drops home re-reads the drops. */
  dropsVersion: number;
  bumpDrops: () => void;
}

const Ctx = createContext<AppCtx | null>(null);

export function useApp(): AppCtx {
  const c = useContext(Ctx);
  if (!c) throw new Error("useApp outside provider");
  return c;
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [snapshot, setSnapshot] = useState<AppSnapshot | null>(null);
  const [servers, setServers] = useState<ServerStatus[] | null>(null);
  const [tab, setTab] = useState<Tab>("drops");
  const [restaurant, setRestaurant] = useState<Restaurant | null>(null);
  const [cart, setCart] = useState<FoodCartView | null>(null);
  const [lastOrder, setLastOrder] = useState<PlacedOrder | null>(null);
  const [dropsVersion, setDropsVersion] = useState(0);

  const refreshSnapshot = useCallback(async () => {
    setSnapshot(await api<AppSnapshot>("/api/app"));
  }, []);
  const refreshServers = useCallback(async () => {
    const r = await api<{ servers: ServerStatus[] }>("/api/swiggy/status");
    setServers(r.servers);
  }, []);

  useEffect(() => {
    let live = true;
    // Sequential on purpose: status opens the Swiggy sessions one after the other.
    api<AppSnapshot>("/api/app")
      .then((s) => live && setSnapshot(s))
      .then(() => api<{ servers: ServerStatus[] }>("/api/swiggy/status"))
      .then((r) => live && setServers(r.servers))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);

  const value = useMemo<AppCtx>(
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
      dropsVersion,
      bumpDrops: () => setDropsVersion((v) => v + 1),
    }),
    [snapshot, refreshSnapshot, servers, refreshServers, tab, restaurant, cart, lastOrder, dropsVersion],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
