import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REQUIRED_GATES_FILE = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "verify-required-gates.json",
);

/** Required gates pinned for one verify lane (`normal` or `strict`). */
export function requiredGatesForLane(lane) {
  const gates = JSON.parse(fs.readFileSync(REQUIRED_GATES_FILE, "utf8")).gates ?? [];
  return gates
    .filter((gate) => gate.lanes?.includes(lane))
    .map(({ stage, script }) => ({ stage, script }));
}
