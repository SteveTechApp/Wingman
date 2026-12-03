import { describe, expect, it } from "vitest";
import { baseDiscoveryQuestions } from "./discoveryQuestions";
import { operationalQuestion, supportingRoomScope, updateOperationalAnswer, refreshRoomLayout } from "./operationalDiscovery";
import { createBlankProjectTopology } from "../../lib/projectTopology";

describe("operational discovery", () => {
  it("keeps canonical routing values while presenting customer language", () => {
    const original = baseDiscoveryQuestions.find(row => row.id === "display-behaviour")!;
    const presented = operationalQuestion(original);
    expect(presented.question).toBe("How should the primary and repeater displays behave?");
    expect(presented.options.map(row => row.value)).toEqual(original.options.map(row => row.value));
    expect(presented.question).toContain("primary and repeater displays");
  });
  it("removes inactive camera details when conferencing is removed without losing room facts", () => {
    const next = updateOperationalAnswer({ opportunity: "meeting-room", "uc-purpose": ["video-conferencing"], "uc-camera": "usb-ptz-camera", "room-occupancy": "20" }, baseDiscoveryQuestions.find(row => row.id === "uc-purpose")!, "no-uc");
    expect(next["uc-purpose"]).toEqual(["no-uc"]);
    expect(next["uc-camera"]).toBeUndefined();
    expect(next["room-occupancy"]).toBe("20");
  });
  it("clears an exact-only camera count when a camera stream changes to presentation-only", () => {
    const initial: Record<string, string | string[]> = {
      opportunity: "meeting-room", "uc-purpose": ["live-stream-out"], "stream-feed": "stream-camera",
      "stream-audience": "stream-private", "uc-camera": ["hdmi-ptz-camera"],
      "camera-count-exact": "2", "uc-camera-routing": ["camera-to-streaming"],
      "uc-multi-camera-path": "multi-camera-non-ndi", "room-occupancy": "20",
    };
    const streamFeed = baseDiscoveryQuestions.find(row => row.id === "stream-feed")!;
    const next = updateOperationalAnswer(initial, streamFeed, "stream-presentation");
    expect(next["uc-camera"]).toBeUndefined();
    expect(next["uc-camera-routing"]).toBeUndefined();
    expect(next["camera-count-exact"]).toBeUndefined();
    expect(next["uc-multi-camera-path"]).toBeUndefined();
    expect(next["stream-audience"]).toBe("stream-private");
    expect(next["room-occupancy"]).toBe("20");
  });
  it("removes display-behaviour answers that become unavailable after the primary or repeater count changes", () => {
    const initial = {
      opportunity: "meeting-room",
      "primary-display": "lcd-video-wall",
      displays: "two-displays",
      "repeater-displays": "one-two-repeater-displays",
      "display-behaviour": ["same-content-all-displays", "video-wall-or-processor-feed", "overflow-viewing", "room-wide-visibility"],
    };
    const primaryChanged = updateOperationalAnswer(initial, baseDiscoveryQuestions.find(row => row.id === "primary-display")!, "single-large-flat-panel");
    expect(primaryChanged["display-behaviour"]).toEqual(["same-content-all-displays", "overflow-viewing", "room-wide-visibility"]);

    const repeatersRemoved = updateOperationalAnswer(primaryChanged, baseDiscoveryQuestions.find(row => row.id === "repeater-displays")!, "no-repeater-displays");
    expect(repeatersRemoved["display-behaviour"]).toEqual(["same-content-all-displays"]);
  });
  it("drops stale calling and room audio destinations on upstream changes", () => {
    const initial = {
      opportunity: "meeting-room",
      "uc-purpose": ["video-conferencing", "recording-streaming"],
      "uc-platform": "microsoft-teams-room",
      "mtr-av-integration": "mtr-bidirectional-av",
      "uc-camera-routing": ["camera-to-conferencing", "camera-to-recording"],
      "uc-audio-processing": ["dsp-aec-automix", "independent-record-mix"],
      "audio-route": ["extract-at-source", "route-to-uc-host", "route-to-recorder", "route-to-room-amplifier"],
      audio: "room-audio",
    };
    const recording = updateOperationalAnswer(initial, baseDiscoveryQuestions.find(row => row.id === "uc-purpose")!, "video-conferencing");
    expect(recording["uc-platform"]).toBeUndefined();
    expect(recording["mtr-av-integration"]).toBeUndefined();
    expect(recording["uc-camera-routing"]).toEqual(["camera-to-recording"]);
    expect(recording["uc-audio-processing"]).toEqual(["independent-record-mix"]);
    expect(recording["audio-route"]).toEqual(["extract-at-source", "route-to-recorder", "route-to-room-amplifier"]);

    const withoutRoomSpeakers = { ...recording, audio: [] };
    const displayPlayback = updateOperationalAnswer(withoutRoomSpeakers, baseDiscoveryQuestions.find(row => row.id === "audio")!, "display-audio");
    expect(displayPlayback["audio-route"]).toEqual(["extract-at-source", "route-to-recorder"]);
  });
  it("reopens the exact display-feed count when repeaters increase the minimum", () => {
    const initial = {
      opportunity: "meeting-room", "primary-display": "dual-large-flat-panels",
      displays: "three-eight-displays", "display-count-exact": "3",
    };
    const next = updateOperationalAnswer(initial, baseDiscoveryQuestions.find(row => row.id === "repeater-displays")!, "three-four-repeater-displays");
    expect(next.displays).toBe("three-eight-displays");
    expect(next["display-count-exact"]).toBeUndefined();
  });
  it("includes environment-specific supporting scope without claiming models or quantities", () => {
    const scope = supportingRoomScope({ opportunity: "classroom", audio: "room-speakers", "uc-purpose": ["recording-streaming"], control: ["touch-panel"], "network-path": "corporate-av-vlan" }, createBlankProjectTopology());
    expect(scope.join(" ")).toContain("Cameras and microphones");
    expect(scope.join(" ")).toContain("Network switching");
    expect(scope.join(" ")).toContain("Mounting, rack space and power");
  });
  it("builds the exact requested display positions and retains selected equipment when refreshed", () => {
    const old = { ...createBlankProjectTopology(), locations: [{ id: "speakers", name: "Audience", type: "ceiling" as const }],
      devices: [{ id: "saved-speaker", name: "Preferred speaker", category: "speaker", locationId: "speakers", sku: "SP-1", manufacturer: "Audio brand", quantity: 6, thirdParty: true, status: "assumed" as const }] };
    const refreshed = refreshRoomLayout({ opportunity: "classroom", sources: "two-four-sources", "source-count-exact": "3", displays: "three-eight-displays", "display-count-exact": "5" }, {}, old);
    expect(refreshed.devices.filter(device => device.category === "display")).toHaveLength(5);
    expect(refreshed.devices.find(device => device.id === "saved-speaker")).toEqual(old.devices[0]);
    expect(refreshed.locations.find(location => location.id === "speakers")?.name).toBe("Audience");
  });
});
