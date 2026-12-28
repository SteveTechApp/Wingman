import { describe, expect, it } from "vitest";
import { deriveDiscoveryAudioDesign } from "../../lib/discoveryAudioDesign";
import { buildSystemDesign } from "../../lib/discoverySystemDesign";
import { generateProjectTopologyFromDiscovery, normaliseProjectTopology } from "../../lib/projectTopology";
import { discoveryAnswerChanges } from "./DiscoveryAnswerReview";
import { wmDiscoveryFilterUnifiedCommsQuestions } from "./discoveryAnswerUtils";
import { orderFocusedDiscoveryQuestions } from "./discoveryQuestions";
import { plainDiscoveryOption, plainDiscoveryQuestion } from "./discoveryPlainLanguage";
import { resolveDiscovery } from "./discoveryQuestionResolver";
import { refreshRoomLayout, updateOperationalAnswer } from "./operationalDiscovery";
import type { DiscoveryAnswers } from "./discoveryTypes";

function interview(answers: DiscoveryAnswers) {
  const questions = resolveDiscovery(answers, { application: String(answers.opportunity) }).questions;
  return orderFocusedDiscoveryQuestions(wmDiscoveryFilterUnifiedCommsQuestions(questions, answers));
}

describe("bespoke room discovery", () => {
  it("captures keyboard/mouse and touch in a teaching room with no calls", () => {
    const answers = {
      opportunity: "classroom", "uc-purpose": ["no-uc"],
      usb: ["remote-kvm", "interactive-usb", "room-pc-uc"],
      "source-count-exact": "11", "display-count-exact": "12",
    };
    expect(interview(answers).map(step => step.id)).toContain("usb");
    const topology = generateProjectTopologyFromDiscovery({ answers });
    expect(topology.devices.filter(device => device.category === "display")).toHaveLength(12);
    expect(topology.connections).toEqual(expect.arrayContaining([
      expect.objectContaining({ fromDeviceId: "device-kvm-station", toDeviceId: "device-room-host", services: ["usb-kvm"] }),
      expect.objectContaining({ fromDeviceId: "device-interactive-usb", toDeviceId: "device-room-host", services: ["usb-2"] }),
    ]));
    expect(topology.devices.some(device => device.category === "camera" || device.category === "microphone")).toBe(false);
  });

  it("keeps both Teams and guest hosts on the USB switch and gives camera and touch separate paths", () => {
    const answers = {
      opportunity: "meeting-room", "uc-purpose": ["video-conferencing"],
      "uc-platform": ["microsoft-teams-room", "byom-user-laptop"],
      "uc-camera": ["usb-ptz-camera"], "uc-microphones": ["no-microphones"],
      usb: ["switchable-host-usb", "usb3-high-bandwidth-path", "interactive-usb"],
    };
    const topology = generateProjectTopologyFromDiscovery({ answers });
    expect(topology.connections.filter(route => route.fromDeviceId === "device-usb-host-switch")).toHaveLength(2);
    expect(topology.connections).toEqual(expect.arrayContaining([
      expect.objectContaining({ fromDeviceId: "device-camera", toDeviceId: "device-usb-host-switch", services: ["usb-3"] }),
      expect.objectContaining({ fromDeviceId: "device-interactive-usb", toDeviceId: "device-usb-host-switch", services: ["usb-2"] }),
    ]));
    expect(topology.devices.some(device => device.category === "microphone")).toBe(false);
    const usb = interview(answers).find(step => step.id === "usb")!;
    expect(usb.options.map(option => option.value)).not.toContain("no-usb");
    expect(updateOperationalAnswer(answers, usb, "no-usb")).toEqual(answers);
  });

  it("uses venue coverage and sports viewing questions without assuming network distribution", () => {
    const answers = { market: "hospitality", environment: "sports", opportunity: "hospitality" };
    const questions = interview(answers);
    const scope = questions.find(step => step.id === "scale")!;
    expect(scope.question).toBe("Which areas of the bar or venue need AV?");
    expect(scope.options.map(option => option.value))
      .toEqual(["single-venue-area", "multi-room", "building-wide", "unknown-scale"]);
    expect(questions.find(step => step.id === "displays")?.question).toBe("How many screen feeds does the venue need?");
    expect(questions.find(step => step.id === "control")?.prompt).toContain("match-day settings");
    expect(questions.find(step => step.id === "network-path")?.options.some(option => option.value === "no-network-distribution")).toBe(true);
    const previous = interview({ ...answers, scale: "single-large-room" }).find(step => step.id === "scale")!;
    expect(previous.options.find(option => option.value === "single-large-room")?.label).toBe("One viewing area");
    expect(scope.plainOptions).toBe(true);
    const multi = scope.options.find(option => option.value === "multi-room")!;
    expect(multi).toMatchObject({ label: "Several viewing areas", help: "For example, bar, dining and terrace areas." });
    expect(Object.keys(multi).sort()).toEqual(["help", "label", "value"]);
    expect(plainDiscoveryOption(scope, multi).label).toBe("Several viewing areas");
    expect(plainDiscoveryOption(scope, scope.options.find(option => option.value === "single-venue-area")!).label).toBe("One viewing area");
    expect(plainDiscoveryOption(scope, scope.options.find(option => option.value === "unknown-scale")!).label).toBe("Coverage to confirm");
    expect(plainDiscoveryQuestion(scope).options.find(option => option.value === "multi-room")?.label).toBe("Several viewing areas");
    expect(plainDiscoveryOption({ id: "scale" }, { value: "multi-room", label: "Multiple rooms / zones" }).label).toBe("Several rooms or areas");
    const control = questions.find(step => step.id === "control")!;
    expect(control.contextualCopy).toBe(true);
    expect(plainDiscoveryOption(control, { value: "touch-panel", label: "Venue touch screen" }).label).toBe("Use a room touchscreen");
    expect(plainDiscoveryOption({ id: "control" }, { value: "touch-panel", label: "Touch panel" }).label).toBe("Use a room touchscreen");
  });

  it("only offers display totals that cover the selected main and repeater screens", () => {
    const standalone = interview({ opportunity: "classroom", "primary-display": "single-projector" })
      .find(step => step.id === "displays")!;
    expect(standalone.options.map(option => option.value)).not.toContain("video-wall-output");
    const questions = interview({ opportunity: "classroom", "primary-display": "dual-large-flat-panels",
      "repeater-displays": "nine-plus-repeater-displays" });
    expect(questions.findIndex(step => step.id === "repeater-displays")).toBeLessThan(questions.findIndex(step => step.id === "displays"));
    const options = questions.find(step => step.id === "displays")!.options;
    expect(options.map(option => option.value)).toEqual(["nine-plus-displays"]);
  });

  it("keeps the generated venue routes on local video after an explicit no-network answer", () => {
    const answers = { opportunity: "hospitality", scale: "building-wide", "network-path": "no-network-distribution",
      "source-device-workflows": ["broadcast-tv-feeds"], "display-count-exact": "12" };
    const topology = generateProjectTopologyFromDiscovery({ answers });
    expect(topology.devices).toContainEqual(expect.objectContaining({ category: "switching-core" }));
    expect(topology.connections.some(route => route.services.includes("av-over-ip"))).toBe(false);
    const camera = interview({ ...answers, "uc-purpose": "video-conferencing" }).find(step => step.id === "uc-camera")!;
    expect(camera.options.map(option => option.value)).not.toContain("ndi-network-camera");
  });

  it("reopens display confirmation when only the exact count becomes invalid", () => {
    const answers = {
      opportunity: "classroom", "primary-display": "dual-large-flat-panels",
      "repeater-displays": "one-two-repeater-displays", displays: "three-eight-displays", "display-count-exact": "3",
    };
    const questions = interview(answers);
    const primary = questions.find(step => step.id === "primary-display")!;
    const next = updateOperationalAnswer(answers, primary, "three-large-flat-panels");
    expect(next.displays).toBe("three-eight-displays");
    const impact = discoveryAnswerChanges(answers, next, questions, "primary-display");
    expect(impact.questionIds).toContain("displays");
    expect(impact.advice.join(" ")).toContain("need at least 4 feeds");
  });

  it("flags a venue feed total that exceeds the newly entered screen layout", () => {
    const answers = {
      market: "hospitality", environment: "sports", opportunity: "hospitality",
      "primary-display": "dual-large-flat-panels", displays: "nine-plus-displays", "display-count-exact": "12",
    };
    const questions = interview(answers);
    const repeaters = questions.find(step => step.id === "repeater-displays")!;
    const next = updateOperationalAnswer(answers, repeaters, "three-four-repeater-displays");
    expect(next["display-count-exact"]).toBeUndefined();
    const impact = discoveryAnswerChanges(answers, next, questions, repeaters.id);
    expect(impact.questionIds).toContain("displays");
    expect(impact.advice.join(" ")).toContain("5–6 video feeds");
  });

  it("qualifies the number and feeds of production cameras independently of conferencing", () => {
    const answers = {
      opportunity: "classroom", "uc-purpose": ["recording-streaming", "live-stream-out"],
      "uc-camera": ["hdmi-ptz-camera"], "uc-camera-count": "five-plus-cameras",
      "camera-count-exact": "6", "uc-multi-camera-path": "multi-camera-non-ndi",
    };
    expect(interview(answers).map(step => step.id)).toEqual(expect.arrayContaining([
      "stream-feed", "stream-audience", "uc-camera-count", "uc-multi-camera-path", "uc-camera-routing",
    ]));
    const topology = generateProjectTopologyFromDiscovery({ answers });
    expect(topology.devices.find(device => device.id === "device-camera")?.quantity).toBe(6);
    expect(topology.devices.find(device => device.category === "camera-bridge")?.sku).toBeUndefined();
  });

  it("retains display playback without inventing a separate audio or control system", () => {
    const answers = { opportunity: "classroom", audio: "display-audio", control: "no-user-control" };
    expect(deriveDiscoveryAudioDesign(answers)?.requiredScope).toEqual([]);
    expect(interview(answers).map(step => step.id)).not.toContain("audio-zones");
    const design = buildSystemDesign({
      savedAt: "",
      roomModel: { audioPath: "The screens' own speakers", controlNeeds: ["No user control needed"] },
    });
    expect(design.slots.some(slot => slot.kind === "room-audio" || slot.kind === "control")).toBe(false);
  });

  it("retains authored multi-zone fibre routes and exposes remote and third-party control follow-ups", () => {
    const answers = {
      opportunity: "av-over-ip", scale: "multi-room", control: ["third-party-control"],
      "remote-management": ["manage-status-alerts"], "source-count-exact": "2", "display-count-exact": "2",
    };
    const questions = interview(answers).map(step => step.id);
    expect(questions).toEqual(expect.arrayContaining(["remote-management", "control-operation", "network-path"]));
    const topology = generateProjectTopologyFromDiscovery({ answers });
    const source = topology.devices.find(device => device.category === "source")!;
    const display = topology.devices.find(device => device.category === "display")!;
    const authored = normaliseProjectTopology({
      ...topology, mode: "advanced",
      operatingModes: [{ id: "split", name: "Partition closed", partitionState: "closed" }],
      signalExclusions: [{ id: "isolation", fromDeviceId: source.id, toDeviceId: display.id, fromUnit: 1, toUnit: 1,
        services: ["analogue-audio"], operatingModeIds: ["split"] }],
      devices: topology.devices.map(device => device.id === source.id ? { ...device, ports: [
        { id: "fibre-output", name: "Fibre output", direction: "output", connector: "LC", services: ["video"], status: "confirmed" },
      ] } : device),
      connections: [...topology.connections, {
        id: "commissioned-fibre", fromDeviceId: source.id, toDeviceId: display.id, services: ["video"],
        fromPort: "fibre-output", operatingModeIds: ["split"],
        transport: "fibre-mm", lengthMetres: 42, lengthMode: "confirmed", status: "confirmed", generatedByDiscovery: false,
      }],
      signalRequirements: [{ id: "zone-a", fromDeviceId: source.id, toDeviceId: display.id, fromUnit: 1, toUnit: 1, services: ["video"] }],
    });
    const refreshed = refreshRoomLayout({ ...answers, scale: "single-large-room" }, {}, authored);
    expect(refreshed.mode).toBe("advanced");
    expect(refreshed.signalRequirements).toEqual(authored.signalRequirements);
    expect(refreshed.operatingModes).toEqual(authored.operatingModes);
    expect(refreshed.signalExclusions).toEqual(authored.signalExclusions);
    expect(refreshed.devices.find(device => device.id === source.id)?.ports?.[0]?.id).toBe("fibre-output");
    expect(refreshed.connections.find(route => route.id === "commissioned-fibre")).toEqual(authored.connections.at(-1));
    expect(buildSystemDesign({ savedAt: "", roomModel: { controlNeeds: ["Third-party control"] } }).openQuestions.join(" "))
      .toMatch(/Verify the room control interface/);
  });
});
