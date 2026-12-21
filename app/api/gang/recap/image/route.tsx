import { connection } from "next/server";
import { ImageResponse } from "next/og";
import { withVisitor } from "@/lib/demo/visitor";
import { gangRecap } from "@/lib/drop/gang";
import { GANG_DROPS } from "@/lib/drop/seed";
import { loadState, today } from "@/lib/drop/state";

// The default ImageResponse font has no rupee sign, so amounts use "Rs".
function rs(x: number): string {
  return `Rs ${Math.round(x).toLocaleString("en-IN")}`;
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

// GET /api/gang/recap/image -> 1080x1350 PNG of this month's gang recap (for stories).
// Counts and rupees only: no names, and members are never ranked by spend.
export async function GET() {
  await connection(); // per-request, never prerendered
  return withVisitor(render);
}

async function render(): Promise<Response> {
  const st = await loadState();
  const t = today();
  const r = gangRecap(GANG_DROPS, t.slice(0, 7));
  const month = `${MONTHS[Number(t.slice(5, 7)) - 1]} ${t.slice(0, 4)}`;
  const stat = (big: string, label: string) => (
    <div style={{ display: "flex", flexDirection: "column", width: 440, padding: 32, borderRadius: 36, background: "rgba(255,255,255,0.10)" }}>
      <div style={{ fontSize: 64, fontWeight: 800, lineHeight: 1 }}>{big}</div>
      <div style={{ fontSize: 28, marginTop: 12, color: "rgba(255,255,255,0.75)" }}>{label}</div>
    </div>
  );
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", background: "#282C3F", color: "white", padding: 90, position: "relative" }}>
        <div style={{ position: "absolute", right: -160, top: -160, width: 620, height: 620, borderRadius: 620, background: "rgba(252,128,25,0.55)", filter: "blur(80px)" }} />
        <div style={{ position: "absolute", left: -140, bottom: -180, width: 620, height: 620, borderRadius: 620, background: "rgba(255,231,214,0.22)", filter: "blur(80px)" }} />
        <div style={{ fontSize: 30, letterSpacing: 8, fontWeight: 800, color: "#FFE7D6", textTransform: "uppercase" }}>Swiggy Hostel Drop · Gang recap</div>
        <div style={{ fontSize: 44, fontWeight: 700, marginTop: 24 }}>{`${month}${st.gang ? ` · gang of ${st.gang.size}` : ""}`}</div>
        <div style={{ fontSize: 40, marginTop: 110, color: "rgba(255,255,255,0.8)" }}>Ordering together saved our gang</div>
        <div style={{ fontSize: 180, fontWeight: 900, lineHeight: 1, letterSpacing: -4, color: "#60B246" }}>{rs(r.total)}</div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 30, marginTop: 90 }}>
          {stat(`${r.dropsTogether}`, "drops joined together")}
          {stat(rs(r.feesShared), "delivery fees shared")}
          {stat(rs(r.gangDiscount), "gang discount earned")}
          {stat(r.topRestaurant ?? "-", `top restaurant (${r.topRestaurantDrops} drops)`)}
        </div>
        <div style={{ display: "flex", marginTop: "auto", justifyContent: "space-between", alignItems: "flex-end" }}>
          <div style={{ fontSize: 40, fontWeight: 800, color: "#FC8019" }}>Order together, pay less.</div>
          <div style={{ fontSize: 22, color: "rgba(255,255,255,0.55)" }}>Sample data · student prototype</div>
        </div>
      </div>
    ),
    { width: 1080, height: 1350 },
  );
}
