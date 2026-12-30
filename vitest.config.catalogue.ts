import { defineConfig } from "vitest/config";
import base from "./vitest.config";
import { catalogueAcceptanceTests } from "./tools/catalogue-acceptance-tests.mjs";

const { projects: _projects, ...baseTest } = base.test ?? {};

export default defineConfig({
  ...base,
  test: {
    ...baseTest,
    include: catalogueAcceptanceTests,
    exclude: ["node_modules", "dist"],
  },
});
