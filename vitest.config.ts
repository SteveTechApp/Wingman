import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import path from "node:path";
import { existsSync, realpathSync } from "node:fs";
import { catalogueAcceptanceTests } from "./tools/catalogue-acceptance-tests.mjs";

// The crash-atomicity suites spawn and hard-kill child processes mid-write
// (wingman-app-store / competitor-lookup). Running them inside the
// parallel fast stage crowds the timing-sensitive kill window and the
// coverage run instruments them uselessly, so they are excluded here and
// executed sequentially in the CI e2e job via `npm run
// test:crash-atomicity` (vitest.config.crash-atomicity.ts).
const baseExclude = [
  "node_modules",
  "dist",
  "src/_ARCHIVE/**",
  "**/*.crash-atomicity.test.mjs",
  "server/fixtures/**",
  ...catalogueAcceptanceTests,
];

// Tools and server suites only import Node builtins and project modules. They
// still need jsdom for the three server e2e files that hydrate the client
// store, so those stay in the dom project. Running the rest under node skips
// jsdom setup in more than a hundred files and keeps the hook fast lane under
// its time budget.
const jsdomServerTests = [
  "server/project-store-hydration.e2e.test.mjs",
  "server/project-store-incremental-hydration.e2e.test.mjs",
  "server/project-store-sync-conflict.e2e.test.mjs",
];

export function testProjects(exclude: string[] = baseExclude) {
  return [
    {
      extends: true,
      test: {
        name: "node",
        environment: "node",
        setupFiles: [],
        include: ["tools/**/*.{test,spec}.mjs", "server/**/*.{test,spec}.mjs"],
        exclude: [...exclude, ...jsdomServerTests],
      },
    },
    {
      extends: true,
      test: {
        name: "dom",
        environment: "jsdom",
        include: ["src/**/*.{test,spec}.{ts,tsx}", ...jsdomServerTests],
        exclude,
      },
    },
  ];
}

export default defineConfig({
  plugins: [react()],
  test: {
    globals: true,
    environment: "jsdom",
    globalSetup: ["./tools/vitest-global-setup.mjs"],
    setupFiles: ["./src/__tests__/setup.ts"],
    exclude: baseExclude,
    projects: testProjects(),
    // Must exceed the 5000ms asyncUtilTimeout set in src/__tests__/setup.ts,
    // otherwise a slow async query is cut short by the test timeout before it
    // can report a useful failure. Vitest's default is also 5000ms.
    testTimeout: 15_000,
    coverage: {
      provider: "v8",
      reporter: ["text", "json-summary"],
      exclude: ["node_modules/**", "dist/**", "tools/**", "**/*.test.*", "**/*.spec.*", "**/__fixtures__/**", "server/fixtures/**"],
      // Floors are set just below the coverage measured on 2026-07-24
      // (lines 68.86, statements 67.12, functions 67.79, branches 60.95) so
      // they ratchet rather than block. Raise them as coverage improves;
      // never lower them to make a red build pass.
      thresholds: {
        lines: 66,
        statements: 64,
        functions: 65,
        branches: 58,
      },
    },
  },
  server: {
    fs: {
      // Worktree dev checkouts symlink node_modules into the main checkout; the
      // realpath of ?url imports (e.g. pdfjs' pdf.worker) then sits OUTSIDE the
      // worktree root and Vite's fs.allow check denies the transform. Allow the
      // repo root and its parent so symlinked installs transform fine (inert in
      // CI, where the install lives inside the checkout).
      allow: [
        path.resolve(__dirname),
        path.resolve(__dirname, '../..'),
        ...(existsSync(path.resolve(__dirname, 'node_modules'))
          ? [realpathSync(path.resolve(__dirname, 'node_modules'))]
          : []),
        // Some local worktrees keep an empty node_modules directory while
        // Node resolves dependencies from the owning checkout three levels
        // above. Permit the resolved dependency root for ?url assets such as
        // pdfjs' worker, which Vite otherwise rejects before the test mock can
        // run.
        ...(existsSync(path.resolve(__dirname, '../../../node_modules'))
          ? [realpathSync(path.resolve(__dirname, '../../../node_modules'))]
          : []),
      ],
    },
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
});
