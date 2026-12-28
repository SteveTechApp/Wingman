import { describe, expect, it } from "vitest";
import { getDiscoveryRoomGuide } from "./discoveryRoomGuide";
import {
  COMMON_CONTROL_VALUES, COMMON_SOURCE_VALUES, LAPTOP_DETAIL_VALUES, LAPTOP_METHOD_VALUES,
  presentDiscoveryOptions,
} from "./discoveryOptionPresentation";
import { EVERYDAY_CONTROL_OPTIONS, EVERYDAY_SOURCES, LAPTOP_DETAILS, LAPTOP_METHODS } from "./discoveryPlainLanguage";
import { resolveDiscovery } from "./discoveryQuestionResolver";
import type { DiscoveryAnswers, DiscoveryOption, DiscoveryQuestion } from "./discoveryTypes";

const optionValues = (options: readonly DiscoveryOption[]) => options.map(option => option.value);

function presentationFor(answers: DiscoveryAnswers, id: string, application: string, guide?: ReturnType<typeof getDiscoveryRoomGuide>) {
  const resolved = resolveDiscovery(answers, { application, ...(guide && { roomGuide: guide }) });
  const question = resolved.questions.find(row => row.id === id) as DiscoveryQuestion;
  expect(question, `${id} should be applicable`).toBeDefined();
  const presentation = presentDiscoveryOptions(question, resolved.profile, answers, guide ?? undefined);
  const disclosed = presentation.disclosures.flatMap(group => optionValues(group.options));
  const shown = [...optionValues(presentation.primary), ...disclosed];
  expect(new Set(shown), `${id} shows each compatible option once`).toEqual(new Set(optionValues(question.options)));
  expect(shown.length, `${id} has no duplicate option`).toBe(optionValues(question.options).length);
  return { question, presentation };
}

const huddleAnswers: DiscoveryAnswers = {
  opportunity: "meeting-room",
  market: "corporate",
  environment: "huddle",
  scale: "single-small-room",
  control: ["simple-auto"],
  audio: ["room-audio"],
  "uc-purpose": ["no-uc"],
};

const divisibleAnswers: DiscoveryAnswers = {
  opportunity: "meeting-room",
  market: "corporate",
  environment: "divisible",
  scale: "single-room",
  "physical-space-count": "2",
  "physical-space-features": ["Divisible room"],
  control: ["touch-panel"],
  audio: ["room-audio"],
  "uc-purpose": ["video-conferencing"],
  "uc-platform": ["microsoft-teams-room"],
  "uc-camera": ["fixed-usb-camera"],
};

const classroomAnswers: DiscoveryAnswers = {
  opportunity: "classroom",
  market: "education",
  environment: "classroom",
  "source-device-workflows": ["user-laptops"],
  "byod-connection-points": ["byod-hdmi-input", "byod-usbc-input"],
  "uc-purpose": ["no-uc"],
  control: ["touch-panel"],
  audio: ["room-audio"],
};

describe("shared Discovery option presentation", () => {
  it("uses the local room profile to lead remote support, control, sound and picture formats", () => {
    const remote = presentationFor(huddleAnswers, "remote-management", "meeting-room").presentation;
    expect(remote.typicalValues).toEqual(["manage-status-alerts", "manage-diagnostics"]);
    expect(optionValues(remote.primary)).toEqual(expect.arrayContaining([
      "manage-status-alerts", "manage-diagnostics", "no-remote-management", "unknown-remote-management",
    ]));
    expect(optionValues(remote.primary)).not.toContain("manage-restart");
    expect(remote.disclosures).toEqual([expect.objectContaining({
      label: "More support choices",
      options: expect.arrayContaining([
        expect.objectContaining({ value: "manage-restart" }),
        expect.objectContaining({ value: "manage-updates" }),
      ]),
    })]);

    const control = presentationFor(huddleAnswers, "control-operation", "meeting-room");
    expect(control.presentation.typicalValues).toEqual([
      "control-start-stop", "control-source-display", "control-volume-mute",
    ]);
    expect(optionValues(control.question.options)).not.toEqual(expect.arrayContaining([
      "control-lighting", "control-camera-presets", "control-room-modes",
    ]));
    expect(optionValues(control.presentation.primary)).toEqual(expect.arrayContaining([
      "control-start-stop", "control-source-display", "control-volume-mute", "unknown-control-operation",
    ]));

    const zones = presentationFor(huddleAnswers, "audio-zones", "meeting-room");
    expect(zones.presentation.typicalValues).toEqual(["one-audio-zone"]);
    expect(optionValues(zones.question.options)).not.toContain("combinable-audio-zones");

    const acoustics = presentationFor(huddleAnswers, "room-acoustics", "meeting-room");
    expect(acoustics.presentation.typicalValues).toEqual([
      "treated-room", "reflective-room", "open-noisy-room",
    ]);
    expect(optionValues(acoustics.question.options)).not.toEqual(expect.arrayContaining([
      "deep-tiered-room", "outdoor-exposed",
    ]));
    expect(acoustics.presentation.disclosures).toEqual([]);

    const picture = presentationFor(huddleAnswers, "signal-standard", "meeting-room").presentation;
    expect(picture.typicalValues).toEqual(["1080p-standard-hdmi"]);
    expect(optionValues(picture.primary)).toEqual(expect.arrayContaining(["1080p-standard-hdmi", "unknown-signal-standard"]));
    expect(picture.disclosures).toEqual([expect.objectContaining({
      label: "More picture quality choices",
      options: expect.arrayContaining([
        expect.objectContaining({ value: "4k60-standard" }),
        expect.objectContaining({ value: "legacy-edid-risk" }),
      ]),
    })]);

    const primaryDisplay = presentationFor(huddleAnswers, "primary-display", "meeting-room").presentation;
    expect(primaryDisplay.typicalValues).toEqual(["single-large-flat-panel", "dual-large-flat-panels"]);
    expect(optionValues(primaryDisplay.primary)).toEqual(expect.arrayContaining([
      "single-large-flat-panel", "dual-large-flat-panels", "unknown-primary-display",
    ]));
    expect(primaryDisplay.disclosures).toEqual([expect.objectContaining({
      label: "More main screen choices",
      options: expect.arrayContaining([
        expect.objectContaining({ value: "three-large-flat-panels" }),
        expect.objectContaining({ value: "single-projector" }),
      ]),
    })]);

    const repeaters = presentationFor(huddleAnswers, "repeater-displays", "meeting-room").presentation;
    expect(repeaters.typicalValues).toEqual(["no-repeater-displays", "one-two-repeater-displays"]);
    expect(repeaters.disclosures).toEqual([expect.objectContaining({
      label: "More extra screen choices",
      options: expect.arrayContaining([expect.objectContaining({ value: "three-four-repeater-displays" })]),
    })]);

    const videoRoom: DiscoveryAnswers = {
      ...huddleAnswers,
      "uc-purpose": ["video-conferencing"],
      "uc-camera": ["fixed-usb-camera"],
    };
    const videoRemote = presentationFor(videoRoom, "remote-management", "meeting-room").presentation;
    expect(videoRemote.typicalValues).toEqual(["manage-status-alerts", "manage-diagnostics"]);
    expect(videoRemote.disclosures[0].options.map(option => option.value)).toEqual(expect.arrayContaining([
      "manage-restart", "manage-updates",
    ]));
  });

  it("opens the rest of the network and display-behaviour choices when a divisible room needs them", () => {
    const guide = getDiscoveryRoomGuide("corporate", "divisible")!;
    const network = presentationFor(divisibleAnswers, "network-path", "meeting-room", guide);
    expect(network.question.options.map(option => option.value)).toContain("corporate-av-vlan");
    expect(network.presentation.typicalValues).toEqual(["corporate-av-vlan", "dedicated-av-lan"]);
    expect(optionValues(network.presentation.primary)).toEqual(expect.arrayContaining([
      "corporate-av-vlan", "dedicated-av-lan", "unknown-network-path",
    ]));
    expect(optionValues(network.question.options)).toContain("no-network-distribution");
    expect(network.presentation.disclosures).toEqual([expect.objectContaining({
      label: "More network choices",
      options: expect.arrayContaining([expect.objectContaining({ value: "no-network-distribution" })]),
    })]);

    const behaviour = presentationFor(divisibleAnswers, "display-behaviour", "meeting-room", guide);
    expect(behaviour.presentation.typicalValues).toEqual([
      "independent-routing-per-display", "same-content-all-displays",
    ]);
    expect(behaviour.presentation.disclosures).toEqual([expect.objectContaining({
      label: "More screen picture choices",
      options: expect.arrayContaining([
        expect.objectContaining({ value: "multiview-on-one-output" }),
        expect.objectContaining({ value: "video-wall-or-processor-feed" }),
      ]),
    })]);

    const zones = presentationFor(divisibleAnswers, "audio-zones", "meeting-room", guide);
    expect(zones.presentation.typicalValues).toEqual(["combinable-audio-zones"]);
    expect(optionValues(zones.presentation.primary)).toEqual(expect.arrayContaining([
      "combinable-audio-zones", "unknown-audio-zones",
    ]));
    expect(zones.presentation.disclosures).toEqual([expect.objectContaining({
      label: "More sound area choices",
      options: expect.arrayContaining([
        expect.objectContaining({ value: "independent-audio-zones" }),
        expect.objectContaining({ value: "one-audio-zone" }),
      ]),
    })]);

    const remote = presentationFor(divisibleAnswers, "remote-management", "meeting-room", guide).presentation;
    expect(remote.typicalValues).toEqual(expect.arrayContaining([
      "manage-status-alerts", "manage-diagnostics", "manage-restart", "manage-updates",
    ]));
    expect(optionValues(remote.primary)).toEqual(expect.arrayContaining([
      "manage-status-alerts", "manage-diagnostics", "manage-restart", "manage-updates",
      "no-remote-management", "unknown-remote-management",
    ]));
    expect(remote.disclosures).toEqual([]);
  });

  it("keeps room-guide source and laptop choices first and puts the remaining connections behind disclosures", () => {
    const guide = getDiscoveryRoomGuide("education", "classroom")!;
    const sources = presentationFor(classroomAnswers, "source-device-workflows", "classroom", guide);
    expect(sources.presentation.typicalValues).toEqual([
      "room-pc-uc-source", "user-laptops", "teaching-visualisers",
    ]);
    expect(optionValues(sources.presentation.primary)).toEqual(expect.arrayContaining([
      "room-pc-uc-source", "user-laptops", "teaching-visualisers", "unknown-source-devices",
    ]));
    expect(optionValues(sources.presentation.primary)).not.toContain("signage-media-players");
    expect(sources.presentation.disclosures.map(group => group.label)).toEqual([
      "Other devices and feeds", "Video from another room or site", "Video leaving this room",
    ]);
    expect(optionValues(sources.presentation.disclosures[0].options)).toContain("signage-media-players");
    expect(optionValues(sources.presentation.disclosures[1].options)).toEqual(expect.arrayContaining([
      "teams-mtr-out", "network-remote-feeds",
    ]));
    expect(optionValues(sources.presentation.disclosures[2].options)).toContain("streaming-feed-out");

    const byod = presentationFor(classroomAnswers, "byod-connection-points", "classroom", guide);
    expect(byod.presentation.typicalValues).toEqual(["byod-hdmi-input", "byod-usbc-input", "byod-wireless-receiver"]);
    expect(optionValues(byod.presentation.primary)).toEqual(expect.arrayContaining([
      "byod-hdmi-input", "byod-usbc-input", "byod-wireless-receiver", "unknown-byod-connection",
    ]));
    expect(byod.presentation.disclosures).toEqual([
      expect.objectContaining({
        label: "Other laptop connections",
        options: expect.arrayContaining([
          expect.objectContaining({ value: "byod-hdmi-usb-host" }),
          expect.objectContaining({ value: "byod-usbc-mst" }),
        ]),
      }),
      expect.objectContaining({
        label: "Plug-in locations and charging (optional)",
        options: expect.arrayContaining([
          expect.objectContaining({ value: "byod-in-desk-box" }),
          expect.objectContaining({ value: "byod-table-fly-lead" }),
          expect.objectContaining({ value: "byod-usbc-power" }),
        ]),
      }),
    ]);

    const displays = presentationFor(classroomAnswers, "primary-display", "classroom", guide);
    expect(displays.presentation.typicalValues).toEqual([
      "single-large-flat-panel", "single-projector", "dual-large-flat-panels",
    ]);
    expect(displays.presentation.disclosures).toEqual([expect.objectContaining({
      label: "More main screen choices",
      options: expect.arrayContaining([expect.objectContaining({ value: "three-large-flat-panels" })]),
    })]);

    const picture = presentationFor(classroomAnswers, "signal-standard", "classroom", guide);
    expect(picture.presentation.typicalValues).toEqual(["1080p-standard-hdmi", "4k60-standard"]);
    expect(picture.presentation.disclosures[0]).toMatchObject({ label: "More picture quality choices" });
    expect(optionValues(picture.presentation.disclosures[0].options)).toContain("4k60-hdr-hdcp");
  });

  it("keeps the presentation value sets aligned with the Simplified everyday labels", () => {
    expect(new Set(COMMON_SOURCE_VALUES)).toEqual(new Set(Object.keys(EVERYDAY_SOURCES)));
    expect(new Set(COMMON_CONTROL_VALUES)).toEqual(new Set(Object.keys(EVERYDAY_CONTROL_OPTIONS)));
    expect(new Set(LAPTOP_METHOD_VALUES)).toEqual(new Set(Object.keys(LAPTOP_METHODS)));
    expect(new Set(LAPTOP_DETAIL_VALUES)).toEqual(new Set(Object.keys(LAPTOP_DETAILS)));
  });

  it("keeps a saved atypical value in its disclosure instead of promoting it", () => {
    const saved: DiscoveryAnswers = {
      ...huddleAnswers,
      "remote-management": ["manage-updates"],
      "primary-display": "three-large-flat-panels",
    };
    const remote = presentationFor(saved, "remote-management", "meeting-room").presentation;
    expect(optionValues(remote.primary)).not.toContain("manage-updates");
    expect(remote.disclosures[0].options.map(option => option.value)).toContain("manage-updates");

    const display = presentationFor(saved, "primary-display", "meeting-room").presentation;
    expect(optionValues(display.primary)).not.toContain("three-large-flat-panels");
    expect(display.disclosures[0].options.map(option => option.value)).toContain("three-large-flat-panels");
  });
});
