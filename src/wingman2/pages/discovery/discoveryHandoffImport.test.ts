import { describe, expect, it } from "vitest";

import { generateProjectTopologyFromDiscovery } from "../../lib/projectTopology";
import type { DiscoveryHandoff } from "../../lib/discoveryTemplateHandoff";
import type { TemplateBomRow } from "../../lib/roomTemplates";
import { resolveDiscovery } from "./discoveryQuestionResolver";
import { wmDiscoveryFilterUnifiedCommsQuestions } from "./discoveryAnswerUtils";
import { buildDiscoveryHandoffState } from "./discoveryHandoffImport";

describe("buildDiscoveryHandoffState", () => {
  it("migrates the retired USB, NDI, audio and location fields", () => {
    const handoff: DiscoveryHandoff = {
      mode: "standard",
      answers: {
        opportunity: "classroom",
        "usb-path": ["user-laptop-host"],
        "source-connection": ["cameras-ndi-network-streams"],
        audio: ["mic-conferencing"],
        distance: "12 m",
      },
      notes: {
        "usb-path": "legacy USB note",
        distance: "12 m",
        infrastructure: "ceiling void",
      },
    };

    const state = buildDiscoveryHandoffState(handoff);

    expect(state.answers.usb).toEqual(["byod-byom"]);
    expect(state.answers["uc-purpose"]).toBe("video-conferencing");
    expect(state.answers["source-connection"]).toBeUndefined();
    expect(state.answers["uc-camera"]).toEqual(["ndi-network-camera"]);
    expect(state.answers["uc-camera-routing"]).toEqual(["camera-to-displays"]);
    expect(state.answers.audio).toBeUndefined();
    expect(state.answers["uc-microphones"]).toEqual(["unknown-microphones"]);
    expect(state.answers["uc-microphone-connection"]).toEqual(["unknown-microphone-connection"]);
    expect(state.answers["usb-path"]).toBeUndefined();
    expect(state.answers.distance).toBeUndefined();
    expect(state.notes["locations-connections"]).toBe("12 m | ceiling void");
    expect(state.notes["usb-path"]).toBeUndefined();
    expect(state.notes.distance).toBeUndefined();
    expect(state.notes.infrastructure).toBeUndefined();
    expect(state.topology.devices.length).toBeGreaterThan(0);
  });

  it("keeps NDI-only handoffs on camera distribution and drops inactive USB values", () => {
    const state = buildDiscoveryHandoffState({
      mode: "standard",
      answers: {
        "usb-path": ["no-usb-path-needed"],
        "source-connection": ["cameras-ndi-network-streams"],
        audio: ["mic-conferencing"],
      },
    });

    expect(state.answers.usb).toEqual(["no-usb"]);
    expect(state.answers["uc-purpose"]).toBe("camera-distribution-only");
    expect(state.answers["source-connection"]).toBeUndefined();
    expect(state.answers.audio).toBeUndefined();
  });

  it("keeps a supplied template topology and lands on the requested question", () => {
    const topology = generateProjectTopologyFromDiscovery({
      answers: { opportunity: "meeting-room" },
    });
    const bom: TemplateBomRow = {
      id: "bom-1",
      sku: "NHD-150-RX",
      description: "NetworkHD receiver",
      role: "Display receiver",
      qty: 1,
      type: "Required",
      status: "selected",
      evidence: "Template source",
      notes: "",
    };

    const state = buildDiscoveryHandoffState({
      mode: "template-edit",
      templateId: "template-1",
      templateName: "Boardroom template",
      templateMarket: "Corporate",
      sourceTemplateId: "source-1",
      sourceTemplateName: "Source template",
      answers: { opportunity: "meeting-room" },
      topology,
      bom: [bom],
      startAtQuestionId: "displays",
    });

    expect(state.discoveryMode).toBe("template-edit");
    expect(state.topology.devices.map((device) => device.id)).toEqual(
      topology.devices.map((device) => device.id),
    );
    expect(state.topology.locations.map((location) => location.id)).toEqual(
      topology.locations.map((location) => location.id),
    );
    expect(state.topology.connections.map((connection) => connection.id)).toEqual(
      topology.connections.map((connection) => connection.id),
    );
    expect(state.templateEditId).toBe("template-1");
    expect(state.templateDraftName).toBe("Boardroom template");
    expect(state.templateDraftMarket).toBe("Corporate");
    expect(state.sourceTemplateId).toBe("source-1");
    expect(state.sourceTemplateName).toBe("Source template");
    expect(state.sourceTemplateBom).toEqual([bom]);

    const startQuestions = wmDiscoveryFilterUnifiedCommsQuestions(
      resolveDiscovery(state.answers, { application: "meeting-room" }).questions,
      state.answers,
    );
    expect(startQuestions[state.activeIndex]?.id).toBe("displays");
  });
});
