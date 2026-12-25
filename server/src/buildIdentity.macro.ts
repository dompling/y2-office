import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";

// Bun evaluates this at bundle time. Hash only declared build inputs,
// not a clock, Git metadata, env, database, SDK secrets or build output.
// The browser and server may compile separately or from different cwd.
const root = fileURLToPath(new URL("../../", import.meta.url));
const source = /\.(?:ts|tsx|js|mjs|css|json|jpe?g|png|webp|gz)$/;
export function officeBuildId(): string {
  const files = ["package.json", "bun.lock", "space.json", "client/build.mjs", "client/index.html",
    "tsconfig.base.json","client/tsconfig.json","server/tsconfig.json"];
  function walk(dir: string) {
    for (const item of readdirSync(join(root, dir), { withFileTypes: true })) {
      if (item.name.startsWith(".")) continue;
      const relative = dir + "/" + item.name;
      if (item.isDirectory()) walk(relative);
      else if (item.isFile() && source.test(item.name)) files.push(relative);
    }
  }
  walk("client/src");
  walk("server/src");
  const hash = createHash("sha256");
  for (const file of files.sort()) {
    hash.update(file + "\0");
    const bytes=readFileSync(join(root,file));
    hash.update(String(bytes.length)+"\0");
    hash.update(bytes);
  }
  return hash.digest("hex").slice(0, 16);
}
