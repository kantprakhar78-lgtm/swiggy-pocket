import { connection, type NextRequest } from "next/server";
import { ImageResponse } from "next/og";
import { withVisitor } from "@/lib/demo/visitor";
import { previousMonthDay, recapStats } from "@/lib/money/recap";
import { loadState, today } from "@/lib/pocket/state";

// The default ImageResponse font has no rupee sign, so amounts use "Rs".
function rs(x: number): string {
  return `Rs ${Math.round(x).toLocaleString("en-IN")}`;
}

// GET /api/wrapped/image?month=last|this -> 1080x1350 PNG of a Pocket Recap (for stories).
export async function GET(request: NextRequest) {
  await connection(); // per-request, never prerendered
  const which = request.nextUrl.searchParams.get("month") === "this" ? "this" : "last";
  return withVisitor(() => render(which));
}

async function render(which: "last" | "this"): Promise<Response> {
  const st = await loadState();
  const t = today();
  const w = recapStats(st.pots, st.ledger, which === "last" ? previousMonthDay(t) : t, t);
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
        <div style={{ fontSize: 30, letterSpacing: 8, fontWeight: 800, color: "#fed7aa", textTransform: "uppercase" }}>Swiggy Pocket · Recap</div>
        <div style={{ fontSize: 44, fontWeight: 700, marginTop: 24 }}>{w.complete ? w.monthLabel : `${w.monthName} so far`}</div>
        <div style={{ fontSize: 40, marginTop: 110, color: "rgba(255,255,255,0.8)" }}>Pocket saved me</div>
        <div style={{ fontSize: 180, fontWeight: 900, lineHeight: 1, letterSpacing: -4, color: "#60B246" }}>{rs(w.totalSaved)}</div>
        <div style={{ fontSize: 36, marginTop: 16, color: "rgba(255,255,255,0.8)" }}>{`${w.savedPercent}% off what I would have paid`}</div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 30, marginTop: 90 }}>
          {stat(`${w.weeksOnBudget}`, w.weeksOnBudget === 1 ? "week on budget" : "weeks on budget")}
          {stat(rs(w.savedByKind.drop), "fees saved through drops")}
        </div>
        <div style={{ display: "flex", marginTop: "auto", justifyContent: "space-between", alignItems: "flex-end" }}>
          <div style={{ fontSize: 40, fontWeight: 800, color: "#fdba74" }}>flex more, spend less</div>
          <div style={{ fontSize: 22, color: "rgba(255,255,255,0.55)" }}>{w.includesSampleHistory ? "Includes sample history · student prototype" : "Student prototype"}</div>
        </div>
      </div>
    ),
    { width: 1080, height: 1350 },
  );
}
