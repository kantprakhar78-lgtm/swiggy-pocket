"use client";

import { Walkthrough } from "./Walkthrough";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { api } from "./api";
import { CallLog } from "./CallLog";
import { AppProvider, useApp, type Tab } from "./AppContext";
import { DropsScreen } from "./DropsScreen";
import { FoodScreen } from "./FoodScreen";
import { GangScreen } from "./GangScreen";
import { RunScreen } from "./RunScreen";
import { Button, EnvContext, Tag, type SwiggyEnv } from "./ui";

const PHONE_W = 410;
const PHONE_H = 864;
const CODE_URL = "https://github.com/kantprakhar78-lgtm/swiggy-pocket";

export function Stage({ demo = false }: { demo?: boolean }) {
  return (
    <AppProvider>
      <StageInner demo={demo} />
    </AppProvider>
  );
}

const PANELS_KEY = "hostelDrop:panels";

function StageInner({ demo }: { demo: boolean }) {
  const { servers } = useApp();
  const [blur, setBlur] = useState(false);
  const banner = useRef<HTMLDivElement>(null);
  const [bannerH, setBannerH] = useState(0);
  useLayoutEffect(() => {
    const el = banner.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setBannerH(el.offsetHeight));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  // Side panels (pitch, sign-in, live MCP calls) are off by default so the
  // app itself fills the screen; the choice is remembered in this browser.
  const [panels, setPanels] = useState(false);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-off read of a saved preference
    setPanels(localStorage.getItem(PANELS_KEY) === "1");
  }, []);
  const togglePanels = () =>
    setPanels((p) => {
      localStorage.setItem(PANELS_KEY, p ? "0" : "1");
      return !p;
    });
  const fit = useFit(bannerH, panels);
  const envOf = (server: "food" | "instamart"): SwiggyEnv =>
    demo ? "demo" : (servers?.find((s) => s.server === server)?.env ?? "production");
  const env = { food: envOf("food"), instamart: envOf("instamart") };
  return (
    <EnvContext.Provider value={env}>
      <main className={`min-h-screen w-full ${blur ? "privacy-blur" : ""}`}>
        {demo && <DemoBanner ref={banner} />}
        <div
          className={`mx-auto flex max-w-[1500px] items-start justify-center ${fit?.bare ? "" : "gap-10 px-4 py-3"} ${fit ? "" : "invisible"}`}
        >
          {/* Panels stay mounted when hidden, so the call log keeps every call. */}
          <aside className={`sticky top-4 w-[310px] shrink-0 ${panels ? "hidden xl:block" : "hidden"}`}>
            <LeftPanel demo={demo} blur={blur} setBlur={setBlur} />
          </aside>
          <Phone fit={fit ?? { bare: false, scale: 1, height: PHONE_H }} reserved={bannerH} />
          <aside
            className={`sticky top-4 h-[calc(100vh-32px)] max-h-[864px] w-[360px] shrink-0 ${panels ? "hidden lg:block" : "hidden"}`}
          >
            <CallLog demo={demo} onClose={togglePanels} />
          </aside>
        </div>
        {!fit?.bare && !panels && <PanelsToggle onOpen={togglePanels} top={bannerH + 14} />}
        {!demo && !panels && !fit?.bare && (
          <p className="fixed bottom-3 left-4 hidden text-[11px] text-mute lg:block">
            Swiggy Hostel Drop · student prototype for Food for Thought 2.0, not an official Swiggy app
          </p>
        )}
        <UrlNotice />
        <Walkthrough />
      </main>
    </EnvContext.Provider>
  );
}

/**
 * Top-right button that opens the side panels (wide screens only: they don't
 * fit beside the phone otherwise). The calls panel has its own Hide button.
 */
function PanelsToggle({ onOpen, top }: { onOpen: () => void; top: number }) {
  return (
    <button
      onClick={onOpen}
      style={{ top }}
      className="fixed right-4 z-30 hidden items-center gap-2 rounded-full bg-white px-3.5 py-2 text-[12.5px] font-bold text-ink shadow-md ring-1 ring-line hover:bg-[#fff6ef] lg:flex"
    >
      <span className="h-2 w-2 rounded-full bg-swiggy" />
      How it works · Swiggy MCP calls
    </button>
  );
}

/** Shown on every screen size: the side panels are hidden on small screens. */
function DemoBanner({ ref }: { ref: React.Ref<HTMLDivElement> }) {
  return (
    <div ref={ref} className="border-b border-amber-200 bg-amber-50 px-3 py-1.5 text-center text-[12px] leading-snug text-amber-900 sm:py-2 sm:text-[12.5px]">
      <span className="mr-1.5 rounded-full bg-amber-200/70 px-2 py-[2px] text-[10.5px] font-bold uppercase tracking-wide">Demo</span>
      <span className="sm:hidden">Test data, nothing is sent to Swiggy. Student prototype, not an official Swiggy app. </span>
      <span className="hidden sm:inline">
        Test data shaped like Swiggy&apos;s MCP tools: invented restaurants, prices and coupons, and nothing is sent to Swiggy. Student
        prototype, not an official Swiggy app.{" "}
      </span>
      <a href={CODE_URL} target="_blank" rel="noreferrer" className="whitespace-nowrap font-bold underline underline-offset-2">
        Code ↗
      </a>
    </div>
  );
}

interface Fit {
  /** Phone-sized screen: show the app edge to edge, without the drawn phone. */
  bare: boolean;
  scale: number;
  /** Drawn phone's height before scaling: 864 (19.5:9) down to 700 (about 16:9). */
  height: number;
}

const MAX_SCALE = 1.6;
/** Size the app should reach where it can: 1.2x reads well in a screen recording. */
const TARGET_SCALE = 1.2;
const MIN_PHONE_H = 700;
const BARE_BELOW = 520;

/**
 * Size the phone to the window. Readable text comes first: on short screens
 * (laptops) the drawn phone gets shorter, down to about 16:9, rather than the
 * whole app shrinking. Tall screens get the full-height phone, up to 1.6x.
 * Leaves room for the side panels when they are open. Null until measured,
 * so the first paint doesn't jump.
 */
function useFit(reserved: number, panels: boolean): Fit | null {
  const [fit, setFit] = useState<Fit | null>(null);
  useLayoutEffect(() => {
    const calc = () => {
      const w = window.innerWidth;
      if (w < BARE_BELOW) return setFit({ bare: true, scale: 1, height: PHONE_H });
      const avail = window.innerHeight - 24 - reserved;
      const side = !panels ? 0 : w >= 1280 ? 310 + 360 + 80 : w >= 1024 ? 360 + 40 : 0;
      const byWidth = (w - 32 - side) / PHONE_W;
      const fullHeight = avail / PHONE_H;
      const shorter = Math.min(TARGET_SCALE, avail / MIN_PHONE_H);
      const scale = Math.max(0.4, Math.min(MAX_SCALE, byWidth, Math.max(fullHeight, shorter)));
      const height = Math.max(MIN_PHONE_H, Math.min(PHONE_H, Math.floor(avail / scale)));
      setFit({ bare: false, scale, height });
    };
    calc();
    window.addEventListener("resize", calc);
    return () => window.removeEventListener("resize", calc);
  }, [reserved, panels]);
  return fit;
}

function Phone({ fit, reserved }: { fit: Fit; reserved: number }) {
  const { tab } = useApp();
  const screen = (
    <>
      <div id="phone-scroll" className="phone-scroll relative flex-1 overflow-y-auto">
        {tab === "drops" && <DropsScreen />}
        {tab === "food" && <FoodScreen />}
        {tab === "gang" && <GangScreen />}
        {tab === "run" && <RunScreen />}
      </div>
      <TabBar />
      <div id="phone-overlay" />
    </>
  );
  if (fit.bare) {
    // On a real phone the app is the whole screen: no bezel, no fake status bar.
    return (
      <div style={{ height: `calc(100dvh - ${reserved}px)` }} className="relative flex w-full flex-col overflow-hidden bg-[#f7f5f2]">
        {screen}
      </div>
    );
  }
  const { scale, height } = fit;
  return (
    <div style={{ width: PHONE_W * scale, height: height * scale }} className="shrink-0">
      <div
        style={{ width: PHONE_W, height, transform: `scale(${scale})`, transformOrigin: "top left" }}
        className="rounded-[58px] bg-[#0d0d10] p-[10px] shadow-[0_30px_80px_-20px_rgba(0,0,0,0.45)] ring-1 ring-black"
      >
        <div className="relative flex h-full flex-col overflow-hidden rounded-[48px] bg-[#f7f5f2]">
          <StatusBar />
          {screen}
        </div>
      </div>
    </div>
  );
}

function StatusBar() {
  // The app's own clock (fixed to the demo time), not the viewer's.
  const time = useApp().snapshot?.clock ?? "";
  return (
    <div className="relative flex h-[50px] shrink-0 items-center justify-between bg-[#f7f5f2] px-8 pt-2 text-[15px] font-semibold">
      <span className="w-12">{time}</span>
      <div className="absolute left-1/2 top-[10px] h-[30px] w-[110px] -translate-x-1/2 rounded-full bg-black" />
      <span className="flex items-center gap-1.5" aria-hidden>
        <svg width="18" height="12" viewBox="0 0 18 12">
          <rect x="0" y="8" width="3" height="4" rx="1" fill="currentColor" />
          <rect x="5" y="5" width="3" height="7" rx="1" fill="currentColor" />
          <rect x="10" y="2.5" width="3" height="9.5" rx="1" fill="currentColor" />
          <rect x="15" y="0" width="3" height="12" rx="1" fill="currentColor" />
        </svg>
        <svg width="26" height="13" viewBox="0 0 26 13">
          <rect x="0.5" y="0.5" width="22" height="12" rx="3.5" stroke="currentColor" fill="none" opacity="0.4" />
          <rect x="2" y="2" width="16" height="9" rx="2" fill="currentColor" />
          <rect x="24" y="4" width="2" height="5" rx="1" fill="currentColor" opacity="0.4" />
        </svg>
      </span>
    </div>
  );
}

const TABS: Array<{ id: Tab; label: string; icon: ReactNode }> = [
  { id: "drops", label: "Drops", icon: <path d="M3 21V9l9-5 9 5v12M9 21v-6h6v6M3 21h18" /> },
  { id: "food", label: "Food", icon: <path d="M6 3v8a2 2 0 0 0 2 2v8M10 3v6M6 7h4M17 3c-1.7 0-3 2-3 5s1.3 4 3 4v9" /> },
  {
    id: "gang",
    label: "Gang",
    icon: <path d="M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM17 11a2.5 2.5 0 1 0 0-5M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6M16 14c2.8.3 5 2.8 5 6" />,
  },
  { id: "run", label: "Run", icon: <path d="M4 6h2l2.2 9.5a1.5 1.5 0 0 0 1.5 1.1h7.6a1.5 1.5 0 0 0 1.5-1.2L20 9H7M10 20.5h.01M17 20.5h.01" /> },
];

function TabBar() {
  const { tab, setTab } = useApp();
  return (
    <nav className="flex h-[78px] shrink-0 items-start justify-around border-t border-line bg-white px-2 pt-2" aria-label="Hostel Drop sections">
      {TABS.map((t) => (
        <button
          key={t.id}
          onClick={() => {
            setTab(t.id);
            document.getElementById("phone-scroll")?.scrollTo({ top: 0 });
          }}
          className={`flex w-20 flex-col items-center gap-1 rounded-xl py-1 text-[11px] font-bold ${tab === t.id ? "text-swiggy" : "text-mute"}`}
          aria-current={tab === t.id ? "page" : undefined}
        >
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
            {t.icon}
          </svg>
          {t.label}
        </button>
      ))}
    </nav>
  );
}

function LeftPanel({ demo, blur, setBlur }: { demo: boolean; blur: boolean; setBlur: (b: boolean) => void }) {
  const { servers, refreshServers, setSnapshot, setCart, setRestaurant, bumpDrops, setTab } = useApp();
  const [busy, setBusy] = useState(false);
  const anyConnected = servers?.some((s) => s.connected);
  return (
    <div className="space-y-5">
      <div>
        <div className="flex items-center gap-2">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-swiggy text-[18px] font-black text-white">HD</div>
          <div>
            <div className="text-[22px] font-extrabold leading-tight">Swiggy Hostel Drop</div>
            <div className="text-[13px] font-semibold text-swiggy-dark">Order together, pay less.</div>
          </div>
        </div>
        <p className="mt-3 text-[13.5px] leading-relaxed text-ink-soft">
          Hostel students order together at set gate drops and pay less, built on Swiggy&apos;s Food and Instamart MCP servers. Three features:
        </p>
        <ol className="mt-2 space-y-1 text-[13.5px] leading-snug text-ink-soft">
          <li>
            <b className="text-ink">1. Gate Drops</b>: set drop times at the hostel gate; the delivery fee falls as orders join
          </li>
          <li>
            <b className="text-ink">2. AI smart cart</b>: One-Stop Cart, the all-in price and the best move before you pay
          </li>
          <li>
            <b className="text-ink">3. Gang Pass</b>: 3+ of your gang in a drop get 10% off each, one group cart, split-pay
          </li>
        </ol>
      </div>

      <div className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-line">
        <div className="mb-2 text-[12px] font-bold uppercase tracking-wide text-mute">Swiggy MCP</div>
        {(servers ?? [
          { server: "food", connected: false, needsAuth: false, url: "", env: "production" as const },
          { server: "instamart", connected: false, needsAuth: false, url: "", env: "production" as const },
        ]).map((s) => (
          <div key={s.server} className="flex items-center justify-between py-1 text-[13px]">
            <span className="font-semibold">{s.server === "food" ? "Food:" : "Instamart:"}</span>
            <span className={`flex items-center gap-1.5 ${s.connected ? (s.env === "production" ? "text-[#4a8f33]" : "text-ink-soft") : "text-mute"}`}>
              <span className={`h-2 w-2 rounded-full ${s.connected ? (s.env === "production" ? "bg-[#60B246]" : "bg-zinc-400") : servers ? "bg-zinc-300" : "bg-zinc-200 animate-pulse"}`} />
              {servers
                ? s.connected
                  ? `connected (${s.env === "production" ? "live" : s.env === "demo" ? "demo test double" : s.env})`
                  : s.needsAuth
                    ? "not signed in"
                    : "offline"
                : "checking…"}
            </span>
          </div>
        ))}
        {servers?.some((s) => !s.connected && !s.needsAuth && s.error) && (
          <div className="mt-1 text-[11.5px] text-red-700">{servers.find((s) => s.error)?.error}</div>
        )}
        {demo ? (
          <div className="mt-2 space-y-2 text-[11.5px] leading-snug text-ink-soft">
            <p>
              This hosted copy answers Swiggy&apos;s tool names (search_restaurants, update_food_cart, place_food_order…) from a test
              double with invented data. Sign-in is off and orders stop at &quot;ready to place&quot;.
            </p>
            <p>
              Run it locally to connect the real Food and Instamart MCP servers: OAuth 2.1 + PKCE with your Swiggy phone number.
            </p>
            <a href={CODE_URL} target="_blank" rel="noreferrer" className="inline-block font-bold text-swiggy-dark hover:underline">
              Code and setup on GitHub ↗
            </a>
          </div>
        ) : (
          <>
            <div className="mt-3 flex gap-2">
              {!anyConnected ? (
                <a href="/api/swiggy/connect" className="flex-1 rounded-xl bg-swiggy px-3 py-2.5 text-center text-[13px] font-bold text-white hover:bg-swiggy-dark">
                  Sign in with Swiggy
                </a>
              ) : (
                <Button
                  tone="soft"
                  className="flex-1 !py-2 text-[12.5px]"
                  onClick={async () => {
                    await api("/api/swiggy/disconnect", { method: "POST" });
                    setCart(null);
                    setRestaurant(null);
                    await refreshServers();
                  }}
                >
                  Sign out of Swiggy
                </Button>
              )}
            </div>
            <div className="mt-2 text-[11px] leading-snug text-mute">
              OAuth 2.1 + PKCE with your Swiggy phone number. One sign-in covers both servers; tokens never reach the browser.
            </div>
          </>
        )}
      </div>

      <div className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-line">
        <div className="mb-2 text-[12px] font-bold uppercase tracking-wide text-mute">What&apos;s real on screen</div>
        <ul className="space-y-2 text-[12.5px] text-ink-soft">
          <li className="flex items-start gap-2">
            <Tag kind="live" />{" "}
            <span>
              {demo
                ? "a Swiggy MCP tool call (named on the badge), answered here by the test double"
                : "a real Swiggy MCP tool call (named on the badge)"}
            </span>
          </li>
          <li className="flex items-start gap-2">
            <Tag kind="engine" /> <span>Drop engine: deterministic TypeScript maths, never the LLM</span>
          </li>
          <li className="flex items-start gap-2">
            <Tag kind="claude" /> <span>wording only; every ₹ is checked against the engine&apos;s numbers</span>
          </li>
          <li className="flex items-start gap-2">
            <Tag kind="sim" /> <span>prototype-only: Swiggy has no API for it yet</span>
          </li>
          <li className="flex items-start gap-2">
            <Tag kind="sample" /> <span>seeded hostel history: ~60 students&apos; orders (counts only) and your gang&apos;s December</span>
          </li>
        </ul>
      </div>

      <div className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-line">
        <div className="mb-2 text-[12px] font-bold uppercase tracking-wide text-mute">{demo ? "Your copy" : "Recording"}</div>
        {demo ? (
          <p className="text-[11.5px] leading-snug text-ink-soft">
            Your drops, gang, carts and orders are kept in this browser only, so other visitors never see them.
          </p>
        ) : (
          <label className="flex cursor-pointer items-center justify-between text-[13px] font-semibold">
            Blur addresses
            <input type="checkbox" className="h-4 w-4 accent-[#fc8019]" checked={blur} onChange={(e) => setBlur(e.target.checked)} />
          </label>
        )}
        <Button
          tone="ghost"
          className="mt-2 w-full !justify-start !px-0 !py-1 text-[13px]"
          busy={busy}
          onClick={async () => {
            setBusy(true);
            try {
              setSnapshot(await api("/api/app/reset", { method: "POST" }));
              setCart(null);
              setRestaurant(null);
              setTab("drops");
              bumpDrops();
              window.location.reload(); // every screen starts clean
            } finally {
              setBusy(false);
            }
          }}
        >
          Reset demo (Sat 19 Dec, 7:45 pm)
        </Button>
      </div>
      <p className="text-[11px] leading-snug text-mute">
        Student prototype for Swiggy Food for Thought 2.0. Not an official Swiggy app.
      </p>
    </div>
  );
}

function UrlNotice() {
  const { refreshServers } = useApp();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    const ok = p.get("swiggy");
    const err = p.get("swiggy_error");
    if (!ok && !err) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-off read of the OAuth redirect
    setMsg(err ? { ok: false, text: `Swiggy sign-in failed: ${err}` } : { ok: true, text: "Signed in with Swiggy. Food and Instamart are connected." });
    window.history.replaceState(null, "", "/");
    void refreshServers();
  }, [refreshServers]);
  // Own effect: re-running the one above (new refreshServers identity, Strict
  // Mode) must not cancel the timer, or the toast would stay up for good.
  useEffect(() => {
    if (!msg) return;
    const t = setTimeout(() => setMsg(null), msg.ok ? 4000 : 9000);
    return () => clearTimeout(t);
  }, [msg]);
  if (!msg) return null;
  return (
    <div
      className={`pop fixed left-1/2 top-4 z-50 -translate-x-1/2 rounded-xl px-4 py-2.5 text-[13px] font-semibold shadow-lg ${msg.ok ? "bg-[#60B246] text-white" : "bg-red-600 text-white"}`}
    >
      {msg.text}
    </div>
  );
}
