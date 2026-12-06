import { execFileSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");

for (const required of ["index.html", "admin/index.html", "backend/src/server.js"]) {
  if (!existsSync(path.join(root, required))) {
    throw new Error(`Missing required file: ${required}`);
  }
}

function walk(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return walk(full);
    return entry.isFile() && entry.name.endsWith(".js") ? [full] : [];
  });
}

const files = [
  ...walk(path.join(root, "js")),
  ...walk(path.join(root, "backend/src")),
  ...walk(path.join(root, "backend/scripts")),
];

for (const file of files) {
  execFileSync(process.execPath, ["--check", file], { stdio: "pipe" });
}

console.log(`Build check passed: ${files.length} JavaScript files, static entrypoints present.`);
