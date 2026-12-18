import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

const ROOT = process.cwd();

const SCENARIO_PATH = path.join(ROOT, "data", "wingman-real-av-scenarios.json");
const BLIND_SCENARIO_PATH = path.join(ROOT, "data", "wingman-blind-recommendation-scenarios.json");
const PRODUCT_INDEX_PATH = path.join(ROOT, "public", "product-intelligence-summary.json");
const QUOTE_SAFETY_RULES_PATH = path.join(ROOT, "data", "wingman-quote-safety-rules.json");

const failures = [];
const warnings = [];
const forbiddenBlindInputKeys = new Set(["sku", "product", "candidate", "leadproduct", "preferredfamily"]);
const forbiddenBlindInputTextPatterns = [
  /\bnetworkhd\b/i,
  /\bwyrestorm\b/i,
  /\b(?:nhd|ex|exf|ex3|mx|sw|amp|apo|syn|exp|cam)-[a-z0-9]/i,
];

function checkBlindInput(value, scenarioId, inputPath = "input") {
  if (typeof value === "string") {
    for (const pattern of forbiddenBlindInputTextPatterns) {
      if (pattern.test(value)) fail(`${scenarioId}: seeded product family or SKU in input text at ${inputPath}: ${value}`);
    }
    return;
  }
  if (!value || typeof value !== "object") return;
  if (Array.isArray(value)) {
    value.forEach((child, index) => checkBlindInput(child, scenarioId, `${inputPath}[${index}]`));
    return;
  }
  for (const [key, child] of Object.entries(value)) {
    if (forbiddenBlindInputKeys.has(key.toLowerCase())) fail(`${scenarioId}: forbidden seeded recommendation key at ${inputPath}.${key}`);
    checkBlindInput(child, scenarioId, `${inputPath}.${key}`);
  }
}

function checkBlindRankingEntry(id, kind, field, entry, products) {
  if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
    fail(`${id}: ${field} must be an object for slot ${kind}`);
    return null;
  }
  if (typeof entry.sku !== "string" || !entry.sku.trim()) {
    fail(`${id}: ${field}.sku must be a non-empty string for slot ${kind}`);
    return null;
  }
  if (!findProductBySku(products, entry.sku)) fail(`${id}: ${field}.sku is absent from the normal catalogue: ${entry.sku}`);
  for (const scoreField of ["baseScore", "registryBoost", "totalScore"]) {
    if (!Number.isInteger(entry[scoreField]) || entry[scoreField] < 0) fail(`${id}: ${field}.${scoreField} must be a non-negative integer for ${entry.sku}`);
  }
  if (Number.isInteger(entry.baseScore) && Number.isInteger(entry.registryBoost) && Number.isInteger(entry.totalScore)
    && entry.totalScore !== entry.baseScore + entry.registryBoost) {
    fail(`${id}: ${field}.totalScore must equal baseScore + registryBoost for ${entry.sku}`);
  }
  if ("hint" in entry && (typeof entry.hint !== "string" || !entry.hint.trim())) fail(`${id}: ${field}.hint must be a non-empty string for ${entry.sku}`);
  if ("combinationId" in entry && (typeof entry.combinationId !== "string" || !entry.combinationId.trim())) fail(`${id}: ${field}.combinationId must be a non-empty string for ${entry.sku}`);
  if (Number.isInteger(entry.registryBoost) && entry.registryBoost > 0 && (!entry.hint || !entry.combinationId)) fail(`${id}: ${field} needs a hint and combinationId when registryBoost is positive for ${entry.sku}`);
  if ((entry.hint || entry.combinationId) && Number.isInteger(entry.registryBoost) && entry.registryBoost === 0) fail(`${id}: ${field} has a hint or combinationId without registryBoost for ${entry.sku}`);
  if (Boolean(entry.hint) !== Boolean(entry.combinationId)) fail(`${id}: ${field} must pair hint and combinationId for ${entry.sku}`);
  for (const arrayField of ["matchedHints", "matchedTerms", "answers"]) {
    if (!(arrayField in entry)) continue;
    if (!Array.isArray(entry[arrayField]) || entry[arrayField].length === 0 || entry[arrayField].some((term) => typeof term !== "string" || !term.trim())) fail(`${id}: ${field}.${arrayField} must be a non-empty array of non-empty strings for ${entry.sku}`);
  }
  if ("matchedHints" in entry && !entry.hint) fail(`${id}: ${field}.matchedHints is present without hint for ${entry.sku}`);
  if ("matchedTerms" in entry && !entry.hint) fail(`${id}: ${field}.matchedTerms is present without hint for ${entry.sku}`);
  if (field.startsWith("expected.leads.") && !Array.isArray(entry.answers)) fail(`${id}: ${field}.answers must be present for lead ${entry.sku}`);
  if ("answersMatchCombination" in entry && typeof entry.answersMatchCombination !== "boolean") fail(`${id}: ${field}.answersMatchCombination must be boolean for ${entry.sku}`);
  if ("answersMatchCombination" in entry && !entry.hint) fail(`${id}: ${field}.answersMatchCombination is present without hint for ${entry.sku}`);
  return entry;
}

function checkBlindRanking(id, expected, products) {
  const leads = expected.leads;
  const companions = expected.companions;
  if (!leads || typeof leads !== "object" || Array.isArray(leads)) { fail(`${id}: expected.leads must be an object`); return; }
  if (!companions || typeof companions !== "object" || Array.isArray(companions)) { fail(`${id}: expected.companions must be an object`); return; }
  const leadKinds = Object.keys(leads).sort();
  const companionKinds = Object.keys(companions).sort();
  if (JSON.stringify(leadKinds) !== JSON.stringify(companionKinds)) fail(`${id}: expected.companions keys must match expected.leads keys`);
  const bomSkus = new Set((expected.bom ?? []).map((row) => String(row?.sku ?? "").trim().toUpperCase()));
  for (const kind of leadKinds) {
    const field = `expected.leads.${kind}`;
    const lead = checkBlindRankingEntry(id, kind, field, leads[kind], products);
    if (!lead) continue;
    if (!bomSkus.has(lead.sku.trim().toUpperCase())) fail(`${id}: lead ${lead.sku} for slot ${kind} is absent from expected.bom`);
    if (!Array.isArray(companions[kind])) { fail(`${id}: expected.companions.${kind} must be an array`); continue; }
    const seen = new Set([lead.sku.trim().toUpperCase()]);
    let previousScore = Number.isInteger(lead.totalScore) ? lead.totalScore : Number.MAX_SAFE_INTEGER;
    companions[kind].forEach((entry, index) => {
      const companion = checkBlindRankingEntry(id, kind, `expected.companions.${kind}[${index}]`, entry, products);
      if (!companion) return;
      const normalized = companion.sku.trim().toUpperCase();
      if (seen.has(normalized)) fail(`${id}: duplicate ranking SKU ${companion.sku} for slot ${kind}`);
      seen.add(normalized);
      if (Number.isInteger(companion.totalScore)) {
        if (companion.totalScore > previousScore) fail(`${id}: companion ${companion.sku} outranks an earlier entry for slot ${kind} (${companion.totalScore} > ${previousScore})`);
        previousScore = companion.totalScore;
      }
    });
  }
}

function checkBlindScenarios(blindScenarios, products, blindScenarioData) {
  const requiredIds = [
    "blind-higher-education-avoip", "blind-fixed-hdmi-matrix", "blind-hdbaset-point-to-point", "blind-wireless-byom", "blind-lcd-video-wall", "blind-multiview", "blind-audio-dante", "blind-underspecified",
    "blind-avoip-nhd500-smb", "blind-avoip-nhd500-usbc", "blind-avoip-nhd500-dante", "blind-avoip-nhd600-4k60", "blind-avoip-nhd600-444",
    "blind-video-wall-six-output", "blind-led-wall-processor", "blind-led-wall-multiview", "blind-mirrored-distribution", "blind-matrix-8x8", "blind-matrix-with-extension",
    "blind-wireless-640-byom", "blind-wireless-casting-dongle", "blind-microphone-only", "blind-room-audio-generic", "blind-extension-kvm-80m", "blind-extension-fiber-120m", "blind-extension-short-35m", "blind-control-touch",
  ];
  const ids = new Set(blindScenarios.map((scenario) => scenario?.id));
  for (const id of requiredIds) if (!ids.has(id)) fail(`Missing required blind scenario: ${id}`);
  if (blindScenarioData?.version !== 3) fail(`Expected blind scenario version 3; found ${blindScenarioData?.version ?? "missing"}`);
  if (blindScenarios.length < 24) fail(`Expected at least 24 blind scenarios; found ${blindScenarios.length}`);
  const scenarioIds = blindScenarios.map((scenario) => scenario?.id);
  const duplicates = scenarioIds.filter((id, index, all) => all.indexOf(id) !== index);
  for (const id of new Set(duplicates)) fail(`Duplicate blind scenario id: ${id}`);
  for (const scenario of blindScenarios) {
    const id = scenario?.id ?? "unknown-blind-scenario";
    if (!scenario?.input || typeof scenario.input !== "object" || Array.isArray(scenario.input)) fail(`${id}: missing customer input object`);
    checkBlindInput(scenario?.input, id);
    const expected = scenario?.expected;
    if (!expected || typeof expected !== "object") { fail(`${id}: missing expected result`); continue; }
    for (const field of ["bom", "requiredDependencies", "forbidden", "missingInformation", "openChecks"]) if (!Array.isArray(expected[field])) fail(`${id}: expected.${field} must be an array`);
    if (Array.isArray(expected.openChecks) && expected.openChecks.length === 0) fail(`${id}: expected.openChecks must not be empty`);
    for (const check of expected.openChecks ?? []) if (typeof check !== "string" || !check.trim()) fail(`${id}: expected.openChecks entries must be non-empty strings`);
    for (const row of expected.bom ?? []) {
      if (!row?.sku || !Number.isInteger(row.quantity) || row.quantity < 1) fail(`${id}: invalid exact BOM row ${JSON.stringify(row)}`);
      else if (!findProductBySku(products, row.sku)) fail(`${id}: expected BOM SKU is absent from the normal catalogue: ${row.sku}`);
    }
    checkBlindRanking(id, expected, products);
  }
}

function rel(filePath) {
  return path.relative(ROOT, filePath);
}

function fail(message) {
  failures.push(message);
}

function warn(message) {
  warnings.push(message);
}

function readJson(filePath, options = {}) {
  const required = options.required !== false;

  if (!fs.existsSync(filePath)) {
    if (required) {
      fail(`Missing required file: ${rel(filePath)}`);
    }

    if (!required) {
      warn(`Missing optional file: ${rel(filePath)}`);
    }

    return null;
  }

  try {
    return JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch (error) {
    fail(`Invalid JSON in ${rel(filePath)}: ${error.message}`);
    return null;
  }
}

function asArray(value) {
  if (Array.isArray(value)) {
    return value;
  }

  if (typeof value === "undefined" || value === null || value === "") {
    return [];
  }

  return [value];
}

function normalise(value) {
  return String(value ?? "").toLowerCase();
}

function getProducts(data) {
  if (!data) {
    return [];
  }

  if (Array.isArray(data)) {
    return data;
  }

  if (Array.isArray(data.products)) {
    return data.products;
  }

  if (Array.isArray(data.records)) {
    return data.records;
  }

  if (data.products && typeof data.products === "object") {
    return Object.values(data.products);
  }

  return [];
}

function getSku(product) {
  return String(
    product?.sku ??
    product?.SKU ??
    product?.model ??
    product?.modelNumber ??
    product?.partNumber ??
    product?.id ??
    ""
  ).trim().toUpperCase();
}

function productText(product) {
  return normalise(JSON.stringify(product));
}

function findProductBySku(products, sku) {
  const target = String(sku).trim().toUpperCase();

  if (!target) {
    return null;
  }

  return products.find((product) => getSku(product) === target) ?? null;
}

function productDataContains(products, term) {
  const needle = normalise(term);

  if (!needle) {
    return true;
  }

  return products.some((product) => productText(product).includes(needle));
}

function requireString(value, field, scenarioId) {
  if (typeof value !== "string" || value.trim() === "") {
    fail(`${scenarioId}: missing or invalid ${field}`);
  }
}

function requireArray(value, field, scenarioId) {
  if (!Array.isArray(value) || value.length === 0) {
    fail(`${scenarioId}: missing or empty ${field}`);
  }
}

function quoteSafetyFromProduct(product) {
  return String(
    product?.quoteSafety ??
    product?.quoteSafetyStatus ??
    product?.verificationStatus ??
    ""
  ).trim();
}

function quoteSafetyFromRules(quoteSafetyRules, sku) {
  const target = String(sku).trim().toUpperCase();

  if (!target) {
    return "";
  }

  const rule = quoteSafetyRules?.rulesBySku?.[target];

  return String(rule?.quoteSafety ?? "").trim();
}

function quoteSafetyReasonFromRules(quoteSafetyRules, sku) {
  const target = String(sku).trim().toUpperCase();

  if (!target) {
    return "";
  }

  const rule = quoteSafetyRules?.rulesBySku?.[target];

  return String(rule?.reason ?? "").trim();
}

function effectiveQuoteSafety(product, sku, quoteSafetyRules) {
  const productSafety = quoteSafetyFromProduct(product);

  if (productSafety) {
    return {
      value: productSafety,
      source: "product"
    };
  }

  const ruleSafety = quoteSafetyFromRules(quoteSafetyRules, sku);

  if (ruleSafety) {
    return {
      value: ruleSafety,
      source: "safety-rule"
    };
  }

  return {
    value: "",
    source: "missing"
  };
}

function checkScenarioShape(scenario) {
  const scenarioId = scenario?.id ?? "unknown-scenario";

  requireString(scenario.id, "id", scenarioId);
  requireString(scenario.name, "name", scenarioId);

  if (!scenario.input || typeof scenario.input !== "object") {
    fail(`${scenarioId}: missing input object`);
  }

  if (!scenario.expected || typeof scenario.expected !== "object") {
    fail(`${scenarioId}: missing expected object`);
    return;
  }

  requireString(scenario.expected.primaryArchitecture, "expected.primaryArchitecture", scenarioId);
  requireArray(scenario.expected.acceptableArchitectures, "expected.acceptableArchitectures", scenarioId);
  requireArray(scenario.expected.productFamilies, "expected.productFamilies", scenarioId);
  requireArray(scenario.expected.requiredDependencies, "expected.requiredDependencies", scenarioId);
  requireArray(scenario.expected.missingInfo, "expected.missingInfo", scenarioId);
  requireString(scenario.expected.quoteSafety, "expected.quoteSafety", scenarioId);
  requireArray(scenario.expected.mustNotRecommend, "expected.mustNotRecommend", scenarioId);
}

function checkScenarioProductEvidence(scenario, products, quoteSafetyRules) {
  const scenarioId = scenario.id;
  const expected = scenario.expected;

  for (const sku of asArray(expected.leadProducts)) {
    const product = findProductBySku(products, sku);

    if (!product) {
      warn(`${scenarioId}: lead product SKU not found in product index yet: ${sku}`);
      continue;
    }

    const safety = effectiveQuoteSafety(product, sku, quoteSafetyRules);

    if (!safety.value) {
      fail(`${scenarioId}: lead product ${sku} has no quoteSafety field or quote-safety rule`);
      continue;
    }

    if (safety.value !== expected.quoteSafety) {
      warn(`${scenarioId}: lead product ${sku} uses quoteSafety '${safety.value}' from ${safety.source}; scenario expects '${expected.quoteSafety}'`);
    }

    if (safety.source === "safety-rule" && !quoteSafetyReasonFromRules(quoteSafetyRules, sku)) {
      fail(`${scenarioId}: quote-safety rule for ${sku} is missing a reason`);
    }
  }

  for (const family of asArray(expected.productFamilies)) {
    if (productDataContains(products, family)) {
      continue;
    }

    warn(`${scenarioId}: product family evidence not obvious in product index: ${family}`);
  }

  for (const dependency of asArray(expected.requiredDependencies)) {
    const dependencyText = normalise(dependency);

    if (dependencyText.includes("managed network")) {
      continue;
    }

    if (dependencyText.includes("network design")) {
      continue;
    }

    if (dependencyText.includes("source layout")) {
      continue;
    }

    if (dependencyText.includes("canvas resolution")) {
      continue;
    }

    if (dependencyText.includes("usb host")) {
      continue;
    }

    if (dependencyText.includes("control panel")) {
      continue;
    }

    if (dependencyText.includes("processor input format")) {
      continue;
    }

    if (dependencyText.includes("processor outputs")) {
      continue;
    }

    if (dependencyText.includes("ndi source confirmation")) {
      continue;
    }

    if (dependencyText.includes("multiview output path")) {
      continue;
    }

    if (productDataContains(products, dependency)) {
      continue;
    }

    warn(`${scenarioId}: dependency not obvious in product index: ${dependency}`);
  }
}

function checkCommercialSafety(scenario) {
  const scenarioId = scenario.id;
  const expected = scenario.expected;

  if (normalise(expected.quoteSafety).includes("verify")) {
    return;
  }

  fail(`${scenarioId}: quoteSafety should include a verify/check safety posture`);
}

function checkCoreScenarioCoverage(scenarios) {
  const ids = new Set(scenarios.map((scenario) => scenario.id));

  const requiredIds = [
    "hospitality-sports-bar-8x8",
    "hospitality-large-venue-av-over-ip",
    "small-byod-meeting-room",
    "teams-boardroom-usb-camera-mic",
    "higher-education-teaching-room",
    "simple-hdmi-extension",
    "lcd-video-wall-basic",
    "led-wall-novastar-processor",
    "networkhd-distributed-campus",
    "ndi-camera-multiview-workflow",
    "competitor-io-close-but-not-equivalent"
  ];

  for (const id of requiredIds) {
    if (ids.has(id)) {
      continue;
    }

    fail(`Missing required scenario: ${id}`);
  }
}

function checkQuoteSafetyRuleCoverage(scenarios, quoteSafetyRules) {
  const missing = [];

  for (const scenario of scenarios) {
    for (const sku of asArray(scenario?.expected?.leadProducts)) {
      const target = String(sku).trim().toUpperCase();

      if (!target) {
        continue;
      }

      const rule = quoteSafetyRules?.rulesBySku?.[target];

      if (!rule) {
        missing.push(`${scenario.id}: ${target}`);
        continue;
      }

      if (!String(rule.quoteSafety ?? "").trim()) {
        fail(`${scenario.id}: quote-safety rule missing quoteSafety for ${target}`);
      }

      if (!String(rule.reason ?? "").trim()) {
        fail(`${scenario.id}: quote-safety rule missing reason for ${target}`);
      }
    }
  }

  for (const item of missing) {
    fail(`Missing quote-safety rule for scenario lead product: ${item}`);
  }
}

const scenarioData = readJson(SCENARIO_PATH);
const blindScenarioData = readJson(BLIND_SCENARIO_PATH);
const productData = readJson(PRODUCT_INDEX_PATH);
const quoteSafetyRules = readJson(QUOTE_SAFETY_RULES_PATH);

const scenarios = Array.isArray(scenarioData?.scenarios) ? scenarioData.scenarios : [];
const blindScenarios = Array.isArray(blindScenarioData?.scenarios) ? blindScenarioData.scenarios : [];
const products = getProducts(productData);

if (scenarios.length === 0) {
  fail("No scenarios found in data/wingman-real-av-scenarios.json");
}

if (products.length === 0) {
  fail("No product records found in public/product-intelligence-summary.json");
}

console.log(`[wingman-recommendation-scenarios] Scenarios: ${scenarios.length}`);
console.log(`[wingman-recommendation-scenarios] Product records: ${products.length}`);

checkCoreScenarioCoverage(scenarios);
checkQuoteSafetyRuleCoverage(scenarios, quoteSafetyRules);
checkBlindScenarios(blindScenarios, products, blindScenarioData);

for (const scenario of scenarios) {
  checkScenarioShape(scenario);

  if (scenario?.expected) {
    checkCommercialSafety(scenario);
    checkScenarioProductEvidence(scenario, products, quoteSafetyRules);
  }
}

const duplicateIds = scenarios
  .map((scenario) => scenario.id)
  .filter((id, index, ids) => ids.indexOf(id) !== index);

for (const id of new Set(duplicateIds)) {
  fail(`Duplicate scenario id: ${id}`);
}

if (warnings.length > 0) {
  console.log("");
  console.log("[wingman-recommendation-scenarios] Warnings:");
  for (const warning of warnings) {
    console.log(`- ${warning}`);
  }
}

if (failures.length > 0) {
  console.log("");
  console.error("[wingman-recommendation-scenarios] Check failed:");
  for (const failure of failures) {
    console.error(`- ${failure}`);
  }

  process.exit(1);
}

console.log("");
console.log("[wingman-recommendation-scenarios] Verified real AV scenario contract, quote-safety rules, expected recommendation shape, and product evidence hooks.");
const blindResult = spawnSync(process.execPath, ["node_modules/vitest/vitest.mjs", "run", "src/wingman2/lib/blindRecommendationAcceptance.test.ts"], { stdio: "inherit" });
if (blindResult.status !== 0) process.exit(blindResult.status ?? 1);
console.log(`[wingman-recommendation-scenarios] ${blindScenarios.length} blind scenarios passed through the shared Recommendations boundary.`);
