import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, "..");

const requiredFiles = [
  path.join(projectRoot, "docs", "README.md"),
  path.join(projectRoot, "data-sources", "wyrestorm", "products.csv"),
  path.join(projectRoot, "data-sources", "wyrestorm", "lifecycle.csv"),
  path.join(projectRoot, "data", "wingman-canonical-product-store.json"),
  path.join(projectRoot, "data", "catalog", "competitor-products.generated.json"),
  path.join(projectRoot, "data", "catalog", "product-data-manifest.generated.json"),
  path.join(projectRoot, "data", "governance", "wingman-governance.json"),
  path.join(projectRoot, "public", "product-intelligence-summary.json"),
];

const errors = [];
let publicProducts = [];

for (const filePath of requiredFiles) {
  if (!existsSync(filePath)) {
    errors.push(`Missing required runtime file: ${path.relative(projectRoot, filePath)}`);
  }
}

const publicIndexPath = path.join(projectRoot, "public", "product-intelligence-summary.json");
if (existsSync(publicIndexPath)) {
  const index = JSON.parse(readFileSync(publicIndexPath, "utf8"));
  const products = Array.isArray(index?.products) ? index.products : [];
  const sources = Array.isArray(index?.meta?.sourceFiles) ? index.meta.sourceFiles : [];
  publicProducts = products;

  if (products.length === 0) {
    errors.push("Public product intelligence index is empty.");
  }

  if (sources.length === 0) {
    errors.push("Public product intelligence index does not record any canonical source files.");
  }

  const exactDependencySkus = ["RX-500", "RX-700", "RX3-100", "NHD-120-RX", "NHD-120-TX", "NHD-500-RX", "NHD-500-TX", "NHD-150-RX", "NHD-0401-MV", "SW-0204-VW", "SW-0206-VW"];
  const indexedSkus = new Set(publicProducts.map((product) => String(product?.sku ?? "").toUpperCase()));
  for (const sku of exactDependencySkus) {
    if (!indexedSkus.has(sku)) {
      errors.push(`Exact dependency governance SKU is missing from the public product index: ${sku}.`);
    }
  }
}

const catalogFilesSource = readFileSync(
  path.join(projectRoot, "server", "catalog", "files.mjs"),
  "utf8",
);

if (catalogFilesSource.includes('"src", "data"') || catalogFilesSource.includes("SRC_DATA_DIR")) {
  errors.push("server/catalog/files.mjs still references legacy src/data paths.");
}

const storeSource = readFileSync(
  path.join(projectRoot, "server", "wingman-app-store.mjs"),
  "utf8",
);

if (storeSource.includes('"src", "data", "governance"')) {
  errors.push("server/wingman-app-store.mjs still references legacy src/data governance paths.");
}

const competitorServerSource = readFileSync(
  path.join(projectRoot, "server", "competitor-lookup-server.mjs"),
  "utf8",
);

if (
  !competitorServerSource.includes("/api/wingman/competitor-lookup") ||
  !competitorServerSource.includes("Competitor lookup requires an authenticated Wingman workspace session.")
) {
  errors.push("Protected competitor lookup endpoint guard is missing.");
}

const liveLookupSource = readFileSync(
  path.join(projectRoot, "server", "competitor", "live-lookup.mjs"),
  "utf8",
);

if (!liveLookupSource.includes("ALLOWED_VENDOR_HOSTS") || !liveLookupSource.includes("normalizeAllowedProductUrl")) {
  errors.push("Competitor live lookup URL allowlist guard is missing.");
}

const guruDrawerSource = readFileSync(
  path.join(projectRoot, "src", "wingman2", "components", "WingmanGuruDrawer.tsx"),
  "utf8",
);

if (!guruDrawerSource.includes("VITE_WINGMAN_ENABLE_GURU_EXTERNAL_LOOKUP")) {
  errors.push("Guru external lookup privacy flag is missing.");
}

// The workflow state and save commands live in the extracted Project Workspace
// module; data/projectStore.ts is the compatibility facade pages still import.
const projectStoreSource = readFileSync(
  path.join(projectRoot, "src", "wingman2", "features", "projects", "useProjects.ts"),
  "utf8",
);
const projectStoreFacadeSource = readFileSync(
  path.join(projectRoot, "src", "wingman2", "data", "projectStore.ts"),
  "utf8",
);
const projectModelSource = readFileSync(
  path.join(projectRoot, "src", "wingman2", "features", "projects", "model", "projectTypes.ts"),
  "utf8",
);

for (const marker of [
  "activeProjectId",
  "syncStatus",
  "saveProjectRequirementsToProject",
  "saveDiscoveryBriefToProject",
  "saveProductSelectionToProject",
  "saveIngestAnalysisToProject",
  "saveCompareRunToProject",
  "saveProjectProposalToProject",
]) {
  if (!projectStoreSource.includes(marker)) {
    errors.push(`Project workflow store marker is missing: ${marker}.`);
  }
}
if (
  !projectStoreFacadeSource.includes('export * from "../features/projects"') ||
  !projectStoreFacadeSource.includes('from "../features/projects/useProjects"')
) {
  errors.push("Project store compatibility facade no longer re-exports the Project Workspace module.");
}
for (const marker of ["StoredRequirementRecord", "StoredRecommendationFeedback"]) {
  if (!projectModelSource.includes(marker)) {
    errors.push(`Project workflow model marker is missing: ${marker}.`);
  }
}

const documentExtractSource = readFileSync(
  path.join(projectRoot, "src", "wingman2", "lib", "documentExtract.ts"),
  "utf8",
);

if (
  !documentExtractSource.includes("pdfjs-dist/build/pdf.mjs") ||
  !documentExtractSource.includes("pdfjs-dist/build/pdf.worker.mjs?url") ||
  !documentExtractSource.includes("jszip") ||
  !documentExtractSource.includes("word/document.xml") ||
  !documentExtractSource.includes("extractDocumentText")
) {
  errors.push("Browser-side PDF/DOCX document extraction wiring is missing.");
}

const proposalExportSource = readFileSync(
  path.join(projectRoot, "src", "wingman2", "lib", "proposalExport.ts"),
  "utf8",
);

if (!proposalExportSource.includes("buildProposalHtml") || !proposalExportSource.includes("buildBomCsv")) {
  errors.push("Proposal/BOM export helpers are missing.");
}

const salesReadinessSource = readFileSync(
  path.join(projectRoot, "src", "wingman2", "lib", "salesReadiness.ts"),
  "utf8",
);
const dependencyGovernanceSource = readFileSync(
  path.join(projectRoot, "src", "wingman2", "lib", "dependencyGovernance.ts"),
  "utf8",
);

for (const marker of [
  "buildSalesReadinessPackage",
  "outputPurpose",
  "governedDependencies",
  "governanceWarnings",
  "validationNotes",
  "readinessScore",
]) {
  if (!salesReadinessSource.includes(marker)) {
    errors.push(`Sales readiness engine marker is missing: ${marker}.`);
  }
}

for (const marker of [
  "EXACT_DEPENDENCY_RULES",
  "buildGovernedDependencies",
  "GovernedDependency",
  "governedDependencyToBomRow",
  "hdbaset-sw130-rx500-short-receiver",
  "hdbaset-sw130-rx700-receiver",
  "hdbaset-sw130-value-hdbt2-receiver",
  "hdbaset-sw120tx3-rx3100-receiver",
  "NHD-0401-MV",
  "SW-0206-VW",
  "TBC-NHD-ENDPOINTS",
  "TBC-USB-TOPOLOGY",
]) {
  if (!dependencyGovernanceSource.includes(marker)) {
    errors.push(`Dependency governance marker is missing: ${marker}.`);
  }
}

// ProposalPage.tsx is a thin route wrapper; ProposalCompletionWizard.tsx owns
// the feedback handler and passes it to ProposalCompletionWizardView.tsx, where
// the Recommendation feedback controls render.
const proposalWizardSource = readFileSync(
  path.join(projectRoot, "src", "wingman2", "components", "ProposalCompletionWizard.tsx"),
  "utf8",
);
const proposalWizardViewSource = readFileSync(
  path.join(projectRoot, "src", "wingman2", "components", "ProposalCompletionWizardView.tsx"),
  "utf8",
);

if (
  !proposalWizardSource.includes("saveRecommendationFeedback") ||
  !proposalWizardSource.includes("submitRecommendationFeedback") ||
  !proposalWizardViewSource.includes("submitRecommendationFeedback") ||
  !proposalWizardViewSource.includes("Recommendation feedback")
) {
  errors.push("Recommendation feedback capture is missing from Proposal.");
}

const templatesPageSource = readFileSync(
  path.join(projectRoot, "src", "wingman2", "pages", "TemplatesPage.tsx"),
  "utf8",
);
const templateReviewPageSource = readFileSync(
  path.join(projectRoot, "src", "wingman2", "pages", "TemplateReviewPage.tsx"),
  "utf8",
);
const templateProposalSource = readFileSync(
  path.join(projectRoot, "src", "wingman2", "pages", "template", "useTemplateProposal.ts"),
  "utf8",
);
const templateScopeScheduleSource = readFileSync(
  path.join(projectRoot, "src", "wingman2", "components", "ProjectScopeSchedule.tsx"),
  "utf8",
);
const templateScopeSource = readFileSync(
  path.join(projectRoot, "src", "wingman2", "lib", "projectScope.ts"),
  "utf8",
);
const templateHandoffSource = readFileSync(
  path.join(projectRoot, "src", "wingman2", "pages", "template", "useTemplateHandoff.ts"),
  "utf8",
);
const templateBuilderPageSource = readFileSync(
  path.join(projectRoot, "src", "wingman2", "pages", "TemplateBuilderPage.tsx"),
  "utf8",
);
const templateRoutesSource = readFileSync(
  path.join(projectRoot, "src", "wingman2", "app", "routes.tsx"),
  "utf8",
);
const templateBuilderRoutePaths = new Set(
  templateRoutesSource
    .split(/\r?\n/)
    .filter((line) => line.includes("path:") && line.includes("TemplateBuilderRoute"))
    .map((line) => line.match(/path:\s*"([^"]+)"/)?.[1])
    .filter(Boolean),
);
const roomTemplatesSource = readFileSync(
  path.join(projectRoot, "src", "wingman2", "lib", "roomTemplates.ts"),
  "utf8",
);

const templateWorkflowMarkers = [
  ["TemplatesPage.tsx", templatesPageSource, "roomTemplates"],
  ["TemplatesPage.tsx", templatesPageSource, "Third-party scope"],
  ["TemplateReviewPage.tsx", templateReviewPageSource, "ProjectScopeSchedule"],
  ["TemplateReviewPage.tsx", templateReviewPageSource, "proposal.saveProject"],
  ["TemplateReviewPage.tsx", templateReviewPageSource, "proposal.saveTemplate"],
  ["TemplateReviewPage.tsx", templateReviewPageSource, "proposal.exportSchedule"],
  ["ProjectScopeSchedule.tsx", templateScopeScheduleSource, "wm-design-schedule__row"],
  ["ProjectScopeSchedule.tsx", templateScopeScheduleSource, "onToggle"],
  ["ProjectScopeSchedule.tsx", templateScopeScheduleSource, "onQuantity"],
  ["useTemplateProposal.ts", templateProposalSource, "function saveProject"],
  ["useTemplateProposal.ts", templateProposalSource, "saveRoomTemplateCopy"],
  ["useTemplateProposal.ts", templateProposalSource, "function exportSchedule"],
  ["useTemplateProposal.ts", templateProposalSource, "exportBomCsv"],
  ["projectScope.ts", templateScopeSource, "PROJECT_SCOPE_SECTIONS"],
  ["projectScope.ts", templateScopeSource, "Additional project scope"],
];
for (const [file, source, marker] of templateWorkflowMarkers) {
  if (!source.includes(marker)) {
    errors.push(`Standalone room template marker is missing: ${marker} (${file}).`);
  }
}

// Templates reuse the Discovery workflow for "Use template" and "New Custom
// Template" instead of a separate custom-template questionnaire.
// TemplateBuilderPage wraps DiscoveryPage with the template handoff, the route
// table sends new/edit templates to that builder, and the review page handoff
// routes "Use template" into Discovery.
if (
  !templatesPageSource.includes("createCustomTemplateEditHandoff") ||
  !templatesPageSource.includes("routeCatalogByKey.templates.path}/new") ||
  !templateBuilderPageSource.includes("DiscoveryPage") ||
  !templateBuilderPageSource.includes("templateHandoff") ||
  !templateHandoffSource.includes("routeCatalogByKey.discovery.path") ||
  !templateHandoffSource.includes("writeDiscoveryHandoff(") ||
  !templateHandoffSource.includes("templateRoomBuilderHandoff(") ||
  !templateBuilderRoutePaths.has("templates/new") ||
  !templateBuilderRoutePaths.has("templates/:templateId/edit")
) {
  errors.push("Templates page no longer routes through Discovery for the template-to-Discovery handoff.");
}

for (const marker of ["Corporate", "Education", "Retail", "Hospitality", "Healthcare", "Government", "Venue", "Transport"]) {
  if (!roomTemplatesSource.includes(marker)) {
    errors.push(`Room template vertical is missing: ${marker}.`);
  }
}

const projectDetailSource = readFileSync(
  path.join(projectRoot, "src", "wingman2", "pages", "ProjectDetailPage.tsx"),
  "utf8",
);

// Requirement edits belong to Discovery: the project record reviews what the
// saved answers produced and routes a correction back to the questions that own
// it, so the readiness check follows that route rather than an inline editor.
if (!projectDetailSource.includes("Edit in Discovery") || !projectDetailSource.includes("discoveryResumeUrl(project.id)")) {
  errors.push("Project detail no longer routes requirement edits to Discovery.");
}

const projectRequirementsSource = readFileSync(
  path.join(projectRoot, "src", "wingman2", "lib", "projectRequirements.ts"),
  "utf8",
);

if (!projectRequirementsSource.includes("buildRequirementRecordsFromProject") || !projectRequirementsSource.includes("requirementReadiness")) {
  errors.push("Project requirement record builder is missing.");
}

// The per-step guidance data lives in the extracted discoveryQuestions module.
// DiscoveryPage compiles its brief through discoveryBriefBuilder, which applies
// getQuestionStrategy to the selected application.
const discoveryQuestionsSource = readFileSync(
  path.join(projectRoot, "src", "wingman2", "pages", "discovery", "discoveryQuestions.ts"),
  "utf8",
);
const discoveryBriefBuilderSource = readFileSync(
  path.join(projectRoot, "src", "wingman2", "pages", "discovery", "discoveryBriefBuilder.ts"),
  "utf8",
);
const discoveryPageSource = readFileSync(
  path.join(projectRoot, "src", "wingman2", "pages", "DiscoveryPage.tsx"),
  "utf8",
);

if (
  !discoveryQuestionsSource.includes("applicationSpecificDiscoveryQuestionGuidance") ||
  !discoveryQuestionsSource.includes("baseQuestionStrategyByStep") ||
  !discoveryQuestionsSource.includes("getQuestionStrategy")
) {
  errors.push("Application-specific discovery question guidance is missing.");
}
if (
  !discoveryBriefBuilderSource.includes("getQuestionStrategy(") ||
  !discoveryPageSource.includes("compileDiscoveryBrief(")
) {
  errors.push("Discovery no longer applies application-specific question guidance through the brief builder.");
}

const packageJson = JSON.parse(readFileSync(path.join(projectRoot, "package.json"), "utf8"));
if (!packageJson.scripts?.["check:workflow"] || !packageJson.scripts?.["check:browser"]) {
  errors.push("Workflow integration or browser smoke check scripts are missing.");
}

if (errors.length > 0) {
  console.error("[readiness] Audit failed:");
  for (const error of errors) {
    console.error(`- ${error}`);
  }
  process.exit(1);
}

const index = JSON.parse(readFileSync(publicIndexPath, "utf8"));
console.log(
  `[readiness] Verified canonical runtime data, guarded lookup paths, project workflow state, extraction/export wiring, sales readiness engine, feedback capture, test scripts, and public product index (${index.products.length} products).`,
);
