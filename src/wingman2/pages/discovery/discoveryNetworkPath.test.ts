import { describe, expect, it } from "vitest";
import { resolveDiscovery } from "./discoveryQuestionResolver";
import type { DiscoveryAnswers } from "./discoveryTypes";
import { BASIC_MODE_REQUIRED_IDS, SMART_DEFAULTS } from "./discoveryProgressiveDisclosure";

describe("distributed AV network discovery", () => {
  it("does not ask a local single-room project to choose a network", () => {
    expect(resolveDiscovery({ scale: "single-small-room" }, { application: "meeting-room" }).questions.some((step) => step.id === "network-path")).toBe(false);
  });

  it("asks in Essential mode for multi-room or AV-over-IP projects without preselecting a path", () => {
    expect(Object.values(SMART_DEFAULTS).every((defaults) => defaults["network-path"] === undefined)).toBe(true);
    for (const [application, scale] of [["meeting-room", "building-wide"], ["av-over-ip", "single-large-room"]]) {
      const questions = resolveDiscovery({ scale }, { application }).questions.filter((step) => BASIC_MODE_REQUIRED_IDS.includes(step.id as typeof BASIC_MODE_REQUIRED_IDS[number]));
      const network = questions.find((step) => step.id === "network-path");
      expect(network?.options.map((option) => option.value)).toEqual([
        "corporate-av-vlan", "dedicated-av-lan", "unknown-network-path", "no-network-distribution",
      ]);
    }
  });

  it("asks about a video network for NDI and explicit AV-over-IP endpoints", () => {
    const fixtures: DiscoveryAnswers[] = [
      { "uc-purpose": ["video-conferencing"], "uc-camera": ["ndi-network-camera"] },
      { "source-device-workflows": ["avoip-feed-in"] },
      { "physical-source-inputs": JSON.stringify([{ id: "network-input", name: "Feed from rack", type: "avoip-feed-in", position: "central-rack", connector: "shared-ip-network" }]) },
    ];
    for (const evidence of fixtures) {
      const network = resolveDiscovery({ scale: "single-small-room", ...evidence }, { application: "meeting-room" }).questions
        .find(step => step.id === "network-path");
      expect(network?.options.map(option => option.value)).toEqual([
        "corporate-av-vlan", "dedicated-av-lan", "unknown-network-path",
      ]);
      expect(network?.prompt).toContain("An earlier answer requires video over the network");
    }
  });

  it("qualifies network scope when the survey records multiple spaces without assuming distribution", () => {
    const network = resolveDiscovery({
      "physical-space-count": "3",
    }, { application: "meeting-room" }).questions.find(step => step.id === "network-path");
    expect(network?.options.map(option => option.value)).toContain("no-network-distribution");
  });

  it("allows a local AV video path for a presentation stream uplink", () => {
    const network = resolveDiscovery({
      scale: "single-small-room",
      "uc-purpose": ["live-stream-out"],
      "stream-feed": "stream-presentation",
    }, { application: "meeting-room" }).questions.find(step => step.id === "network-path");
    expect(network?.options.map(option => option.value)).toContain("no-network-distribution");
  });

  it("opens the network path when a single-room workflow uses network video sources", () => {
    const questions = resolveDiscovery({
      scale: "single-small-room",
      "source-connection": ["network-video-sources"],
    }, { application: "meeting-room" }).questions;
    expect(questions.map((step) => step.id)).toContain("network-path");
  });
});
