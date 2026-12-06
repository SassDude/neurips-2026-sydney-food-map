import { ImageResponse } from "next/og";

export const alt = "wheresgood.food | Sydney · NeurIPS 2026 Live Food Atlas";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          background: "#F9F4EF",
          padding: "56px 68px",
          color: "#1B1917",
          border: "12px solid #E9DFD4"
        }}
      >
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center"
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 16
            }}
          >
            <div
              style={{
                display: "flex",
                fontSize: 54,
                fontWeight: 800,
                color: "#C83E5B",
                letterSpacing: "-0.04em"
              }}
            >
              wheresgood.food
            </div>
          </div>
          <div
            style={{
              display: "flex",
              background: "#FFFFFF",
              border: "2px solid #E2D7CB",
              borderRadius: 999,
              padding: "10px 22px",
              fontSize: 22,
              fontWeight: 700,
              color: "#57534E"
            }}
          >
            Sydney · NeurIPS 2026
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
          <div
            style={{
              display: "flex",
              fontSize: 64,
              fontWeight: 800,
              lineHeight: 1.08,
              letterSpacing: "-0.03em",
              color: "#1B1917",
              maxWidth: 960
            }}
          >
            Find where&apos;s actually good in Sydney right now.
          </div>
          <div
            style={{
              display: "flex",
              fontSize: 27,
              color: "#57534E",
              lineHeight: 1.35,
              maxWidth: 960
            }}
          >
            RestaurantBench 0-100 rankings, live Sydney opening &amp; busy hours,
            auto-pulled food videos, upvotable lists &amp; 50% First Table deals.
          </div>
        </div>

        <div style={{ display: "flex", gap: 16, flexWrap: "wrap" }}>
          {[
            "112 Verified Sydney Pins",
            "RestaurantBench S-Tier",
            "14 First Table & EatClub Deals",
            "Live Convex Sync"
          ].map((pill) => (
            <div
              key={pill}
              style={{
                display: "flex",
                background: pill.includes("Deals") ? "#ECFDF5" : "#FFFFFF",
                border: pill.includes("Deals")
                  ? "2px solid #A7F3D0"
                  : "2px solid #E2D7CB",
                color: pill.includes("Deals") ? "#065F46" : "#1B1917",
                borderRadius: 999,
                padding: "12px 24px",
                fontSize: 22,
                fontWeight: 700
              }}
            >
              {pill}
            </div>
          ))}
        </div>
      </div>
    ),
    { ...size }
  );
}
