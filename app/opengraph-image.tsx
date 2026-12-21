import { ImageResponse } from "next/og";

// Share card for links to the demo. The default ImageResponse font has no rupee sign, so amounts use "Rs".
export const alt = "Swiggy Hostel Drop: Order together, pay less.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpenGraphImage() {
  const chip = (text: string) => (
    <div style={{ display: "flex", padding: "14px 26px", borderRadius: 999, background: "rgba(255,255,255,0.12)", fontSize: 30, fontWeight: 700 }}>{text}</div>
  );
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", background: "#282C3F", color: "white", padding: 70, position: "relative" }}>
        <div style={{ position: "absolute", right: -140, top: -160, width: 560, height: 560, borderRadius: 560, background: "rgba(252,128,25,0.6)", filter: "blur(70px)" }} />
        <div style={{ fontSize: 28, letterSpacing: 6, fontWeight: 800, color: "#FFE7D6", textTransform: "uppercase" }}>Student prototype</div>
        <div style={{ fontSize: 96, fontWeight: 900, marginTop: 26, letterSpacing: -2 }}>Swiggy Hostel Drop</div>
        <div style={{ fontSize: 52, fontWeight: 800, color: "#FC8019", marginTop: 8 }}>Order together, pay less.</div>
        <div style={{ display: "flex", marginTop: 46, padding: "22px 30px", borderRadius: 30, background: "#FFE7D6", color: "#282C3F", fontSize: 34, fontWeight: 700, maxWidth: 900 }}>
          8:30 pm gate drop: 16 orders, 4 riders instead of 16. Fee Rs 8 each.
        </div>
        <div style={{ display: "flex", gap: 18, marginTop: "auto" }}>
          {chip("Gate Drops")}
          {chip("AI smart cart")}
          {chip("Gang Pass")}
        </div>
        <div style={{ position: "absolute", right: 70, bottom: 76, fontSize: 22, color: "rgba(255,255,255,0.6)" }}>Not an official Swiggy app</div>
      </div>
    ),
    size,
  );
}
