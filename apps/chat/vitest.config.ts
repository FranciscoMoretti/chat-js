import { defineConfig } from "vitest/config";
import tsconfigPaths from "vite-tsconfig-paths";

export default defineConfig({
  plugins: [tsconfigPaths()],
  // Resolve the Blob test double and the SDK peer to the same isolated Bun install.
  resolve: { dedupe: ["@vercel/blob"] },
  test: {
    exclude: ["**/node_modules/**", "**/*.e2e.ts"],
    // Execute the maintained adapter while mocking its network SDK in contract tests.
    server: { deps: { inline: ["files-sdk"] } },
  },
});
