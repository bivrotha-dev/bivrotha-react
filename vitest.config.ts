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
    : []),
  // the React Native client the hooks are also tested with (DX-47)
  ...(existsSync(native)
    ? [{ find: /^@bivrotha\/react-native$/, replacement: `${native}index.ts` }]
    : []),
];

export default defineConfig({
  resolve: { alias },
  test: { environment: "happy-dom", include: ["test/**/*.test.ts"] },
});
