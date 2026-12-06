import { ImageResponse } from "next/og";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default function AppleIcon() {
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
          background: "#EFF3F0"
        }}
      >
        <div
          style={{
            display: "flex",
            fontSize: 74,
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
            marginTop: 6,
            fontSize: 17,
            fontWeight: 700,
            color: "#141B17",
            letterSpacing: "0.1em",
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
