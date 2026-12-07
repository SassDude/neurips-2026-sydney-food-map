import fs from "node:fs";
import path from "node:path";
import { ImageResponse } from "next/og";
import type { NextRequest } from "next/server";
import { parseCitySlug } from "@/lib/cities";
import { loadAtlasData } from "@/lib/venues-data";
import {
  buildViralSheet,
  sanitizeSheetQueryParams,
  type ViralSheetMotif,
  type ViralSheetSpec
} from "@/lib/viral-sheets";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface LoadedFont {
  name: string;
  data: ArrayBuffer;
  weight: 400 | 500 | 600 | 700 | 800;
  style: "normal" | "italic";
}

let cachedFonts: LoadedFont[] | null = null;

function readFirstExistingFont(paths: string[]): ArrayBuffer | null {
  for (const p of paths) {
    try {
      if (fs.existsSync(p)) {
        const buf = fs.readFileSync(p);
        return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
      }
    } catch {
      // Try fallback path
    }
  }
  return null;
}

function getEditorialFonts(): LoadedFont[] {
  if (cachedFonts) return cachedFonts;

  const entries: Array<{
    name: string;
    weight: 400 | 500 | 600 | 700 | 800;
    style: "normal" | "italic";
    paths: string[];
  }> = [
    {
      name: "Instrument Serif",
      weight: 400,
      style: "italic",
      paths: [
        path.join(process.cwd(), "src", "assets", "fonts", "InstrumentSerif-Italic.ttf"),
        path.join(process.cwd(), "fullstack", "src", "assets", "fonts", "InstrumentSerif-Italic.ttf")
      ]
    },
    {
      name: "Plus Jakarta Sans",
      weight: 500,
      style: "normal",
      paths: [
        path.join(process.cwd(), "src", "assets", "fonts", "PlusJakartaSans-Medium.ttf"),
        path.join(process.cwd(), "fullstack", "src", "assets", "fonts", "PlusJakartaSans-Medium.ttf")
      ]
    },
    {
      name: "Plus Jakarta Sans",
      weight: 600,
      style: "normal",
      paths: [
        path.join(process.cwd(), "src", "assets", "fonts", "PlusJakartaSans-SemiBold.ttf"),
        path.join(process.cwd(), "fullstack", "src", "assets", "fonts", "PlusJakartaSans-SemiBold.ttf")
      ]
    },
    {
      name: "Plus Jakarta Sans",
      weight: 700,
      style: "normal",
      paths: [
        path.join(process.cwd(), "src", "assets", "fonts", "PlusJakartaSans-Bold.ttf"),
        path.join(process.cwd(), "fullstack", "src", "assets", "fonts", "PlusJakartaSans-Bold.ttf")
      ]
    },
    {
      name: "Plus Jakarta Sans",
      weight: 800,
      style: "normal",
      paths: [
        path.join(process.cwd(), "src", "assets", "fonts", "PlusJakartaSans-ExtraBold.ttf"),
        path.join(process.cwd(), "fullstack", "src", "assets", "fonts", "PlusJakartaSans-ExtraBold.ttf")
      ]
    }
  ];

  const loaded: LoadedFont[] = [];
  for (const entry of entries) {
    const data = readFirstExistingFont(entry.paths);
    if (data) {
      loaded.push({
        name: entry.name,
        data,
        weight: entry.weight,
        style: entry.style
      });
    }
  }
  if (loaded.length > 0) cachedFonts = loaded;
  return loaded;
}

function truncateText(text: string, max: number): string {
  if (text.length <= max) return text;
  return `${text.slice(0, max - 1).trimEnd()}…`;
}

function renderMotifSatori(motif: ViralSheetMotif, scale = 1) {
  const h = Math.round(52 * scale);
  switch (motif) {
    case "coffee":
      return (
        <svg width={Math.round(112 * scale)} height={h} viewBox="0 0 112 52" fill="none">
          <path d="M48 12C48 9 51 8 51 5" stroke="#141B17" strokeWidth="2" strokeLinecap="round" />
          <path d="M56 12C56 8.5 59 7 59 3.5" stroke="#141B17" strokeWidth="2" strokeLinecap="round" />
          <path d="M64 12C64 9 67 8 67 5" stroke="#141B17" strokeWidth="2" strokeLinecap="round" />
          <path d="M38 18H74V29C74 37.8 66.8 43 56 43C45.2 43 38 37.8 38 29V18Z" fill="#141B17" />
          <path d="M74 21H79C82.3 21 84.5 23.2 84.5 26.2C84.5 29.2 82.3 31.4 79 31.4H73" stroke="#141B17" strokeWidth="2.6" strokeLinecap="round" />
          <path d="M31 46H81" stroke="#141B17" strokeWidth="2.6" strokeLinecap="round" />
        </svg>
      );
    case "deals":
      return (
        <svg width={Math.round(124 * scale)} height={h} viewBox="0 0 124 52" fill="none">
          <circle cx="62" cy="11" r="3" fill="#141B17" />
          <path d="M35 39C35 24.1 47.1 13 62 13C76.9 13 89 24.1 89 39H35Z" fill="#141B17" />
          <path d="M44 29C46 23 51 19 57 17.8" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" strokeOpacity="0.65" />
          <path d="M26 44H98" stroke="#141B17" strokeWidth="2.8" strokeLinecap="round" />
        </svg>
      );
    case "late-night":
      return (
        <svg width={Math.round(124 * scale)} height={h} viewBox="0 0 124 52" fill="none">
          <path d="M41 12H71C71 21.5 64.2 28.5 56 28.5C47.8 28.5 41 21.5 41 12Z" fill="#141B17" />
          <path d="M56 28.5V43" stroke="#141B17" strokeWidth="2.6" strokeLinecap="round" />
          <path d="M45 45H67" stroke="#141B17" strokeWidth="2.6" strokeLinecap="round" />
          <path d="M84 11C79.5 11.4 76 15.2 76 19.8C76 24.7 80 28.7 84.9 28.7C87.2 28.7 89.3 27.8 90.8 26.3C86.7 26 83.4 22.6 83.4 18.4C83.4 15.5 85 12.9 87.3 11.6C86.3 11.2 85.2 11 84 11Z" fill="#141B17" />
        </svg>
      );
    case "events":
      return (
        <svg width={Math.round(152 * scale)} height={h} viewBox="0 0 152 52" fill="none">
          <path d="M36 42C41 25 53 13 67 10C65 22 65 32 69 42H36Z" fill="#141B17" />
          <path d="M68 42C71 26 80 17 92 14C90 25 90 34 94 42H68Z" fill="#141B17" fillOpacity="0.88" />
          <path d="M93 42C95 31 102 24 111 22C110 30 110 36 113 42H93Z" fill="#141B17" fillOpacity="0.72" />
          <path d="M24 44.5H128" stroke="#141B17" strokeWidth="2.4" strokeLinecap="round" />
        </svg>
      );
    case "dining":
    default:
      return (
        <svg width={Math.round(132 * scale)} height={h} viewBox="0 0 132 52" fill="none">
          <path d="M55 9C55 6.8 57.5 6 57.5 3.5" stroke="#141B17" strokeWidth="2" strokeLinecap="round" />
          <path d="M66 9C66 6.2 68.5 5.2 68.5 2.5" stroke="#141B17" strokeWidth="2" strokeLinecap="round" />
          <path d="M77 9C77 6.8 79.5 6 79.5 3.5" stroke="#141B17" strokeWidth="2" strokeLinecap="round" />
          <path d="M40 22H92C92 34.2 81.5 42 66 42C50.5 42 40 34.2 40 22Z" fill="#141B17" />
          <path d="M53 45H79" stroke="#141B17" strokeWidth="2.6" strokeLinecap="round" />
          <path d="M44 17L88 12" stroke="#141B17" strokeWidth="2.2" strokeLinecap="round" />
          <path d="M44 20.5L90 17" stroke="#141B17" strokeWidth="2.2" strokeLinecap="round" />
        </svg>
      );
  }
}

function BrandPill({ fontFamily }: { fontFamily: string }) {
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "row",
        alignItems: "center",
        gap: "9px",
        backgroundColor: "#141B17",
        color: "#FFFFFF",
        borderRadius: "999px",
        padding: "9px 18px 9px 12px",
        fontSize: "16px",
        fontWeight: 700,
        fontFamily
      }}
    >
      <svg width="22" height="22" viewBox="0 0 64 64" fill="none">
        <path
          d="M32 55C30.9 55 29.9 54.3 28.8 52.8C22.8 45.0 14.2 37.0 14.2 26.4A17.8 17.8 0 1 1 49.8 26.4C49.8 37.0 41.2 45.0 35.2 52.8C34.1 54.3 33.1 55 32 55Z"
          fill="#EA4B8C"
        />
        <path
          d="M24.2 17.6A1.6 1.6 0 0 1 27.4 17.6V24.4A1.5 1.5 0 0 0 30.4 24.4V17.6A1.6 1.6 0 0 1 33.6 17.6V24.4A1.5 1.5 0 0 0 36.6 24.4V17.6A1.6 1.6 0 0 1 39.8 17.6V26.0C39.8 29.9 37.3 32.3 34.1 32.8V43.1A2.1 2.1 0 0 1 29.9 43.1V32.8C26.7 32.3 24.2 29.9 24.2 26.0Z"
          fill="#FFFDF9"
        />
      </svg>
      <span>wheresgood.food</span>
    </div>
  );
}

function renderPortraitCard(spec: ViralSheetSpec, hasCustomFonts: boolean) {
  const sans = hasCustomFonts
    ? "Plus Jakarta Sans"
    : "ui-sans-serif, system-ui, sans-serif";
  const serif = hasCustomFonts
    ? "Instrument Serif"
    : "Georgia, Times New Roman, serif";

  const isFive = spec.groups.length >= 5;
  const isFour = spec.groups.length === 4;
  const groupPad = isFive ? "15px 24px" : isFour ? "18px 24px" : "24px 26px";
  const groupGap = isFive ? "13px" : isFour ? "16px" : "22px";
  const rowGap = isFive ? "12px" : isFour ? "14px" : "18px";
  const badgeSize = isFive ? 40 : 44;
  const titleSize = isFive ? 17 : 18;
  const subSize = isFive ? 13 : 13.5;

  return (
    <div
      style={{
        width: "1080px",
        height: "1350px",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        backgroundColor: "#FFFFFF",
        color: "#14181B",
        padding: "46px 52px 40px 52px",
        fontFamily: sans
      }}
    >
      {/* Top Headline + Ink Divider */}
      <div style={{ display: "flex", flexDirection: "column" }}>
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            fontSize: "58px",
            fontWeight: 800,
            lineHeight: 1.06,
            letterSpacing: "-0.035em",
            color: "#111315"
          }}
        >
          <div
            style={{
              display: "flex",
              flexDirection: "row",
              alignItems: "baseline",
              flexWrap: "wrap"
            }}
          >
            <span style={{ whiteSpace: "pre" }}>{spec.titlePrefix}</span>
            <span
              style={{
                fontFamily: serif,
                fontStyle: "italic",
                fontWeight: 400,
                fontSize: "67px",
                lineHeight: 0.94,
                letterSpacing: "-0.015em",
                paddingRight: "5px",
                paddingLeft: "1px"
              }}
            >
              {spec.titleAccent}
            </span>
            <span style={{ whiteSpace: "pre" }}>{spec.titleSuffix}</span>
          </div>
          <div style={{ display: "flex" }}>{spec.titleLine2}</div>
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            position: "relative",
            height: "52px",
            marginTop: "14px",
            width: "100%"
          }}
        >
          <div
            style={{
              position: "absolute",
              left: 0,
              right: 0,
              top: "34px",
              height: "1.5px",
              backgroundColor: "#DCE2E8",
              display: "flex"
            }}
          />
          <div
            style={{
              position: "relative",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: "#FFFFFF",
              padding: "0 18px"
            }}
          >
            {renderMotifSatori(spec.motif, 1)}
          </div>
        </div>
      </div>

      {/* Grouped White Rounded Cards */}
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          gap: groupGap,
          flex: 1,
          justifyContent: "center",
          paddingTop: "8px",
          paddingBottom: "8px"
        }}
      >
        {spec.groups.map((group) => (
          <div
            key={group.id}
            style={{
              display: "flex",
              flexDirection: "row",
              alignItems: "flex-start",
              backgroundColor: "#FFFFFF",
              border: "1.5px solid #EAECEF",
              borderRadius: "20px",
              padding: groupPad
            }}
          >
            <div
              style={{
                width: "118px",
                display: "flex",
                flexDirection: "column",
                flexShrink: 0,
                paddingTop: "2px",
                paddingRight: "12px"
              }}
            >
              <span
                style={{
                  fontSize: "11px",
                  fontWeight: 600,
                  letterSpacing: "0.07em",
                  color: "#9AA1A9",
                  textTransform: "uppercase"
                }}
              >
                {group.eyebrow}
              </span>
              <span
                style={{
                  marginTop: "2px",
                  fontSize: "16.5px",
                  fontWeight: 800,
                  letterSpacing: "-0.02em",
                  color: "#14181B",
                  lineHeight: 1.18
                }}
              >
                {group.label}
              </span>
            </div>

            <div
              style={{
                flex: 1,
                display: "flex",
                flexDirection: "column",
                gap: rowGap
              }}
            >
              {group.rows.map((row) => (
                <div
                  key={row.id}
                  style={{
                    display: "flex",
                    flexDirection: "row",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: "12px"
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      flexDirection: "row",
                      alignItems: "center",
                      gap: "14px",
                      flex: 1
                    }}
                  >
                    <div
                      style={{
                        width: `${badgeSize}px`,
                        height: `${badgeSize}px`,
                        borderRadius: "11px",
                        backgroundColor: row.badge.bg,
                        color: row.badge.fg,
                        border: row.badge.border
                          ? `1.5px solid ${row.badge.border}`
                          : "none",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        fontSize: "14px",
                        fontWeight: 800,
                        flexShrink: 0
                      }}
                    >
                      {row.badge.text}
                    </div>
                    <div
                      style={{
                        display: "flex",
                        flexDirection: "column",
                        gap: "1px"
                      }}
                    >
                      <span
                        style={{
                          fontSize: `${titleSize}px`,
                          fontWeight: 700,
                          color: "#14181B",
                          letterSpacing: "-0.015em",
                          lineHeight: 1.2
                        }}
                      >
                        {truncateText(row.title, 34)}
                      </span>
                      <span
                        style={{
                          fontSize: `${subSize}px`,
                          fontWeight: 500,
                          color: "#7B848E",
                          lineHeight: 1.24
                        }}
                      >
                        {truncateText(row.subtitle, 46)}
                      </span>
                    </div>
                  </div>

                  <span
                    style={{
                      fontSize: "15px",
                      fontWeight: 600,
                      color: "#2E343B",
                      whiteSpace: "nowrap",
                      flexShrink: 0
                    }}
                  >
                    {row.rightStat}
                  </span>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>

      {/* Footer CTA + Brand Pill */}
      <div
        style={{
          display: "flex",
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          paddingTop: "8px"
        }}
      >
        <span
          style={{
            fontSize: "15px",
            fontWeight: 500,
            color: "#525B65"
          }}
        >
          {spec.footerCta}
        </span>
        <BrandPill fontFamily={sans} />
      </div>
    </div>
  );
}

function renderLandscapeOgCard(spec: ViralSheetSpec, hasCustomFonts: boolean) {
  const sans = hasCustomFonts
    ? "Plus Jakarta Sans"
    : "ui-sans-serif, system-ui, sans-serif";
  const serif = hasCustomFonts
    ? "Instrument Serif"
    : "Georgia, Times New Roman, serif";

  const previewGroups = spec.groups.slice(0, 2);
  const previewRows = previewGroups.flatMap((g) => g.rows).slice(0, 6);

  return (
    <div
      style={{
        width: "1200px",
        height: "630px",
        display: "flex",
        flexDirection: "row",
        backgroundColor: "#FFFFFF",
        color: "#14181B",
        padding: "42px 48px",
        gap: "36px",
        fontFamily: sans
      }}
    >
      {/* Left Editorial Cover Column */}
      <div
        style={{
          width: "540px",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between"
        }}
      >
        <div style={{ display: "flex", flexDirection: "column", gap: "18px" }}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "8px",
              alignSelf: "flex-start",
              border: "1.5px solid #EAECEF",
              borderRadius: "999px",
              padding: "7px 14px",
              fontSize: "13px",
              fontWeight: 700,
              color: "#525B65",
              letterSpacing: "0.06em"
            }}
          >
            {spec.city === "melbourne" ? "MELBOURNE CHEAT SHEET" : "NEURIPS SYDNEY CHEAT SHEET"}
          </div>

          <div
            style={{
              display: "flex",
              flexDirection: "column",
              fontSize: "54px",
              fontWeight: 800,
              lineHeight: 1.06,
              letterSpacing: "-0.035em",
              color: "#111315"
            }}
          >
            <div
              style={{
                display: "flex",
                flexDirection: "row",
                alignItems: "baseline",
                flexWrap: "wrap"
              }}
            >
              <span style={{ whiteSpace: "pre" }}>{spec.titlePrefix}</span>
              <span
                style={{
                  fontFamily: serif,
                  fontStyle: "italic",
                  fontWeight: 400,
                  fontSize: "62px",
                  lineHeight: 0.94
                }}
              >
                {spec.titleAccent}
              </span>
              <span style={{ whiteSpace: "pre" }}>{spec.titleSuffix}</span>
            </div>
            <div style={{ display: "flex" }}>{spec.titleLine2}</div>
          </div>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "flex-start",
              marginTop: "4px"
            }}
          >
            {renderMotifSatori(spec.motif, 0.92)}
          </div>
        </div>

        <div
          style={{
            display: "flex",
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between"
          }}
        >
          <span style={{ fontSize: "15px", fontWeight: 500, color: "#525B65" }}>
            {spec.footerCta}
          </span>
          <BrandPill fontFamily={sans} />
        </div>
      </div>

      {/* Right Preview List Column */}
      <div
        style={{
          flex: 1,
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          gap: "10px",
          backgroundColor: "#FAFAFB",
          border: "1.5px solid #EAECEF",
          borderRadius: "24px",
          padding: "22px 24px"
        }}
      >
        {previewRows.map((row) => (
          <div
            key={row.id}
            style={{
              display: "flex",
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              backgroundColor: "#FFFFFF",
              border: "1.5px solid #EAECEF",
              borderRadius: "14px",
              padding: "11px 16px"
            }}
          >
            <div
              style={{
                display: "flex",
                flexDirection: "row",
                alignItems: "center",
                gap: "12px"
              }}
            >
              <div
                style={{
                  width: "36px",
                  height: "36px",
                  borderRadius: "9px",
                  backgroundColor: row.badge.bg,
                  color: row.badge.fg,
                  border: row.badge.border
                    ? `1.5px solid ${row.badge.border}`
                    : "none",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontSize: "13px",
                  fontWeight: 800
                }}
              >
                {row.badge.text}
              </div>
              <div style={{ display: "flex", flexDirection: "column" }}>
                <span
                  style={{
                    fontSize: "16px",
                    fontWeight: 700,
                    color: "#14181B"
                  }}
                >
                  {truncateText(row.title, 26)}
                </span>
                <span
                  style={{
                    fontSize: "12.5px",
                    fontWeight: 500,
                    color: "#7B848E"
                  }}
                >
                  {truncateText(row.subtitle, 34)}
                </span>
              </div>
            </div>
            <span
              style={{
                fontSize: "13.5px",
                fontWeight: 600,
                color: "#2E343B",
                whiteSpace: "nowrap"
              }}
            >
              {row.rightStat}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const city = parseCitySlug(searchParams.get("city"));
  const format = searchParams.get("format") === "og" ? "og" : "card";
  const wantDownload =
    searchParams.get("download") === "1" || searchParams.get("download") === "true";

  const { preset, customFilters } = sanitizeSheetQueryParams(searchParams);
  const bundle = loadAtlasData(city);
  const spec = buildViralSheet(preset, bundle, customFilters);

  const fonts = getEditorialFonts();
  const hasCustomFonts = fonts.some((f) => f.name === "Plus Jakarta Sans");

  const safeSlug = `${spec.id}-${city}`.replace(/[^a-z0-9-]/gi, "-").toLowerCase();
  const headers: Record<string, string> = {
    "Cache-Control": "public, max-age=300, s-maxage=600"
  };
  if (wantDownload) {
    headers["Content-Disposition"] = `attachment; filename="wheresgood-${safeSlug}.png"`;
  }

  const jsx =
    format === "og"
      ? renderLandscapeOgCard(spec, hasCustomFonts)
      : renderPortraitCard(spec, hasCustomFonts);

  return new ImageResponse(jsx, {
    width: format === "og" ? 1200 : 1080,
    height: format === "og" ? 630 : 1350,
    fonts: fonts.length > 0 ? fonts : undefined,
    headers
  });
}
