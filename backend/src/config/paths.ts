import { existsSync } from "node:fs";
import { resolve } from "node:path";

function findBackendRoot(startDir: string): string {
  let dir = resolve(startDir);
  for (let i = 0; i < 5; i += 1) {
    if (existsSync(resolve(dir, "package.json"))) return dir;
    const parent = resolve(dir, "..");
    if (parent === dir) break;
    dir = parent;
  }
  return resolve(startDir, "..", "..");
}

export const backendRoot = findBackendRoot(import.meta.dirname);
