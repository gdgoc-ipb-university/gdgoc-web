/**
 * The production deploy (`deploy/evergarden/deploy.sh`) pushes the Convex functions only when one of its FUNCTION_PATHS
 * changed since the last push. The functions are bundled from this folder and everything it imports, so every file
 * they reach has to sit under one of those paths: otherwise a change to it goes live on the frontend while production
 * keeps running the old functions (#445).
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const root = resolve(__dirname, "..");

/** FUNCTION_PATHS as deploy.sh declares it. */
function functionPaths(): string[] {
  const line = readFileSync(join(root, "deploy/evergarden/deploy.sh"), "utf8").match(/^FUNCTION_PATHS=\(([^)]*)\)$/m);
  if (!line) throw new Error("deploy.sh has no FUNCTION_PATHS=(...) line");
  return line[1].trim().split(/\s+/);
}

/**
 * Every function module, picked as `convex deploy` picks them: .ts files outside _generated with a single dot in the
 * name, so tests like this one are left out.
 */
function functionModules(dir = __dirname): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === "_generated" || name === "node_modules" ? [] : functionModules(path);
    return /\.tsx?$/.test(name) && (name.match(/\./g) ?? []).length === 1 ? [path] : [];
  });
}

// Imports and re-exports, multi-line ones included; `import type` is erased from the bundle, so it doesn't count.
const IMPORT = /^\s*(import|export)\s+(?!type\s)(?:[^"';]*?\sfrom\s*)?["']([^"']+)["']|\bimport\(\s*["']([^"']+)["']\s*\)/gm;

function resolveImport(from: string, specifier: string): string | null {
  const base = specifier.startsWith(".") ? resolve(dirname(from), specifier)
    : specifier.startsWith("@/") ? join(root, "src", specifier.slice(2))
    : null;
  if (!base) return null; // a package from node_modules: the lockfile covers it
  const file = [base, `${base}.ts`, `${base}.tsx`, `${base}.js`, `${base}.json`, join(base, "index.ts")]
    .find((candidate) => existsSync(candidate) && statSync(candidate).isFile());
  // The generated types are declarations only; anything else unresolved would be a broken import, which tsc reports.
  return file ?? null;
}

/** Every file the functions reach, as paths from the repository root. */
function reachedFiles(): string[] {
  const seen = new Set<string>();
  const queue = functionModules();
  while (queue.length) {
    const file = queue.pop()!;
    if (seen.has(file)) continue;
    seen.add(file);
    if (file.endsWith(".json")) continue;
    for (const match of readFileSync(file, "utf8").matchAll(IMPORT)) {
      const next = resolveImport(file, match[2] ?? match[3]);
      if (next && !seen.has(next)) queue.push(next);
    }
  }
  return [...seen].map((file) => relative(root, file)).sort();
}

describe("what the Convex functions are built from", () => {
  it("lies under deploy.sh's FUNCTION_PATHS, so a change to any of it pushes the functions", () => {
    const paths = functionPaths();
    const outside = reachedFiles().filter((file) => !paths.some((path) => file === path || file.startsWith(`${path}/`)));
    expect(outside, "add these paths to FUNCTION_PATHS in deploy/evergarden/deploy.sh").toEqual([]);
  });

  it("follows imports out of convex/, through src/lib/ and the @/ alias", () => {
    const reached = reachedFiles();
    expect(reached).toContain("convex/gogo.ts");
    expect(reached).toContain("src/lib/gogo.ts");
    // gogo.ts imports gogo-words.ts, which no function imports directly.
    expect(reached).toContain("src/lib/gogo-words.ts");
  });

  it("keeps the lockfile in FUNCTION_PATHS, since the bundle takes the packages from node_modules", () => {
    expect(functionPaths()).toEqual(expect.arrayContaining(["convex", "src/lib", "pnpm-lock.yaml"]));
  });
});
