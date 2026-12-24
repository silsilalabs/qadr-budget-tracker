import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, relative, resolve } from "node:path";
import test from "node:test";

const root = resolve(import.meta.dirname, "..");

// The api function runs shared code from src/ on the server, where node_modules doesn't exist.
test("the api function only needs files it can be deployed with", () => {
  const seen = new Set<string>();
  const problems: string[] = [];
  const visit = (file: string) => {
    if (seen.has(file)) return;
    seen.add(file);
    const code = readFileSync(file, "utf8");
    for (const [, type, from] of code.matchAll(/^(?:import|export)\s+(type\s)?(?:[^"';]*?\sfrom\s+)?["']([^"']+)["']/gm)) {
      if (type || from.startsWith("https://")) continue;
      const target = resolve(dirname(file), from);
      if (!from.startsWith(".") || !/\.ts$/.test(from) || !existsSync(target)) problems.push(`${relative(root, file)} imports ${from}`);
      else visit(target);
    }
  };
  visit(resolve(root, "supabase/functions/api/index.ts"));
  assert.deepEqual(problems, []);
  assert.ok(seen.has(resolve(root, "src/publicApi.ts")));
  assert.ok(!seen.has(resolve(root, "src/i18n.ts")), "translations and React stay out of it");
});
