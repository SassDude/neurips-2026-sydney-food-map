import { ImageResponse } from "next/og";

export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = "Sydney club dinner demo for 12 or 30 guests at tables of six";

export default function PartnerImage() {
  return new ImageResponse(
    <div style={{
      display: "flex", flexDirection: "column", justifyContent: "space-between",
      width: "100%", height: "100%", padding: 72, background: "#fff8eb", color: "#192e26"
    }}>
      <div style={{ fontSize: 36, color: "#a73b1e" }}>wheresgood.food / Sydney</div>
      <div style={{ display: "flex", flexDirection: "column", fontSize: 88, fontWeight: 700 }}>
        <div>Plan a club dinner</div>
        <div>for 12 or 30 guests</div>
      </div>
      <div style={{ fontSize: 38 }}>Try the free demo. Turn cuisine votes into tables of six.</div>
    </div>,
    size
  );
}
