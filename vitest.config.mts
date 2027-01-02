import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  esbuild: { jsx: "automatic" },
  test: { projects: [
    { extends: true, test: { name: "backend", environment: "edge-runtime", include: ["convex/**/*.test.ts", "src/*.test.ts", "deploy/**/*.test.ts"] } },
    { extends: true, test: { name: "lib", environment: "node", include: ["src/lib/**/*.test.ts"] } },
    { extends: true, test: { name: "dashboard", environment: "jsdom", include: ["src/components/dashboard/**/*.test.tsx"] } },
    { extends: true, test: { name: "interface", environment: "jsdom", exclude: ["src/components/dashboard/**"], include: ["src/components/**/*.test.tsx", "src/app/**/*.test.tsx"] } },
  ] },
});
