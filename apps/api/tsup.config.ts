import { defineConfig } from "tsup";

export default defineConfig({
  entry: {
    server: "src/server.ts",
    // Runs in a thread of its own, so it is a file of its own.
    "heic-worker": "src/photos/heic-worker.ts",
  },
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
