// Guards the remaining value-keyed consumer tables against stale-value drift,
// mirroring the escalation-trigger treatment. The big default tables
// (SMART_DEFAULTS, quickStartConfigs, ESCALATION_TRIGGERS, locale curated
// tables) are already pinned; this file covers the smaller value-keyed maps
// that branch on answer values outside the discovery question definitions —
// plainLanguageLabels carried three keys ("ceiling-microphone", "hdmi-only",
// "premium-4k60") that used pre-rename spellings of canonical values, so a
// label lookup for the real values silently fell back to the raw token.

import { describe, expect, it } from "vitest";
import { resolveDiscovery } from "./discoveryQuestionResolver";
import { baseDiscoveryQuestions, canonicalDiscoveryQuestions } from "./discoveryQuestions";
import { plainLanguageLabels } from "./discoveryQuickStart";

// Preferred option order each application must surface in the resolved
// questions. Kept here as a contract so a renamed option or a reordered
// canonical set cannot silently change what the rep sees.
const EXPECTED_AUDIO_ORDER: Record<string, string[]> = {
  "meeting-room": ["display-audio", "room-audio", "audio-by-others", "dante-network-audio", "no-room-audio"],
  classroom: ["room-audio", "display-audio", "audio-by-others", "dante-network-audio", "no-room-audio"],
  hospitality: ["room-audio", "audio-by-others", "dante-network-audio", "display-audio", "no-room-audio"],
  "video-wall": ["room-audio", "display-audio", "audio-by-others", "no-room-audio", "dante-network-audio"],
  "av-over-ip": ["dante-network-audio", "room-audio", "audio-by-others", "display-audio", "no-room-audio"],
};

const EXPECTED_SOURCE_DEVICE_WORKFLOWS_ORDER: Record<string, string[]> = {
  "meeting-room": ["user-laptops", "room-pc-uc-source", "cameras-production", "signage-media-players"],
  classroom: ["teaching-visualisers", "user-laptops", "room-pc-uc-source", "cameras-production"],
  hospitality: ["broadcast-tv-feeds", "signage-media-players", "user-laptops", "network-remote-feeds"],
  "video-wall": ["operational-workstations", "signage-media-players", "broadcast-tv-feeds", "network-remote-feeds", "cameras-production"],
  "av-over-ip": ["network-remote-feeds", "operational-workstations", "signage-media-players", "cameras-production", "user-laptops"],
};

const canonicalOptionValues = new Set(
  baseDiscoveryQuestions.flatMap((question) => question.options.map((option) => option.value)),
);

// The ordering tables also cover operational questions (source-device-workflows
// lives in the operational set), so resolution checks run against the FULL
// canonical vocabulary, not just the base questions.
const canonicalValuesFor = (questionId: string) =>
  canonicalDiscoveryQuestions.find((question) => question.id === questionId)!.options.map((option) => option.value);

const optionValuesFor = (questionId: string) => new Set(canonicalValuesFor(questionId));

const resolvedValues = (questionId: string, application: string) =>
  resolveDiscovery({}, { application }).questions
    .find((question) => question.id === questionId)?.options.map((option) => option.value) ?? [];

describe("value-keyed consumer tables stay pinned to the canonical question set", () => {
  it("every plainLanguageLabels key resolves to a current canonical option value", () => {
    const stale = Object.keys(plainLanguageLabels).filter((key) => !canonicalOptionValues.has(key));
    expect(stale).toEqual([]);
  });

  it("plainLanguageLabels covers the application values the quick-start flow can offer", () => {
    // The panel labels the suggested application from this map; every
    // opportunity option that a room type can seed must have a plain-language
    // label here (otherwise the confirmation header shows the raw token).
    const opportunityOptions = baseDiscoveryQuestions.find((question) => question.id === "opportunity")!;
    const missing = opportunityOptions.options
      .map((option) => option.value)
      .filter((value) => !(value in plainLanguageLabels));
    expect(missing).toEqual([]);
  });

  it("every preferred audio ordering value resolves to a current option, without duplicates", () => {
    const audioOptions = optionValuesFor("audio");
    const stale: string[] = [];
    for (const [application, values] of Object.entries(EXPECTED_AUDIO_ORDER)) {
      values.forEach((value, index) => {
        if (!audioOptions.has(value)) stale.push(`audio["${application}"]: "${value}"`);
        if (values.indexOf(value) !== index) stale.push(`audio["${application}"]: duplicate "${value}"`);
      });
    }
    expect(stale).toEqual([]);
  });

  it("every preferred source-device-workflows ordering value resolves to a current option, without duplicates", () => {
    const workflowOptions = optionValuesFor("source-device-workflows");
    const stale: string[] = [];
    for (const [application, values] of Object.entries(EXPECTED_SOURCE_DEVICE_WORKFLOWS_ORDER)) {
      values.forEach((value, index) => {
        if (!workflowOptions.has(value)) stale.push(`source-device-workflows["${application}"]: "${value}"`);
        if (values.indexOf(value) !== index) stale.push(`source-device-workflows["${application}"]: duplicate "${value}"`);
      });
    }
    expect(stale).toEqual([]);
  });

  it("the shared resolver surfaces each preferred option ahead of the unlisted ones", () => {
    // The ordering tables only take effect while every listed value still
    // exists AND sorts first: if an option were renamed (stale value ranks at
    // 99) or the canonical set reordered around it, the expected prefix would
    // no longer match the view the rep sees.
    const assertPrefix = (questionId: string, preferredOrder: Record<string, string[]>) => {
      const canonicalValues = canonicalValuesFor(questionId);
      for (const [application, preferred] of Object.entries(preferredOrder)) {
        const expected = [...preferred, ...canonicalValues.filter((value) => !preferred.includes(value))];
        expect(
          resolvedValues(questionId, application),
          `${questionId} order for "${application}"`,
        ).toEqual(expected);
      }
    };
    assertPrefix("audio", EXPECTED_AUDIO_ORDER);
    assertPrefix("source-device-workflows", EXPECTED_SOURCE_DEVICE_WORKFLOWS_ORDER);
  });
});
