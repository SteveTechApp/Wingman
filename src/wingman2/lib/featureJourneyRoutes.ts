/**
 * Routes whose FeatureJourneyStrip has next-tool links. This small list lets
 * the shell decide whether to render "More tools" without loading the full
 * journey copy; featureJourney.test.ts holds it against the action table.
 */
export const FEATURE_JOURNEY_ROUTE_KEYS = [
  "callCoach",
  "products",
  "catalogBrowser",
  "productFamilies",
  "productCallCards",
  "productPitch",
  "discovery",
  "recommendations",
  "compare",
  "battleCards",
  "videowall",
  "templates",
  "documents",
  "ingest",
  "responsePack",
  "proposal",
  "proposalVisuals",
  "projects",
  "quoteSafetyDashboard",
  "approvalQueue",
  "learn",
  "glossary",
  "support",
  "analyticsDashboard",
] as const;

const FEATURE_JOURNEY_ROUTE_KEY_SET = new Set<string>(FEATURE_JOURNEY_ROUTE_KEYS);

export function hasFeatureJourneyRoute(routeKey: string): boolean {
  return FEATURE_JOURNEY_ROUTE_KEY_SET.has(routeKey);
}
