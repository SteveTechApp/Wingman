import { describe, expect, it } from "vitest";
import { discoveryCameraDestinations } from "../../lib/discoveryCameraRouting";
import { generateProjectTopologyFromDiscovery } from "../../lib/projectTopology";
import { getQuestionView, wmDiscoveryFilterUnifiedCommsQuestions } from "./discoveryAnswerUtils";
import { getVisibleDiscoveryQuestions } from "./discoveryQuestions";
import { operationalQuestion } from "./operationalDiscovery";
import type { DiscoveryAnswers } from "./discoveryTypes";

const ids = (answers: Record<string, string | string[]>, application = "meeting-room") =>
  getVisibleDiscoveryQuestions(application, answers).map((question) => question.id);

const options = (id: string, answers: Record<string, string | string[]>) =>
  getVisibleDiscoveryQuestions("meeting-room", answers).find((step) => step.id === id)?.options.map((option) => option.value) ?? [];

describe("operational discovery branches", () => {
  it("asks how application-specific source devices are used and prioritises likely devices", () => {
    const question = getVisibleDiscoveryQuestions("classroom").find((step) => step.id === "source-device-workflows")!;
    const view = getQuestionView(question, "classroom");
    expect(view.options[0].value).toBe("teaching-visualisers");
    expect(view.options.map((option) => option.value)).toEqual(expect.arrayContaining(["cameras-production", "specialist-simulation-medical"]));
  });

  it("shows wireless operation only for a presentation/casting workflow", () => {
    expect(ids({ "source-connection": "fixed-hdmi-sources" })).not.toContain("wireless-presentation-operation");
    expect(ids({ "source-connection": "mixed-hdmi-usbc" })).toContain("wireless-presentation-operation");
    expect(ids({ "source-connection": "fixed-hdmi-sources", "source-device-workflows": ["wireless-casting-source"] })).toContain("wireless-presentation-operation");
  });

  it("asks destination and operating questions when multiview is required", () => {
    const visible = ids({ "display-behaviour": ["multiview-on-one-output"] });
    expect(visible).toEqual(expect.arrayContaining(["multiview-destination", "multiview-operation"]));
    expect(ids({ "display-behaviour": ["same-content-all-displays"] })).not.toContain("multiview-destination");
  });

  it("uses a shortened, wall-specific route for video wall projects", () => {
    const visible = ids({ opportunity: "video-wall" }, "video-wall");
    expect(visible).toEqual(expect.arrayContaining(["video-wall-technology", "video-wall-purpose", "signal-standard", "control", "locations-connections"]));
    expect(visible).not.toEqual(expect.arrayContaining(["displays", "display-behaviour", "uc-purpose", "uc-platform", "usb"]));
    expect(visible).not.toContain("multiview-destination");
  });

  it("only opens detailed multiview discovery when the wall will compose live sources", () => {
    expect(ids({ "video-wall-purpose": "single-canvas" }, "video-wall")).not.toContain("multiview-destination");
    expect(ids({ "video-wall-purpose": "multi-source-canvas" }, "video-wall")).toEqual(expect.arrayContaining([
      "multiview-destination", "multiview-operation",
    ]));
  });

  it("removes impossible display behaviours for a single-display system", () => {
    const displayBehaviour = getVisibleDiscoveryQuestions("meeting-room", {
      displays: "one-display",
    }).find((step) => step.id === "display-behaviour")!;

    expect(displayBehaviour.options.map((option) => option.value)).not.toEqual(expect.arrayContaining([
      "independent-routing-per-display",
      "video-wall-or-processor-feed",
    ]));
    expect(displayBehaviour.options.map((option) => option.value)).toContain("same-content-all-displays");
  });

  it("leaves detailed capture questions closed before the workflow is known", () => {
    const fixtures: DiscoveryAnswers[] = [{}, { "uc-purpose": ["unknown-uc"] }];
    for (const discoveryAnswers of fixtures) {
      for (const id of ["uc-platform", "mtr-av-integration", "uc-camera", "uc-camera-count", "uc-multi-camera-path", "uc-camera-routing", "uc-microphones"]) {
        expect(ids(discoveryAnswers)).not.toContain(id);
      }
    }
  });

  it("asks about cameras after a camera stream decision, and retains independent call use", () => {
    const livePresentation = { "uc-purpose": ["live-stream-out"], "stream-feed": "stream-presentation" };
    expect(ids(livePresentation)).toEqual(expect.arrayContaining(["stream-feed", "stream-audience"]));
    expect(ids(livePresentation)).not.toContain("uc-camera");
    expect(ids(livePresentation)).not.toContain("uc-camera-routing");

    const liveCamera = { ...livePresentation, "stream-feed": "stream-camera" };
    expect(ids(liveCamera)).toContain("uc-camera");
    expect(options("uc-camera", liveCamera)).not.toContain("no-camera-source");
    expect(ids(liveCamera)).not.toContain("uc-camera-routing");
    expect(discoveryCameraDestinations(liveCamera)).toEqual(["camera-to-streaming"]);

    const callsAndSlides = { ...livePresentation, "uc-purpose": ["video-conferencing", "live-stream-out"] };
    expect(ids(callsAndSlides)).not.toContain("uc-camera-routing");
    expect(discoveryCameraDestinations(callsAndSlides)).toEqual(["camera-to-conferencing"]);
  });

  it("takes a conference-only USB camera directly to the call and preserves extra destinations", () => {
    const answers = {
      "uc-purpose": ["video-conferencing"], "uc-platform": ["microsoft-teams-room"],
      "uc-camera": ["fixed-usb-camera"], usb: ["room-host-usb2"],
    };
    expect(ids(answers, "classroom")).not.toContain("uc-camera-routing");
    expect(discoveryCameraDestinations(answers)).toEqual(["camera-to-conferencing"]);
    const topology = generateProjectTopologyFromDiscovery({ answers });
    const routes = topology.connections.filter(route => route.fromDeviceId === "device-camera");
    expect(routes).toEqual([expect.objectContaining({ services: ["usb-2"] })]);

    const roomDisplays = { ...answers, "uc-camera-routing": ["camera-to-conferencing", "camera-to-displays"] };
    expect(ids(roomDisplays, "classroom")).toContain("uc-camera-routing");
    expect(discoveryCameraDestinations(roomDisplays)).toEqual(roomDisplays["uc-camera-routing"]);
  });

  it("only asks camera questions when the selected workflow uses cameras", () => {
    const microphoneOnly = ids({ "uc-purpose": ["microphones-only"] });
    expect(microphoneOnly).not.toEqual(expect.arrayContaining([
      "uc-camera",
      "uc-camera-count",
      "uc-camera-routing",
      "uc-multi-camera-path",
    ]));
  });

  it("only asks Teams Room integration after Teams Room is selected", () => {
    expect(ids({
      "uc-purpose": ["video-conferencing"],
      "uc-platform": ["byom-user-laptop"],
    })).not.toContain("mtr-av-integration");

    expect(ids({
      "uc-purpose": ["video-conferencing"],
      "uc-platform": ["microsoft-teams-room"],
    })).toContain("mtr-av-integration");
  });

  it("keeps Teams integration available for the legacy combined conferencing and recording answer", () => {
    const answers = {
      "uc-purpose": ["conferencing-recording"], "uc-platform": ["microsoft-teams-room"],
    };
    const visible = wmDiscoveryFilterUnifiedCommsQuestions(getVisibleDiscoveryQuestions("meeting-room", answers), answers);
    expect(visible.map(question => question.id)).toContain("mtr-av-integration");
  });

  it("reserves the meeting platform and camera-to-call choices for calling workflows", () => {
    for (const scope of ["no-uc", "unknown-uc", "microphones-only", "recording-streaming", "camera-distribution-only", "live-stream-out"]) {
      const answers = { "uc-purpose": [scope] };
      expect(ids(answers), scope).not.toContain("uc-platform");
      expect(options("uc-camera-routing", answers), scope).not.toContain("camera-to-conferencing");
    }
    const callsAndRecording = { "uc-purpose": ["video-conferencing", "recording-streaming"] };
    expect(ids(callsAndRecording)).toContain("uc-platform");
    expect(options("uc-camera-routing", callsAndRecording)).toEqual(expect.arrayContaining([
      "camera-to-conferencing", "camera-to-recording",
    ]));
  });

  it("keeps the camera path when the outbound stream needs a camera picture", () => {
    for (const feed of ["stream-camera", "stream-mixed"]) {
      const answers = { "uc-purpose": ["live-stream-out"], "stream-feed": feed };
      expect(options("uc-camera", answers)).not.toContain("no-camera-source");
      expect(ids(answers)).not.toContain("uc-camera-routing");
      expect(discoveryCameraDestinations(answers)).toEqual(["camera-to-streaming"]);
    }
    expect(options("uc-camera", { "uc-purpose": ["live-stream-out"], "stream-feed": "unknown-stream-feed" }))
      .toContain("no-camera-source");
  });

  it("filters the multi-camera path to the selected camera technology", () => {
    const questions = getVisibleDiscoveryQuestions("meeting-room", {
      "uc-purpose": ["video-conferencing"],
      "uc-camera": ["ndi-network-camera"],
      "uc-camera-count": "three-four-cameras",
    });
    const bridge = questions.find((step) => step.id === "uc-multi-camera-path")!;

    expect(bridge.options.map((option) => option.value)).toContain("multi-camera-ndi");
    expect(bridge.options.map((option) => option.value)).toContain("multi-camera-ndi-uc");
    expect(bridge.options.map((option) => option.value)).not.toContain("multi-camera-non-ndi");
  });

  it("offers a mixed-input bridge and asks about single views, multiview and Teams control", () => {
    const answers = {
      "uc-purpose": ["video-conferencing"], "uc-platform": ["microsoft-teams-room"],
      "uc-camera": ["ndi-network-camera", "hdmi-ptz-camera"], "uc-camera-count": "two-cameras",
      "uc-multi-camera-path": "multi-camera-ndi-uc",
    };
    expect(options("uc-multi-camera-path", answers)).toEqual(["multi-camera-ndi-uc", "unknown-multi-camera-path"]);
    expect(options("uc-camera-bridge-views", answers)).toEqual(expect.arrayContaining([
      "bridge-single-view", "bridge-multiview", "bridge-teams-app",
    ]));
    expect(ids({ ...answers, "uc-multi-camera-path": "multi-camera-ndi" })).not.toContain("uc-camera-bridge-views");
    expect(options("uc-camera-bridge-views", { ...answers, "uc-platform": ["zoom-room"] })).not.toContain("bridge-teams-app");
  });

  it("asks microphone quantity and processing when microphone workflows are active", () => {
    const visible = ids({ "uc-purpose": ["video-conferencing"], "uc-microphones": ["ceiling-microphone-array"] });
    expect(visible).toEqual(expect.arrayContaining(["uc-microphone-count", "uc-audio-processing"]));
    expect(ids({ "uc-purpose": ["video-conferencing"], "uc-microphones": ["no-microphones"] })).not.toContain("uc-audio-processing");
  });

  it("captures microphone interfaces and complete room-audio topology", () => {
    const questions = getVisibleDiscoveryQuestions("meeting-room", {
      "uc-purpose": ["video-conferencing"],
      "uc-microphones": ["ceiling-microphone-array"],
    });
    const microphoneConnections = questions.find((step) => step.id === "uc-microphone-connection")!;
    const roomAudio = questions.find((step) => step.id === "audio")!;
    expect(microphoneConnections.options.map((option) => option.value)).toEqual(expect.arrayContaining([
      "usb-microphone-path", "analogue-microphone-path", "analogue-line-level-path",
      "phantom-powered-microphone", "digital-audio-microphone-path", "dante-microphone-path",
    ]));
    // The audio question asks where sound comes out and nothing else: speaker
    // type, a separate voice mix and the extraction point are follow-up questions,
    // so this list is six answers rather than twelve, including an explicit
    // handoff when another contractor owns the room audio.
    expect(roomAudio.options.map((option) => option.value)).toEqual([
      "room-audio", "display-audio", "dante-network-audio", "audio-by-others", "no-room-audio", "unknown-audio",
    ]);
  });

  it("keeps normal room audio and by-others handoff questions distinct", () => {
    const normalRoute = getVisibleDiscoveryQuestions("meeting-room", {
      audio: ["room-audio"],
    }).find((step) => step.id === "audio-route")!;
    expect(operationalQuestion(normalRoute).question).toBe("Where does the sound come from, and where should it go?");
    expect(normalRoute.options.map((option) => option.value)).not.toEqual(expect.arrayContaining([
      "switcher-feed-embedded",
      "switcher-feed-balanced-analogue",
      "switcher-feed-digital",
      "switcher-feed-dante",
      "switcher-feed-unknown",
    ]));

    const byOthersRoute = getVisibleDiscoveryQuestions("meeting-room", {
      audio: ["audio-by-others"],
    }).find((step) => step.id === "audio-route")!;
    expect(operationalQuestion(byOthersRoute).question).toBe("What audio feed should the video switching provide to the separate audio system?");
    expect(byOthersRoute.options.map((option) => option.value)).toEqual([
      "switcher-feed-embedded",
      "switcher-feed-balanced-analogue",
      "switcher-feed-digital",
      "switcher-feed-dante",
      "switcher-feed-unknown",
    ]);
    expect(ids({ audio: ["audio-by-others"] })).not.toEqual(expect.arrayContaining([
      "audio-zones", "audio-programme", "room-acoustics",
    ]));
  });

  it("offers screen playback and independently captured call or recording routes", () => {
    const displayAudio = { audio: ["display-audio"], "uc-purpose": ["no-uc"] };
    const localRoutes = options("audio-route", displayAudio);
    expect(localRoutes).toContain("route-to-display-speakers");
    for (const destination of ["route-to-room-amplifier", "route-to-dante", "route-to-uc-host", "route-to-recorder"]) {
      expect(localRoutes).not.toContain(destination);
    }
    const recording = { ...displayAudio, "uc-purpose": ["recording-streaming"] };
    expect(options("audio-route", recording)).toContain("route-to-recorder");
    expect(options("audio-route", recording)).not.toContain("route-to-uc-host");
    const call = { ...displayAudio, "uc-purpose": ["video-conferencing"] };
    expect(options("audio-route", call)).toContain("route-to-uc-host");
    expect(options("audio-route", call)).not.toContain("route-to-recorder");
    expect(options("uc-audio-processing", recording)).not.toContain("dsp-aec-automix");
  });

  it("prioritises audio choices and wording for the selected application", () => {
    const hospitalityAudio = getQuestionView(
      getVisibleDiscoveryQuestions("hospitality").find((step) => step.id === "audio")!,
      "hospitality",
    );
    const videoWallAudio = getQuestionView(
      getVisibleDiscoveryQuestions("video-wall").find((step) => step.id === "audio")!,
      "video-wall",
    );

    expect(hospitalityAudio.options[0].value).toBe("room-audio");
    expect(hospitalityAudio.prompt).toContain("venue sound");
    expect(videoWallAudio.options[0].value).toBe("room-audio");
    expect(videoWallAudio.prompt).toContain("the wall's sound");
    expect(videoWallAudio.options.map((option) => option.value)).toContain("no-room-audio");
    // Every application ranks the same six answers, so nothing can fall back to
    // the canonical order by accident.
    expect(hospitalityAudio.options).toHaveLength(6);
  });

  it("creates distinct source devices and a DSP bridge from operational answers", () => {
    const topology = generateProjectTopologyFromDiscovery({
      application: "classroom",
      answers: {
        "source-connection": "mixed-hdmi-usbc",
        "source-device-workflows": ["teaching-visualisers", "signage-media-players"],
        "uc-purpose": ["video-conferencing", "recording-streaming"],
        "uc-microphones": ["ceiling-microphone-array", "wireless-microphone"],
        "uc-microphone-count": "five-eight-microphone-feeds",
        "uc-microphone-connection": ["phantom-powered-microphone", "dante-microphone-path"],
        "uc-audio-processing": ["dsp-aec-automix", "independent-record-mix", "audio-bridge-usb-dante-analogue"],
      },
      notes: {},
    });
    expect(topology.devices.some((device) => device.name.includes("Lectern / visualiser"))).toBe(true);
    expect(topology.devices.some((device) => device.name.includes("Signage / media player"))).toBe(true);
    expect(topology.devices.find((device) => device.id === "device-room-microphone")?.quantity).toBe(1);
    expect(topology.devices.some((device) => device.id === "device-room-audio-dsp")).toBe(true);
    const microphoneConnection = topology.connections.find((connection) => connection.fromDeviceId === "device-room-microphone" && connection.toDeviceId === "device-room-audio-dsp");
    expect(microphoneConnection?.services).toEqual(expect.arrayContaining(["analogue-audio", "ethernet"]));
    expect(microphoneConnection?.notes).toContain("phantom power");
  });
});
