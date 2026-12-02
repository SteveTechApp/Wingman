import { CAMERA_BRIDGE } from "./discoveryCameraBridges";

function choices(value: unknown): string[] {
  return (Array.isArray(value) ? value : [value])
    .filter((item): item is string => typeof item === "string" && item.length > 0);
}

export function inferredDiscoveryCameraDestination(answers: Record<string, unknown>): string | undefined {
  const purpose = choices(answers["uc-purpose"]);
  if (choices(answers["uc-camera"]).includes("no-camera-source") ||
    choices(answers["source-device-workflows"]).includes("cameras-production") ||
    answers["uc-multi-camera-path"] === CAMERA_BRIDGE.networkHd ||
    purpose.some(value => !["video-conferencing", "live-stream-out", "microphones-only"].includes(value))) {
    return undefined;
  }

  const call = purpose.includes("video-conferencing");
  const stream = purpose.includes("live-stream-out");
  const feed = answers["stream-feed"];
  const destination = call && (!stream || feed === "stream-presentation") ? "camera-to-conferencing"
    : !call && stream && (feed === "stream-camera" || feed === "stream-mixed") ? "camera-to-streaming"
      : undefined;
  const declared = choices(answers["uc-camera-routing"]);
  // Keep the routing editor when an existing project names another destination.
  return declared.some(value => value !== destination && value !== "unknown-camera-routing")
    ? undefined : destination;
}

export function discoveryCameraDestinations(answers: Record<string, unknown>): string[] {
  const inferred = inferredDiscoveryCameraDestination(answers);
  return inferred ? [inferred] : choices(answers["uc-camera-routing"]);
}
