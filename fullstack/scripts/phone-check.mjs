import { readFileSync } from "node:fs";
import { parseObservations } from "./observation-json.mjs";

const phones = ["iphone-safari", "android-chrome"];
const tasks = [
  "denyGps", "chooseLandmark", "combineCuisines", "rotateKeyboard",
  "zoomMenu", "restoreFocus", "cancelNativeShare", "recoverGps"
];
const exact = (value, keys) => value !== null && typeof value === "object" &&
  !Array.isArray(value) && Object.keys(value).length === keys.length &&
  keys.every(key => Object.hasOwn(value, key));

export function worksheet(digest) {
  if (typeof digest !== "string" || !/^[a-f0-9]{64}$/.test(digest)) throw Error("Missing candidate");
  return phones.map(phone => ({
    phone, digest, physical: false, osVersion: "", browserVersion: "", testedAt: "",
    checks: Object.fromEntries(tasks.map(task => [task, "untested"]))
  }));
}

// Human observation only. Never infer hardware coverage from browser projects.
export function assess(records, digest, now = Date.now()) {
  const template = worksheet(digest);
  if (!Array.isArray(records) || records.length !== phones.length) throw Error("Expected two devices");
  const holds = [];
  for (const {phone} of template) {
    const row = records.find(r => r?.phone === phone);
    if (!exact(row, Object.keys(template[0])) || !exact(row.checks, tasks) ||
        row.digest !== digest || typeof row.physical !== "boolean") throw Error("Invalid record");
    if (!row.physical) holds.push(phone + " missing physical confirmation");
    for (const key of ["osVersion", "browserVersion"]) {
      if (row[key] === "") holds.push(phone + " missing " + key);
      else if (typeof row[key] !== "string" || !/^[1-9]\d{0,2}(?:\.\d{1,6}){0,3}$/.test(row[key])) throw Error("Invalid version");
    }
    const at = Date.parse(row.testedAt);
    if (row.testedAt === "") holds.push(phone + " missing observation time");
    else if (!Number.isFinite(at) || at > now || new Date(at).toISOString() !== row.testedAt) throw Error("Invalid time");
    for (const task of tasks) {
      const result = row.checks[task];
      if (!["pass", "fail", "untested"].includes(result)) throw Error("Invalid result");
      if (result !== "pass") holds.push([phone, task, result].join(" "));
    }
  }
  return { observationsComplete: !holds.length, holds };
}

if (import.meta.main) {
  try {
    const digest = process.env.EXPECTED_PILOT_SHA256;
    if (process.argv.length === 3 && process.argv[2] === "--template") {
      console.log(JSON.stringify(worksheet(digest), null, 2));
    } else if (process.argv.length === 2) {
      const report = assess(parseObservations(readFileSync(0, "utf8")), digest);
      console.log(JSON.stringify(report, null, 2));
      if (!report.observationsComplete) process.exitCode = 1;
    } else throw Error("Invalid arguments");
  } catch {
    console.error("Invalid phone worksheet or EXPECTED_PILOT_SHA256. Use --template or supply JSON on stdin.");
    process.exitCode = 2;
  }
}
