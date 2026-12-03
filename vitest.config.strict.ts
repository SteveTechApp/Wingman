import { defineConfig } from "vitest/config";
import base from "./vitest.config";
import { catalogueAcceptanceTests } from "./tools/catalogue-acceptance-tests.mjs";

export default defineConfig({
  ...base,
  test: {
    ...base.test,
    // Current-data catalogue acceptance is paused during the data revision.
    // Keep the exclusion explicit here rather than inheriting it silently:
    // `npm run test:catalogue` is the on-demand lane for those suites, and the
    // strict lane's own contract is documented in docs/DATA_REVISION_MODE.md.
    exclude: [
      "node_modules",
      "dist",
      "src/_ARCHIVE/**",
      "**/*.crash-atomicity.test.mjs",
      "server/fixtures/**",
      ...catalogueAcceptanceTests,
    ],
  },
});
