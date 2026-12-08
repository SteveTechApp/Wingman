import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { routeCatalogByKey } from "../app/routeCatalog";
import { saveVideowallToProject } from "../features/projects";
import { VideowallExpertReview } from "./videowall/VideowallExpertReview";
import { VideowallSurveyWarning } from "./videowall/VideowallSurveyWarning";
import { wallTransportPlan, withMeasuredRuns } from "../lib/videowallTransport";
import { wallDesignEvidence } from "../lib/videowallEvidence";
import { wallSurveyDisplayCount, wallSurveyGapText, wallSurveyGaps } from "../lib/wallSurvey";
import {
  assessVideowallOptions,
  defaultWallRequirements,
  wallCanvasPlan,
  wallResolutionBudget,
  type WallOption,
  type WallRequirements,
} from "../lib/videowallOptions";
import {
  decideVideowall,
  type WallLayoutChoice,
  type WallStartPreset,
} from "../lib/videowallDecision";
import { wallStartingPointOrigin, type WallStartingPointOrigin } from "../lib/wallStartingPointOrigin";
import { clearVideoWallHandoff, readVideoWallHandoff, wallHandoffNote, wallHandoffSavedOrigin } from "../lib/videowallHandoff";
import { wallWizardConcernChecks, wallWizardLayoutPatch, type WallReviewStageKey } from "../lib/videowallWizard";
import { wallFeedAllowsLayout, wallFeedLayoutKey } from "../lib/wallFeedCapabilities";
import { wallLayoutChangePatch } from "../lib/wallWindowPlan";
import { useUiMode } from "../data/uiMode";
import { restoreVideowallDraft, VIDEO_WALL_DRAFT_KEY } from "../lib/videowallDraft";
import { useVideowallDraftAutosave } from "./videowall/useVideowallDraftAutosave";
import { WallDraftStatusNote } from "./videowall/WallDraftStatusNote";
import { VideowallWizard } from "./videowall/VideowallWizard";
import { wallSurveyReviewAuditNote } from "../lib/wallSurveyReview";
import { wallPickFromSearch, wallPickedOption } from "../lib/wallPick";
import { wallOptionWithVariant, wallOptionVariants, wallQualifiedBuildId } from "../lib/wallVariants";
import { useWallClipboardActions } from "./videowall/useWallClipboardActions";
import { readWallReviewPass, rememberWallReviewPass, wallReviewPassFromSearch } from "../lib/wallReviewPass";
import { wallShareSearch, wallSharedLinkNote } from "../lib/wallShareLink";
import { wallLinkFromSearch } from "../lib/wallLink";
import { wallResumeProject } from "../lib/wallResume";
// The page names itself with the entry's name: a rep arrives here from a card
// that offered `Video wall designer`, so the kicker says the thing they followed
// rather than a second name for it.
import { WALL_ENTRY_NAME } from "../lib/wallEntry";
import "../styles/wingman-videowall.css";

export function VideoWallPage() {
  const [searchParams] = useSearchParams();
  const [handoff] = useState(() => readVideoWallHandoff());
  // A wall in the address is the sender's design, so it is restored instead of
  // this browser's draft; a handoff still outranks it. The address this builder
  // writes on every edit names the rep's own wall, and the restore keeps that
  // saved design, survey cells included. A project named beside it is honoured.
  const [sharedWall] = useState(() => wallLinkFromSearch(searchParams));
  const [draft] = useState(() => restoreVideowallDraft(handoff, sharedWall, wallResumeProject(searchParams)));
  const [requirements, setRequirements] = useState(draft.requirements);
  // A link's design outranks the draft's selection: the sender chose this
  // architecture, so the recipient reads the design they were sent.
  const [overrideId, setOverrideId] = useState(
    () => wallPickedOption(assessVideowallOptions(draft.requirements), wallPickFromSearch(searchParams))?.id
      ?? draft.selectedId,
  );
  // The chosen build, or an empty id to use the current catalogue default.
  const [pickedVariantId, setVariantId] = useState<string | null>(draft.variantId || null);
  const [message, setMessage] = useState("");
  // The card the answers started on, so the picker can mark it and the design
  // panel can measure how far this room has moved from it. A card pick writes
  // it, and the saved wall hands it back on a reopen; a handoff, a shared link
  // and Start again leave the design with none.
  const [startingPoint, setStartingPoint] = useState<WallStartingPointOrigin | null>(draft.startingPoint ?? null);
  const [concerns, setConcerns] = useState<string[]>([]);
  // A paper sheet's trail note waits here until the design saves: the project
  // records runs it now holds, so a sheet imported into a wall nobody saved
  // leaves nothing claiming them.
  const [sheetNotes, setSheetNotes] = useState<string[]>([]);
  // The wall arrived in the address rather than from this browser's draft — a
  // link that names a wall this browser has not stored.
  const [shared, setShared] = useState(() => draft.fromLink === true);
  const { isGuided, setMode } = useUiMode();
  const navigate = useNavigate();
  const location = useLocation();
  // The pass the rep is reading is view state: a link's own pass outranks the
  // one this browser last remembered, so forwarding the page forwards the pass.
  const [pass, setPass] = useState<WallReviewStageKey>(
    () => wallReviewPassFromSearch(searchParams) ?? readWallReviewPass(),
  );
  const concernChecks = wallWizardConcernChecks(concerns);
  const linkedPass = wallReviewPassFromSearch(searchParams);
  const openedLinkedPass = useRef(false);

  useEffect(() => {
    if (handoff) clearVideoWallHandoff();
  }, [handoff]);

  // A link naming a pass opens the rail once, even where this device last chose
  // the focused view; the switch is one-shot, so the rep can go back to it.
  useEffect(() => {
    if (openedLinkedPass.current || !linkedPass) return;
    openedLinkedPass.current = true;
    if (isGuided) setMode("unguided");
  }, [linkedPass, isGuided, setMode]);

  const options = assessVideowallOptions(requirements);
  const decision = decideVideowall(requirements);
  const recommended = decision.recommended?.option ?? null;
  const override = wallPickedOption(options, overrideId);
  // The design as it would be ordered: the chosen build's part numbers and its
  // own check, with the design's id untouched so the pick, the draft and a
  // saved wall all still name one architecture.
  const chosen = override ?? recommended;
  const qualifiedVariantId = wallQualifiedBuildId(chosen?.id ?? "", requirements.networkHdBuild);
  const variantId = pickedVariantId ?? qualifiedVariantId;
  const selected = chosen ? wallOptionWithVariant(chosen, variantId, requirements.networkHdBuild === "unknown") : null;
  const lcd = requirements.application.startsWith("lcd");
  const resolutionBudget = wallResolutionBudget(requirements);
  const canvasPlan = wallCanvasPlan(requirements);
  const transport = wallTransportPlan(requirements, selected);
  // A survey that leaves the display housing, run entry or termination blank is
  // flagged at the point of handoff rather than discovered by the installer.
  const surveyGaps = wallSurveyGaps(transport, requirements.linkDetails);
  const surveyWarning = surveyGaps.length ? wallSurveyGapText(surveyGaps, wallSurveyDisplayCount(transport)) : null;
  // The address names the wall, the pass and the chosen design as the rep works,
  // so Copy link, a reload and a pasted address all open this reading.
  const pickedId = override?.id ?? null;
  useEffect(() => {
    const next = wallShareSearch(location.search, requirements, pass, pickedId).toString();
    if (next === location.search.replace(/^\?/, "")) return;
    navigate({ search: `?${next}` }, { replace: true });
  }, [location.search, requirements, pass, pickedId, navigate]);

  // The design is kept on every edit rather than only on Save, so a reload
  // reopens the wall nobody saved yet; the hook skips the restored first pass.
  const draftSavedAt = useVideowallDraftAutosave(requirements, selected?.id ?? "", variantId, startingPoint);

  function update(patch: Partial<WallRequirements>) {
    const changedKeys = (Object.keys(patch) as Array<keyof WallRequirements>)
      .filter(key => patch[key] !== requirements[key]);
    const keepsEquipmentSelection = changedKeys.every(key => [
      "measuredRuns", "linkDetails", "displayMounts", "surveyReview", "surveyDraftOverride", "linkConnections", "linkTransports",
      "windowSources", "windowPositions", "windowLayers", "sourceSampleSet", "sourceSamples",
    ].includes(key));
    setRequirements((current) => ({ ...current, ...wallLayoutChangePatch(current, patch) }));
    if (!keepsEquipmentSelection) {
      setOverrideId("");
      setVariantId(null);
    }
    setMessage("");
  }

  /** The build belongs to the design on screen, so choosing another design drops it. */
  function chooseVariant(next: string) {
    setVariantId(next);
    if (chosen && wallOptionVariants(chosen.id).some((build) => build.id === next)) {
      const answer = next === "" ? ("copper") : next;
      if (answer === "lite" || answer === "full" || answer === "copper" || answer === "fibre" || answer === "dante") {
        setRequirements((current) => ({ ...current, networkHdBuild: answer }));
      }
    }
    setMessage("");
  }

  function measure(ids: string[], metres: number | null) {
    update({ measuredRuns: withMeasuredRuns(requirements.measuredRuns, ids, metres) });
  }

  function applyMeasuredRuns(measuredRuns: Record<string, number>) {
    update({ measuredRuns });
  }

  function chooseLayout(choice: WallLayoutChoice) {
    if (!wallFeedAllowsLayout(requirements, wallFeedLayoutKey(choice.value, choice.customMode), choice.windows)) return;
    update(wallWizardLayoutPatch(choice));
  }

  function choosePanels(columns: number, rows: number) {
    update({ columns, rows });
  }

  function unblock(next: WallRequirements) {
    update(next);
    setOverrideId("");
    setVariantId(null);
    setMessage("Requirement changed to open the catalogue.");
  }

  function payload(option: WallOption) {
    return wallDesignEvidence({
      requirements,
      option,
      decision,
      transport,
      checks: concernChecks,
      // The schedule already carries the chosen build's part numbers; this says
      // which build they are, so a reordered design still explains itself.
      variantId,
      origin: handoff ? wallHandoffSavedOrigin(handoff) : null,
      // The saved wall records the card it came from, so the project and the
      // proposal can say where the design started after this page is gone.
      startingPoint,
    });
  }

  function save(destination?: string) {
    if (!selected || selected.blockers.length || (surveyWarning && !requirements.surveyDraftOverride)) return;
    try {
      const summary = payload(selected);
      // A design that arrived from a room template records that template on the
      // saved wall, so the template's export quotes this wall as a fact.
      const saved = saveVideowallToProject({
        wallType: lcd ? "lcd" : requirements.application,
        summary,
        ...(handoff?.templateId ? { templateId: handoff.templateId } : {}),
        // The design carries the review itself; the project's trail names it too,
        // so the decision is visible where every other save is recorded.
        ...(requirements.surveyReview ? { reviewNote: wallSurveyReviewAuditNote(requirements.surveyReview) } : {}),
        // Paper sheets that landed since the last save become events on the wall.
        ...(sheetNotes.length ? { sheetNotes } : {}),
      });
      setSheetNotes([]);
      // Two homes, read by different surfaces: the draft is the copy a reload
      // reopens, the project is the copy the gallery and the proposal read.
      // Nothing else is written here, so the design has one record per reader
      // rather than a third copy of the same summary that nothing opens.
      window.localStorage.setItem(VIDEO_WALL_DRAFT_KEY, JSON.stringify(summary));
      setMessage(`Design direction saved to ${saved.name}. Equipment quantities and checks are included.`);
      if (destination) navigate(destination);
    } catch {
      setMessage("The design could not be saved. Try again or copy the summary to keep your work.");
    }
  }

  // Both clipboard actions are the same text and address the screen holds, so
  // they live together beside the view rather than in this entry.
  const { copy, copyLink } = useWallClipboardActions({
    requirements,
    selected,
    decision,
    pickedId: override?.id ?? null,
    pickedTitle: override?.title ?? null,
    pass,
    pathname: location.pathname,
    search: location.search,
    resolutionText: resolutionBudget.text,
    canvasRationale: canvasPlan.rationale,
    transportHeadline: transport.headline,
    transportFlags: transport.flags,
    surveyWarning,
    concernChecks,
    onMessage: setMessage,
  });

  /** Moving between review passes remembers the reading and names it in the address. */
  function choosePass(stage: WallReviewStageKey) {
    setPass(stage);
    rememberWallReviewPass(stage);
    setMessage("");
  }

  function pickPreset(preset: WallStartPreset) {
    setRequirements(preset.requirements);
    setStartingPoint(wallStartingPointOrigin(preset));
    setOverrideId("");
    setVariantId(null);
    setMessage("");
    // A card is a fresh wall: the previous room's notes and the link it arrived
    // on describe a design that is no longer on screen.
    setSheetNotes([]);
    setShared(false);
  }

  function restart() {
    setRequirements({ ...defaultWallRequirements });
    // No card: a wall answered from scratch is its own starting point.
    setStartingPoint(null);
    setOverrideId("");
    setVariantId(null);
    setMessage("");
    setSheetNotes([]);
    setShared(false);
  }

  // The wall arrived in the address rather than from this browser's draft, so
  // the rep reading it knows whose answers these are. It is a note, not a live
  // region: the copy confirmation owns the status role. The draft line sits with
  // it because both answer "which copy of this wall am I looking at?".
  const sharedWallNote = shared && !handoff ? (
    <p className="vw-builder-note" data-testid="videowall-shared-wall">
      {wallSharedLinkNote(requirements)}
    </p>
  ) : null;

  if (isGuided) {
    return (
      <>
        {sharedWallNote}
        <WallDraftStatusNote draftSavedAt={draftSavedAt} />
        <VideowallWizard
          requirements={requirements}
          decision={decision}
          selected={selected}
          message={message}
          handoffNote={handoff ? wallHandoffNote(handoff, requirements) : null}
          startAtResult={Boolean(handoff) || Boolean(sharedWall)}
          startingPointKey={startingPoint?.key}
          onPickPreset={pickPreset}
          concerns={concerns}
          onConcerns={setConcerns}
          onChange={update}
          onQualifyBuild={(patch) => {
            setRequirements((current) => ({ ...current, ...patch }));
            setVariantId(null);
            setMessage("");
          }}
          onChoosePanels={choosePanels}
          onSave={() => save()}
          onSaveProposal={() => save(routeCatalogByKey.proposal.path)}
          onCopy={copy}
          onCopyLink={copyLink}
          onRestart={restart}
          onUnblock={unblock}
          onUse={() => { setOverrideId(""); setVariantId(null); setMessage("Showing Wingman's recommendation."); }}
          onApply={(id) => { setOverrideId(id); setVariantId(null); setMessage(""); }}
          variantId={variantId}
          onOpenExpert={() => setMode("unguided")}
        />
      </>
    );
  }

  return (
    <main className="vw-builder" data-wingman-page="videowall">
      <header className="vw-builder-header">
        <div>
          <p className="wm-ui-kicker">{WALL_ENTRY_NAME}</p>
          <h1>One wall. The right signal path.</h1>
          <p>Choose a wall type, describe the picture it needs to show and check which WyreStorm designs can deliver it.</p>
        </div>
        <div className="vw-builder-header-actions">
          <button type="button" data-testid="videowall-open-wizard" onClick={() => setMode("guided")}>Guided wizard</button>
          <Link to={routeCatalogByKey.discovery.path}>Back to {routeCatalogByKey.discovery.label}</Link>
        </div>
      </header>

      {handoff ? (
        <p className="vw-builder-note" role="status">
          {wallHandoffNote(handoff, requirements)}
        </p>
      ) : null}
      {sharedWallNote}
      <WallDraftStatusNote draftSavedAt={draftSavedAt} />

      <VideowallExpertReview
        requirements={requirements}
        decision={decision}
        selected={selected}
        options={options}
        recommendedId={recommended?.id ?? null}
        startingPoint={startingPoint}
        reviewStage={pass}
        onReviewStage={choosePass}
        onCopyLink={copyLink}
        onPickPreset={pickPreset}
        onUpdate={update}
        onChoosePanels={choosePanels}
        onChooseLayout={chooseLayout}
        onMeasure={measure}
        onApplyMeasuredRuns={applyMeasuredRuns}
        onSheetImported={(note) => setSheetNotes((notes) => [...notes, note])}
        variantId={variantId}
        onVariant={chooseVariant}
        onUse={() => { setOverrideId(""); setVariantId(null); setMessage("Showing Wingman's recommendation."); }}
        onUnblock={unblock}
        onApply={(id) => { setOverrideId(id); setVariantId(null); setMessage(""); }}
        onSelect={(id) => { setOverrideId(id === recommended?.id ? "" : id); setVariantId(null); setMessage(""); }}
      />

      {surveyWarning ? <label><input type="checkbox" checked={Boolean(requirements.surveyDraftOverride)} onChange={(event) => update({ surveyDraftOverride: event.target.checked })} />Save as a pre-survey draft: installation details remain unconfirmed.</label> : null}
      {pass !== "transport" ? (
        <VideowallSurveyWarning gaps={surveyGaps} linkCount={wallSurveyDisplayCount(transport)} requirements={requirements} />
      ) : null}

      <footer className="vw-builder-actions">
        <button type="button" disabled={!selected || selected.blockers.length > 0 || Boolean(surveyWarning && !requirements.surveyDraftOverride)} onClick={() => save()}>Save to project</button>
        <button type="button" disabled={!selected || selected.blockers.length > 0 || Boolean(surveyWarning && !requirements.surveyDraftOverride)} onClick={() => save(routeCatalogByKey.proposal.path)}>Save and open proposal</button>
        <button type="button" disabled={!selected} onClick={copy}>Copy summary</button>
        <button type="button" onClick={copyLink}>Copy link</button>
        <button type="button" onClick={restart}>Start again</button>
      </footer>
      {message ? <p role="status">{message}</p> : null}
    </main>
  );
}
export const VideowallBuilderPage = VideoWallPage;
export const VideoWall = VideoWallPage;
export default VideoWallPage;
