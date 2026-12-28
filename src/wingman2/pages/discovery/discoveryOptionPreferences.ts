import type { DiscoveryQuestion } from "./discoveryTypes";

// Preferred option ordering applied so the most likely choices surface first
// for the selected application. Both Simplified and Expert consume these orders
// through the shared question resolver, the only question-order path.
const AUDIO_PREFERRED_OPTION_ORDER: Record<string, string[]> = {
  "meeting-room": ["display-audio", "room-audio", "audio-by-others", "dante-network-audio", "no-room-audio"],
  classroom: ["room-audio", "display-audio", "audio-by-others", "dante-network-audio", "no-room-audio"],
  hospitality: ["room-audio", "audio-by-others", "dante-network-audio", "display-audio", "no-room-audio"],
  "video-wall": ["room-audio", "display-audio", "audio-by-others", "no-room-audio", "dante-network-audio"],
  "av-over-ip": ["dante-network-audio", "room-audio", "audio-by-others", "display-audio", "no-room-audio"],
};

const SOURCE_DEVICE_WORKFLOWS_PREFERRED_OPTION_ORDER: Record<string, string[]> = {
  "meeting-room": ["user-laptops", "room-pc-uc-source", "cameras-production", "signage-media-players"],
  classroom: ["teaching-visualisers", "user-laptops", "room-pc-uc-source", "cameras-production"],
  hospitality: ["broadcast-tv-feeds", "signage-media-players", "user-laptops", "network-remote-feeds"],
  "video-wall": ["operational-workstations", "signage-media-players", "broadcast-tv-feeds", "network-remote-feeds", "cameras-production"],
  "av-over-ip": ["network-remote-feeds", "operational-workstations", "signage-media-players", "cameras-production", "user-laptops"],
};

const AUDIO_PROMPT_BY_APPLICATION: Record<string, string> = {
  "meeting-room": "Choose where calls, presentations and programme sound should be heard.",
  classroom: "Choose where teaching audio and speech reinforcement should be heard.",
  hospitality: "Choose where programme audio, announcements and venue sound should be heard.",
  "video-wall": "Choose where the wall's sound should be heard.",
  "av-over-ip": "Choose where sound should be heard, and whether it joins the network.",
};

export function orderDiscoveryOptionsByPreference<T extends { value: string }>(
  options: readonly T[],
  preferred: readonly string[],
): T[] {
  const rank = new Map(preferred.map((value, index) => [value, index]));
  return [...options].sort((left, right) => (rank.get(left.value) ?? 99) - (rank.get(right.value) ?? 99));
}

/**
 * Apply the application-level option order to a canonical question. The shared
 * resolver calls this before room-guide ordering.
 */
export function applyDiscoveryApplicationOptionOrder(step: DiscoveryQuestion, selectedApplication: string): DiscoveryQuestion {
  if (step.id === "audio") {
    const preferred = AUDIO_PREFERRED_OPTION_ORDER[selectedApplication] ?? [];
    return {
      ...step,
      prompt: AUDIO_PROMPT_BY_APPLICATION[selectedApplication] ?? step.prompt,
      options: orderDiscoveryOptionsByPreference(step.options, preferred),
    };
  }

  if (step.id !== "source-device-workflows") return step;
  const preferred = SOURCE_DEVICE_WORKFLOWS_PREFERRED_OPTION_ORDER[selectedApplication] ?? [];
  return {
    ...step,
    options: orderDiscoveryOptionsByPreference(step.options, preferred),
  };
}
