import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { verifyChainIncludes } from "./verify-chain.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, "..");
const errors = [];

function read(relativePath) {
  return readFileSync(path.join(projectRoot, relativePath), "utf8");
}

function expectMarkers(relativePath, markers) {
  const source = read(relativePath);

  for (const marker of markers) {
    if (!source.includes(marker)) {
      errors.push(`${relativePath} is missing marker: ${marker}`);
    }
  }
}

// The example is what a fresh checkout copies to `.env`, so it ships project
// sync on: the API is in this checkout, and Settings -> Workspace's local dev
// workspace is the way to get a session for it.
expectMarkers(".env.example", [
  "VITE_WINGMAN_ENABLE_PROJECT_BACKEND_SYNC=true",
  "WINGMAN_STORAGE_MODE=file",
  "SUPABASE_WINGMAN_PROJECTS_TABLE=wingman_projects",
]);

expectMarkers("tools/start-wingman-dev.mjs", [
  "VITE_WINGMAN_ENABLE_PROJECT_BACKEND_SYNC",
  "cp .env.example .env",
  "process.exit(1)",
]);

expectMarkers("src/wingman2/data/projectStore.ts", [
  "projectBackendSyncEnabled",
  "resetProjectBackendSyncSessionState",
  "projectSyncService",
]);

expectMarkers("src/wingman2/features/projects/persistence/projectSyncService.ts", [
  "http-only-cookie",
  "PROJECT_SYNC_SIGN_IN_MESSAGE",
  "createProjectSyncService",
]);

expectMarkers("src/wingman2/data/projectHydrationFetch.ts", [
  "buildProjectApiRequest",
  "credentials: \"include\"",
]);

expectMarkers("src/wingman2/api/wingmanApi.ts", [
  "getWingmanSession",
  "signUpWingmanWorkspace",
  "loginWingmanWorkspace",
  "logoutWingmanWorkspace",
  "credentials: \"include\"",
]);

expectMarkers("src/wingman2/pages/ProfilePage.tsx", [
  "Workspace account",
  "wingman-settings-workspace",
  "handleSignIn",
  "handleSignOut",
  "Create workspace",
  "hydrateProjectStoreFromBackend",
  "resetProjectBackendSyncSessionState",
]);

expectMarkers("server/wingman-app-store.mjs", [
  "handleWingmanAuthSignupPost",
  "handleWingmanAuthLoginPost",
  "handleWingmanProjectsSyncPost",
  "HttpOnly",
  "wingman_projects",
]);

const packageJson = JSON.parse(read("package.json"));
if (!packageJson.scripts?.["check:project-sync"]) {
  errors.push("package.json is missing check:project-sync.");
}

if (!verifyChainIncludes(packageJson.scripts, "check:project-sync")) {
  errors.push("npm run verify does not include check:project-sync.");
}

if (errors.length) {
  console.error("[project-sync] Failed:");
  for (const error of errors) {
    console.error(`- ${error}`);
  }
  process.exit(1);
}

console.log("[project-sync] Verified backend project sync flag, Settings auth UI, cookie-backed sync path and guarded server routes.");
