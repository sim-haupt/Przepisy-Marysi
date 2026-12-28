import { defineConfig } from "tsup";

export default defineConfig({
  entry: ["src/server.ts"],
  format: "esm",
  platform: "node",
  target: "node24",
  clean: true,
  sourcemap: true,
  // Workspace packages export TypeScript source, so they are compiled into the bundle.
  noExternal: [/^@przepisy\//],
  // The PostgreSQL driver bundled with them is CommonJS and needs a `require` function.
  banner: {
    js: 'import { createRequire as __createRequire } from "node:module"; const require = __createRequire(import.meta.url);',
  },
});
