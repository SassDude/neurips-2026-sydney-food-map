import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const FULLSTACK_DIR = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  ".."
);

// Valid 1x1 transparent PNG bytes
const TINY_PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

function findBrowserExecutable() {
  const candidates = [
    process.env.E2E_BROWSER_PATH,
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser"
  ].filter(Boolean);

  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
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
    // Ignore errors on already-exited processes
  }
}

async function waitForHttpOk(url, timeoutMs = 30000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const resp = await fetch(url);
      if (resp.ok) return;
    } catch {
      // Retry until ready
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Timed out waiting for ${url}`);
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
            reject(
              new Error(`CDP ${msg.error.code}: ${msg.error.message}`)
            );
          } else {
            resolve(msg.result);
          }
        }
      } catch {
        // Ignore unparseable messages
      }
    });
  }

  async connect() {
    await this.ready;
    await this.send("Page.enable");
    await this.send("Runtime.enable");
  }

  send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = this.nextId++;
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async evalJs(expression) {
    const res = await this.send("Runtime.evaluate", {
      expression,
      awaitPromise: true,
      returnByValue: true
    });
    if (res?.exceptionDetails) {
      const text =
        res.exceptionDetails.exception?.description ||
        res.exceptionDetails.text ||
        "Runtime evaluation error";
      throw new Error(text);
    }
    return res?.result?.value;
  }

  async waitFor(fnExpr, timeoutMs = 15000, label = fnExpr) {
    const deadline = Date.now() + timeoutMs;
    let lastErr = null;
    while (Date.now() < deadline) {
      try {
        const val = await this.evalJs(`Boolean((${fnExpr})())`);
        if (val) return;
      } catch (err) {
        lastErr = err;
      }
      await new Promise((r) => setTimeout(r, 120));
    }
    throw new Error(
      `Timed out after ${timeoutMs}ms waiting for: ${label}${lastErr ? ` (${lastErr.message})` : ""}`
    );
  }

  async navigate(url) {
    const sameDoc = await this.evalJs(`(() => {
      window.__wgNavSentinel = 1;
      try {
        const cur = new URL(window.location.href);
        const nxt = new URL(${JSON.stringify(url)}, window.location.href);
        return cur.origin === nxt.origin && cur.pathname === nxt.pathname && cur.search === nxt.search && cur.hash === nxt.hash;
      } catch {
        return false;
      }
    })()`).catch(() => false);
    if (sameDoc) {
      await this.send("Page.reload", { ignoreCache: false });
    } else {
      await this.send("Page.navigate", { url });
    }
    await this.waitFor(
      `() => !window.__wgNavSentinel && document.readyState === 'complete' && Boolean(document.querySelector('h1')) && Object.keys(document.querySelector('header button') || {}).some((k) => k.startsWith('__reactProps$') || k.startsWith('__reactFiber$'))`,
      20000,
      `navigation to ${url}`
    );
  }

  close() {
    try {
      this.ws.close();
    } catch {
      // Ignore close error
    }
  }
}

async function launchBrowserAndConnect(port) {
  const exe = findBrowserExecutable();
  if (!exe) {
    throw new Error(
      "No Chromium/Edge executable found. Set E2E_BROWSER_PATH to run E2E browser smoke tests."
    );
  }
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "wg-e2e-"));
  const proc = spawn(
    exe,
    [
      "--headless=new",
      "--disable-gpu",
      "--no-first-run",
      "--no-default-browser-check",
      "--disable-extensions",
      "--remote-debugging-port=0",
      "--window-size=1280,900",
      `--user-data-dir=${userDataDir}`,
      "about:blank"
    ],
    { stdio: ["ignore", "pipe", "pipe"], windowsHide: true }
  );

  let stderrBuf = "";
  const devPort = await new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error(`Timed out waiting for DevTools port: ${stderrBuf}`)),
      15000
    );
    const onData = (chunk) => {
      stderrBuf += chunk.toString("utf8");
      const m = stderrBuf.match(/DevTools listening on ws:\/\/[^:]+:(\d+)\//);
      if (m) {
        clearTimeout(timer);
        resolve(Number(m[1]));
      }
    };
    proc.stderr.on("data", onData);
    proc.stdout.on("data", onData);
    proc.on("exit", (code) => {
      clearTimeout(timer);
      reject(new Error(`Browser exited prematurely (${code}): ${stderrBuf}`));
    });
  });

  const targetsResp = await fetch(`http://127.0.0.1:${devPort}/json/list`);
  const targets = await targetsResp.json();
  const pageTarget = targets.find(
    (t) => t.type === "page" && t.webSocketDebuggerUrl
  );
  if (!pageTarget) {
    throw new Error("Could not locate DevTools page target WebSocket URL.");
  }

  const client = new CdpClient(pageTarget.webSocketDebuggerUrl);
  await client.connect();
  return {
    client,
    cleanup: () => {
      client.close();
      killProcessTree(proc);
      try {
        fs.rmSync(userDataDir, { recursive: true, force: true });
      } catch {
        // Ignore locked Windows profile files briefly on shutdown
      }
    }
  };
}

async function run() {
  const buildIdPath = path.join(FULLSTACK_DIR, ".next", "BUILD_ID");
  assert.ok(
    fs.existsSync(buildIdPath),
    "Run `npm --prefix fullstack run build` before `test:e2e`."
  );

  const port = await getFreePort();
  const baseUrl = `http://127.0.0.1:${port}`;
  const nextBin = path.join(
    FULLSTACK_DIR,
    "node_modules",
    "next",
    "dist",
    "bin",
    "next"
  );

  const serverProc = spawn(
    process.execPath,
    [nextBin, "start", "-H", "127.0.0.1", "-p", String(port)],
    {
      cwd: FULLSTACK_DIR,
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true
    }
  );

  let browserSession = null;
  try {
    await waitForHttpOk(baseUrl, 30000);
    browserSession = await launchBrowserAndConnect(port);
    const { client } = browserSession;

    // Reset clean origin storage before running user flows
    await client.navigate(baseUrl);
    await client.evalJs(`(() => { localStorage.clear(); })()`);
    await client.navigate(baseUrl);

    // 1 & 2. Review + Photo + Standout Dish + Wait Tier updates RestaurantBench & Go-Again triggers Save-to-List
    console.log("[1/8] Testing Review + Photo + Dish + Wait Tier -> Bench & Go-Again Save-to-List...");
    const openedVenue = await client.evalJs(`(() => {
      const card = document.querySelector('article[data-venue-card="true"]');
      if (!card) throw new Error('No venue card rendered');
      const name = card.querySelector('h3')?.textContent?.trim();
      const trigger = card.querySelector('button[data-venue-open="true"]') || card.querySelector('h3 button');
      if (!trigger) throw new Error('No venue open button rendered inside card heading');
      trigger.click();
      return name;
    })()`);
    await client.waitFor(
      `() => [...document.querySelectorAll('[role="dialog"][aria-modal="true"]')].some(d => (d.getAttribute('aria-label') || (d.getAttribute('aria-labelledby') ? document.getElementById(d.getAttribute('aria-labelledby'))?.textContent : '') || '').trim() === ${JSON.stringify(openedVenue)})`,
      8000,
      "VenueSheet dialog open"
    );

    await client.evalJs(`(() => {
      const dlg = document.querySelector('[role="dialog"][aria-modal="true"]');
      const reviewsTab = [...(dlg?.querySelectorAll('[role="tab"]') || [])].find((t) =>
        (t.textContent || '').includes('Reviews')
      );
      reviewsTab?.click();
    })()`);
    await client.waitFor(
      `() => Boolean(document.querySelector('[role="dialog"][aria-modal="true"] button[aria-label="5 stars"]'))`,
      8000,
      "VenueSheet Reviews tab check-in form"
    );

    await client.evalJs(`(() => {
      const dlg = document.querySelector('[role="dialog"][aria-modal="true"]');
      if (!dlg) throw new Error('VenueSheet modal dialog missing');
      const starBtn = dlg.querySelector('button[aria-label="5 stars"]');
      if (!starBtn) throw new Error('5 stars button missing');
      starBtn.click();
      const ta = dlg.querySelector('textarea');
      if (!ta) throw new Error('Review textarea missing');
      const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set;
      setter.call(ta, 'Unreal broth and crispy edges — essential NeurIPS dinner!');
      ta.dispatchEvent(new Event('input', { bubbles: true }));

      const goAgainBtn = [...dlg.querySelectorAll('button')].find(b => b.textContent.includes('Would Go Again'));
      goAgainBtn?.click();

      const dishInp = dlg.querySelector('input[placeholder*="Char Kway Teow"]');
      if (!dishInp) throw new Error('Dish input missing');
      const inpSetter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
      inpSetter.call(dishInp, 'Wagyu Skewer');
      dishInp.dispatchEvent(new Event('input', { bubbles: true }));
      const addDishBtn = [...dlg.querySelectorAll('button')].find(b => b.textContent.trim() === '+ Dish');
      addDishBtn?.click();

      const waitBtn = [...dlg.querySelectorAll('button')].find(b => b.textContent.trim() === 'Walk-in');
      waitBtn?.click();

      // Upload valid 1x1 PNG file via DataTransfer
      const b64 = ${JSON.stringify(TINY_PNG_BASE64)};
      const bin = atob(b64);
      const arr = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
      const file = new File([arr], 'dish.png', { type: 'image/png' });
      const dt = new DataTransfer();
      dt.items.add(file);
      const fileInp = dlg.querySelector('input[type="file"][accept*="image"]');
      if (!fileInp) throw new Error('Photo file input missing');
      fileInp.files = dt.files;
      fileInp.dispatchEvent(new Event('change', { bubbles: true }));
    })()`);

    await client.waitFor(
      `() => Boolean(document.querySelector('[role="dialog"][aria-modal="true"] img[alt="Review photo preview"]'))`,
      8000,
      "photo preview thumbnail"
    );

    await client.evalJs(`(() => {
      const dlg = document.querySelector('[role="dialog"][aria-modal="true"]');
      const subBtn = dlg.querySelector('button[type="submit"]');
      subBtn?.click();
    })()`);

    await client.waitFor(
      `() => {
        const dlg = document.querySelector('[role="dialog"][aria-modal="true"]');
        if (!dlg) return false;
        const txt = dlg.textContent || '';
        return txt.includes('Diner Reviews (1)') &&
          txt.includes('Wagyu Skewer') &&
          Boolean(dlg.querySelector('img[alt^="Photo by"]')) &&
          txt.includes("Glad you'd go back! Save");
      }`,
      10000,
      "Diner review, dish tag, photo & Save-to-List prompt"
    );

    console.log("[2/8] Verifying Save-to-List flow from Would Go Again prompt...");
    await client.evalJs(`(() => {
      const dlg = document.querySelector('[role="dialog"][aria-modal="true"]');
      const newListBtn = [...dlg.querySelectorAll('button')].find(b => b.textContent.includes('+ Create') && b.textContent.includes('Would Go Again'));
      newListBtn?.click();
    })()`);
    await client.waitFor(
      `() => (document.querySelector('[role="dialog"][aria-modal="true"]')?.textContent || '').includes('Saved ') && (document.querySelector('[role="dialog"][aria-modal="true"]')?.textContent || '').includes('into new list')`,
      8000,
      "Would Go Again list created"
    );
    await client.evalJs(`document.querySelector('button[aria-label="Close venue details"]')?.click()`);
    console.log(`   PASS (${openedVenue})`);

    // 3. Post-Visit Review Prompt -> tap 5★ -> opens VenueSheet on review form
    console.log("[3/8] Testing Post-Visit Review Prompt -> 5-star quick rating...");
    await client.evalJs(`(() => {
      const passportBtn = [...document.querySelectorAll('nav button, button')].find(b => (b.textContent || '').trim().startsWith('My places'));
      passportBtn?.click();
    })()`);
    await client.waitFor(
      `() => Boolean([...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'Test Prompt'))`,
      8000,
      "Passport Test Prompt button"
    );
    await client.evalJs(`(() => {
      const btn = [...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'Test Prompt');
      btn?.click();
    })()`);
    await client.waitFor(
      `() => document.body.textContent.includes('Post-Visit Review Prompt')`,
      8000,
      "Post-Visit Review Prompt banner"
    );
    await client.evalJs(`(() => {
      const star5 = [...document.querySelectorAll('button')].find(b => b.textContent.trim() === '5★');
      star5?.click();
    })()`);
    await client.waitFor(
      `() => Boolean(document.querySelector('[role="dialog"][aria-modal="true"]')) && (document.querySelector('[role="dialog"][aria-modal="true"]')?.textContent || '').includes('5 · Must Visit')`,
      8000,
      "VenueSheet opened with 5 stars preselected"
    );
    await client.evalJs(`document.querySelector('button[aria-label="Close venue details"]')?.click()`);
    console.log("   PASS");

    // 4. "For You" tab + "Not for me" (thumbs down) + Budget Lock filter
    console.log("[4/8] Testing For You tab + 'Not for me' + Budget Lock...");
    await client.evalJs(`(() => {
      const exploreBtn = [...document.querySelectorAll('nav button')].find(b => (b.textContent || '').includes('Explore'));
      exploreBtn?.click();
    })()`);
    await client.waitFor(
      `() => Boolean([...document.querySelectorAll('[role="tab"]')].find(b => b.textContent.includes('For You')))`,
      8000,
      "For You tab"
    );
    await client.evalJs(`(() => {
      const tab = [...document.querySelectorAll('[role="tab"]')].find(b => b.textContent.includes('For You'));
      tab?.click();
    })()`);
    await client.waitFor(
      `() => Boolean(document.querySelector('[role="tabpanel"][aria-labelledby="explore-tab-for_you"] select')) && document.body.textContent.includes("Show more of")`,
      8000,
      "For You cuisine preference panel"
    );
    const hiddenName = await client.evalJs(`(() => {
      const btn = document.querySelector('button[aria-label^="Not for me:"]');
      if (!btn) throw new Error('No Not for me button rendered in For You');
      const name = btn.getAttribute('aria-label').replace('Not for me: ', '').trim();
      btn.click();
      return name;
    })()`);
    await client.waitFor(
      `() => (JSON.parse(localStorage.getItem('wg_disliked') || '[]')).length >= 1 && document.body.textContent.includes('Reset hidden (')`,
      8000,
      "Not for me persisted to wg_disliked"
    );
    await client.evalJs(`(() => {
      const capBtn = [...document.querySelectorAll('button')].find(
        b => b.textContent.trim() === '≤ $$' && b.parentElement?.textContent?.includes('≤ $$$')
      );
      capBtn?.click();
    })()`);
    await client.waitFor(
      `() => JSON.parse(localStorage.getItem('wg_taste_prefs') || '{}').maxPrice === '$$'`,
      8000,
      "Budget lock persisted"
    );
    console.log(`   PASS (hid ${hiddenName})`);

    // 5. Food Wrapped / Passport PNG (/api/og?mode=passport) & Service Worker (/sw.js)
    console.log("[5/8] Testing Shareable Food Wrapped card + /sw.js...");
    await client.evalJs(`(() => {
      const passportBtn = [...document.querySelectorAll('nav button, button')].find(b => (b.textContent || '').trim().startsWith('My places'));
      passportBtn?.click();
    })()`);
    await client.waitFor(
      `() => Boolean([...document.querySelectorAll('button')].find(b => b.textContent.includes('Share Wrapped')))`,
      8000,
      "Share Wrapped button"
    );
    await client.evalJs(`(() => {
      const btn = [...document.querySelectorAll('button')].find(b => b.textContent.includes('Share Wrapped'));
      btn?.click();
    })()`);
    await client.waitFor(
      `() => {
        const img = document.querySelector('img[alt="Sydney Food Wrapped summary card"]');
        return Boolean(img && img.complete && img.naturalWidth === 1200 && img.naturalHeight === 630);
      }`,
      15000,
      "1200x630 Food Wrapped PNG rendered"
    );
    const swStatus = await client.evalJs(`(async () => {
      const r = await fetch('/sw.js');
      const txt = await r.text();
      return { status: r.status, hasOpenReview: txt.includes('OPEN_REVIEW_PROMPT') };
    })()`);
    assert.equal(swStatus.status, 200);
    assert.equal(swStatus.hasOpenReview, true);
    console.log("   PASS");

    // 6. Shared Meal Invite (?shared_meal=single-o&host=Ada&dishes=Flat+White)
    console.log("[6/8] Testing Shared Meal Invite deep-link confirmation...");
    await client.navigate(`${baseUrl}/?shared_meal=single-o&host=Ada&dishes=Flat%20White`);
    await client.waitFor(
      `() => document.body.textContent.includes('@Ada tagged a meal with you at Single O')`,
      10000,
      "Shared Meal Invite banner"
    );
    await client.evalJs(`(() => {
      const btn = [...document.querySelectorAll('button')].find(b => b.textContent.includes('Confirm I Ate Here'));
      btn?.click();
    })()`);
    await client.waitFor(
      `() => {
        const dlg = [...document.querySelectorAll('[role="dialog"][aria-modal="true"]')].find(d => (d.getAttribute('aria-label') || (d.getAttribute('aria-labelledby') ? document.getElementById(d.getAttribute('aria-labelledby'))?.textContent : '') || '').trim() === 'Single O');
        return Boolean(dlg && (dlg.textContent || '').includes('@Ada'));
      }`,
      8000,
      "Confirmed Shared Meal opens Single O with @Ada"
    );
    console.log("   PASS");

    // 7. Scrolled Mobile Viewport Modal Hit-Testing & Dismissal (iOS Safari regression) + Mobile Carousel check
    console.log("[7/8] Testing scrolled 390x844 mobile viewport Carousel & CalendarSyncModal dismissal...");
    await client.send("Emulation.setDeviceMetricsOverride", {
      width: 390,
      height: 844,
      deviceScaleFactor: 2,
      mobile: true
    });
    try {
      await client.navigate(`${baseUrl}`);
      await client.waitFor(
        `() => Boolean(document.querySelector('header')) && !document.querySelector('[role="dialog"][aria-modal="true"]')`,
        10000,
        "Mobile header ready with no stale modal open"
      );
      const mobileCarouselHeight = await client.evalJs(`(() => {
        const el = document.querySelector('[aria-label="Food Decider Carousel"]');
        return el ? el.getBoundingClientRect().height : 0;
      })()`);
      if (!(mobileCarouselHeight > 100)) {
        throw new Error(`Expected Food Decider Carousel visible immediately on mobile, got height=${mobileCarouselHeight}`);
      }
      await client.evalJs(`window.scrollTo(0, 600)`);
      await client.waitFor(
        `() => window.scrollY > 0`,
        5000,
        "Mobile page scrolled past 0"
      );

      const openCalModal = async () => {
        const clicked = await client.evalJs(`(async () => {
          const findCalBtn = () => [...document.querySelectorAll('header button')].find((b) => {
            const t = (b.textContent || '').replace(/\\s+/g, ' ').trim();
            return t === 'Sync Cal' || t === 'Cal' || t.startsWith('Cal (') || t.includes('Sync Cal');
          });
          let btn = findCalBtn();
          if (btn && btn.getBoundingClientRect().height === 0) {
            const toggle = document.querySelector('header button[aria-label="More header tools"]');
            if (toggle instanceof HTMLElement && toggle.getBoundingClientRect().height > 0) {
              toggle.click();
              await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
              btn = findCalBtn();
            }
          }
          if (!btn) return false;
          btn.click();
          return true;
        })()`);
        if (!clicked) {
          throw new Error("Could not find header Calendar sync button on mobile viewport");
        }
        await client.waitFor(
          `() => {
            const dlg = document.querySelector('[role="dialog"][aria-label="Sync Calendar"]');
            return Boolean(dlg && dlg.parentElement === document.body);
          }`,
          5000,
          "CalendarSyncModal portaled to document.body"
        );
      };

      const waitCalClosed = async () => {
        await client.waitFor(
          `() => !document.querySelector('[role="dialog"][aria-label="Sync Calendar"]')`,
          5000,
          "CalendarSyncModal closed"
        );
      };

      // 7a. Dismiss CalendarSyncModal via "Done" button while verifying html overflow is untouched
      await openCalModal();
      const htmlOverflow = await client.evalJs(`document.documentElement.style.overflow`);
      if (htmlOverflow !== "") {
        throw new Error(`Expected empty html.style.overflow, got ${JSON.stringify(htmlOverflow)}`);
      }
      const doneClicked = await client.evalJs(`(() => {
        const dlg = document.querySelector('[role="dialog"][aria-label="Sync Calendar"]');
        const btn = [...(dlg?.querySelectorAll('button') || [])].find((b) => (b.textContent || '').trim() === 'Done');
        if (!btn) return false;
        btn.click();
        return true;
      })()`);
      if (!doneClicked) {
        throw new Error("CalendarSyncModal Done button not found");
      }
      await waitCalClosed();

      // 7b. Dismiss CalendarSyncModal via "×" button (aria-label="Close")
      await openCalModal();
      const closeClicked = await client.evalJs(`(() => {
        const dlg = document.querySelector('[role="dialog"][aria-label="Sync Calendar"]');
        const btn = dlg?.querySelector('button[aria-label="Close"]');
        if (!btn) return false;
        btn.click();
        return true;
      })()`);
      if (!closeClicked) {
        throw new Error("CalendarSyncModal close button (aria-label='Close') not found");
      }
      await waitCalClosed();

      // 7c. Dismiss CalendarSyncModal via sibling backdrop <button> (aria-label="Close Sync Calendar")
      await openCalModal();
      const backdropClicked = await client.evalJs(`(() => {
        const dlg = document.querySelector('[role="dialog"][aria-label="Sync Calendar"]');
        const btn = dlg?.querySelector('button[aria-label="Close Sync Calendar"]');
        if (!btn) return false;
        btn.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
        btn.click();
        return true;
      })()`);
      if (!backdropClicked) {
        throw new Error("CalendarSyncModal backdrop button (aria-label='Close Sync Calendar') not found");
      }
      await waitCalClosed();

      // 7d. Verify AuthModal also opens cleanly into document.body and dismisses via close & backdrop buttons
      const openAuthModal = async () => {
        const clicked = await client.evalJs(`(() => {
          const btn = document.querySelector('header button[aria-label="Sign in"]');
          if (!btn) return false;
          btn.click();
          return true;
        })()`);
        if (!clicked) {
          throw new Error("Could not find header Sign in button on mobile viewport");
        }
        await client.waitFor(
          `() => {
            const dlg = document.querySelector('[role="dialog"][aria-labelledby="auth-modal-heading"], [role="dialog"][aria-label="Account sign in"]');
            return Boolean(dlg && dlg.parentElement === document.body);
          }`,
          5000,
          "AuthModal portaled to document.body"
        );
      };

      const waitAuthClosed = async () => {
        await client.waitFor(
          `() => !document.querySelector('[role="dialog"][aria-labelledby="auth-modal-heading"], [role="dialog"][aria-label="Account sign in"]')`,
          5000,
          "AuthModal closed"
        );
      };

      await openAuthModal();
      const authCloseClicked = await client.evalJs(`(() => {
        const dlg = document.querySelector('[role="dialog"][aria-labelledby="auth-modal-heading"], [role="dialog"][aria-label="Account sign in"]');
        const btn = dlg?.querySelector('button[aria-label="Close"]');
        if (!btn) return false;
        btn.click();
        return true;
      })()`);
      if (!authCloseClicked) {
        throw new Error("AuthModal close button (aria-label='Close') not found");
      }
      await waitAuthClosed();

      await openAuthModal();
      const authBackdropClicked = await client.evalJs(`(() => {
        const dlg = document.querySelector('[role="dialog"][aria-labelledby="auth-modal-heading"], [role="dialog"][aria-label="Account sign in"]');
        const btn = dlg?.querySelector('button[aria-label="Close Account sign in"]');
        if (!btn) return false;
        btn.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
        btn.click();
        return true;
      })()`);
      if (!authBackdropClicked) {
        throw new Error("AuthModal backdrop button (aria-label='Close Account sign in') not found");
      }
      await waitAuthClosed();

      console.log("   PASS");
    } finally {
      await client.send("Emulation.clearDeviceMetricsOverride").catch(() => {});
    }

    // 8. Food Decider Carousel: Roulette spin, 4-step navigation, Bench/Cost filters -> Apply to Map & List
    console.log("[8/8] Testing Food Decider Carousel (Roulette, When, Distance, Bench & Cost -> Apply)...");
    await client.navigate(`${baseUrl}`);
    await client.waitFor(
      `() => {
        const sec = document.querySelector('[aria-label="Food Decider Carousel"]');
        const txt = sec?.textContent || '';
        return Boolean(sec && txt.includes('What do you feel like?') && txt.includes('Roulette · Surprise Me'));
      }`,
      10000,
      "Food Decider Carousel slide 1 ready"
    );
    await client.evalJs(`(() => {
      const panel = document.getElementById("mobile-food-decider");
      if (panel && !panel.open) panel.querySelector("summary").click();
    })()`);
    await client.waitFor(
      `() => document.querySelector('[aria-label="Food Decider Carousel"]')?.getBoundingClientRect().height > 100`,
      5000,
      "Food Decider Carousel visible"
    );
    await client.evalJs(`(() => {
      const sec = document.querySelector('[aria-label="Food Decider Carousel"]');
      const btn = [...sec.querySelectorAll('button')].find(b => (b.textContent || '').includes('Roulette · Surprise Me'));
      if (!btn) throw new Error('Roulette · Surprise Me button missing');
      btn.click();
    })()`);
    await client.waitFor(
      `() => (document.querySelector('[aria-label="Food Decider Carousel"]')?.textContent || '').includes('🎲 Roulette Pick')`,
      8000,
      "Roulette Pick result rendered"
    );

    // Slide 2: When do you want it? -> Tonight
    await client.evalJs(`(() => {
      const sec = document.querySelector('[aria-label="Food Decider Carousel"]');
      const nextBtn = [...sec.querySelectorAll('button')].find(b => (b.textContent || '').includes('Next: When'));
      if (!nextBtn) throw new Error('Next: When button missing');
      nextBtn.click();
    })()`);
    await client.waitFor(
      `() => (document.querySelector('[aria-label="Food Decider Carousel"]')?.textContent || '').includes('When do you want it?')`,
      5000,
      "Slide 2 When do you want it?"
    );
    await client.evalJs(`(() => {
      const sec = document.querySelector('[aria-label="Food Decider Carousel"]');
      const btn = [...sec.querySelectorAll('button')].find(b => (b.textContent || '').includes('5:30–9:30 PM'));
      if (!btn) throw new Error('Tonight option missing');
      btn.click();
    })()`);

    // Slide 3: How far would you travel? -> Easy walk
    await client.evalJs(`(() => {
      const sec = document.querySelector('[aria-label="Food Decider Carousel"]');
      const nextBtn = [...sec.querySelectorAll('button')].find(b => (b.textContent || '').includes('Next: Distance'));
      if (!nextBtn) throw new Error('Next: Distance button missing');
      nextBtn.click();
    })()`);
    await client.waitFor(
      `() => (document.querySelector('[aria-label="Food Decider Carousel"]')?.textContent || '').includes('How far would you travel?')`,
      5000,
      "Slide 3 How far would you travel?"
    );
    await client.evalJs(`(() => {
      const sec = document.querySelector('[aria-label="Food Decider Carousel"]');
      const btn = [...sec.querySelectorAll('button')].find(b => (b.textContent || '').includes('Easy walk'));
      if (!btn) throw new Error('Easy walk option missing');
      btn.click();
    })()`);

    // Slide 4: Benchmark score & cost -> 70+ Top Tier, $$ Casual, Top Bench -> Apply to Map & List
    await client.evalJs(`(() => {
      const sec = document.querySelector('[aria-label="Food Decider Carousel"]');
      const nextBtn = [...sec.querySelectorAll('button')].find(b => (b.textContent || '').includes('Next: Score & Cost'));
      if (!nextBtn) throw new Error('Next: Score & Cost button missing');
      nextBtn.click();
    })()`);
    await client.waitFor(
      `() => (document.querySelector('[aria-label="Food Decider Carousel"]')?.textContent || '').includes('Benchmark score & cost')`,
      5000,
      "Slide 4 Benchmark score & cost"
    );
    await client.evalJs(`(() => {
      const sec = document.querySelector('[aria-label="Food Decider Carousel"]');
      const benchBtn = [...sec.querySelectorAll('button')].find(b => (b.textContent || '').includes('70+ Top Tier'));
      const costBtn = [...sec.querySelectorAll('button')].find(b => (b.textContent || '').includes('$$ Casual'));
      const prioBtn = [...sec.querySelectorAll('button')].find(b => (b.textContent || '').includes('Top Bench'));
      if (!benchBtn || !costBtn || !prioBtn) throw new Error('Score/Cost/Priority buttons missing');
      benchBtn.click();
      costBtn.click();
      prioBtn.click();
    })()`);
    await client.evalJs(`(() => {
      const sec = document.querySelector('[aria-label="Food Decider Carousel"]');
      const applyBtn = [...sec.querySelectorAll('button')].find(b => (b.textContent || '').trim().startsWith('Apply to Map & List ('));
      if (!applyBtn) throw new Error('Apply to Map & List button missing');
      applyBtn.click();
    })()`);
    await client.waitFor(
      `() => {
        const filters = document.querySelector('section[aria-label="Atlas filters"]');
        const txt = filters?.textContent || '';
        return Boolean(
          filters &&
            txt.includes('When: Tonight') &&
            txt.includes('Bench 70+') &&
            (txt.includes('Cost: ≤$$ Casual') || txt.includes('Cost: $$ Casual')) &&
            txt.includes('<=1.5km')
        );
      }`,
      8000,
      "CommandFilterBar active chips synced from Food Decider Carousel"
    );
    console.log("   PASS");

    console.log("ALL 8 REAL BROWSER E2E FLOWS PASSED!");
  } finally {
    if (browserSession) browserSession.cleanup();
    killProcessTree(serverProc);
  }
}

run().catch((err) => {
  console.error("E2E test failed:", err);
  process.exit(1);
});
