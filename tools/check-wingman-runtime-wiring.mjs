import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import YAML from "js-yaml";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function read(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), "utf8");
}

function exists(relativePath) {
  return fs.existsSync(path.join(root, relativePath));
}

const files = {
  main: read("src/main.tsx"),
  routes: read("src/wingman2/app/routes.tsx"),
  templates: read("src/wingman2/pages/TemplatesPage.tsx"),
  templateReview: read("src/wingman2/pages/TemplateReviewPage.tsx"),
  compare: read("src/wingman2/pages/ComparePageNew.advanced.tsx"),
  compareExports: read("src/wingman2/features/compare/index.ts"),
  compareBoundary: read("src/wingman2/features/compare/application/runGovernedCompare.ts"),
  profile: read("src/wingman2/pages/ProfilePage.tsx"),
  guru: read("src/wingman2/components/WingmanGuruDrawer.tsx"),
  agentRoutes: read("server/routes/agents.mjs"),
  dockerfile: read("Dockerfile"),
  nginx: read("nginx/default.conf.template"),
  retiredStorage: read("src/wingman2/lib/retiredStorage.ts"),
  crmWebhook: read("src/wingman2/lib/crmWebhook.ts"),
};

const renderServices = YAML.load(read("render.yaml")).services;
const renderApp = renderServices.find(({ name }) => name === "wingman");
const renderApi = renderServices.find(({ name }) => name === "wingman-api");
const renderMount = renderApi?.disk?.mountPath ?? "";
const renderDataDir = renderApi?.envVars?.find(({ key }) => key === "WINGMAN_DATA_DIR")?.value;
const renderBackendLinked = renderApp?.type === "web" && renderApi?.type === "web"
  && [["BACKEND_HOST", "host"], ["BACKEND_PORT", "port"]].every(([key, property]) =>
    renderApp.envVars?.some((entry) => entry.key === key && entry.fromService?.type === renderApi.type
      && entry.fromService?.name === renderApi.name && entry.fromService?.property === property),
  );

const checks = [
  ["Template cards use the BOM-backed room template source", files.templates.includes('from "../lib/roomTemplates"')],
  ["Template cards link to the template review route", /to=\{`\$\{routeCatalogByKey\.templates\.path\}\/\$\{template\.id\}`\}/.test(files.templates)],
  ["Template detail route is registered", files.routes.includes('path: "templates/:templateId"')],
  ["Unknown template IDs do not fall back to another room", !files.templateReview.includes("?? allRoomTemplates[0]") && !files.templateReview.includes("?? roomTemplates[0]")],
  ["Live Compare imports the governed application boundary", /from\s+["']\.\.\/features\/compare["']/.test(files.compare) && files.compareExports.includes('export * from "./application/runGovernedCompare"')],
  ["Governed Compare boundary imports the runtime pipeline", /from\s+["']\.\.\/\.\.\/\.\.\/lib\/compareRuntimePipeline["']/.test(files.compareBoundary)],
  ["Live Compare executes the governed runtime pipeline through its boundary", /runGovernedCompareSync\(/.test(files.compare) && /runPipeline:\s*runCompareRuntimePipeline/.test(files.compareBoundary) && /dependencies\.runPipeline\(/.test(files.compareBoundary)],
  ["Live Compare executes eligibility ranking", /const\s+ranked\s*=\s*applyCompareEligibilityRanking\(/.test(files.compare)],
  ["Rendered Compare candidates come from rigorous results", files.compare.includes("rigorousResult.matches")],
  ["New Project is owned by the React shell", !files.main.includes("__wingmanNewProjectHandlerInstalled") && !files.main.includes('text.includes("new project")')],
  ["Boot sweeps the CRM send history", files.main.includes("sweepWebhookHistory()")],
  ["Boot sweeps storage keys this build no longer reads", files.main.includes("sweepRetiredStorage()")],
  [
    // The two calls in this order are the whole promise of the note: the take reads
    // the report a previous load left, and this load's sweep then writes its own for
    // the next one. Swapped, a load would print the space it is still taking back.
    "Boot takes the previously reclaimed storage report before its own sweep reports",
    files.main.indexOf("takeRetiredStorageReclaim();") !== -1
      && files.main.indexOf("takeRetiredStorageReclaim();") < files.main.indexOf("sweepRetiredStorage();"),
  ],
  [
    "The retired-storage sweep still names the wall summary copy older builds wrote",
    files.retiredStorage.includes('"wingman:video-wall-last-summary"'),
  ],
  [
    // The same order applies to the CRM sweep, because its reclaim lands in the
    // same report: a load that took the report after that sweep would print the
    // space it is still taking back, and one whose sweep ran first would report
    // the history's share on the load that made it.
    "Boot takes the previously reclaimed storage report before the CRM sweep reports",
    files.main.indexOf("takeRetiredStorageReclaim();") !== -1
      && files.main.indexOf("takeRetiredStorageReclaim();") < files.main.indexOf("sweepWebhookHistory();"),
  ],
  [
    // One strip names everything boot gave back, so the CRM sweep has to report
    // through the same write the retired-store sweep uses rather than storing its
    // own figure that no surface reads.
    "The CRM send-history sweep reports its reclaim through the boot storage report",
    files.crmWebhook.includes("recordStorageReclaim(")
      && files.retiredStorage.includes("export function recordStorageReclaim"),
  ],
  ["Legacy Product Call Cards DOM patch is not loaded", !files.main.includes("wingmanProductCallCardsCleanUi")],
  ["Legacy Product Call Cards multi-page implementation is retired", !exists("src/wingman2/pages/productCallCards/ProductCallCardsSetupPage.tsx")],
  ["Settings imports real workspace authentication", files.profile.includes("loginWingmanWorkspace") && files.profile.includes("signUpWingmanWorkspace")],
  ["Settings triggers project hydration after authentication", files.profile.includes("hydrateProjectStoreFromBackend()")],
  ["Guru calls the protected grounded service", files.guru.includes('"/api/wingman/agents/guru"')],
  ["Guru server route executes the agent", files.agentRoutes.includes("await runGuruAgent(body)")],
  ["Frontend container compiles project sync configuration", files.dockerfile.includes("ARG VITE_WINGMAN_ENABLE_PROJECT_BACKEND_SYNC=true")],
  ["Frontend proxy uses its configured backend service", files.nginx.includes("http://${BACKEND_HOST}:${BACKEND_PORT}/api/")],
  ["Render Blueprint builds both application images", renderApp?.dockerfilePath === "./Dockerfile" && renderApi?.dockerfilePath === "./Dockerfile.server"],
  ["Render links the frontend to a private address on a paid backend in the same region", renderBackendLinked
    && Boolean(renderApi?.region && renderApi.region === renderApp?.region && renderApi.plan && renderApi.plan !== "free")],
  ["Render persists the runtime data directory outside the image's compiled catalogue", Boolean(renderApi?.disk?.name)
    && path.posix.isAbsolute(renderMount) && renderMount === renderDataDir
    && !/^(?:\/$|\/app\/?$|\/app\/data(?:\/|$))/.test(path.posix.normalize(renderMount))],
  ["Render never deploys on every push without a checks gate or an explicit pause", [renderApp, renderApi].every((service) =>
    service?.autoDeploy === false || service?.autoDeployTrigger === "checksPass")],
  ["Render health-checks the frontend and backend", renderApp?.healthCheckPath === "/" && renderApi?.healthCheckPath === "/api/ready"],
];

const failed = checks.filter(([, passes]) => !passes);

for (const [label, passes] of checks) {
  console.log(`[runtime-wiring] ${passes ? "PASS" : "FAIL"} ${label}`);
}

if (failed.length) {
  process.exitCode = 1;
  console.error(`[runtime-wiring] ${failed.length} runtime wiring check(s) failed.`);
} else {
  console.log(`[runtime-wiring] Verified ${checks.length} critical route, engine, service and deployment connections.`);
}
