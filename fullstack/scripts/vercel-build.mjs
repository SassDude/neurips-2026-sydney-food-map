/**
 * Vercel build entrypoint for Where's Good.
 *
 * Deploys Convex functions/schema alongside the Next.js build when
 * CONVEX_DEPLOY_KEY is configured (Production), and falls back to a plain
 * Next.js build for PR previews that do not receive production deploy keys.
 */
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const fullstackDir = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
const hasDeployKey = Boolean(process.env.CONVEX_DEPLOY_KEY?.trim());
const isWin = process.platform === "win32";

const command = hasDeployKey
  ? {
      bin: "npx",
      args: [
        "convex",
        "deploy",
        "--cmd",
        isWin ? '"npm run build"' : "npm run build",
        "--cmd-url-env-var-name",
        "NEXT_PUBLIC_CONVEX_URL",
      ],
    }
  : {
      bin: "npm",
      args: ["run", "build"],
    };

const result = spawnSync(command.bin, command.args, {
  cwd: fullstackDir,
  stdio: "inherit",
  shell: isWin,
});

if (result.error) {
  console.error(result.error);
  process.exit(1);
}

process.exit(result.status ?? 1);
