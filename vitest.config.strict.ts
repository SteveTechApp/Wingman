import { defineConfig } from "vitest/config";
import base, { testProjects } from "./vitest.config";
import { catalogueAcceptanceTests } from "./tools/catalogue-acceptance-tests.mjs";

const exclude = base.test?.exclude?.filter((pattern) => !catalogueAcceptanceTests.includes(pattern)) ?? [];

export default defineConfig({
  ...base,
  test: {
    ...base.test,
    // Release verification includes current-catalogue acceptance. Keep all
    // other exclusions from the ordinary suite, including crash-only tests.
    exclude,
    projects: testProjects(exclude),
  },
});
