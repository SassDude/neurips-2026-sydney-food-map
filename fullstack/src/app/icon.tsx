import { ImageResponse } from "next/og";

export const size = { width: 512, height: 512 };
export const contentType = "image/png";

export default function Icon() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          background: "#EFF3F0",
          borderRadius: "112px",
          border: "18px solid #C8286B"
        }}
      >
        <div
          style={{
            display: "flex",
            fontSize: 196,
            fontWeight: 800,
            letterSpacing: "-0.06em",
            color: "#C8286B",
            lineHeight: 1
          }}
        >
          wg.
        </div>
        <div
          style={{
            display: "flex",
            marginTop: 14,
            fontSize: 44,
            fontWeight: 700,
            color: "#141B17",
            letterSpacing: "0.08em",
            textTransform: "uppercase"
          }}
        >
          FOOD
        </div>
      </div>
    ),
    { ...size }
  );
}
