import { deskBoxSiteCheck } from "../../lib/discoveryDeskBox";
import { readDiscoverySourceInputs } from "../../lib/discoverySourceInputs";
import {
  isUnknownDiscoveryValue,
  wmDiscoveryAnswerToText,
  wmDiscoveryNormaliseAnswerList,
} from "./discoveryAnswerUtils";
import type { DiscoveryAnswers } from "./discoveryTypes";

export type DiscoveryAnswerSiteCheck = {
  id: string;
  title: string;
  detail: string;
  questionIds: string[];
  nextQuestion: string;
};

function slug(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "item";
}

/**
 * Site checks that follow directly from captured answers. Both the shared
 * review model and the saved room brief read this list, so the two places
 * cannot drift apart.
 */
export function discoveryAnswerSiteChecks(answers: DiscoveryAnswers): DiscoveryAnswerSiteCheck[] {
  const checks: DiscoveryAnswerSiteCheck[] = [];
  const physicalInputs = readDiscoverySourceInputs(answers["physical-source-inputs"]);
  if (physicalInputs.some((row) => !row.type || !row.name.trim() || row.position === "unknown" || (!row.deskBox && row.connector === "unknown"))) {
    checks.push({
      id: "incomplete-physical-inputs",
      title: "Incomplete input details",
      detail: "Confirm the source type, name, position and connector for each incomplete physical input.",
      questionIds: ["source-device-workflows"],
      nextQuestion: "Can you confirm the source type, name, position and connector for each incomplete physical input?",
    });
  }
  physicalInputs.forEach((row, index) => {
    if (!row.deskBox) return;
    const detail = deskBoxSiteCheck(row.name.trim(), row.deskBox);
    checks.push({
      id: `desk-box-site-check-${index}-${slug(row.name || "table")}`,
      title: "Desk box site check",
      detail,
      questionIds: ["source-device-workflows"],
      nextQuestion: `Can you confirm ${detail.replace(/^Confirm\s+/i, "").replace(/[.!]+$/g, "").replace(/^./, (letter) => letter.toLowerCase())}?`,
    });
  });

  const kvmSelected = wmDiscoveryNormaliseAnswerList(answers.usb).includes("remote-kvm");
  const kvmDetails = [answers["kvm-operator-position"], answers["kvm-computer"]]
    .map((value) => wmDiscoveryAnswerToText(value).trim())
    .filter(Boolean);
  if (kvmSelected && kvmDetails.length < 2) {
    checks.push({
      id: "kvm-operator-computer",
      title: "Remote computer control check",
      detail: "Confirm the keyboard and mouse position and the computer it controls.",
      questionIds: ["usb-kvm-operation"],
      nextQuestion: "Where are the keyboard and mouse, and which computer do they control?",
    });
  }

  const remoteManagement = wmDiscoveryNormaliseAnswerList(answers["remote-management"])
    .filter((value) => !["no-remote-management", "unknown-remote-management"].includes(value) && !isUnknownDiscoveryValue(value));
  if (remoteManagement.length) {
    checks.push({
      id: "remote-management-responsibility",
      title: "Remote support ownership check",
      detail: "Confirm support ownership, managed devices, IT-approved access and remote actions with the customer’s IT or AV team.",
      questionIds: ["remote-management"],
      nextQuestion: "Who owns remote support, managed devices, IT-approved access and remote actions?",
    });
  }

  const byodValues = wmDiscoveryNormaliseAnswerList(answers["byod-connection-points"]);
  if (byodValues.includes("byod-usbc-power")) {
    checks.push({
      id: "byod-usbc-power",
      title: "USB-C charging check",
      detail: "Confirm guest laptop USB-C compatibility, required charging wattage and delivered power along the installed path.",
      questionIds: ["byod-connection-points"],
      nextQuestion: "Can you confirm guest laptop USB-C compatibility, required charging wattage and delivered power along the installed path?",
    });
  }

  const controlValues = wmDiscoveryNormaliseAnswerList(answers.control);
  if (controlValues.some((value) => ["third-party-control", "custom-touch-panel"].includes(value))) {
    checks.push({
      id: "control-platform-check",
      title: "Control platform check",
      detail: "Verify the named control platform, device interfaces and programming and commissioning ownership.",
      questionIds: ["control"],
      nextQuestion: "Which control platform, device interfaces and programming and commissioning owner are confirmed?",
    });
  }
  return checks;
}
