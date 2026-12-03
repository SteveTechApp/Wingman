import { defineConfig } from "vitest/config";
import base from "./vitest.config";

export default defineConfig({
  ...base,
  test: {
    ...base.test,
    // Current-data catalogue acceptance is paused during the data revision.
    // Keep the base exclusion list here so the pause is visible at the strict
    // lane's own config, and derive it so a new base exclusion cannot be lost.
    // `npm run test:catalogue` is the on-demand lane for those suites; see
    // docs/DATA_REVISION_MODE.md for the recorded acceptance debt.
    exclude: [...(base.test?.exclude ?? [])],
  },
});
