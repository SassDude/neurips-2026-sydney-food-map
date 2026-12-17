// Launch from fullstack. A copied release can be verified without Git.
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";

const args = process.argv.slice(2);
if (args.length && (args.length !== 1 || args[0] !== "--write")) throw Error("Use --write or no arguments");
const { version } = JSON.parse(readFileSync("package.json", "utf8"));
const lock = JSON.parse(readFileSync("package-lock.json", "utf8"));
const rc = /^\d+\.\d+\.\d+-rc\.(\d+)$/.exec(version)?.[1];
if (!rc || version !== lock.version || version !== lock.packages[""].version) throw Error("Check candidate and lockfile versions");
const sha = bytes => createHash("sha256").update(bytes).digest("hex");
const files = [".nvmrc", "package.json", "package-lock.json", "next.config.ts", "playwright.config.ts",
  "postcss.config.mjs", "tailwind.config.ts", "tsconfig.json", "vercel.json", "vitest.config.ts", "vitest.setup.ts"];
function visit(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = dir + "/" + entry.name;
    if (entry.name === "__pycache__" || path === "public/ocr") continue;
    if (entry.isSymbolicLink() || /[\r\n]|^\.env|\.(pem|key)$|^credentials\.json$/i.test(entry.name))
      throw Error("Unexpected file in release inputs");
    if (entry.isDirectory()) visit(path);
    else if (entry.isFile()) files.push(path);
  }
}
for (const dir of ["convex", "data", "e2e", "public", "scripts", "src"]) visit(dir);
const manifest = files.sort().map(path => sha(readFileSync(path)) + "  " + path + "\n").join("");
const name = "RC-" + rc + ".sha256";
if (args.length) writeFileSync(name, manifest);
else if (readFileSync(name, "utf8") !== manifest) throw Error("Candidate inputs changed since " + name);
console.log(name, files.length, "files", sha(manifest));
