import { HDMI_WITH_USB_HOST } from "../../lib/discoveryLaptopConnections";
import { DISPLAY_FEED_MAXIMUM, isStandalonePrimaryDisplay, minimumDiscoveryDisplayFeeds } from "../../lib/discoveryDisplayCount";
import { isNetworkDistributionExcluded } from "../../lib/discoveryNetworkScope";
import { CAMERA_BRIDGE } from "../../lib/discoveryCameraBridges";
import { readDiscoverySourceInputs } from "../../lib/discoverySourceInputs";
import type { DiscoveryAnswers, DiscoveryQuestion } from "./discoveryTypes";

/** Evidence that the AV media itself needs a network. A streaming uplink or IP control alone does not require AV-over-IP distribution. */
export function requiresDiscoveryVideoNetwork(answers: DiscoveryAnswers): boolean {
  const networkFeed = (value: string) => ["avoip-feed-in", "avoip-feed-out", "network-remote-feeds"].includes(value);
  return (answers.opportunity === "av-over-ip" && answers["environment-inferred-opportunity"] !== "av-over-ip")
    || [answers["source-connection"]].flat().includes("network-video-sources")
    || [answers["source-device-workflows"]].flat().some(networkFeed)
    || readDiscoverySourceInputs(answers["physical-source-inputs"]).some(input => networkFeed(input.type))
    || [answers["uc-camera"]].flat().includes("ndi-network-camera")
    || [answers["uc-multi-camera-path"]].flat().some((path) => path === CAMERA_BRIDGE.networkHd || path === CAMERA_BRIDGE.ndiUc);
}

export function discoveryCompatibleOptions(step: DiscoveryQuestion, answers: DiscoveryAnswers): DiscoveryQuestion {
  const has = (id: string, ...values: string[]) => [answers[id]].flat().some(value => values.includes(value));
  const noAvNetwork = isNetworkDistributionExcluded(answers["network-path"]);
  const explicitNetworkVideo = step.id === "network-path" && requiresDiscoveryVideoNetwork(answers);
  const requiresUsb = step.id === "usb" && (has("byod-connection-points", HDMI_WITH_USB_HOST)
    || has("uc-camera", "fixed-usb-camera", "usb-ptz-camera")
    || has("uc-microphone-connection", "usb-microphone-path")
    || readDiscoverySourceInputs(answers["physical-source-inputs"]).some(input => input.deskBox?.usb === "yes"));
  const minimumFeeds = step.id === "displays" ? minimumDiscoveryDisplayFeeds(answers) : 1;

  const options = step.options.filter(option => {
    if (step.id === "displays") return (DISPLAY_FEED_MAXIMUM[option.value] ?? Infinity) >= minimumFeeds &&
      (option.value !== "video-wall-output" || !isStandalonePrimaryDisplay(answers["primary-display"]));
    if (step.id === "network-path" && explicitNetworkVideo && !noAvNetwork) return option.value !== "no-network-distribution";
    if (step.id === "usb" && requiresUsb) return option.value !== "no-usb";
    if (noAvNetwork && step.id === "uc-camera") return option.value !== "ndi-network-camera";
    if (noAvNetwork && step.id === "uc-multi-camera-path") return option.value !== CAMERA_BRIDGE.networkHd && option.value !== CAMERA_BRIDGE.ndiUc;
    if (noAvNetwork && step.id === "source-connection") return option.value !== "network-video-sources";
    return true;
  });
  if (options.length === step.options.length) return step;
  const advice = step.id === "displays" && minimumFeeds > 1
    ? `The main screens and repeaters you selected need at least ${minimumFeeds} feeds.`
    : step.id === "network-path"
      ? "An earlier answer requires video over the network. Revisit that selection if the video should use local cabling."
      : step.id === "usb"
        ? "A device or connection you selected needs USB. Confirm how it should connect."
        : "";
  return { ...step, options, ...(advice && { contextualCopy: true as const, compatibilityAdvice: advice, prompt: `${step.prompt} ${advice}` }) };
}
