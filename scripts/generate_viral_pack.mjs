import fs from "node:fs";
import path from "node:path";
import net from "node:net";
import os from "node:os";
import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import {
  buildViralSheet,
  buildViralTweetCopy,
  VIRAL_SHEET_PRESETS
} from "../fullstack/src/lib/viral-sheets.ts";

const ROOT_DIR = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  ".."
);
const OUT_DIR = path.join(ROOT_DIR, "viral-pack");
const FONTS_DIR = path.join(ROOT_DIR, "fullstack", "src", "assets", "fonts");

const CARD_W = 1080;
const CARD_H = 1350;
const FPS = 30;
const DURATION_SEC = 6.0;
const TOTAL_FRAMES = Math.round(FPS * DURATION_SEC); // 180 frames

function findBrowserExecutable() {
  const localAppData = process.env.LOCALAPPDATA || "";
  const msPlaywrightDir = path.join(localAppData, "ms-playwright");
  const playwrightChromiums = [];
  if (fs.existsSync(msPlaywrightDir)) {
    for (const entry of fs.readdirSync(msPlaywrightDir)) {
      if (entry.startsWith("chromium-")) {
        playwrightChromiums.push(
          path.join(msPlaywrightDir, entry, "chrome-win64", "chrome.exe")
        );
      }
    }
  }
  const candidates = [
    process.env.E2E_BROWSER_PATH,
    ...playwrightChromiums.sort().reverse(),
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe"
  ].filter(Boolean);

  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return null;
}

function findH264Ffmpeg() {
  const candidates = [
    process.env.FFMPEG_PATH,
    "C:\\Program Files\\Grayjay\\ffmpeg.exe",
    "C:\\Program Files\\BlueStacks_nxt\\ffmpeg.exe",
    "ffmpeg"
  ].filter(Boolean);

  for (const bin of candidates) {
    if (bin !== "ffmpeg" && !fs.existsSync(bin)) continue;
    const probe = spawnSync(bin, ["-hide_banner", "-encoders"], {
      encoding: "utf8",
      windowsHide: true
    });
    if (probe.status === 0 && /libx264|h264_mf|libopenh264/i.test(probe.stdout)) {
      const codec = /libx264/i.test(probe.stdout)
        ? "libx264"
        : /h264_mf/i.test(probe.stdout)
          ? "h264_mf"
          : "libopenh264";
      return { bin, codec };
    }
  }
  return null;
}

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const addr = srv.address();
      srv.close(() => {
        if (addr && typeof addr === "object") resolve(addr.port);
        else reject(new Error("Could not allocate free port"));
      });
    });
  });
}

function killProcessTree(proc) {
  if (!proc || proc.pid === undefined) return;
  try {
    if (process.platform === "win32") {
      spawnSync("taskkill", ["/pid", String(proc.pid), "/T", "/F"], {
        stdio: "ignore",
        windowsHide: true
      });
    } else {
      proc.kill("SIGKILL");
    }
  } catch {
    // Ignore cleanup errors
  }
}

async function waitForCdpTarget(port, timeoutMs = 20000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const resp = await fetch(`http://127.0.0.1:${port}/json/list`);
      if (resp.ok) {
        const list = await resp.json();
        const pageTarget = list.find(
          (item) => item.type === "page" && item.webSocketDebuggerUrl
        );
        if (pageTarget) return pageTarget.webSocketDebuggerUrl;
      }
    } catch {
      // Retry
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(`Timed out waiting for CDP page target on port ${port}`);
}

class CdpClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.nextId = 1;
    this.pending = new Map();
    this.ready = new Promise((resolve, reject) => {
      const onOpen = () => {
        cleanup();
        resolve();
      };
      const onErr = (err) => {
        cleanup();
        reject(err instanceof Error ? err : new Error(String(err)));
      };
      const cleanup = () => {
        this.ws.removeEventListener("open", onOpen);
        this.ws.removeEventListener("error", onErr);
      };
      this.ws.addEventListener("open", onOpen);
      this.ws.addEventListener("error", onErr);
    });

    this.ws.addEventListener("message", (event) => {
      try {
        const msg = JSON.parse(String(event.data));
        if (typeof msg.id === "number" && this.pending.has(msg.id)) {
          const { resolve, reject } = this.pending.get(msg.id);
          this.pending.delete(msg.id);
          if (msg.error) {
            reject(new Error(`CDP ${msg.error.code}: ${msg.error.message}`));
          } else {
            resolve(msg.result);
          }
        }
      } catch {
        // Ignore unparseable messages
      }
    });
  }

  async send(method, params = {}) {
    await this.ready;
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  close() {
    try {
      this.ws.close();
    } catch {
      // Ignore
    }
  }
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function loadFontDataUris() {
  const readB64 = (name) =>
    fs.readFileSync(path.join(FONTS_DIR, name)).toString("base64");
  return {
    serifItalic: readB64("InstrumentSerif-Italic.ttf"),
    sans500: readB64("PlusJakartaSans-Medium.ttf"),
    sans600: readB64("PlusJakartaSans-SemiBold.ttf"),
    sans700: readB64("PlusJakartaSans-Bold.ttf"),
    sans800: readB64("PlusJakartaSans-ExtraBold.ttf")
  };
}

function renderMotifSvg(motif) {
  switch (motif) {
    case "coffee":
      return `
        <svg width="112" height="52" viewBox="0 0 112 52" fill="none" xmlns="http://www.w3.org/2000/svg">
          <path d="M48 12C48 9 51 8 51 5" stroke="#141B17" stroke-width="2" stroke-linecap="round"/>
          <path d="M56 12C56 8.5 59 7 59 3.5" stroke="#141B17" stroke-width="2" stroke-linecap="round"/>
          <path d="M64 12C64 9 67 8 67 5" stroke="#141B17" stroke-width="2" stroke-linecap="round"/>
          <path d="M38 18H74V29C74 37.8 66.8 43 56 43C45.2 43 38 37.8 38 29V18Z" fill="#141B17"/>
          <path d="M74 21H79C82.3 21 84.5 23.2 84.5 26.2C84.5 29.2 82.3 31.4 79 31.4H73" stroke="#141B17" stroke-width="2.6" stroke-linecap="round"/>
          <path d="M31 46H81" stroke="#141B17" stroke-width="2.6" stroke-linecap="round"/>
        </svg>
      `;
    case "deals":
      return `
        <svg width="124" height="52" viewBox="0 0 124 52" fill="none" xmlns="http://www.w3.org/2000/svg">
          <circle cx="62" cy="11" r="3" fill="#141B17"/>
          <path d="M35 39C35 24.1 47.1 13 62 13C76.9 13 89 24.1 89 39H35Z" fill="#141B17"/>
          <path d="M44 29C46 23 51 19 57 17.8" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round" opacity="0.65"/>
          <path d="M26 44H98" stroke="#141B17" stroke-width="2.8" stroke-linecap="round"/>
        </svg>
      `;
    case "late-night":
      return `
        <svg width="124" height="52" viewBox="0 0 124 52" fill="none" xmlns="http://www.w3.org/2000/svg">
          <path d="M41 12H71C71 21.5 64.2 28.5 56 28.5C47.8 28.5 41 21.5 41 12Z" fill="#141B17"/>
          <path d="M56 28.5V43" stroke="#141B17" stroke-width="2.6" stroke-linecap="round"/>
          <path d="M45 45H67" stroke="#141B17" stroke-width="2.6" stroke-linecap="round"/>
          <path d="M84 11C79.5 11.4 76 15.2 76 19.8C76 24.7 80 28.7 84.9 28.7C87.2 28.7 89.3 27.8 90.8 26.3C86.7 26 83.4 22.6 83.4 18.4C83.4 15.5 85 12.9 87.3 11.6C86.3 11.2 85.2 11 84 11Z" fill="#141B17"/>
        </svg>
      `;
    case "events":
      return `
        <svg width="152" height="52" viewBox="0 0 152 52" fill="none" xmlns="http://www.w3.org/2000/svg">
          <path d="M36 42C41 25 53 13 67 10C65 22 65 32 69 42H36Z" fill="#141B17"/>
          <path d="M68 42C71 26 80 17 92 14C90 25 90 34 94 42H68Z" fill="#141B17" opacity="0.88"/>
          <path d="M93 42C95 31 102 24 111 22C110 30 110 36 113 42H93Z" fill="#141B17" opacity="0.72"/>
          <path d="M24 44.5H128" stroke="#141B17" stroke-width="2.4" stroke-linecap="round"/>
        </svg>
      `;
    case "dining":
    default:
      return `
        <svg width="132" height="52" viewBox="0 0 132 52" fill="none" xmlns="http://www.w3.org/2000/svg">
          <path d="M55 9C55 6.8 57.5 6 57.5 3.5" stroke="#141B17" stroke-width="2" stroke-linecap="round"/>
          <path d="M66 9C66 6.2 68.5 5.2 68.5 2.5" stroke="#141B17" stroke-width="2" stroke-linecap="round"/>
          <path d="M77 9C77 6.8 79.5 6 79.5 3.5" stroke="#141B17" stroke-width="2" stroke-linecap="round"/>
          <path d="M40 22H92C92 34.2 81.5 42 66 42C50.5 42 40 34.2 40 22Z" fill="#141B17"/>
          <path d="M53 45H79" stroke="#141B17" stroke-width="2.6" stroke-linecap="round"/>
          <path d="M44 17L88 12" stroke="#141B17" stroke-width="2.2" stroke-linecap="round"/>
          <path d="M44 20.5L90 17" stroke="#141B17" stroke-width="2.2" stroke-linecap="round"/>
        </svg>
      `;
  }
}

function buildCardHtml(spec, fonts) {
  const isFiveGroups = spec.groups.length >= 5;
  const isFourGroups = spec.groups.length === 4;
  const groupPad = isFiveGroups ? "15px 24px" : isFourGroups ? "18px 24px" : "24px 26px";
  const groupGap = isFiveGroups ? "13px" : isFourGroups ? "16px" : "22px";
  const rowGap = isFiveGroups ? "12px" : isFourGroups ? "14px" : "18px";
  const badgeSize = isFiveGroups ? 40 : 44;
  const titleSize = isFiveGroups ? 17 : 18;
  const subSize = isFiveGroups ? 13 : 13.5;

  let globalRowIndex = 0;
  const groupsHtml = spec.groups
    .map((group, gIdx) => {
      const rowsHtml = group.rows
        .map((row) => {
          const rIdx = globalRowIndex++;
          const borderStyle = row.badge.border
            ? `border: 1.5px solid ${row.badge.border};`
            : "";
          return `
            <div class="row anim-row" data-row-idx="${rIdx}">
              <div class="row-left">
                <div class="badge" style="width:${badgeSize}px;height:${badgeSize}px;background:${row.badge.bg};color:${row.badge.fg};${borderStyle}">
                  ${escapeHtml(row.badge.text)}
                </div>
                <div class="row-copy">
                  <div class="row-title" style="font-size:${titleSize}px;">${escapeHtml(row.title)}</div>
                  <div class="row-sub" style="font-size:${subSize}px;">${escapeHtml(row.subtitle)}</div>
                </div>
              </div>
              <div class="row-stat">${escapeHtml(row.rightStat)}</div>
            </div>
          `;
        })
        .join("");

      return `
        <section class="group-card anim-group" data-group-idx="${gIdx}" style="padding:${groupPad};">
          <div class="group-anchor">
            <div class="group-eyebrow">${escapeHtml(group.eyebrow)}</div>
            <div class="group-label">${escapeHtml(group.label)}</div>
          </div>
          <div class="group-rows" style="gap:${rowGap};">
            ${rowsHtml}
          </div>
        </section>
      `;
    })
    .join("");

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<style>
  @font-face {
    font-family: 'Instrument Serif';
    font-style: italic;
    font-weight: 400;
    src: url("data:font/ttf;base64,${fonts.serifItalic}") format("truetype");
  }
  @font-face {
    font-family: 'Plus Jakarta Sans';
    font-style: normal;
    font-weight: 500;
    src: url("data:font/ttf;base64,${fonts.sans500}") format("truetype");
  }
  @font-face {
    font-family: 'Plus Jakarta Sans';
    font-style: normal;
    font-weight: 600;
    src: url("data:font/ttf;base64,${fonts.sans600}") format("truetype");
  }
  @font-face {
    font-family: 'Plus Jakarta Sans';
    font-style: normal;
    font-weight: 700;
    src: url("data:font/ttf;base64,${fonts.sans700}") format("truetype");
  }
  @font-face {
    font-family: 'Plus Jakarta Sans';
    font-style: normal;
    font-weight: 800;
    src: url("data:font/ttf;base64,${fonts.sans800}") format("truetype");
  }
  * {
    box-sizing: border-box;
    margin: 0;
    padding: 0;
  }
  html, body {
    width: ${CARD_W}px;
    height: ${CARD_H}px;
    background: #FFFFFF;
    color: #14181B;
    font-family: 'Plus Jakarta Sans', system-ui, sans-serif;
    overflow: hidden;
    -webkit-font-smoothing: antialiased;
  }
  .canvas {
    width: ${CARD_W}px;
    height: ${CARD_H}px;
    background: #FFFFFF;
    padding: 46px 52px 40px 52px;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
  }
  .header-block {
    display: flex;
    flex-direction: column;
  }
  .headline {
    font-family: 'Plus Jakarta Sans', system-ui, sans-serif;
    font-weight: 800;
    font-size: 59px;
    line-height: 1.05;
    letter-spacing: -0.036em;
    color: #111315;
  }
  .headline-accent {
    font-family: 'Instrument Serif', Georgia, serif;
    font-style: italic;
    font-weight: 400;
    font-size: 67px;
    letter-spacing: -0.015em;
    line-height: 0.92;
    vertical-align: baseline;
    padding-right: 5px;
    padding-left: 1px;
  }
  .divider-wrap {
    position: relative;
    height: 52px;
    margin-top: 14px;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .divider-line {
    position: absolute;
    left: 0;
    right: 0;
    top: 34px;
    height: 1.5px;
    background: linear-gradient(90deg, rgba(214,220,226,0) 0%, #CFD6DD 18%, #CFD6DD 82%, rgba(214,220,226,0) 100%);
    transform-origin: center center;
  }
  .divider-icon {
    position: relative;
    z-index: 2;
    background: #FFFFFF;
    padding: 0 18px;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .groups-stack {
    display: flex;
    flex-direction: column;
    gap: ${groupGap};
    flex: 1;
    justify-content: center;
    padding: 8px 0;
  }
  .group-card {
    background: #FFFFFF;
    border: 1.5px solid #EAECEF;
    border-radius: 20px;
    box-shadow: 0 1px 3px rgba(17, 19, 21, 0.025);
    display: flex;
    flex-direction: row;
    align-items: flex-start;
  }
  .group-anchor {
    width: 118px;
    flex-shrink: 0;
    padding-top: 2px;
    padding-right: 12px;
  }
  .group-eyebrow {
    font-size: 11px;
    font-weight: 600;
    letter-spacing: 0.07em;
    color: #9AA1A9;
    text-transform: uppercase;
    line-height: 1.25;
  }
  .group-label {
    margin-top: 2px;
    font-size: 16.5px;
    font-weight: 800;
    letter-spacing: -0.02em;
    color: #14181B;
    line-height: 1.18;
  }
  .group-rows {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
  }
  .row {
    display: flex;
    flex-direction: row;
    align-items: center;
    justify-content: space-between;
    gap: 14px;
  }
  .row-left {
    display: flex;
    flex-direction: row;
    align-items: center;
    gap: 14px;
    min-width: 0;
    flex: 1;
  }
  .badge {
    border-radius: 11px;
    flex-shrink: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    font-weight: 800;
    font-size: 14px;
    letter-spacing: -0.02em;
  }
  .row-copy {
    min-width: 0;
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: 1px;
  }
  .row-title {
    font-weight: 700;
    color: #14181B;
    letter-spacing: -0.015em;
    line-height: 1.22;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .row-sub {
    font-weight: 500;
    color: #7B848E;
    line-height: 1.25;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .row-stat {
    font-size: 15px;
    font-weight: 600;
    color: #2E343B;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
    flex-shrink: 0;
  }
  .footer-bar {
    display: flex;
    flex-direction: row;
    align-items: center;
    justify-content: space-between;
    padding-top: 8px;
  }
  .footer-cta {
    font-size: 15px;
    font-weight: 500;
    color: #525B65;
    letter-spacing: -0.01em;
  }
  .brand-pill {
    position: relative;
    overflow: hidden;
    display: inline-flex;
    align-items: center;
    gap: 9px;
    background: #141B17;
    color: #FFFFFF;
    border-radius: 999px;
    padding: 9px 18px 9px 12px;
    font-size: 16px;
    font-weight: 700;
    letter-spacing: -0.015em;
    box-shadow: 0 4px 12px rgba(20, 27, 23, 0.14);
  }
  .brand-sheen {
    position: absolute;
    top: -40%;
    left: -60%;
    width: 45%;
    height: 180%;
    background: linear-gradient(90deg, transparent, rgba(255,255,255,0.22), transparent);
    transform: rotate(22deg);
    pointer-events: none;
  }
</style>
</head>
<body>
  <div class="canvas">
    <div class="header-block">
      <h1 class="headline anim-headline">
        ${escapeHtml(spec.titlePrefix)}<span class="headline-accent">${escapeHtml(spec.titleAccent)}</span>${escapeHtml(spec.titleSuffix)}<br/>
        ${escapeHtml(spec.titleLine2)}
      </h1>
      <div class="divider-wrap">
        <div class="divider-line anim-line"></div>
        <div class="divider-icon anim-icon">${renderMotifSvg(spec.motif)}</div>
      </div>
    </div>

    <div class="groups-stack">
      ${groupsHtml}
    </div>

    <div class="footer-bar anim-footer">
      <div class="footer-cta">${escapeHtml(spec.footerCta)}</div>
      <div class="brand-pill">
        <div class="brand-sheen anim-sheen"></div>
        <svg width="22" height="22" viewBox="0 0 64 64" fill="none" aria-hidden="true">
          <path d="M32 55C30.9 55 29.9 54.3 28.8 52.8C22.8 45.0 14.2 37.0 14.2 26.4A17.8 17.8 0 1 1 49.8 26.4C49.8 37.0 41.2 45.0 35.2 52.8C34.1 54.3 33.1 55 32 55Z" fill="#EA4B8C"/>
          <path d="M24.2 17.6A1.6 1.6 0 0 1 27.4 17.6V24.4A1.5 1.5 0 0 0 30.4 24.4V17.6A1.6 1.6 0 0 1 33.6 17.6V24.4A1.5 1.5 0 0 0 36.6 24.4V17.6A1.6 1.6 0 0 1 39.8 17.6V26.0C39.8 29.9 37.3 32.3 34.1 32.8V43.1A2.1 2.1 0 0 1 29.9 43.1V32.8C26.7 32.3 24.2 29.9 24.2 26.0Z" fill="#FFFDF9"/>
        </svg>
        <span>wheresgood.food</span>
      </div>
    </div>
  </div>
  <script>
    (function() {
      const clamp01 = (v) => Math.max(0, Math.min(1, v));
      const easeOutCubic = (x) => 1 - Math.pow(1 - clamp01(x), 3);

      const headline = document.querySelector('.anim-headline');
      const line = document.querySelector('.anim-line');
      const icon = document.querySelector('.anim-icon');
      const groups = Array.from(document.querySelectorAll('.anim-group'));
      const rows = Array.from(document.querySelectorAll('.anim-row'));
      const footer = document.querySelector('.anim-footer');
      const sheen = document.querySelector('.anim-sheen');

      window.seek = function(t) {
        const pHead = easeOutCubic(t / 0.42);
        if (headline) {
          headline.style.opacity = String(pHead);
          headline.style.transform = 'translate3d(0,' + ((1 - pHead) * 16).toFixed(2) + 'px,0)';
        }

        const pLine = easeOutCubic((t - 0.14) / 0.34);
        if (line) {
          line.style.transform = 'scaleX(' + pLine.toFixed(4) + ')';
          line.style.opacity = String(pLine);
        }

        const pIcon = easeOutCubic((t - 0.22) / 0.28);
        if (icon) {
          icon.style.opacity = String(pIcon);
          icon.style.transform = 'translate3d(0,' + ((1 - pIcon) * 6).toFixed(2) + 'px,0) scale(' + (0.94 + 0.06 * pIcon).toFixed(4) + ')';
        }

        groups.forEach((g, idx) => {
          const start = 0.34 + idx * 0.18;
          const pG = easeOutCubic((t - start) / 0.32);
          g.style.opacity = String(pG);
          g.style.transform = 'translate3d(0,' + ((1 - pG) * 10).toFixed(2) + 'px,0)';
        });

        rows.forEach((r, idx) => {
          const start = 0.42 + idx * 0.095;
          const pR = easeOutCubic((t - start) / 0.32);
          r.style.opacity = String(pR);
          r.style.transform = 'translate3d(0,' + ((1 - pR) * 12).toFixed(2) + 'px,0)';
        });

        const pFoot = easeOutCubic((t - 1.78) / 0.38);
        if (footer) {
          footer.style.opacity = String(pFoot);
          footer.style.transform = 'translate3d(0,' + ((1 - pFoot) * 10).toFixed(2) + 'px,0)';
        }

        const pSheen = clamp01((t - 2.15) / 0.65);
        if (sheen) {
          if (pSheen <= 0 || pSheen >= 1) {
            sheen.style.opacity = '0';
          } else {
            sheen.style.opacity = '1';
            sheen.style.left = (-60 + pSheen * 210).toFixed(1) + '%';
          }
        }
      };

      window.seek(3.2);
    })();
  </script>
</body>
</html>`;
}

async function renderSheetMedia(cdp, spec, fonts, ffmpegInfo) {
  const html = buildCardHtml(spec, fonts);
  const pngPath = path.join(OUT_DIR, `${spec.slug}.png`);
  const mp4Path = path.join(OUT_DIR, `${spec.slug}.mp4`);

  // 1. Retina PNG (2160 x 2700)
  await cdp.send("Emulation.setDeviceMetricsOverride", {
    width: CARD_W,
    height: CARD_H,
    deviceScaleFactor: 2,
    mobile: false
  });
  const { frameTree } = await cdp.send("Page.getFrameTree");
  await cdp.send("Page.setDocumentContent", {
    frameId: frameTree.frame.id,
    html
  });
  await cdp.send("Runtime.evaluate", {
    expression: "document.fonts.ready.then(() => { window.seek(3.2); return true; })",
    awaitPromise: true
  });
  await new Promise((r) => setTimeout(r, 80));

  const shot2x = await cdp.send("Page.captureScreenshot", { format: "png" });
  fs.writeFileSync(pngPath, Buffer.from(shot2x.data, "base64"));

  // 2. X-native looping MP4 (1080 x 1350, 30fps, 6.0s)
  await cdp.send("Emulation.setDeviceMetricsOverride", {
    width: CARD_W,
    height: CARD_H,
    deviceScaleFactor: 1,
    mobile: false
  });
  await cdp.send("Runtime.evaluate", {
    expression: "window.seek(0);",
    awaitPromise: false
  });

  const videoArgs =
    ffmpegInfo.codec === "libx264"
      ? [
          "-c:v",
          "libx264",
          "-profile:v",
          "high",
          "-level",
          "4.1",
          "-pix_fmt",
          "yuv420p",
          "-crf",
          "17",
          "-preset",
          "medium"
        ]
      : ["-c:v", ffmpegInfo.codec, "-pix_fmt", "yuv420p", "-b:v", "2800k"];

  const ffArgs = [
    "-y",
    "-f",
    "image2pipe",
    "-vcodec",
    "png",
    "-framerate",
    String(FPS),
    "-i",
    "pipe:0",
    "-f",
    "lavfi",
    "-i",
    "anullsrc=channel_layout=stereo:sample_rate=44100",
    ...videoArgs,
    "-c:a",
    "aac",
    "-b:a",
    "64k",
    "-shortest",
    "-movflags",
    "+faststart",
    mp4Path
  ];

  const ffProc = spawn(ffmpegInfo.bin, ffArgs, {
    stdio: ["pipe", "ignore", "pipe"],
    windowsHide: true
  });

  let ffStderr = "";
  ffProc.stderr.on("data", (d) => {
    ffStderr += d.toString();
  });

  const ffDone = new Promise((resolve, reject) => {
    ffProc.on("error", reject);
    ffProc.on("close", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`ffmpeg exited ${code}: ${ffStderr.slice(-600)}`));
    });
  });

  for (let frame = 0; frame < TOTAL_FRAMES; frame++) {
    const t = frame / FPS;
    await cdp.send("Runtime.evaluate", {
      expression: `window.seek(${t.toFixed(4)});`,
      awaitPromise: false
    });
    const frameShot = await cdp.send("Page.captureScreenshot", { format: "png" });
    const buf = Buffer.from(frameShot.data, "base64");
    const ok = ffProc.stdin.write(buf);
    if (!ok) {
      await new Promise((resolve) => ffProc.stdin.once("drain", resolve));
    }
  }

  ffProc.stdin.end();
  await ffDone;

  return { pngPath, mp4Path };
}

function buildPlaybookMarkdown(items) {
  const scheduleHints = {
    "most-cited": "Tue Dec 8, 8:30 AM AEDT (morning coffee & lunch planning peak)",
    events: "Tue Dec 8, 12:30 PM AEDT (midday social planning before Tuesday parties)",
    deals: "Wed Dec 9, 11:30 AM AEDT (pre-lunch & early-dinner deal hunt)",
    coffee: "Thu Dec 10, 7:45 AM AEDT (morning caffeine scroll before keynotes)",
    "late-night": "Thu Dec 10, 8:30 PM AEDT (post-poster & post-party feed hunt)"
  };

  const sections = items
    .map(({ spec, copy, pngPath, mp4Path }) => {
      const shareUrl = `https://wheresgood.food/sheets?preset=${spec.id}`;
      return [
        `## ${spec.slug}`,
        `- **Recommended Slot:** ${scheduleHints[spec.id] || "NeurIPS Week Peak"}`,
        `- **Primary Attachment (MP4 autoplay video):** \`${mp4Path}\``,
        `- **Retina PNG (fallback / thread reply):** \`${pngPath}\``,
        `- **Interactive Share URL:** ${shareUrl}`,
        "",
        "### Main Post (zero outbound link for max X reach)",
        "```text",
        copy.mainPost,
        "```",
        "",
        "### Immediate Self-Reply (drop link right after posting)",
        "```text",
        copy.selfReply,
        "```",
        "",
        "### Alternate Spicier Hook (A/B test or quote-tweet)",
        "```text",
        copy.altHook,
        "```",
        ""
      ].join("\n");
    })
    .join("\n---\n\n");

  return [
    "# wheresgood.food — NeurIPS 2026 X Viral Media Pack",
    "",
    "Why these format like `@Sybiliooo` (`whosin.town` — 325K views, 424 bookmarks):",
    "1. **Upload the `.mp4` directly** — X renders a 6-second 1080×1350 H.264 MP4 (with silent AAC audio) as an auto-playing, looping visual card with a muted speaker badge, boosting dwell time while attendees read the list.",
    "2. **Keep the main post link-free** and paste the `wheresgood.food/sheets?preset=...` link in your immediate self-reply so X doesn't throttle reach.",
    "3. **Keep the `\"so far\"` reply hook** (`Drop what we missed in replies`) — food debates generate replies & quote-tweets, and every recommendation feeds straight back into `venues_master.json`.",
    "",
    "---",
    "",
    sections
  ].join("\n");
}

async function main() {
  const browserPath = findBrowserExecutable();
  if (!browserPath) {
    throw new Error("Could not find Chromium/Chrome/Edge executable.");
  }
  const ffmpegInfo = findH264Ffmpeg();
  if (!ffmpegInfo) {
    throw new Error("Could not find an FFmpeg binary with H.264 support.");
  }

  console.log(`Browser: ${browserPath}`);
  console.log(`FFmpeg:  ${ffmpegInfo.bin} (${ffmpegInfo.codec})`);

  fs.mkdirSync(OUT_DIR, { recursive: true });

  const rawSydney = JSON.parse(
    fs.readFileSync(path.join(ROOT_DIR, "data", "venues_master.json"), "utf8")
  );
  const enrSydney = JSON.parse(
    fs.readFileSync(
      path.join(ROOT_DIR, "data", "enriched_media_and_events.json"),
      "utf8"
    )
  );
  const sydneyBundle = {
    city: "sydney",
    venues: rawSydney.venues.map((v) => ({
      ...v,
      city: "sydney",
      business_status:
        enrSydney.venues?.[v.id]?.business_status ||
        v.business_status ||
        "OPERATIONAL",
      walk_min: v.walk_min ?? 0,
      citations: v.citations ?? 0,
      hours_schedule: enrSydney.venues?.[v.id]?.hours_schedule
    })),
    lastSyncedLabel: rawSydney.last_synced_label || "Dec 7, 2026",
    threadCount: rawSydney.thread_count || 56,
    realEvents: enrSydney.real_neurips_events || []
  };

  const fonts = loadFontDataUris();
  const port = await getFreePort();
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "wg-viral-"));

  const chromeProc = spawn(
    browserPath,
    [
      "--headless=new",
      "--disable-gpu",
      "--no-sandbox",
      "--no-first-run",
      "--no-default-browser-check",
      `--remote-debugging-port=${port}`,
      `--user-data-dir=${userDataDir}`,
      "about:blank"
    ],
    { stdio: "ignore", windowsHide: true }
  );

  let cdp = null;
  try {
    const wsUrl = await waitForCdpTarget(port);
    cdp = new CdpClient(wsUrl);
    await cdp.send("Page.enable");
    await cdp.send("Runtime.enable");

    const rendered = [];
    for (const preset of VIRAL_SHEET_PRESETS) {
      const spec = buildViralSheet(preset.id, sydneyBundle);
      console.log(`Rendering ${spec.slug} (${spec.rowCount} rows, ${spec.groups.length} groups)...`);
      const { pngPath, mp4Path } = await renderSheetMedia(
        cdp,
        spec,
        fonts,
        ffmpegInfo
      );
      const copy = buildViralTweetCopy(
        spec,
        `https://wheresgood.food/sheets?preset=${spec.id}`
      );
      rendered.push({ spec, copy, pngPath, mp4Path });
      console.log(`  -> PNG: ${path.basename(pngPath)} (${(fs.statSync(pngPath).size / 1024).toFixed(0)} KB)`);
      console.log(`  -> MP4: ${path.basename(mp4Path)} (${(fs.statSync(mp4Path).size / 1024).toFixed(0)} KB)`);
    }

    const playbookPath = path.join(OUT_DIR, "X_POST_COPY.md");
    fs.writeFileSync(playbookPath, buildPlaybookMarkdown(rendered), "utf8");
    console.log(`Playbook written to ${playbookPath}`);
  } finally {
    if (cdp) cdp.close();
    killProcessTree(chromeProc);
    try {
      fs.rmSync(userDataDir, { recursive: true, force: true });
    } catch {
      // Ignore temp cleanup failures
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
