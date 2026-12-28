import { incomingSourceDeviceTypes, roomAvOutputTypes } from "../../lib/discoverySourceInputs";
import type { DiscoveryRoomProfile } from "./discoveryQuestionResolver";
import type { DiscoveryRoomGuide } from "./discoveryRoomGuide";
import type { DiscoveryAnswers, DiscoveryOption, DiscoveryQuestion } from "./discoveryTypes";

// These value sets mirror the everyday labels in discoveryPlainLanguage.ts.
// They are kept here as values only so the resolver can use them without
// pulling the room-template guide and plain-language copy into its chunk.
export const COMMON_SOURCE_VALUES = [
  "user-laptops", "mobile-tablet-sources", "room-pc-uc-source", "signage-media-players",
  "broadcast-tv-feeds", "teaching-visualisers", "wireless-casting-source",
  "customer-existing-source", "unknown-source-devices",
] as const;
export const COMMON_CONTROL_VALUES = [
  "simple-auto", "no-user-control", "front-panel-remote", "wall-keypad",
  "touch-panel", "staff-mobile-control", "unknown-control",
] as const;
export const LAPTOP_METHOD_VALUES = [
  "byod-hdmi-input", "byod-hdmi-usb-host", "byod-usbc-input",
  "byod-usbc-mst", "byod-wireless-receiver",
] as const;
export const LAPTOP_DETAIL_VALUES = [
  "byod-usbc-power", "byod-in-desk-box", "byod-table-fly-lead",
  "byod-wall-plate", "byod-floor-box", "byod-lectern-panel",
] as const;

const DISCLOSURE_LABELS: Record<string, string> = {
  control: "More control choices",
  "byod-connection-points": "Other laptop connections",
  "control-operation": "More control actions",
  "remote-management": "More support choices",
  "audio-zones": "More sound area choices",
  "room-acoustics": "More room sound conditions",
  "signal-standard": "More picture quality choices",
  "primary-display": "More main screen choices",
  "repeater-displays": "More extra screen choices",
  "display-behaviour": "More screen picture choices",
  "network-path": "More network choices",
  "avoip-profile": "More video network choices",
};

export type DiscoveryOptionDisclosure = {
  id: string;
  label: string;
  options: DiscoveryOption[];
};

export type DiscoveryOptionPresentation = {
  /** Common or typical choices shown first, plus required unknown/exclusive values. */
  primary: DiscoveryOption[];
  /** Other compatible options, kept reachable in a disclosure. */
  disclosures: DiscoveryOptionDisclosure[];
  typicalValues: string[];
  guidance?: { typical: string; note?: string; capturePlaceholder?: string };
};

function valuesPresent(values: readonly string[], options: readonly DiscoveryOption[]): string[] {
  const available = new Set(options.map(option => option.value));
  return [...new Set(values.filter(value => available.has(value)))];
}

function roomProfileTypicalValues(
  question: DiscoveryQuestion,
  profile: DiscoveryRoomProfile,
): string[] {
  const id = question.id;
  switch (id) {
    case "remote-management": {
      const managedNetwork = profile.needs.networkPath || profile.needs.videoNetwork
        || profile.needs.distributedDisplays || profile.needs.videoWall;
      return managedNetwork
        ? ["manage-status-alerts", "manage-diagnostics", "manage-restart", "manage-updates"]
        : ["manage-status-alerts", "manage-diagnostics"];
    }
    case "control-operation": {
      const values = ["control-start-stop", "control-source-display", "control-volume-mute"];
      if (profile.site.existingAv) values.unshift("control-existing-av");
      return values;
    }
    case "audio-zones": {
      if (profile.site.combinableSpaces) return ["combinable-audio-zones", "independent-audio-zones"];
      if (profile.site.multipleSpaces || profile.site.outdoorArea
        || (profile.needs.multipleScreens && profile.application === "hospitality")) {
        return ["independent-audio-zones", "one-audio-zone"];
      }
      return ["one-audio-zone"];
    }
    case "room-acoustics": {
      const values = ["treated-room", "reflective-room", "open-noisy-room"];
      if (profile.site.tieredAudience) values.push("deep-tiered-room");
      if (profile.site.outdoorAcousticsRelevant) values.push("outdoor-exposed");
      return values;
    }
    case "signal-standard": {
      const small = profile.coverage === "single-small-room" || profile.environmentKey === "corporate/huddle";
      if (small) return ["1080p-standard-hdmi"];
      const premium = profile.site.cinemaSpace || profile.site.performanceSpace
        || profile.application === "video-wall" || profile.application === "av-over-ip"
        || profile.environmentKey === "venues/arena";
      if (premium) return ["4k60-hdr-hdcp", "4k60-standard"];
      if (profile.application === "classroom") return ["1080p-standard-hdmi", "4k60-standard"];
      return ["4k60-standard", "1080p-standard-hdmi"];
    }
    case "primary-display": {
      if (profile.application === "video-wall" || profile.displays.wallFeed) return ["lcd-video-wall", "led-video-wall"];
      if (profile.application === "classroom") return ["single-projector", "single-large-flat-panel", "dual-large-flat-panels"];
      if (profile.site.outdoorArea || profile.site.tieredAudience || profile.application === "hospitality") {
        return ["single-large-flat-panel", "dual-large-flat-panels", "single-projector", "lcd-video-wall", "led-video-wall"];
      }
      return ["single-large-flat-panel", "dual-large-flat-panels"];
    }
    case "repeater-displays": {
      if (profile.site.multipleSpaces || profile.site.outdoorArea || profile.application === "hospitality") {
        return ["no-repeater-displays", "one-two-repeater-displays", "three-four-repeater-displays"];
      }
      return ["no-repeater-displays", "one-two-repeater-displays"];
    }
    case "display-behaviour": {
      if (profile.displays.singleDisplayFeed) return ["same-content-all-displays"];
      if (profile.needs.videoWall || profile.needs.multiviewRequired) {
        return ["video-wall-or-processor-feed", "multiview-on-one-output", "independent-routing-per-display"];
      }
      if (profile.site.multipleSpaces || profile.site.divisibleRoom || profile.needs.multipleScreens) {
        return ["independent-routing-per-display", "same-content-all-displays"];
      }
      return ["same-content-all-displays"];
    }
    case "network-path":
      return ["corporate-av-vlan", "dedicated-av-lan"];
    case "avoip-profile": {
      if (profile.needs.multiviewRequired) return ["multiview-avoip", "networkhd-500", "networkhd-100"];
      if (profile.site.cinemaSpace || profile.site.performanceSpace || profile.needs.multipleScreens
        || ["multi-room", "building-wide"].includes(profile.coverage)) {
        return ["networkhd-500", "networkhd-100"];
      }
      return ["networkhd-100", "networkhd-500"];
    }
    default:
      return [];
  }
}

/**
 * Room-guide choices win for a named room. Questions without guide choices use
 * the room profile to pick the common choices for that space. Count and legacy
 * questions stay ungrouped so the rep still sees every compatible value.
 */
export function typicalDiscoveryOptionValues(
  question: DiscoveryQuestion,
  profile: DiscoveryRoomProfile,
  roomGuide?: DiscoveryRoomGuide,
): string[] {
  const guideValues = roomGuide?.questions[question.id]?.options ?? [];
  const guarded = valuesPresent(guideValues, question.options);
  if (guarded.length) return guarded;
  if (question.id === "source-device-workflows" || question.id === "byod-connection-points"
    || question.id === "control") return [];
  return valuesPresent(roomProfileTypicalValues(question, profile), question.options);
}

function keepsPrimary(question: DiscoveryQuestion, option: DiscoveryOption): boolean {
  return Boolean(question.exclusiveValues?.includes(option.value))
    || option.value.startsWith("unknown-") || option.value === "not-sure";
}

function isLaptopPowerDetail(question: DiscoveryQuestion, option: DiscoveryOption, answers: DiscoveryAnswers): boolean {
  if (question.id !== "byod-connection-points" || option.value !== "byod-usbc-power") return false;
  const selected = [answers[question.id]].flat().map(String);
  return !selected.includes("byod-usbc-input") && !selected.includes("byod-usbc-mst")
    && !selected.includes(option.value);
}

function disclosureLabel(questionId: string): string {
  return DISCLOSURE_LABELS[questionId] ?? "More choices";
}

/**
 * One option layout for Simplified and Expert. `question.options` is already
 * filtered and ordered by the shared resolver for the room profile. This adds
 * the common choices first and puts the rest into disclosures; a view maps the
 * same option objects to its own labels.
 */
export function presentDiscoveryOptions(
  question: DiscoveryQuestion,
  profile: DiscoveryRoomProfile,
  answers: DiscoveryAnswers,
  roomGuide?: DiscoveryRoomGuide,
): DiscoveryOptionPresentation {
  const options = question.options;
  const typicalValues = typicalDiscoveryOptionValues(question, profile, roomGuide);
  const typicalSet = new Set(typicalValues);
  const guidance = roomGuide?.questions[question.id];
  const guidanceCopy = guidance?.typical
    ? { typical: guidance.typical, ...(guidance.note && { note: guidance.note }), ...(guidance.capturePlaceholder && { capturePlaceholder: guidance.capturePlaceholder }) }
    : undefined;

  if (question.id === "usb") {
    return { primary: [...options], disclosures: [], typicalValues, ...(guidanceCopy && { guidance: guidanceCopy }) };
  }

  if (question.id === "source-device-workflows") {
    const incoming = options.filter(option => !roomAvOutputTypes.has(option.value));
    const outgoing = options.filter(option => roomAvOutputTypes.has(option.value));
    const primary = typicalValues.length
      ? [
        ...typicalValues.flatMap(value => incoming.filter(option => option.value === value)),
        ...incoming.filter(option => !typicalSet.has(option.value) && keepsPrimary(question, option)),
      ]
      : incoming.filter(option => (COMMON_SOURCE_VALUES as readonly string[]).includes(option.value)
        || keepsPrimary(question, option));
    const primaryValues = new Set(primary.map(option => option.value));
    const other = incoming.filter(option => !primaryValues.has(option.value));
    const disclosures: DiscoveryOptionDisclosure[] = [
      { id: "source-other", label: "Other devices and feeds", options: other.filter(option => !incomingSourceDeviceTypes.has(option.value)) },
      { id: "source-incoming", label: "Video from another room or site", options: other.filter(option => incomingSourceDeviceTypes.has(option.value)) },
      { id: "source-outgoing", label: "Video leaving this room", options: outgoing },
    ].filter(group => group.options.length > 0);
    return { primary, disclosures, typicalValues, ...(guidanceCopy && { guidance: guidanceCopy }) };
  }

  if (question.id === "byod-connection-points") {
    const displayed = options.filter(option => !(LAPTOP_DETAIL_VALUES as readonly string[]).includes(option.value));
    const details = options.filter(option => (LAPTOP_DETAIL_VALUES as readonly string[]).includes(option.value)
      && !isLaptopPowerDetail(question, option, answers));
    const primary = typicalValues.length
      ? [
        ...typicalValues.flatMap(value => displayed.filter(option => option.value === value)),
        ...displayed.filter(option => !typicalSet.has(option.value) && keepsPrimary(question, option)),
      ]
      : displayed.filter(option => (LAPTOP_METHOD_VALUES as readonly string[]).includes(option.value)
        || keepsPrimary(question, option));
    const primaryValues = new Set(primary.map(option => option.value));
    const other = displayed.filter(option => !primaryValues.has(option.value));
    const disclosures: DiscoveryOptionDisclosure[] = [
      { id: "laptop-other", label: "Other laptop connections", options: other },
      { id: "laptop-details", label: "Plug-in locations and charging (optional)", options: details },
    ].filter(group => group.options.length > 0);
    return { primary, disclosures, typicalValues, ...(guidanceCopy && { guidance: guidanceCopy }) };
  }

  if (question.id === "control") {
    const primary = typicalValues.length
      ? [
        ...typicalValues.flatMap(value => options.filter(option => option.value === value)),
        ...options.filter(option => !typicalSet.has(option.value) && (keepsPrimary(question, option) || option.value === "staff-mobile-control")),
      ]
      : options.filter(option => (COMMON_CONTROL_VALUES as readonly string[]).includes(option.value)
        || keepsPrimary(question, option));
    const primaryValues = new Set(primary.map(option => option.value));
    const other = options.filter(option => !primaryValues.has(option.value));
    const disclosures = other.length ? [{ id: "control-other", label: "More control choices", options: other }] : [];
    return { primary, disclosures, typicalValues, ...(guidanceCopy && { guidance: guidanceCopy }) };
  }

  if (typicalValues.length) {
    const primary = [
      ...typicalValues.flatMap(value => options.filter(option => option.value === value)),
      ...options.filter(option => !typicalSet.has(option.value) && keepsPrimary(question, option)),
    ];
    const primaryValues = new Set(primary.map(option => option.value));
    const other = options.filter(option => !primaryValues.has(option.value));
    const disclosures = other.length ? [{ id: `${question.id}-other`, label: disclosureLabel(question.id), options: other }] : [];
    return { primary, disclosures, typicalValues, ...(guidanceCopy && { guidance: guidanceCopy }) };
  }

  return { primary: [...options], disclosures: [], typicalValues: [], ...(guidanceCopy && { guidance: guidanceCopy }) };
}
