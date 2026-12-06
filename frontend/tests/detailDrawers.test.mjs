import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import test from "node:test";

test("os painéis laterais de detalhes usam o Drawer compartilhado", () => {
  const src = fileURLToPath(new URL("../src/", import.meta.url));
  const directDrawers = readdirSync(src, { recursive: true })
    .filter(path => path.endsWith(".tsx"))
    .filter(path => /<Drawer\s[^>]*\banchor="right"/s.test(readFileSync(resolve(src, path), "utf8")));

  assert.deepEqual(directDrawers.map(path => path.replaceAll("\\", "/")), ["components/DetailDrawer.tsx"]);
});
