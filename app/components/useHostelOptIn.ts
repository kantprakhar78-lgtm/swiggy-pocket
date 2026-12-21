"use client";

import { useCallback, useSyncExternalStore } from "react";

// "Show me hostel drops": opt-in, on by default for the demo. The choice lives in this
// browser only (localStorage); nothing about it is sent to the server.
const KEY = "hostelDrop:showDrops";
const EVENT = "hostelDrop:showDrops";

function subscribe(cb: () => void) {
  window.addEventListener(EVENT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(EVENT, cb);
    window.removeEventListener("storage", cb);
  };
}

function read(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

export function useHostelOptIn(): { on: boolean; decided: boolean; set: (on: boolean) => void } {
  const v = useSyncExternalStore(subscribe, read, () => null);
  const set = useCallback((on: boolean) => {
    try {
      localStorage.setItem(KEY, on ? "on" : "off");
    } catch {
      /* private mode: nothing to keep */
    }
    window.dispatchEvent(new Event(EVENT));
  }, []);
  return { on: v !== "off", decided: v !== null, set };
}
