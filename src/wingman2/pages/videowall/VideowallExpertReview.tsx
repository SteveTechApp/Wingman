import { useState } from "react";
import {
  validateWallRequirements,
  wallTechnologies,
  wallTechnologyForApplication,
  wallAspectWarning,
  wallCanvasPlan,
  wallProjectorCount,
  wallResolutionBudget,
  type WallOption,
  type WallRequirements,
} from "../../lib/videowallOptions";
import {
  wallDecisionQuestions,
  type WallDecision,
  type WallLayoutChoice,
  type WallStartPreset,
} from "../../lib/videowallDecision";
import type { WallStartingPointOrigin } from "../../lib/wallStartingPointOrigin";
import { wallConnectionSummary } from "../../lib/wallFeeding";
import { formatMillimetres, wallPhysicalSize } from "../../lib/wallPhysicalSize";
import { wallSurveyDisplayCount, wallSurveyGaps } from "../../lib/wallSurvey";
import { VideowallSurveyWarning } from "./VideowallSurveyWarning";
import { wallTransportPlan } from "../../lib/videowallTransport";
import {
  wallDesignBands,
  wallReviewStageStatuses,
  wallWizardAnswers,
  wallWizardTechnologyPatch,
  wallWizardLayoutChoiceIsDisabled,
  wallWizardLayoutIsSelected,
  wallWizardCompatibleLayouts,
  type WallDesignBandKey,
  type WallReviewStageKey,
  type WallWizardStepKey,
} from "../../lib/videowallWizard";
import { wallFeedLayoutConflict } from "../../lib/wallFeedCapabilities";
import { wallSharePassName } from "../../lib/wallShareLink";
import { SaveWallStartingPoint } from "./WallStartingPointSave";
import { VideowallConnectionOptions } from "./VideowallConnectionOptions";
import { VideowallPictureGoal } from "./VideowallPictureGoal";
import { VideowallNetworkOptions } from "./VideowallNetworkOptions";
import { VideowallNetworkHdBuild } from "./VideowallNetworkHdBuild";
import { VideowallOptionsList } from "./VideowallOptionsList";
import { VideowallRefineFields } from "./VideowallRefineFields";
import { VideowallReviewNav, VideowallReviewStages } from "./VideowallReviewStages";
import { PageBandPanel, PageBandRail } from "../../components/PageBands";
import { VideowallSizeFields } from "./VideowallSizeFields";
import { VideowallStartPresets } from "./VideowallStartPresets";
import { VideowallStep } from "./VideowallStep";
import { VideowallTransport } from "./VideowallTransport";
import { VideowallConstruction } from "./VideowallConstruction";
import { VideowallVerdict } from "./VideowallVerdict";
import { wallVariantLabel } from "../../lib/wallVariants";
import { VideowallLayoutBuilder } from "./VideowallLayoutBuilder";
import { WallStartingPointOriginNote } from "./WallStartingPointOriginNote";

/** Expert access to the same wall questions, plus the complete design and survey review. */
export function VideowallExpertReview({
  requirements,
  decision,
  selected,
  options,
  recommendedId,
  variantId,
  startingPoint,
  reviewStage,
  onReviewStage,
  /** Present when the page can copy an address carrying the wall and this pass. */
  onCopyLink,
  onPickPreset,
  onUpdate,
  onChoosePanels,
  onChooseLayout,
  onMeasure,
  onApplyMeasuredRuns,
  onSheetImported,
  onUse,
  onUnblock,
  onApply,
  onSelect,
  onVariant,
}: {
  requirements: WallRequirements;
  decision: WallDecision;
  selected: WallOption | null;
  options: WallOption[];
  recommendedId: string | null;
  /** The build of the selected design; `""` is the catalogue build. */
  variantId: string;
  /** The card the answers were adjusted from, if the rep picked one. */
  startingPoint?: WallStartingPointOrigin | null;
  /** The pass on screen, owned by the builder so a save or reload keeps it. */
  reviewStage: WallReviewStageKey;
  onReviewStage: (stage: WallReviewStageKey) => void;
  /** Shares the wall and the pass being read, from the pass itself. */
  onCopyLink?: () => void;
  /** A card sets the whole brief, so the page records it as the origin too. */
  onPickPreset: (preset: WallStartPreset) => void;
  onUpdate: (patch: Partial<WallRequirements>) => void;
  onChoosePanels: (columns: number, rows: number) => void;
  onChooseLayout: (choice: WallLayoutChoice) => void;
  onMeasure: (ids: string[], metres: number | null) => void;
  onApplyMeasuredRuns: (measuredRuns: Record<string, number>) => void;
  /** A paper sheet landed: the page keeps its trail note until the design saves. */
  onSheetImported?: (note: string) => void;
  onUse: () => void;
  onUnblock: (next: WallRequirements) => void;
  onApply: (id: string) => void;
  onSelect: (id: string) => void;
  onVariant: (variantId: string) => void;
}) {
  const lcd = requirements.application.startsWith("lcd");
  const panels = requirements.columns * requirements.rows;
  const errors = validateWallRequirements(requirements);
  const aspectWarning = wallAspectWarning(requirements);
  const resolutionBudget = wallResolutionBudget(requirements);
  const canvasPlan = wallCanvasPlan(requirements);
  const transport = wallTransportPlan(requirements, selected);
  const surveyGaps = wallSurveyGaps(transport, requirements.linkDetails);
  // The same sentence the guided result and the handoff use for a short survey.
  const layoutChoices = wallWizardCompatibleLayouts(requirements);
  const physical = wallPhysicalSize(requirements);
  const projectors = wallProjectorCount(requirements);
  const wallShape = requirements.application === "led"
    ? "LED canvas"
    : requirements.application === "projection"
      ? projectors > 1 ? `${projectors} projectors` : "Projector screen"
      : `${panels} panel${panels === 1 ? "" : "s"}`;
  // The share action is named for the pass it sends: three buttons reading
  // "Copy link" would be three interchangeable controls to a screen reader.
  const copyLabel = onCopyLink ? `Copy link to the ${wallSharePassName(reviewStage)} pass` : undefined;
  // The same sentences the guided result prints under each step, so an answer
  // reads the same in both views.
  const answers = wallWizardAnswers(requirements);
  const answerFor = (key: WallWizardStepKey) => answers.find((answer) => answer.key === key)?.value ?? "";
  const statuses = wallReviewStageStatuses({
    selectedTitle: selected?.title ?? null,
    unblockers: decision.unblockers.length,
    wall: `${wallShape} · ${formatMillimetres(physical.wall.width)} × ${formatMillimetres(physical.wall.height)} mm`,
    links: transport.allLinks.length,
    gaps: surveyGaps.length,
  });
  // The band stays where the rep left it while the pass changes, so coming back
  // from the drawing reopens the band that leaves for it rather than the picker.
  const [band, setBand] = useState<WallDesignBandKey>("start");
  const bandIndex = wallDesignBands.findIndex((item) => item.key === band);
  const currentBand = wallDesignBands[bandIndex];
  const previousBand = wallDesignBands[bandIndex - 1];

  return (
    <div className="vw-wizard-result" data-testid="videowall-expert-review">
      <VideowallReviewStages stage={reviewStage} statuses={statuses} onStage={onReviewStage} />

      {reviewStage === "decision" ? (
        <section className="vw-wizard-stage" data-testid="videowall-expert-panel-decision" aria-label="The design">
          <PageBandRail
            label="Bands of the design pass"
            bands={wallDesignBands}
            active={band}
            onSelect={setBand}
            testIdPrefix="videowall-band"
            className="vw-design-bands"
            ariaCurrent="step"
          />

          <PageBandPanel band={band} of="start" testIdPrefix="videowall-band" className="vw-design-band">
            <section className="vw-builder-decide" aria-labelledby="wall-requirements-title">
              <header className="vw-builder-decide-head">
                <h2 id="wall-requirements-title">Choose the type of video wall</h2>
                <p>Choose the display technology. It determines which measurements and connections the design needs.</p>
              </header>
              <div className="vw-builder-applications" role="group" aria-label="Choose the wall type to design">
                {wallTechnologies.map((technology) => (
                  <button
                    key={technology.value}
                    type="button"
                    aria-pressed={wallTechnologyForApplication(requirements.application) === technology.value}
                    onClick={() => {
                      if (wallTechnologyForApplication(requirements.application) !== technology.value) {
                        onUpdate(wallWizardTechnologyPatch(technology.value, requirements));
                      }
                    }}
                  >
                    <strong>{technology.title}</strong>
                    <span>{technology.description}</span>
                  </button>
                ))}
              </div>
              <details className="vw-builder-refine"><summary>Saved and example walls</summary>
              <div className="vw-builder-starts" role="group" aria-label="Wall starting points">
                <VideowallStartPresets
                  requirements={requirements}
                  startedKey={startingPoint?.key ?? null}
                  showFilter={false}
                  exampleFamily="all"
                  onPick={onPickPreset}
                />
                <WallStartingPointOriginNote origin={startingPoint} requirements={requirements} />
                <SaveWallStartingPoint
                  requirements={requirements}
                  disabled={!selected || selected.blockers.length > 0}
                  label="Save this wall as a starting point"
                />
              </div>
              </details>
            </section>
          </PageBandPanel>

          <PageBandPanel band={band} of="answer" testIdPrefix="videowall-band" className="vw-design-band">
            <VideowallVerdict
              decision={decision}
              selected={selected}
              requirements={requirements}
              extraChecks={transport.flags}
              variantLabel={selected ? wallVariantLabel(selected.id, variantId) : null}
              onUse={onUse}
              onUnblock={onUnblock}
              onApply={onApply}
            />
          </PageBandPanel>

          <PageBandPanel band={band} of="size" testIdPrefix="videowall-band" className="vw-design-band">
            <h2>Set the wall size and sources</h2>
            <VideowallSizeFields requirements={requirements} panels={panels} lcd={lcd} aspectWarning={aspectWarning}
              budget={resolutionBudget} plan={canvasPlan} onUpdate={onUpdate} onPanels={onChoosePanels} />
          </PageBandPanel>

          <PageBandPanel band={band} of="intent" testIdPrefix="videowall-band" className="vw-design-band">
            <h2>What should people see on the wall?</h2>
            <VideowallPictureGoal requirements={requirements} onChange={onUpdate} />
          </PageBandPanel>

          <PageBandPanel band={band} of="network" testIdPrefix="videowall-band" className="vw-design-band">
            <h2>How can video travel around the site?</h2>
            <VideowallNetworkOptions requirements={requirements} onChange={onUpdate} />
          </PageBandPanel>

          <PageBandPanel band={band} of="questions" testIdPrefix="videowall-band" className="vw-design-band">
            <section className="vw-builder-adjust" aria-labelledby="wall-adjust-title">
              <header className="vw-builder-adjust-head">
                <h2 id="wall-adjust-title">Choose how the wall receives video</h2>
                <p>Check the feed and refine how sources are arranged on the wall.</p>
              </header>
              <ol className="vw-builder-steps">
              <VideowallStep
                index={1}
                question={wallDecisionQuestions.application}
                answer={wallConnectionSummary(requirements)}
                hint="Check which feed can deliver the picture layout over the network you selected."
              >
                <VideowallConnectionOptions key={requirements.application} requirements={requirements}
                  onChange={onUpdate} expert />
              </VideowallStep>

              <VideowallStep
                index={2}
                question={wallDecisionQuestions.layout}
                answer={answerFor("layout")}
                hint="Choose how people will watch and switch sources on the wall."
              >
                {wallFeedLayoutConflict(requirements) && <p className="vw-builder-note" role="status">Choose an available layout or review the selected feed and source timing.</p>}
                <div className="vw-builder-choices" role="group" aria-label="Content layout">
                  {layoutChoices.map((choice) => (
                    <button
                      key={choice.key}
                      type="button"
                      disabled={!requirements.feedPath && wallWizardLayoutChoiceIsDisabled(choice, Boolean(requirements.multiviewSelected))}
                      aria-pressed={wallWizardLayoutIsSelected(requirements, choice)}
                      onClick={() => onChooseLayout(choice)}
                    >
                      <strong>{choice.label}</strong>
                      <span>{choice.detail}</span>
                    </button>
                  ))}
                </div>
              </VideowallStep>

              </ol>

              <VideowallRefineFields requirements={requirements} lcd={lcd} errors={errors} onUpdate={onUpdate} />
            </section>
          </PageBandPanel>

          <PageBandPanel band={band} of="options" testIdPrefix="videowall-band" className="vw-design-band">
            <VideowallNetworkHdBuild optionId={selected?.id ?? recommendedId} answer={requirements.networkHdBuild} onChange={onUpdate} />
            <VideowallOptionsList
              decision={decision}
              options={options}
              selected={selected}
              recommendedId={recommendedId}
              variantId={variantId}
              onSelect={onSelect}
              onVariant={onVariant}
            />
          </PageBandPanel>

          <VideowallReviewNav
            onBack={previousBand ? () => setBand(previousBand.key) : undefined}
            backLabel={currentBand.back}
            onNext={() => {
              // The last band leaves the pass: the drawing is the next reading,
              // not a fifth band inside the design.
              const after = wallDesignBands[bandIndex + 1];
              if (after) setBand(after.key);
              else onReviewStage("wall");
            }}
            nextLabel={currentBand.next}
            onCopy={onCopyLink}
            copyLabel={copyLabel}
          />
        </section>
      ) : null}

      {reviewStage === "wall" ? (
        <section className="vw-wizard-stage" data-testid="videowall-expert-panel-wall" aria-label="The wall">
          <p className="vw-wizard-stage-intro">
            Drawn at the size and mounting height the answers set, with the source mapped onto it.
          </p>
          <VideowallLayoutBuilder requirements={requirements} designTitle={selected?.title} onChange={onUpdate} />
          <VideowallReviewNav
            onBack={() => onReviewStage("decision")}
            backLabel="Back to the design"
            onNext={() => onReviewStage("transport")}
            nextLabel="Continue to transport"
            onCopy={onCopyLink}
            copyLabel={copyLabel}
          />
        </section>
      ) : null}

      {reviewStage === "transport" ? (
        <section className="vw-wizard-stage" data-testid="videowall-expert-panel-transport" aria-label="Transport and survey">
          {requirements.application === "projection" ? (
            <p className="vw-wizard-stage-intro">
              Every run the handoff needs, with the measured length and the install cells recorded per link.
            </p>
          ) : (
            <VideowallConstruction requirements={requirements} option={selected} transport={transport} />
          )}
          <VideowallSurveyWarning gaps={surveyGaps} linkCount={wallSurveyDisplayCount(transport)} requirements={requirements} />
          <VideowallTransport
            plan={transport}
            requirements={requirements}
            measuredRuns={requirements.measuredRuns}
            linkDetails={requirements.linkDetails}
            displayMounts={requirements.displayMounts}
            onMeasure={onMeasure}
            onMeasuredRuns={onApplyMeasuredRuns}
            onLinkDetails={(linkDetails) => onUpdate({ linkDetails })}
            onDisplayMounts={(displayMounts) => onUpdate({ displayMounts })}
            onSheetImported={onSheetImported}
            surveyReview={requirements.surveyReview}
            onSurveyReview={(surveyReview) => onUpdate({ surveyReview })}
            onRequirementsChange={(next) => onUpdate(next)}
          />
          <VideowallReviewNav
            onBack={() => onReviewStage("wall")}
            backLabel="Back to the wall"
            onCopy={onCopyLink}
            copyLabel={copyLabel}
          />
        </section>
      ) : null}
    </div>
  );
}
