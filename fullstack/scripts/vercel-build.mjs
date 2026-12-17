/**
 * Vercel build entrypoint for Where's Good.
 *
 * Deploys Convex functions/schema alongside the Next.js build when
 * CONVEX_DEPLOY_KEY is configured for production, fails fast on Vercel production if
 * CONVEX_DEPLOY_KEY is unset, and falls back to a plain Next.js build
 * (via process.execPath with shell: false) only for non-production builds.
 */
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const fullstackDir = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  ".."
);
const convexMain = path.join(
  fullstackDir,
  "node_modules",
  "convex",
  "bin",
  "main.js"
);
const nextBin = path.join(
  fullstackDir,
  "node_modules",
  "next",
  "dist",
  "bin",
  "next"
);

const hasDeployKey = Boolean(process.env.CONVEX_DEPLOY_KEY?.trim());
const isVercelProd = process.env.VERCEL_ENV === "production";

if (hasDeployKey && !isVercelProd) {
  console.error("[vercel-build] Refusing CONVEX_DEPLOY_KEY outside production. Remove it and configure an isolated NEXT_PUBLIC_CONVEX_URL for preview.");
  process.exit(1);
}

if (hasDeployKey) {
  console.log(
    "[vercel-build] CONVEX_DEPLOY_KEY detected — running Convex deploy + Next.js build."
  );
  const result = spawnSync(
    process.execPath,
    [
      convexMain,
      "deploy",
      "--cmd",
      "npm run build",
      "--cmd-url-env-var-name",
      "NEXT_PUBLIC_CONVEX_URL"
    ],
    {
      cwd: fullstackDir,
      stdio: "inherit",
      shell: false
    }
  );
  if (result.error) {
    console.error("[vercel-build] Convex deploy failed:", result.error.message);
    process.exit(1);
  }
  process.exit(result.status ?? 1);
} else {
  if (isVercelProd) {
    console.error(
      "[vercel-build] Refusing Vercel production build without CONVEX_DEPLOY_KEY. Configure CONVEX_DEPLOY_KEY in Vercel Production Environment Variables so Convex and Next.js deploy together without skew."
    );
    process.exit(1);
  } else {
    console.log(
      "[vercel-build] Non-production build without CONVEX_DEPLOY_KEY — running Next.js build only."
    );
  }
  const result = spawnSync(process.execPath, [nextBin, "build"], {
    cwd: fullstackDir,
    stdio: "inherit",
    shell: false
  });
  if (result.error) {
    console.error("[vercel-build] Next.js build failed:", result.error.message);
    process.exit(1);
  }
  process.exit(result.status ?? 1);
}
