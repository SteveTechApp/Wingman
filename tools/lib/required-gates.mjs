import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REQUIRED_GATES_FILE = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "verify-required-gates.json",
);

export const REQUIRED_GATE_LANES = ["normal", "strict"];
export const REQUIRED_GATE_STAGES = ["build", "data", "contract", "visual"];
const ALLOWED_GATE_KEYS = new Set(["stage", "script", "lanes"]);

/** Validate the parsed shared pin file and return actionable problems. */
export function validateRequiredGatesData(data) {
  const problems = [];
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    return ["the file must contain a JSON object with a `gates` array"];
  }
  if (!Array.isArray(data.gates) || data.gates.length === 0) {
    return ["`gates` must be a non-empty array"];
  }
  const seen = new Set();
  data.gates.forEach((gate, index) => {
    const where = `gates[${index}]`;
    if (!gate || typeof gate !== "object" || Array.isArray(gate)) {
      problems.push(`${where} must be an object with stage, script and lanes`);
      return;
    }
    for (const key of Object.keys(gate)) {
      if (!ALLOWED_GATE_KEYS.has(key)) problems.push(`${where} has unknown key \`${key}\``);
    }
    if (typeof gate.stage !== "string" || !REQUIRED_GATE_STAGES.includes(gate.stage)) {
      problems.push(
        `${where}.stage must be one of ${REQUIRED_GATE_STAGES.map((stage) => `\`${stage}\``).join(", ")}`,
      );
    }
    if (typeof gate.script !== "string" || !gate.script.trim()) {
      problems.push(`${where}.script must be a non-empty script name`);
    }
    if (!Array.isArray(gate.lanes) || gate.lanes.length === 0) {
      problems.push(`${where}.lanes must be a non-empty array`);
    } else {
      const lanes = new Set();
      for (const lane of gate.lanes) {
        if (!REQUIRED_GATE_LANES.includes(lane)) {
          problems.push(
            `${where}.lanes contains \`${String(lane)}\`; expected ${REQUIRED_GATE_LANES.map((name) => `\`${name}\``).join(" or ")}`,
          );
        }
        if (lanes.has(lane)) problems.push(`${where}.lanes lists \`${lane}\` more than once`);
        lanes.add(lane);
      }
    }
    if (typeof gate.stage === "string" && typeof gate.script === "string") {
      const key = `${gate.stage}:${gate.script}`;
      if (seen.has(key)) problems.push(`${where} duplicates the gate \`${key}\``);
      seen.add(key);
    }
  });
  return problems;
}

/** Read and validate the shared required-gate file. */
export function loadRequiredGates(file = REQUIRED_GATES_FILE) {
  const data = JSON.parse(fs.readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
  const problems = validateRequiredGatesData(data);
  if (problems.length > 0) {
    throw new Error(`Invalid ${file}: ${problems.join("; ")}`);
  }
  return data.gates;
}

/** Required gates pinned for one verify lane (`normal` or `strict`). */
export function requiredGatesForLane(lane, file = REQUIRED_GATES_FILE) {
  if (!REQUIRED_GATE_LANES.includes(lane)) {
    throw new Error(`Unknown required-gate lane: ${String(lane)}`);
  }
  return loadRequiredGates(file)
    .filter((gate) => gate.lanes.includes(lane))
    .map(({ stage, script }) => ({ stage, script }));
}
