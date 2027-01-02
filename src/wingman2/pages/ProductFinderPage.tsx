import { recommendPresentationSystem } from "./productFinder/productFinderPresentation";
import { buildFinderLeadGuidance } from "./productFinder/productFinderLeadGuidance";
import { extenderQualificationQuestions, isExtenderQualification } from "../lib/avExtenderModes";
import { useFinderHistory, summarizeWorkflow } from "./productFinder/finderHistory";
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, CircleHelp } from "lucide-react";
import { Link } from "react-router-dom";
import { routeCatalogByKey } from "../app/routeCatalog";
import { ProductWorkspaceHeader, ProductWorkspaceNav } from "../components/ProductWorkspaceChrome";
import { loadWingmanProductSelectorDecisions, type ProductSelectorDecision } from "../lib/productSelectorEngine";
import { loadProductIntelligenceSummaryWithDetail } from "../lib/productIntelligenceIndexCache";
import {
  finderConnectionLabels,
  productFinderGroup,
  rankProductFinderPool,
  type FinderNeed,
} from "./productFinder/productFinderRanking";
import { finderFeatureQuestions, meetsFinderFeatureAnswers, readFinderFeatureFacts } from "./productFinder/productFinderFeatures";
import { readMatrixCount } from "./productFinder/productFinderMatrix";
import { selectedSplitterRequirements } from "./productFinder/productFinderSplitter";
import {
  getFinderWorkflowQuestions, isFinderConnectionPriority, isFinderRefinement,
  isFinderStrictWorkflowOption, isSplitterWorkflow,
} from "./productFinder/productFinderWorkflows";

import {
  FinderChoice,
  avOverIpQualification,
  connectionIcons,
  connectionOptions,
  functions,
  plainProductQuestions,
  workflowOptionIcon,
} from "./productFinder/ProductFinderChrome";
import { ProductFinderMatchList } from "./productFinder/ProductFinderMatchList";
import { ProductFinderRefinements } from "./productFinder/ProductFinderRefinements";
import { ProductFinderNarrowStep, ProductFinderQualificationStep } from "./productFinder/ProductFinderSteps";

// Keep only the selections for recent history entries. Recompute eligibility
// and product details on return so a saved match cannot bypass current gates.
export function ProductFinderPage() {
  const { handoff, fromIngest, need, setNeed, connections, setConnections, workflowAnswers, setWorkflowAnswers, workflowIndex, setWorkflowIndex, narrowHistory, setNarrowHistory, stage, setStage, splitterAnswers, setSplitterAnswers, featureAnswers, setFeatureAnswers } = useFinderHistory();
  const [decisions, setDecisions] = useState<ProductSelectorDecision[]>([]);
  const [loadState, setLoadState] = useState<"loading" | "ready" | "error">("loading");
  const [technicalProfiles, setTechnicalProfiles] = useState<Map<string, unknown>>(() => new Map());
  const stepHeading = useRef<HTMLHeadingElement>(null);
  const previousStep = useRef<string>(stage);
  const splitterWorkflow = isSplitterWorkflow(need, workflowAnswers);
  const group = need ? productFinderGroup(need, workflowAnswers) : null;
  const workflowQuestions = useMemo(() => need ? getFinderWorkflowQuestions(need, workflowAnswers) : [], [need, workflowAnswers]);
  const availableConnections = useMemo(() => group ? connectionOptions.filter((connection) =>
    isFinderConnectionPriority(group, workflowAnswers, connection)) : [], [group, workflowAnswers]);
  const connectionPriorities = useMemo(() => connections.filter((connection) =>
    availableConnections.includes(connection)), [availableConnections, connections]);
  const lastWorkflowQuestion = stage === "workflow" && workflowIndex === workflowQuestions.length - 1;
  const needsGroupDetails = group && group !== "not-sure" && group !== "present" && (lastWorkflowQuestion || stage === "qualification" || stage === "narrow" || stage === "results");

  useEffect(() => {
    let active = true;
    loadWingmanProductSelectorDecisions({
      mode: "finder",
      includeAccessories: false,
      includeCables: false,
      includeDependencies: false,
      includeDiscontinued: false,
      includeBrowseOnly: false,
    }).then((results) => {
      if (!active) return;
      setDecisions(results);
      setLoadState("ready");
    }).catch(() => {
      if (active) setLoadState("error");
    });
    return () => { active = false; };
  }, []);

  const detailCandidates = useMemo(() => {
    if (!need || !needsGroupDetails) return [];
    // Load by product job before capacity and evidence gates. Some port counts
    // and capabilities are available only in the product's detail profile.
    const roleAnswers = Object.fromEntries(workflowQuestions.flatMap(({ id, options }) => {
      const value = workflowAnswers[id];
      return id !== "network-performance" && options.some((option) => option.id === value && !isFinderStrictWorkflowOption(option)) ? [[id, value]] : [];
    }));
    return rankProductFinderPool(decisions, need, [], roleAnswers);
  }, [decisions, need, needsGroupDetails, workflowAnswers, workflowQuestions]);
  const missingProfileSkus = useMemo(() => detailCandidates.map((decision) => decision.product.sku ?? decision.sku)
    .filter((sku) => !technicalProfiles.has(sku)), [detailCandidates, technicalProfiles]);
  const loadingGroupDetails = missingProfileSkus.length > 0;

  useEffect(() => {
    if (!loadingGroupDetails) return;
    let active = true;
    loadProductIntelligenceSummaryWithDetail(missingProfileSkus).then((payload) => {
      const products = Array.isArray(payload) ? payload : payload.products ?? [];
      return new Map(products.map((product) => [String(product.sku), product.technicalProfile]));
    }).catch(() => new Map<string, unknown>()).then((details) => {
      if (!active) return;
      setTechnicalProfiles((previous) => new Map([...previous, ...missingProfileSkus.map((sku) => [sku, details.get(sku)] as const)]));
    });
    return () => { active = false; };
  }, [loadingGroupDetails, missingProfileSkus]);

  const hydratedDecisions = useMemo(() => decisions.map((decision) => {
    const profile = technicalProfiles.get(decision.product.sku ?? decision.sku);
    return profile ? { ...decision, product: { ...decision.product, technicalProfile: profile } } : decision;
  }), [decisions, technicalProfiles]);
  const rankedPool = useMemo(() => need ? rankProductFinderPool(hydratedDecisions, need, connectionPriorities, workflowAnswers) : [],
    [connectionPriorities, hydratedDecisions, need, workflowAnswers]);
  const factsBySku = useMemo(() => new Map(rankedPool.map(({ sku, product }) => [sku, group ? readFinderFeatureFacts(group, product) : []])),
    [group, rankedPool]);
  const groupQuestions = useMemo(() => group ? finderFeatureQuestions([...factsBySku.values()].map((facts) =>
    facts.map((field) => ({
      ...field,
      options: field.options.filter(({ value }) => isFinderRefinement(group, workflowAnswers, field.id, value)),
    }))), featureAnswers) : [], [factsBySku, featureAnswers, group, workflowAnswers]);
  const qualificationQuestions = useMemo(() => {
    const endpointQuestions = [...factsBySku.values()][0] ?? [];
    const questionById = new Map(groupQuestions.map((question) => [question.id, question]));
    for (const question of endpointQuestions) {
      if (!Object.hasOwn(avOverIpQualification, question.id)) continue;
      const required = avOverIpQualification[question.id as keyof typeof avOverIpQualification];
      questionById.set(question.id, {
        ...question,
        selection: question.id === "video-processing" ? undefined : "single",
        options: required.map((label) => ({ value: label, label })),
      });
    }
    return endpointQuestions.flatMap(({ id }) => questionById.get(id) ?? []);
  }, [factsBySku, groupQuestions]);
  const extensionQuestions = extenderQualificationQuestions(workflowAnswers["extend-signal"], workflowAnswers["usb-standard"]);
  const visibleRequirements = need === "network" ? qualificationQuestions : need === "extend"
    ? [...extensionQuestions, ...groupQuestions.filter(({ id }) => ["extension-package", "hdcp", "hdr"].includes(id))]
    : need === "present" ? [] : groupQuestions;
  const hasSplitterRequirements = splitterWorkflow && selectedSplitterRequirements(splitterAnswers).length > 0;
  const matchingCandidates = useMemo(() => {
    const candidates = need && (hasSplitterRequirements || need === "extend")
      ? rankProductFinderPool(hydratedDecisions, need, connectionPriorities, workflowAnswers, splitterAnswers, featureAnswers)
      : rankedPool;
    const standaloneFeatures = Object.fromEntries(Object.entries(featureAnswers).filter(([id]) => !isExtenderQualification(id)));
    return candidates.filter(({ sku }) => meetsFinderFeatureAnswers(factsBySku.get(sku) ?? [], standaloneFeatures));
  }, [connectionPriorities, factsBySku, featureAnswers, hasSplitterRequirements, hydratedDecisions, need, rankedPool, splitterAnswers, workflowAnswers]);
  const narrowQuestion = useMemo(() => {
    if (stage !== "narrow" || narrowHistory.length >= 3 || matchingCandidates.length < 2) return undefined;
    for (const question of groupQuestions) {
      if (narrowHistory.includes(question.id) || featureAnswers[question.id]?.length) continue;
      const options = question.options.map((option) => ({
        ...option,
        count: matchingCandidates.filter(({ sku }) => meetsFinderFeatureAnswers(factsBySku.get(sku) ?? [], {
          [question.id]: [option.value],
        })).length,
      })).filter(({ count }) => count > 0 && count < matchingCandidates.length);
      if (options.length) return { ...question, options };
    }
    return undefined;
  }, [stage, groupQuestions, matchingCandidates, narrowHistory, featureAnswers, factsBySku]);
  const narrowLoading = loadState === "loading" || loadingGroupDetails;
  useEffect(() => {
    if (stage === "narrow" && !narrowLoading && !narrowQuestion) setStage("results");
  }, [stage, narrowLoading, narrowQuestion, setStage]);

  const ranked = matchingCandidates.slice(0, 5);
  const lead = ranked[0];
  const system = stage === "results" && need === "present" && !lead && loadState === "ready"
    ? recommendPresentationSystem(new Set(decisions.filter(({ eligible }) => eligible).map(({ sku }) => sku)), workflowAnswers)
    : undefined;
  const leadProduct = lead?.product as Record<string, unknown> | undefined;
  const leadSummary = String(leadProduct?.summary || leadProduct?.description || "");
  const LeadFunctionIcon = functions.find((item) => item.id === need)?.icon ?? CircleHelp;
  const needLabel = functions.find((item) => item.id === need)?.label ?? "Product function to confirm";
  const connectionLabels = connectionPriorities.map((connection) => finderConnectionLabels[connection]);
  const activeWorkflowQuestion = workflowQuestions[workflowIndex];
  const step = stage === "workflow" ? activeWorkflowQuestion?.id : stage === "narrow" ? narrowQuestion?.id : stage;
  useEffect(() => {
    if (!step || previousStep.current === step) return;
    previousStep.current = step;
    stepHeading.current?.focus();
  }, [step]);

  const countFields = activeWorkflowQuestion?.counts ?? [];
  const mixedNeedsTwo = activeWorkflowQuestion?.id === "matrix-transport"
    && workflowAnswers["matrix-transport"] === "matrix-transport-mixed"
    && readMatrixCount(workflowAnswers["matrix-display-count"]) === 1;
  const invalidCount = countFields.some(({ id, max }) => {
    const value = readMatrixCount(workflowAnswers[id]);
    return Boolean(workflowAnswers[id]) && (value === undefined || (max !== undefined && value > max));
  });
  const workflowSummary = summarizeWorkflow(workflowQuestions, workflowAnswers);
  const splitterRequirements = splitterWorkflow ? selectedSplitterRequirements(splitterAnswers).map((option) => option.label) : [];
  const groupRequirements = Object.entries(featureAnswers).flatMap(([id, values]) => values
    .map((value) => visibleRequirements.find((question) => question.id === id)?.options.find((option) => option.value === value)?.label ?? value));
  const direct = readMatrixCount(workflowAnswers["matrix-hdmi-count"]);
  const total = readMatrixCount(workflowAnswers["matrix-display-count"]);
  const candidate = stage === "results" && !loadingGroupDetails
    ? lead?.sku ?? (system && [system.sku, ...system.companions.map(item => item.sku)].join(" + ")) : undefined;
  const finderReview = need && stage !== "function" ? [
    needLabel, ...workflowSummary,
    ...(direct && total && total > direct && workflowAnswers["matrix-transport"] === "matrix-transport-mixed" ? [`${total - direct} HDBaseT + ${direct} HDMI`] : []),
    ...splitterRequirements, ...groupRequirements, ...connectionLabels, candidate,
  ].filter(Boolean).join(" · ") : undefined;
  const hasRefinements = need !== "present" && (splitterWorkflow || availableConnections.length > 0 || visibleRequirements.length > 0);
  const strictWorkflowRequirements = [...workflowQuestions.flatMap((question) => {
    const answer = workflowAnswers[question.id];
    return [
      ...question.options.filter((option) => option.id === answer && isFinderStrictWorkflowOption(option)).map((option) => option.label),
      ...(question.counts ?? []).flatMap(({ id, label }) => {
        const count = readMatrixCount(workflowAnswers[id]);
        return count ? [`${label} ${count}`] : [];
      }),
    ];
  }), ...splitterRequirements, ...groupRequirements];
  const { leadGuidance, systemGuidance, leadExplanation } = buildFinderLeadGuidance({
    lead, next: ranked[1], system, needLabel, workflowQuestions, workflowAnswers, workflowSummary, splitterRequirements, groupRequirements, connectionLabels,
  });

  function startAgain() {
    setNarrowHistory([]);
    setNeed(null);
    setConnections([]);
    setWorkflowAnswers({});
    setSplitterAnswers({});
    setFeatureAnswers({});
    setTechnicalProfiles((current) => new Map([...current].filter(([, profile]) => profile != null)));
    setWorkflowIndex(0);
    setStage("function");
  }

  function chooseFunction(nextNeed: FinderNeed) {
    if (need !== nextNeed) {
      setNarrowHistory([]);
      setNeed(nextNeed);
      setConnections([]);
      setWorkflowAnswers({});
      setSplitterAnswers({});
      setFeatureAnswers({});
    }
    setWorkflowIndex(0);
    setStage("workflow");
  }

  function advanceWorkflow(questionCount: number) {
    if (workflowIndex < questionCount - 1) setWorkflowIndex(workflowIndex + 1);
    else setStage(need === "present" ? "results" : (need === "network" || need === "extend") ? "qualification" : "narrow");
  }

  function answerWorkflow(id: string, value: string) {
    if (!need) return;
    const next = { ...workflowAnswers, [id]: value };
    if (id === "extend-run-metres" && value) delete next["extend-distance"];
    if (id === "extend-distance" && value) delete next["extend-run-metres"];
    const nextGroup = productFinderGroup(need, next);
    const nextQuestions = getFinderWorkflowQuestions(need, next);
    const answerIds = nextQuestions.flatMap(({ id, counts }) => [id, ...(counts ?? []).map((field) => field.id)]);
    setWorkflowAnswers(Object.fromEntries(answerIds.flatMap((key) => next[key] ? [[key, next[key]]] : [])));
    const extensionIds = extenderQualificationQuestions(next["extend-signal"], next["usb-standard"]).map(question => question.id);
    setFeatureAnswers((current) => group !== nextGroup ? {} : Object.fromEntries(Object.entries(current)
      .filter(([key]) => !isExtenderQualification(key) || extensionIds.includes(key))
      .map(([key, values]) => [key, values.filter((option) => isFinderRefinement(nextGroup, next, key, option))])));
    setNarrowHistory([]);
    const nextQuestion = nextQuestions[workflowIndex];
    if (id === nextQuestion?.id && !nextQuestion.counts?.length) advanceWorkflow(nextQuestions.length);
  }

  function answerNarrowQuestion(id: string, value?: string) {
    setNarrowHistory((history) => [...history, id]);
    if (value) setFeatureAnswers((current) => ({ ...current, [id]: [value] }));
  }

  function backFromNarrow() {
    const id = narrowHistory.at(-1);
    if (!id) { backToQuestions(); return; }
    setFeatureAnswers((current) => ({ ...current, [id]: [] }));
    setNarrowHistory((history) => history.slice(0, -1));
  }

  function backToQuestions() {
    setWorkflowIndex(workflowQuestions.length - 1);
    setStage((need === "network" || need === "extend") ? "qualification" : "workflow");
  }

  return (
    <div className="wm-ui-page wingman-page-host wm-catalog-page" data-wingman-page="product-finder">
      <ProductWorkspaceHeader
        title="Find a product for a job"
        description="Choose what the product must do, then answer a few questions about the job. Wingman shows WyreStorm products that fit."
        actions={<Link className="wm-ui-button wm-ui-button-secondary" to={`${routeCatalogByKey.discovery.path}?expert=1`} state={{ finderReview }}>Open Expert view <ArrowRight size={16} /></Link>}
      />
      <ProductWorkspaceNav />

      <section className="wm-ui-card wm-product-finder-wizard rounded-2xl border" aria-label="Product Finder wizard" data-testid="product-finder-wizard">
        {stage === "narrow" ? (
          <ProductFinderNarrowStep
            loading={narrowLoading}
            question={narrowQuestion}
            candidateCount={matchingCandidates.length}
            labels={plainProductQuestions}
            leadIcon={LeadFunctionIcon}
            onAnswer={answerNarrowQuestion}
            onBack={backFromNarrow}
            onSeeMatches={() => setStage("results")}
          />
        ) : stage === "qualification" ? (
          <ProductFinderQualificationStep
            need={need}
            headingRef={stepHeading}
            loading={loadState === "loading" || loadingGroupDetails}
            questions={need === "extend" ? extensionQuestions : qualificationQuestions}
            answers={featureAnswers}
            onAnswersChange={setFeatureAnswers}
            onBack={() => setStage("workflow")}
            onSeeMatches={() => setStage("results")}
          />
        ) : stage !== "results" ? <>
          <div className="wm-product-finder-step-navigation">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-bold wm-ui-kicker">
              <span className={stage === "function" ? "text-cyan-300" : ""}>1 · Product function</span>
              <span aria-hidden="true">/</span>
              <span className={stage === "workflow" ? "text-cyan-300" : ""}>2 · Product questions</span>
            </div>
            {stage === "workflow" ? <button type="button" className="wm-ui-button wm-ui-button-secondary wm-product-finder-change-function" onClick={() => workflowIndex > 0 ? setWorkflowIndex((index) => index - 1) : setStage("function")}><ArrowLeft size={15} /> {workflowIndex > 0 ? "Previous question" : `Change function: ${needLabel}`}</button> : null}
          </div>
          {stage === "function" ? <>
            <h2 ref={stepHeading} tabIndex={-1} className="wm-ui-title">What does the product need to do?</h2>
            <div className="wm-product-finder-function-grid">
              {functions.map((item) => <FinderChoice key={item.id} label={item.label} detail={item.detail} icon={item.icon} selected={need === item.id} onSelect={() => chooseFunction(item.id)} />)}
            </div>
          </> : activeWorkflowQuestion ? <>
            <div className="wm-product-finder-step-heading">
              <div className="wm-product-finder-workflow-progress">Question {workflowIndex + 1} of {workflowQuestions.length} · {needLabel}</div>
              <h2 ref={stepHeading} tabIndex={-1} className="wm-ui-title">{activeWorkflowQuestion.prompt}</h2>
              <p className="wm-ui-copy">{activeWorkflowQuestion.help}</p>
              {fromIngest && handoff.wirelessPresentation === true && activeWorkflowQuestion.id === "presentation-connection" ? <p className="wm-ui-copy">The request calls for wireless sharing. Confirm whether the room also needs HDMI or USB-C.</p> : null}
            </div>
            {activeWorkflowQuestion.id !== "matrix-capacity" || !countFields.length ? <div className="wm-product-finder-workflow-grid"
              data-finder-question={activeWorkflowQuestion.id} aria-label={activeWorkflowQuestion.prompt}>
              {activeWorkflowQuestion.options.map((option) => <FinderChoice key={option.id} label={option.label} detail={option.detail} icon={workflowOptionIcon(option.id, LeadFunctionIcon)} selected={workflowAnswers[activeWorkflowQuestion.id] === option.id} onSelect={() => answerWorkflow(activeWorkflowQuestion.id, option.id)} />)}
            </div> : null}
            {countFields.length ? <form onSubmit={(event) => {
              event.preventDefault();
              if (!mixedNeedsTwo && !invalidCount) advanceWorkflow(workflowQuestions.length);
            }}>
              <div className="wm-product-finder-requirement-options">
                {countFields.map(({ id, label, max }) => <label key={id} className="wm-product-finder-field text-sm">
                  {label}
                  <input className="wm-ui-input w-full" type="number" min={1} max={max} step={1}
                    value={workflowAnswers[id] ?? ""} onChange={(event) => answerWorkflow(id, event.currentTarget.value)} />
                </label>)}
              </div>
              {mixedNeedsTwo || invalidCount ? <p className="wm-ui-copy text-sm" role="status">
                {mixedNeedsTwo ? "A mix needs at least two displays. Change the display count or choose one connection type." : "Enter a whole number within the allowed range."}
              </p> : null}
              <div className="wm-product-finder-actions justify-end">
                <button className="wm-ui-button wm-ui-button-primary" type="submit" disabled={mixedNeedsTwo || invalidCount}>Continue <ArrowRight size={16} /></button>
              </div>
            </form> : <div className="wm-product-finder-actions justify-end">
              <button className="wm-ui-button wm-ui-button-secondary" type="button" onClick={() => answerWorkflow(activeWorkflowQuestion.id, "")}>Skip for now</button>
            </div>}
          </> : null}
        </> : <>
          <div className="wm-product-finder-results-header">
            <div className="wm-product-finder-step-heading">
              <h2 ref={stepHeading} tabIndex={-1} className="wm-ui-title">Product matches</h2>
              <p className="wm-ui-copy">{[needLabel, ...workflowSummary, ...splitterRequirements, ...groupRequirements, ...connectionLabels].join(" · ")}</p>
            </div>
            <div className="wm-product-finder-actions">
              <button type="button" className="wm-ui-button wm-ui-button-secondary" onClick={backToQuestions}><ArrowLeft size={16} /> {need === "network" ? "Edit endpoint requirements" : need === "extend" ? "Edit extender requirements" : "Back to questions"}</button>
              <button type="button" className="wm-ui-button wm-ui-button-secondary" onClick={startAgain}>Start again</button>
            </div>
          </div>
          {loadState === "ready" && !loadingGroupDetails && hasRefinements ? <ProductFinderRefinements splitterWorkflow={splitterWorkflow} splitterAnswers={splitterAnswers} setSplitterAnswers={setSplitterAnswers} availableConnections={availableConnections} connections={connections} setConnections={setConnections} connectionIcons={connectionIcons} visibleRequirements={visibleRequirements} featureAnswers={featureAnswers} setFeatureAnswers={setFeatureAnswers} hasSplitterRequirements={hasSplitterRequirements} groupRequirements={groupRequirements} matchingCandidates={matchingCandidates.length} /> : null}
          <ProductFinderMatchList
            finderReview={finderReview}
            loading={loadState === "loading" || loadingGroupDetails}
            error={loadState === "error"}
            lead={lead}
            ranked={ranked}
            system={system}
            solution={leadGuidance}
            systemGuidance={systemGuidance}
            leadExplanation={leadExplanation}
            need={need}
            leadSummary={leadSummary}
            groupRequirements={groupRequirements}
            factsBySku={factsBySku}
            strictWorkflowRequirements={strictWorkflowRequirements}
            leadIcon={LeadFunctionIcon}
          />
        </>}
      </section>
    </div>
  );
}
