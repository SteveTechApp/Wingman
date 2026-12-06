import { TEMPLATE_MARKETS } from "../../lib/templateMarkets";
import {
  generateProjectTopologyFromDiscovery,
  normaliseProjectTopology,
  type ProjectTopology,
} from "../../lib/projectTopology";
import { roomTopologyHasDraft } from "../../lib/roomTopologyDraft";
import type {
  DiscoveryHandoff,
  DiscoveryHandoffMode,
} from "../../lib/discoveryTemplateHandoff";
import type { TemplateBomRow } from "../../lib/roomTemplates";
import { getVisibleDiscoveryQuestions } from "./discoveryQuestions";
import {
  resolveDiscoveryStartIndex,
  wmDiscoveryAnswerToText,
  wmDiscoveryFilterUnifiedCommsQuestions,
  wmDiscoveryNormaliseAnswerList,
} from "./discoveryAnswerUtils";
import { normalizeLegacyDiscoveryAnswers } from "./operationalDiscovery";
import type { DiscoveryAnswers, DiscoveryNotes } from "./discoveryTypes";

export type DiscoveryHandoffState = {
  answers: DiscoveryAnswers;
  notes: DiscoveryNotes;
  topology: ProjectTopology;
  activeIndex: number;
  discoveryMode: DiscoveryHandoffMode;
  templateEditId?: string;
  templateDraftName: string;
  templateDraftMarket: string;
  sourceTemplateId?: string;
  sourceTemplateName?: string;
  sourceTemplateBom: TemplateBomRow[];
};

/**
 * Normalise a one-time Discovery handoff before the page adopts it.
 *
 * Older handoffs can still contain the retired USB, NDI and microphone paths.
 * Those are migrated into the governed answers here, together with the legacy
 * location notes and topology, so the page only has to write the result into
 * its own state stores.
 */
export function buildDiscoveryHandoffState(
  handoff: DiscoveryHandoff,
): DiscoveryHandoffState {
  const incomingAnswers = normalizeLegacyDiscoveryAnswers({
    ...((handoff.answers ?? {}) as DiscoveryAnswers),
  });
  const incomingNotes = {
    ...((handoff.notes ?? {}) as DiscoveryNotes),
  };

  const currentUsb = wmDiscoveryNormaliseAnswerList(incomingAnswers.usb);
  const legacyUsb = wmDiscoveryNormaliseAnswerList(incomingAnswers["usb-path"]).map((value) => {
    if (value === "no-usb-path-needed") return "no-usb";
    if (value === "unknown-usb-path") return "unknown-usb";
    if (value === "user-laptop-host") return "byod-byom";
    return value;
  });
  let mergedUsb = Array.from(new Set([...currentUsb, ...legacyUsb]));
  if (mergedUsb.some((value) => value !== "no-usb" && value !== "unknown-usb")) {
    mergedUsb = mergedUsb.filter((value) => value !== "no-usb" && value !== "unknown-usb");
  }
  if (mergedUsb.length) incomingAnswers.usb = mergedUsb;

  const activeLegacyUsb = mergedUsb.some((value) => value !== "no-usb" && value !== "unknown-usb");
  if (activeLegacyUsb && !incomingAnswers["uc-purpose"]) {
    incomingAnswers["uc-purpose"] = "video-conferencing";
  }

  const sourceConnections = wmDiscoveryNormaliseAnswerList(incomingAnswers["source-connection"]);
  if (sourceConnections.includes("cameras-ndi-network-streams")) {
    const migratedSourceConnections = sourceConnections.filter((value) => value !== "cameras-ndi-network-streams");
    if (migratedSourceConnections.length) {
      incomingAnswers["source-connection"] = migratedSourceConnections;
    } else {
      delete incomingAnswers["source-connection"];
    }
    incomingAnswers["uc-purpose"] = incomingAnswers["uc-purpose"] || "camera-distribution-only";
    incomingAnswers["uc-camera"] = incomingAnswers["uc-camera"] || ["ndi-network-camera"];
    incomingAnswers["uc-camera-routing"] = incomingAnswers["uc-camera-routing"] || ["camera-to-displays"];
  }

  const legacyAudio = wmDiscoveryNormaliseAnswerList(incomingAnswers.audio);
  if (legacyAudio.includes("mic-conferencing")) {
    const migratedAudio = legacyAudio.filter((value) => value !== "mic-conferencing");
    if (migratedAudio.length) {
      incomingAnswers.audio = migratedAudio;
    } else {
      delete incomingAnswers.audio;
    }
    incomingAnswers["uc-purpose"] = incomingAnswers["uc-purpose"] || "video-conferencing";
    incomingAnswers["uc-microphones"] = incomingAnswers["uc-microphones"] || ["unknown-microphones"];
    incomingAnswers["uc-microphone-connection"] =
      incomingAnswers["uc-microphone-connection"] || ["unknown-microphone-connection"];
  }

  const incomingTopology = roomTopologyHasDraft(handoff.topology)
    ? normaliseProjectTopology(handoff.topology)
    : generateProjectTopologyFromDiscovery({
        answers: incomingAnswers,
        notes: incomingNotes,
        application: wmDiscoveryAnswerToText(incomingAnswers.opportunity),
      });

  const legacyLocationNotes = [incomingNotes.distance, incomingNotes.infrastructure].filter(Boolean).join(" | ");
  if (legacyLocationNotes && !incomingNotes["locations-connections"]) {
    incomingNotes["locations-connections"] = legacyLocationNotes;
  }

  delete incomingAnswers["usb-path"];
  delete incomingAnswers.distance;
  delete incomingAnswers.infrastructure;
  delete incomingNotes["usb-path"];
  delete incomingNotes.distance;
  delete incomingNotes.infrastructure;

  const startApplication = wmDiscoveryAnswerToText(incomingAnswers.opportunity);
  const startQuestions = wmDiscoveryFilterUnifiedCommsQuestions(
    getVisibleDiscoveryQuestions(startApplication, incomingAnswers),
    incomingAnswers,
  );

  return {
    answers: incomingAnswers,
    notes: incomingNotes,
    topology: incomingTopology,
    activeIndex: resolveDiscoveryStartIndex(startQuestions, incomingAnswers, handoff.startAtQuestionId),
    discoveryMode: handoff.mode,
    templateEditId: handoff.templateId,
    templateDraftName: handoff.templateName ?? "",
    templateDraftMarket: handoff.templateMarket || TEMPLATE_MARKETS[0],
    sourceTemplateId: handoff.sourceTemplateId,
    sourceTemplateName: handoff.sourceTemplateName,
    sourceTemplateBom: handoff.bom ?? [],
  };
}
