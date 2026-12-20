import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// In the monorepo, test against the SDK source (no build needed); the public mirror uses the npm package.
const src = fileURLToPath(new URL("../js/src/", import.meta.url));
const native = fileURLToPath(new URL("../react-native/src/", import.meta.url));
const alias = [
  ...(existsSync(src)
    ? [
        { find: /^@bivrotha\/sdk\/svelte$/, replacement: `${src}svelte/index.ts` },
        { find: /^@bivrotha\/sdk$/, replacement: `${src}index.ts` },
      ]
    : [
        // A mirror: the package's `node` condition (what vitest resolves) is the server entry, which has no
        // browser behaviour; the single-file full build is the browser SDK, whatever the conditions.
        { find: /^@bivrotha\/sdk$/, replacement: "@bivrotha/sdk/full.single" },
      ]),
  // the React Native client the hooks are also tested with (DX-47)
  ...(existsSync(native)
    ? [{ find: /^@bivrotha\/react-native$/, replacement: `${native}index.ts` }]
    : []),
];

export default defineConfig({
  resolve: { alias },
  test: { environment: "happy-dom", include: ["test/**/*.test.ts"] },
});
