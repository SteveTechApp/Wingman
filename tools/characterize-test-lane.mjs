import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const SCRIPTS = { crash: "test:crash-atomicity", precommit: "precommit:check" };

export function classifyRuns(first, second) {
  if (!Number.isInteger(first) || !Number.isInteger(second)) return "incomplete";
  if (first === 0 && second === 0) return "passed";
  if ((first === 0) !== (second === 0)) return "flake";
  return "failed-both";
}

function laneDirectory(lane) {
  if (!SCRIPTS[lane]) throw new Error(`Unknown lane: ${lane}`);
  const directory = path.resolve("data/runtime/flake-characterization", lane);
  fs.mkdirSync(directory, { recursive: true });
  return directory;
}

function passLogPath(directory, pass) {
  return path.join(directory, `pass-${pass}.log`);
}

function passResultPath(directory, pass) {
  return path.join(directory, `result-pass-${pass}.json`);
}

export function runPass(lane, pass, run = spawnSync) {
  if (pass !== 1 && pass !== 2) throw new Error(`Unknown pass: ${pass}`);
  const directory = laneDirectory(lane);
  const log = passLogPath(directory, pass);
  const fd = fs.openSync(log, "w");
  let result;
  try {
    result = run(process.platform === "win32" ? "npm.cmd" : "npm", ["run", SCRIPTS[lane]], {
      stdio: ["ignore", fd, fd], shell: process.platform === "win32", windowsHide: true,
    });
  } finally { fs.closeSync(fd); }
  if (result.error) fs.appendFileSync(log, `\n${result.error.message}\n`);
  const code = Number.isInteger(result.status) ? result.status : null;
  fs.writeFileSync(passResultPath(directory, pass), JSON.stringify({ lane, pass, code }, null, 2));
  return code ?? 1;
}

export function summarizeLane(lane) {
  const directory = laneDirectory(lane);
  const codes = [];
  const tails = [];
  for (const pass of [1, 2]) {
    let code = null;
    try {
      code = JSON.parse(fs.readFileSync(passResultPath(directory, pass), "utf8")).code ?? null;
    } catch { /* missing pass result */ }
    codes.push(code);
    let log = "";
    try { log = fs.readFileSync(passLogPath(directory, pass), "utf8"); } catch { /* missing pass log */ }
    tails.push(log.split(/\r?\n/).slice(-60).join("\n"));
  }
  const classification = classifyRuns(...codes);
  const summary = `## ${lane} lane ×2: ${classification}\n\n| Pass | Exit |\n| --- | --- |\n| 1 | ${codes[0] ?? "not completed"} |\n| 2 | ${codes[1] ?? "not completed"} |\n`;
  const body = summary + tails.map((tail, index) => `\n### Pass ${index + 1} log tail\n\n\`\`\`text\n${tail.replaceAll("```", "~~~")}\n\`\`\`\n`).join("");
  fs.writeFileSync(path.join(directory, "incident.md"), body);
  fs.writeFileSync(path.join(directory, "result.json"), JSON.stringify({ lane, codes, classification }, null, 2));
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, body);
  if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `classification=${classification}\n`);
  console.log(body);
  return classification === "passed" ? 0 : 1;
}

export function characterize(lane, run = spawnSync) {
  runPass(lane, 1, run);
  runPass(lane, 2, run);
  return summarizeLane(lane);
}

function argumentValue(args, name) {
  const prefix = `${name}=`;
  return args.find((arg) => arg.startsWith(prefix))?.slice(prefix.length);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  const lane = args.find((arg) => !arg.startsWith("--")) || "crash";
  const pass = argumentValue(args, "--pass");
  if (args.includes("--summarize")) process.exitCode = summarizeLane(lane);
  else if (pass) process.exitCode = runPass(lane, Number(pass));
  else process.exitCode = characterize(lane);
}
