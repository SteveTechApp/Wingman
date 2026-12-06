import { useState } from "react";
import {
  wallConnectionAspectChecks,
  wallFeedChoiceFor,
  wallFeedPaths,
  wallFeedSelectionPatch,
  wallFeedingChecks,
  wallFeedingChoices,
  wallFeedingKeyFor,
  wallFeedingPanelNote,
  wallFeedingProcessorNote,
} from "../../lib/wallFeeding";
import { videowallNetworkChoices, videowallNetworkKeyFor } from "../../lib/videowallDraft";
import type { WallRequirements } from "../../lib/videowallOptions";
import { MAX_LED_PROCESSOR_INPUTS, wallLedProcessorInputCount, wallNhd150PresetLimit, wallWindowsPerDisplay } from "../../lib/wallFeedCapabilities";
import { VideowallConstruction } from "./VideowallConstruction";

const ledConnectionCopy = {
  "avoip-decoder": {
    label: "1GbE single picture",
    detail: "Send one HDMI picture to the LED processor. NetworkHD 500 and 500-E are available for this design.",
  },
  nhd150: {
    label: "1GbE multiview · NHD-150-RX",
    detail: "Show several sources at once using a preset layout or live drag-and-drop windows.",
  },
  nhd600: {
    label: "10GbE single picture or multiview · NetworkHD 600",
    detail: "Send one full-wall picture or compose several sources in a fixed layout.",
  },
} satisfies Partial<Record<(ReturnType<typeof wallFeedPaths>)[number]["key"], { label: string; detail: string }>>;

const lcdConnectionCopy: Partial<Record<(ReturnType<typeof wallFeedPaths>)[number]["key"], { label: string; detail?: string }>> = {
  "avoip-decoder": {
    label: "One network decoder for the whole wall",
    detail: "The decoder sends one picture. Each display shows its part of that picture.",
  },
  "avoip-per-panel": { label: "One network decoder per display" },
  "scaling-switch": { label: "One matrix output for the whole wall" },
  "matrix-per-panel": { label: "One matrix output per display" },
};

export function VideowallConnectionOptions({
  requirements,
  onChange,
  includeNetworkProvision = false,
  expert = false,
}: {
  requirements: WallRequirements;
  onChange: (patch: Partial<WallRequirements>) => void;
  includeNetworkProvision?: boolean;
  expert?: boolean;
}) {
  const [model, setModel] = useState(() => wallFeedingKeyFor(requirements));
  const [path, setPath] = useState(() => wallFeedChoiceFor(requirements)?.key);
  const led = requirements.application === "led";
  const ledInputs = wallLedProcessorInputCount(requirements);
  const combinedLcd = !expert && !includeNetworkProvision && requirements.application.startsWith("lcd");
  const choices = wallFeedingChoices(requirements);
  const paths = wallFeedPaths(requirements, model);
  const currentModel = wallFeedingKeyFor(requirements);
  const options = combinedLcd
    ? choices.flatMap((choice) => {
      const modelPatch = choice.key === currentModel ? undefined : choice.patch;
      return wallFeedPaths({ ...requirements, ...modelPatch }, choice.key)
        .map((item) => ({ item, modelKey: choice.key, modelPatch }));
    })
    : paths.map((item) => ({ item, modelKey: model, modelPatch: undefined }));
  const chosen = requirements.feedPath ? wallFeedChoiceFor(requirements, model)
    : paths.find((item) => item.key === path) ?? wallFeedChoiceFor(requirements, model);
  const previewChoice = chosen ? options.find(option => option.modelKey === model && option.item.key === chosen.key) : undefined;
  const replacingFeed = Boolean(requirements.feedPath && chosen?.key !== requirements.feedPath);
  const checks = wallFeedingChecks(requirements, model, chosen?.key);
  const panelNote = wallFeedingPanelNote(requirements);
  const processorNote = wallFeedingProcessorNote(requirements);
  const aspectChecks = chosen ? wallConnectionAspectChecks(requirements, chosen.key) : [];

  function chooseNetwork(key: (typeof videowallNetworkChoices)[number]["key"]) {
    const choice = videowallNetworkChoices.find((item) => item.key === key);
    if (!choice) return;
    const patch = { ...choice.patch, multiviewSelected: false };
    const next = { ...requirements, ...patch };
    setPath(wallFeedChoiceFor(next)?.key);
    onChange(patch);
  }

  function chooseModel(key: (typeof choices)[number]["key"]) {
    const choice = choices.find((item) => item.key === key);
    if (!choice || choice.key === model) return;
    const next: WallRequirements = { ...requirements, ...choice.patch, feedPath: undefined, multiviewSelected: false };
    setModel(choice.key);
    setPath(wallFeedChoiceFor(next, choice.key)?.key);
    onChange({ ...choice.patch, feedPath: undefined, multiviewSelected: false });
  }

  function choosePath(option: (typeof options)[number]) {
    const { item, modelKey } = option;
    setModel(modelKey);
    setPath(item.key);
    onChange({ ...option.modelPatch, ...wallFeedSelectionPatch(item),
      ...(item.key === "led-processor-inputs" ? { ledProcessorInputs: requirements.sources } : {}) });
  }

  function chooseLedInputs(count: number) {
    const patch: Partial<WallRequirements> = { ledProcessorInputs: count };
    if (count > 1 && requirements.layout === "custom" && requirements.customMode === "floating") patch.customMode = "fixed";
    const next = { ...requirements, ...patch };
    if (next.feedPath && !wallFeedPaths(next, model).some(item => item.key === next.feedPath)) {
      patch.feedPath = undefined;
      patch.multiviewSelected = false;
    }
    setPath(wallFeedChoiceFor({ ...requirements, ...patch }, model)?.key);
    onChange(patch);
  }

  return <>
    {includeNetworkProvision && <div className="vw-wizard-fieldset" role="group" aria-label="Network provision">
      <p className="vw-wizard-label">Network provision</p>
      <div className="vw-wizard-options">
        {videowallNetworkChoices.map((choice) => (
          <button key={choice.key} type="button" aria-pressed={videowallNetworkKeyFor(requirements) === choice.key}
            onClick={() => chooseNetwork(choice.key)}>
            <strong>{choice.label}</strong><span>{choice.detail}</span>
          </button>
        ))}
      </div>
    </div>}

    {led ? (
      <div className="vw-wizard-fieldset">
        <div className="vw-builder-fields">
          <label>HDMI feeds into the LED processor
            <select value={ledInputs} onChange={event => chooseLedInputs(Number(event.target.value))}>
              {Array.from({ length: MAX_LED_PROCESSOR_INPUTS }, (_, index) => index + 1).map(count =>
                <option key={count} value={count} disabled={count > requirements.sources}>{count}</option>)}
            </select>
          </label>
        </div>
        <p className="vw-wizard-hint">The LED processor maps the picture to the cabinets. Choose one prepared picture or up to four HDMI feeds on a compatible processor.</p>
        {ledInputs > requirements.sources && <p role="status">Choose a feed count within the number of captured sources.</p>}
      </div>
    ) : !combinedLcd && <div className="vw-wizard-fieldset" role="group" aria-label="How video reaches the displays">
      <p className="vw-wizard-label">How video reaches the displays</p>
      <div className="vw-wizard-options">
        {choices.map((choice) => (
          <button key={choice.key} type="button" data-testid={`videowall-feeding-${choice.key}`}
            aria-pressed={model === choice.key} onClick={() => chooseModel(choice.key)}>
            <strong>{choice.label}</strong><span>{choice.detail}</span>
          </button>
        ))}
      </div>
    </div>}

    <div className="vw-wizard-fieldset" role="group" aria-label="What feeds the wall">
      <p className="vw-wizard-label">{led ? "Connection to the LED processor" : combinedLcd ? "Choose a connection for the LCD wall" : "Device sending the video"}</p>
      {led && ledInputs === 1 && requirements.network === "1g" && !paths.some((item) => item.key === "nhd150") && (
        <p className="vw-wizard-hint">For NHD-150-RX multiview, select at least two sources and choose 1080p60 or 4K30 in Sources. For 4K60 multiview, consider NetworkHD 500 with HDMI multiview for up to four sources, or review 10GbE in Network.</p>
      )}
      {options.length === 0 ? (
        <p className="vw-wizard-hint" role="status">
          {wallWindowsPerDisplay(requirements) > 1
            ? `No per-display multiview connection fits. On 1GbE, NHD-150-RX supports up to six live windows or ${wallNhd150PresetLimit(requirements)} preset windows with compatible sources up to 4K30. On 10GbE, NetworkHD 600 can recall layouts with up to 16 windows per display.`
            : "No connection fits these answers. Review Picture Layout, Network or Sources."}
        </p>
      ) : (replacingFeed || !chosen) && (
        <p className="vw-wizard-hint" role="status">
          {replacingFeed && "Your previous connection is unavailable. "}
          {chosen
            ? options.length === 1 ? "The only compatible connection is selected below." : "A compatible connection is selected below."
            : "Choose a connection below to continue."}
        </p>
      )}
      <div className="vw-wizard-options">
        {options.map((option) => {
          const { item, modelKey } = option;
          const multipleProcessorFeeds = ledInputs > 1 && item.key !== "led-processor-inputs";
          const copy = !multipleProcessorFeeds && led && Object.hasOwn(ledConnectionCopy, item.key)
            ? ledConnectionCopy[item.key as keyof typeof ledConnectionCopy]
            : item;
          const grouped = combinedLcd && modelKey === "group";
          const lcdCopy = combinedLcd && !grouped
            ? lcdConnectionCopy[item.key]
            : undefined;
          const label = grouped ? `One feed per display group · ${copy.label}` : lcdCopy?.label ?? copy.label;
          const detail = multipleProcessorFeeds ? `Route ${ledInputs} HDMI feeds to the processor. Confirm its switching and layout capabilities.` : lcdCopy?.detail ?? copy.detail;
          return <button key={`${modelKey}:${item.key}`} type="button"
            data-testid={`videowall-feed-path-${item.key}${grouped ? "-grouped" : ""}`}
            aria-pressed={model === modelKey && chosen?.key === item.key} onClick={() => choosePath(option)}>
            <strong>{label}</strong><span>{detail}</span>
          </button>;
        })}
      </div>
    </div>

    {previewChoice && <VideowallConstruction preview requirements={{
      ...requirements, ...previewChoice.modelPatch, ...wallFeedSelectionPatch(previewChoice.item),
    }} />}
    {aspectChecks.length > 0 && (
      <ul className="vw-builder-warning" aria-label="Wall aspect ratio checks">
        {aspectChecks.map(check => <li key={check}>{check}</li>)}
      </ul>
    )}
    <details className="vw-builder-refine">
      <summary>Technical details</summary>
      <div className="vw-wizard-fieldset">
        {checks.map((check) => <p key={check} className="vw-wizard-hint" data-testid="videowall-feeding-check">{check}</p>)}
        {processorNote && <p className="vw-wizard-hint" data-testid="videowall-feeding-processor-note">{processorNote}</p>}
        {panelNote && <p className="vw-wizard-hint" data-testid="videowall-feeding-panel-note">{panelNote}</p>}
      </div>
    </details>
  </>;
}
