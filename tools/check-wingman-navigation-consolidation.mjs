import fs from "node:fs";
import path from "node:path";

const root = process.cwd();

function read(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), "utf8");
}

function assert(condition, message) {
  if (!condition) {
    failures.push(message);
  }
}

const failures = [];

const routes = read("src/wingman2/app/routes.tsx");
const routeCatalog = read("src/wingman2/app/routeCatalog.ts");
const routeManifest = JSON.parse(read("src/wingman2/app/route-manifest.json"));
const appShell = read("src/wingman2/layout/AppShell.tsx");
const navigationHub = read("src/wingman2/pages/NavigationHubPages.tsx");
const callCardsPage = routes;
const salesHelperPage = read("src/wingman2/pages/SalesHelperPage.tsx");
const uiMode = read("src/wingman2/data/uiMode.tsx");
const uiModeToggle = read("src/wingman2/components/UiModeToggle.tsx");
const discoveryPage = read("src/wingman2/pages/DiscoveryPage.tsx");
const discoveryDisclosure = read("src/wingman2/pages/discovery/discoveryProgressiveDisclosure.tsx");
const discoveryInterview = read("src/wingman2/pages/discovery/DiscoveryGuidedInterview.tsx");

const routeImports = Array.from(routes.matchAll(/\.\.\/pages\//g));
const knownRouteKeys = new Set(routeManifest.map((route) => route.key));
const salesHelperRouteKeys = Array.from(
  salesHelperPage.matchAll(/routeCatalogByKey\.(\w+)\.path/g),
  (match) => match[1],
);
const primaryNavBlock = routeCatalog.match(
  /export const consolidatedPrimaryNavKeys = \[([\s\S]*?)\]\s+as const/,
)?.[1] ?? "";

assert(
  routeImports.length >= 20,
  "Route registry does not appear to include the expected Wingman page imports.",
);

assert(
  routes.includes("../pages/NavigationHubPages"),
  "Consolidated hub pages should be served from NavigationHubPages.",
);

assert(
  routes.includes("../pages/TrainingPortalPage"),
  "The dedicated training portal should be loaded directly by the Learn route.",
);

assert(
  routes.includes('path: "call-cards"') && routes.includes('<Navigate to="/wingman/call-coach" replace'),
  "Legacy /wingman/call-cards route should remain registered for safe redirects.",
);

assert(
  callCardsPage.includes("Navigate") &&
    callCardsPage.includes('to="/wingman/call-coach"') &&
    callCardsPage.includes("replace"),
  "/wingman/call-cards should be a silent legacy redirect to Call Coach.",
);

assert(
  navigationHub.includes("export function CallCoachPage"),
  "NavigationHubPages is missing CallCoachPage.",
);

assert(
  navigationHub.includes("return <SalesHelperPage />") &&
    salesHelperPage.includes("Plan a sales call") &&
    salesHelperPage.includes("Understand a customer request") &&
    salesHelperPage.includes("coachCustomerRequest("),
  "Call Coach should offer both sales tasks in place.",
);

assert(
  salesHelperPage.includes('aria-label="Related tools"') &&
    ["productCallCards", "discovery", "productFinder", "ingest"].every(key => salesHelperRouteKeys.includes(key)),
  "Call Coach should link to live tools from the related section.",
);

assert(
  !/Inbound call|Live call cards|GUIDE A LIVE CALL|\/wingman\/call-cards/i.test(navigationHub),
  "Call Coach still exposes the removed live-call / Call Cards loop.",
);

assert(
  navigationHub.includes("export function ProductsPage") &&
    routes.includes('path: "documents"') &&
    routes.includes('../pages/ProposalPage'),
  "NavigationHubPages is missing one or more consolidated hub page exports.",
);

assert(
  ['"dashboard"', '"discovery"', '"products"', '"compare"', '"responsePack"', '"projects"'].every((key) => primaryNavBlock.includes(key)) &&
    !['"visualDesigner"', '"callCoach"', '"documents"', '"templates"', '"learn"', '"profile"'].some((key) => primaryNavBlock.includes(key)),
  "Primary navigation should contain only Home, Virtual Site Survey, Products, Compare, Responses and Projects.",
);

assert(
  !primaryNavBlock.includes('"salesHelper"'),
  "Sales Helper must not duplicate Call Coach in the primary sidebar.",
);

assert(
  appShell.includes("{primaryNav.map(") && !appShell.includes("guidedNav"),
  "Guided navigation should expose the complete consolidated Wingman feature menu.",
);

assert(
  appShell.includes("{canManageData ?") && !appShell.includes("canManageData && !isGuided"),
  "Guided navigation should retain permission-gated admin features.",
);

assert(
  salesHelperPage.includes('from "../app/routeCatalog"'),
  "Sales Helper should use the governed route catalogue instead of hard-coded route strings.",
);

assert(
  !salesHelperPage.includes('route: "/wingman/') &&
    !salesHelperPage.includes("navigate(\"/wingman/") &&
    !salesHelperPage.includes("navigate('/wingman/"),
  "Sales Helper still contains hard-coded Wingman destinations.",
);

assert(
  salesHelperRouteKeys.length > 0 &&
    salesHelperRouteKeys.every((routeKey) => knownRouteKeys.has(routeKey)),
  "Sales Helper contains an unknown route key.",
);

assert(
  !["callCoach", "callCards", "salesHelper", "support"].some(key => salesHelperRouteKeys.includes(key)),
  "Sales Helper must not link back to Call Coach and create a circular workflow.",
);

assert(
  !salesHelperRouteKeys.includes("recommendations"),
  "Sales Helper must not bypass Discovery and send an unqualified signal-product enquiry directly to Recommendations.",
);

assert(
  salesHelperPage.includes("wingman:use-call-notes-in-discovery") &&
    salesHelperPage.includes("sessionStorage.setItem(DISCOVERY_NOTE_KEY, draft.interpretedNotes)"),
  "Call Coach should carry the original customer notes into Discovery.",
);

assert(
  uiMode.includes('label: "Simplified view"') && uiMode.includes('label: "Expert view"') &&
    uiModeToggle.includes("UI_MODE_PRESENTATION.guided.label") && uiModeToggle.includes("UI_MODE_PRESENTATION.unguided.label"),
  "Interface scope must use the central Simplified view / Expert view labels.",
);

assert(
  discoveryDisclosure.includes('label: "Short questions"') && discoveryDisclosure.includes('label: "Detailed"') &&
    discoveryDisclosure.includes('label: "Answer by voice"'),
  "Discovery terminology must define Short questions / Detailed depth and Answer by voice capture labels.",
);

const formerVisibleTerminology = [
  [uiModeToggle, />\s*Guided\s*</, "UiModeToggle still visibly labels interface scope as Guided."],
  [uiModeToggle, />\s*Full\s*</, "UiModeToggle still visibly labels interface scope as Full."],
  [discoveryPage, /[>"`]\s*(?:Basic|Expert)(?: mode)?\??\s*[<"`]/, "DiscoveryPage still exposes a former depth label."],
  [discoveryDisclosure, />\s*(?:Basic|Expert)\s*</, "Discovery disclosure still exposes a former depth label."],
  [discoveryInterview, /[>"`]\s*(?:Continue )?Guided interview(?:\s+—\s+voice Q&A)?\s*[<"`]/i, "Discovery capture still exposes Guided interview."],
];
for (const [source, pattern, message] of formerVisibleTerminology) {
  assert(!pattern.test(source), message);
}

if (failures.length > 0) {
  console.error("[navigation-consolidation] Failed:");
  for (const failure of failures) {
    console.error(`- ${failure}`);
  }
  process.exit(1);
}

console.log(
  `[navigation-consolidation] Verified ${routeImports.length} manifest routes, consolidated hub pages, in-page Call Coach tasks and related tools, and legacy Call Cards redirect policy.`,
);
