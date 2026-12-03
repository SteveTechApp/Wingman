import { PresentationSystemResult } from "./productFinder/PresentationSystemResult";
import { presentationProductLabel, recommendPresentationSystem } from "./productFinder/productFinderPresentation";
import { extenderQualificationQuestions, isExtenderQualification } from "../lib/avExtenderModes";
import { ProductFinderPhoto } from "./productFinder/ProductFinderPhoto";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft, ArrowRight, AudioLines, Cable, Camera, Check, CircleHelp,
  Copy, Grid2X2, LayoutGrid, Monitor, Network, Presentation,
  SlidersHorizontal, Usb, Zap,
} from "lucide-react";
import { Link, useLocation } from "react-router-dom";
import { routeCatalogByKey } from "../app/routeCatalog";
import { ProductWorkspaceHeader, ProductWorkspaceNav } from "../components/ProductWorkspaceChrome";
import { loadWingmanProductSelectorDecisions, type ProductSelectorDecision } from "../lib/productSelectorEngine";
import { ProductAssuranceBadge } from "../components/ProductAssuranceBadge";
import { getProductAssurance } from "../lib/productAssurance";
import { loadProductIntelligenceSummaryWithDetail } from "../lib/productIntelligenceIndexCache";
import {
  finderConnectionLabels,
  productFinderGroup,
  rankProductFinderPool,
  type FinderConnection,
  type FinderNeed,
} from "./productFinder/productFinderRanking";
import { finderFeatureQuestions, meetsFinderFeatureAnswers, readFinderFeatureFacts, type FinderFeatureAnswers } from "./productFinder/productFinderFeatures";
import { ProductFinderFeatureFacts, ProductFinderRequirements } from "./productFinder/ProductFinderRequirements";
import { readMatrixCount } from "./productFinder/productFinderMatrix";
import { selectedSplitterRequirements, splitterRequirementFields, type SplitterAnswers } from "./productFinder/productFinderSplitter";
import {
  getFinderWorkflowQuestions, isFinderConnectionPriority, isFinderRefinement,
  isFinderStrictWorkflowOption, isSplitterWorkflow,
} from "./productFinder/productFinderWorkflows";

const functions: Array<{ id: FinderNeed; label: string; detail: string; icon: typeof Cable }> = [
  { id: "extend", label: "Extend a signal", detail: "Connect a screen, camera or other device that is too far away for a normal cable.", icon: Cable },
  { id: "duplicate", label: "Duplicate a source", detail: "Send one source to multiple displays.", icon: Copy },
  { id: "matrix", label: "Matrix switching", detail: "Route multiple sources to one or more outputs.", icon: Grid2X2 },
  { id: "network", label: "AV over IP", detail: "Distribute AV across an Ethernet network.", icon: Network },
  { id: "camera", label: "Camera systems", detail: "Connect PTZ, NDI or conferencing cameras.", icon: Camera },
  { id: "present", label: "Presentation / BYOD", detail: "Share laptops over HDMI, USB-C or wirelessly.", icon: Presentation },
  { id: "wall", label: "Video wall / multiview", detail: "Build layouts across several displays.", icon: LayoutGrid },
  { id: "sound", label: "Audio", detail: "Amplify, process or distribute room sound.", icon: AudioLines },
  { id: "usb", label: "USB / KVM", detail: "Extend or switch USB devices and peripherals.", icon: Usb },
  { id: "control", label: "Control", detail: "Operate AV equipment and room systems.", icon: SlidersHorizontal },
  { id: "not-sure", label: "I’m not sure yet", detail: "Start broad and review possible matches.", icon: CircleHelp },
];

const connectionOptions = Object.keys(finderConnectionLabels) as FinderConnection[];
const connectionIcons: Record<FinderConnection, typeof Cable> = {
  hdmi: Monitor,
  "usb-c": Cable,
  hdbaset: Cable,
  fibre: Cable,
  "usb-kvm": Usb,
  network: Network,
  dante: AudioLines,
  poe: Zap,
  control: SlidersHorizontal,
};

type FinderStage = "function" | "workflow" | "qualification" | "narrow" | "results";

const plainProductQuestions: Record<string, string> = {
  "extension-media": "What cable is already in place?",
  "extension-package": "Which part do you need?",
  "video-mode": "What picture quality is needed?",
  "video-input": "What plug does the source use?",
  "video-output": "What plug does the display use?",
  "usb-ports": "What USB plugs need to connect?",
  "usb-rate": "How fast does the USB connection need to be?",
  "network-power": "Does the device need power through the network cable?",
  "audio-output": "How will sound reach the sound system?",
  hdcp: "Does the source specify a version of HDMI copy protection?",
  hdr: "Does the source need a particular HDR format?",
};

const avOverIpQualification = {
  "network-endpoint": ["Encoder at the source", "Decoder at the display", "Configurable transceiver"],
  "video-processing": ["Video wall composition", "Multiview", "Seamless switching"],
  "network-series": ["NetworkHD 100", "NetworkHD 500", "NetworkHD 600"],
  "network-media": ["Ethernet RJ45", "Fibre SFP / SFP+"],
} as const;

function workflowOptionIcon(optionId: string, fallback: typeof Cable): typeof Cable {
  if (/camera|ptz|track/i.test(optionId)) return Camera;
  if (/audio|dante|speaker|sound/i.test(optionId)) return AudioLines;
  if (/network|ip|gigabit|10-gig/i.test(optionId)) return Network;
  if (/usb|kvm/i.test(optionId)) return Usb;
  if (/wall|display|canvas|multiview|screen|led/i.test(optionId)) return LayoutGrid;
  if (/presentation|wireless|presenter|laptop/i.test(optionId)) return Presentation;
  if (/control|serial|ir-|relay/i.test(optionId)) return SlidersHorizontal;
  if (/matrix|route|capacity|output|input/i.test(optionId)) return Grid2X2;
  if (/duplicate|same|mirror|two|four|five/i.test(optionId)) return Copy;
  if (/extend|distance|fibre|fiber|long|short|medium/i.test(optionId)) return Cable;
  return fallback;
}

function FinderChoice({
  label,
  detail,
  icon: Icon,
  selected,
  onSelect,
}: {
  label: string;
  detail: string;
  icon: typeof Cable;
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <button type="button" aria-pressed={selected} className="wm-product-finder-choice" onClick={onSelect}>
      <span className="wm-product-finder-choice-icon" aria-hidden="true"><Icon size={18} strokeWidth={1.7} /></span>
      <span className="wm-product-finder-choice-copy"><strong>{label}</strong><small>{detail}</small></span>
      {selected ? <Check className="wm-product-finder-choice-check" size={15} aria-hidden="true" /> : null}
    </button>
  );
}

export function ProductFinderPage() {
  const handoff = useLocation().state;
  const fromIngest = handoff?.presentationFromIngest === true;
  const [need, setNeed] = useState<FinderNeed | null>(fromIngest ? "present" : null);
  const [connections, setConnections] = useState<FinderConnection[]>([]);
  const [workflowAnswers, setWorkflowAnswers] = useState<Record<string, string>>({});
  const [workflowIndex, setWorkflowIndex] = useState(0);
  const [narrowHistory, setNarrowHistory] = useState<string[]>([]);
  const [stage, setStage] = useState<FinderStage>(fromIngest ? "workflow" : "function");
  const [decisions, setDecisions] = useState<ProductSelectorDecision[]>([]);
  const [loadState, setLoadState] = useState<"loading" | "ready" | "error">("loading");
  const [splitterAnswers, setSplitterAnswers] = useState<SplitterAnswers>({});
  const [featureAnswers, setFeatureAnswers] = useState<FinderFeatureAnswers>({});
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
  }, [stage, narrowLoading, narrowQuestion]);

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
  const workflowSummary = workflowQuestions.flatMap((question) => {
    const answer = workflowAnswers[question.id];
    return [
      ...question.options.filter((option) => option.id === answer).map((option) => option.label),
      ...(question.counts ?? []).flatMap(({ id, label }) => {
        const count = readMatrixCount(workflowAnswers[id]);
        return count ? [`${label} ${count}`] : [];
      }),
    ];
  });
  const splitterRequirements = splitterWorkflow ? selectedSplitterRequirements(splitterAnswers).map((option) => option.label) : [];
  const groupRequirements = Object.entries(featureAnswers).flatMap(([id, values]) => values
    .map((value) => visibleRequirements.find((question) => question.id === id)?.options.find((option) => option.value === value)?.label ?? value));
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
    <main className="wm-ui-page wingman-page-host wm-catalog-page" data-wingman-page="product-finder">
      <ProductWorkspaceHeader
        title="Find a product for a job"
        description="Tell Wingman what the customer needs. It will ask a few questions and show products that fit."
        actions={<Link className="wm-ui-button wm-ui-button-secondary" to={`${routeCatalogByKey.discovery.path}?expert=1`}>Open Expert view <ArrowRight size={16} /></Link>}
      />
      <ProductWorkspaceNav />

      <section className="wm-ui-card wm-product-finder-wizard rounded-2xl border" aria-label="Product Finder wizard" data-testid="product-finder-wizard">
        {stage === "narrow" ? <>
          {narrowLoading ? <p className="wm-ui-copy" role="status">Checking which products fit…</p> : narrowQuestion && <>
            <div className="wm-product-finder-step-heading">
              <p className="wm-ui-copy">{matchingCandidates.length} products still fit</p>
              <h2 ref={stepHeading} tabIndex={-1} className="wm-ui-title">{plainProductQuestions[narrowQuestion.id] ?? narrowQuestion.label}</h2>
            </div>
            <div className="wm-product-finder-workflow-grid">
              {narrowQuestion.options.map(({ value, label, count }) => <FinderChoice key={value} label={label}
                detail={count === 1 ? "1 product fits" : count + " products fit"} icon={LeadFunctionIcon} selected={false}
                onSelect={() => answerNarrowQuestion(narrowQuestion.id, value)} />)}
            </div>
            <div className="wm-product-finder-actions">
              <button type="button" className="wm-ui-button wm-ui-button-secondary" onClick={backFromNarrow}>Back</button>
              <button type="button" className="wm-ui-button wm-ui-button-secondary" onClick={() => answerNarrowQuestion(narrowQuestion.id)}>Not sure</button>
              <button type="button" className="wm-ui-button wm-ui-button-primary" onClick={() => setStage("results")}>See matches</button>
            </div>
          </>}
        </> : stage === "qualification" ? <>
          <div className="wm-product-finder-step-heading">
            <h2 ref={stepHeading} tabIndex={-1} className="wm-ui-title">{need === "extend" ? "Check the extender requirements" : "Qualify the AV-over-IP endpoint"}</h2>
            <p className="wm-ui-copy">{need === "extend" ? "Choose the picture quality, cable and any other signals that must travel together. For detailed text or graphics on a 4K screen, check whether you need 4:4:4 colour." : "Enter the requirements you know. Choose an installed NetworkHD series if this endpoint must join an existing system."}</p>
          </div>
          {loadState === "loading" || loadingGroupDetails ? <p role="status" className="wm-ui-copy">Reading product specifications…</p> : (
            <ProductFinderRequirements questions={need === "extend" ? extensionQuestions : qualificationQuestions} answers={featureAnswers} collapsed={false}
              onChange={(id, values) => setFeatureAnswers((current) => ({ ...current, [id]: values }))} />
          )}
          <div className="wm-product-finder-actions justify-between">
            <button type="button" className="wm-ui-button wm-ui-button-secondary" onClick={() => setStage("workflow")}><ArrowLeft size={16} /> Previous question</button>
            <button type="button" className="wm-ui-button wm-ui-button-primary" onClick={() => setStage("results")}>{need === "extend" ? "See extender matches" : "See endpoint matches"} <ArrowRight size={16} /></button>
          </div>
        </> : stage !== "results" ? <>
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
          {loadState === "ready" && !loadingGroupDetails && hasRefinements ? <details className="wm-product-finder-refinements">
            <summary className="cursor-pointer font-bold">Refine matches</summary>
            {splitterWorkflow ? <fieldset>
              <legend className="text-sm font-bold">HDMI splitter requirements</legend>
              <div className="wm-product-finder-requirements-grid">
                {splitterRequirementFields.map(({ id, label, options }) => <label key={id} className="wm-product-finder-field text-sm">
                  {label}
                  <select className="wm-ui-input w-full" value={splitterAnswers[id] ?? ""}
                    onChange={(event) => setSplitterAnswers((current) => ({ ...current, [id]: event.target.value }))}>
                    <option value="">No requirement specified</option>
                    {options.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
                  </select>
                </label>)}
              </div>
            </fieldset> : null}
            {availableConnections.length ? <fieldset>
              <legend className="text-sm font-bold">Optional connection priorities</legend>
              <div className="wm-product-finder-connection-grid">
              {availableConnections.map((connection) => {
                const selected = connections.includes(connection);
                const Icon = connectionIcons[connection];
                return <button key={connection} type="button" aria-pressed={selected}
                  className="wm-product-finder-connection"
                  onClick={() => setConnections((current) => selected ? current.filter((item) => item !== connection) : [...current, connection])}>
                  <Icon size={15} aria-hidden="true" />
                  <span className="wm-product-finder-connection-label">{finderConnectionLabels[connection]}</span>
                  <span className="wm-product-finder-connection-state" aria-hidden="true">{selected ? <Check size={13} /> : null}</span>
                </button>;
              })}
              </div>
            </fieldset> : null}
            <ProductFinderRequirements
              questions={visibleRequirements} answers={featureAnswers} collapsed={splitterWorkflow}
              onChange={(id, values) => setFeatureAnswers((current) => ({ ...current, [id]: values }))} />
            {hasSplitterRequirements || groupRequirements.length > 0 ? <p className="wm-ui-copy text-sm" role="status">
              {matchingCandidates.length === 1 ? "1 model matches these requirements." : `${matchingCandidates.length} models match these requirements.`}
            </p> : null}
          </details> : null}
          {loadState === "loading" || loadingGroupDetails ? <p className="wm-ui-copy m-0" role="status">Checking the WyreStorm range…</p> : loadState === "error" ? <div className="wm-ui-card wm-product-finder-result" role="alert">
            <strong>Product information is unavailable.</strong>
            <p className="wm-ui-copy">Try again in a moment or browse the catalogue.</p>
            <div className="wm-product-finder-actions"><Link className="wm-ui-button wm-ui-button-secondary" to={routeCatalogByKey.catalogBrowser.path}>Browse the catalogue</Link></div>
          </div> : lead ? <>
            <article className="wm-product-finder-result--lead" data-testid="product-finder-lead"
              aria-labelledby="product-finder-recommended-label product-finder-recommended-name">
              <header className="wm-product-finder-result-heading wm-product-finder-photo-layout">
                <div>
                  <span id="product-finder-recommended-label" className="wm-product-finder-result-label">
                    <LeadFunctionIcon size={16} strokeWidth={1.8} aria-hidden="true" /> Recommended match
                  </span>
                  <h3 id="product-finder-recommended-name" className="wm-ui-title">{(need === "present" && presentationProductLabel(lead.sku)) || String(leadProduct?.name || leadProduct?.title || lead.sku)}</h3>
                  <p className="wm-product-finder-result-sku font-mono">{lead.sku}</p>
                </div>
                <ProductFinderPhoto key={lead.sku} sku={lead.sku} />
              </header>
              {lead.extensionMode || lead.presentationEvidence ? <p className="wm-ui-copy text-sm">{lead.extensionMode ?? lead.presentationEvidence}</p> : null}
              {lead.splitterCapabilities.length ? <p className="wm-ui-copy text-sm">{lead.splitterCapabilities.join(" · ")}</p> : null}
              <div className="wm-product-finder-result-notes">
                <details className="text-sm">
                  <summary className="cursor-pointer font-bold">Why it came up</summary>
                  {leadSummary ? <p className="wm-ui-copy">{leadSummary}</p> : null}
                  <ul className="grid gap-2 wm-ui-copy">
                    {lead.finderReasons.filter(reason => reason !== lead.extensionMode && reason !== lead.presentationEvidence).map((reason) => <li key={reason}>{reason}</li>)}
                    {groupRequirements.length ? <li>Product evidence confirms {groupRequirements.join(" · ")}.</li> : null}
                  </ul>
                  <p className="wm-ui-copy">Confirm the connections, device count and cable distance before specifying it.</p>
                </details>
                {!lead.extensionMode && !lead.presentationEvidence ? <ProductFinderFeatureFacts facts={factsBySku.get(lead.sku) ?? []} /> : null}
              </div>
              <div className="wm-product-finder-actions"><Link className="wm-ui-button wm-ui-button-primary" to={`${routeCatalogByKey.productCallCards.path}/${encodeURIComponent(lead.sku)}`}>Open product details <ArrowRight size={16} /></Link><Link className="wm-ui-button wm-ui-button-secondary" to={`${routeCatalogByKey.discovery.path}?expert=1`}>Continue in Expert view</Link><ProductAssuranceBadge sku={lead.sku} productAssurance={getProductAssurance(lead.sku)} compact /></div>
            </article>
            {ranked.length > 1 ? <section className="wm-ui-card wm-product-finder-result" aria-label="Other product matches">
              <h3 className="font-bold">Other product matches</h3>
              <ul className="wm-product-finder-alternatives">{ranked.slice(1).map((candidate) => <li key={candidate.sku} className="wm-product-finder-alternative">
                <span className="wm-product-finder-alternative-art" aria-hidden="true"><LeadFunctionIcon size={18} /></span>
                <div className="wm-product-finder-alternative-name">
                  <strong>{(need === "present" && presentationProductLabel(candidate.sku)) || String(candidate.product.name || candidate.product.title || candidate.sku)}</strong>
                  <small className="block font-mono wm-ui-copy">{candidate.sku}</small>
                  {candidate.splitterCapabilities.length ? <small className="block wm-ui-copy">{candidate.splitterCapabilities.join(" · ")}</small> : null}
                  {candidate.extensionMode || candidate.presentationEvidence ? <small className="block wm-ui-copy">{candidate.extensionMode ?? candidate.presentationEvidence}</small> : <ProductFinderFeatureFacts facts={factsBySku.get(candidate.sku) ?? []} />}
                </div>
                <Link to={`${routeCatalogByKey.productCallCards.path}/${encodeURIComponent(candidate.sku)}`} className="text-sm text-cyan-200" aria-label={`Product details for ${candidate.sku}`}>Product details <ArrowRight size={13} className="inline" /></Link>
              </li>)}</ul>
            </section> : null}
          </> : system ? <PresentationSystemResult system={system} /> : <div className="wm-ui-card wm-product-finder-result">
            <strong>{need === "extend" ? "No documented extender mode matches these requirements." : need === "present" ? "No documented presentation product or combination matches these requirements." : strictWorkflowRequirements.length ? "No product record confirms the selected requirements." : "No eligible product surfaced for these answers."}</strong>
            <p className="wm-ui-copy">{need === "extend" ? "Check the exact cable length and the device requirements. Open Expert view if the job needs multiple products." : need === "present" ? "Review the answers or open Expert view to design a system with multiple products." : strictWorkflowRequirements.length ? `No eligible WyreStorm product confirms all of these requirements together. ${strictWorkflowRequirements.join(" · ")}` : "Review the requested product function and answers, or browse the catalogue."}</p>
            <div className="wm-product-finder-actions"><Link className="wm-ui-button wm-ui-button-secondary" to={routeCatalogByKey.catalogBrowser.path}>Browse the catalogue</Link></div>
          </div>}
        </>}
      </section>
    </main>
  );
}
