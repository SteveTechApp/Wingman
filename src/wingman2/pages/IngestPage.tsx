import { useMemo, useRef, useState, type ChangeEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { routeCatalogByKey } from "../app/routeCatalog";
import { PageHero } from "../components/PageHero";
import { BulkEnquiryResults } from "./IngestBulkResults";
import { appendTranscriptNote, VoiceRequestCapture } from "../components/VoiceRequestCapture";
import { saveIngestAnalysisToProject } from "../data/projectStore";
import { extractDocuments } from "../lib/documentExtract";
import { analyzeRequirementsText, type RequirementAnalysis } from "../lib/requirementsParser";
import {
  analyzeMultiSkuCompetitorDocument,
  type MultiSkuCompetitorAnalysis,
} from "../lib/documentIngest/multiSkuCompetitorIngest";
import {
  analyzeVisualAttachment,
  isSupportedVisualAttachment,
  type VisualAttachmentAnalysis,
} from "../lib/visionAttachments";

type RequestType =
  | "Email / message"
  | "RFI / information request"
  | "Formal RFQ"
  | "BOM / competitor list"
  | "Room brief / feature list"
  | "Multi-space scope"
  | "Direct competitor comparison"
  | "Rough notes";

type IngestAnalysis = {
  requirements: string[];
  unknowns: string[];
  system?: RequirementAnalysis["system"];
  wirelessPresentation?: boolean;
  skippedFiles: string[];
  files: string[];
};

const requestTypes: RequestType[] = [
  "Email / message",
  "RFI / information request",
  "Formal RFQ",
  "BOM / competitor list",
  "Room brief / feature list",
  "Multi-space scope",
  "Direct competitor comparison",
  "Rough notes",
];

// "auto" exists only for the "Email / message" default: an email is a delivery
// channel, not a content shape, so it keeps the heuristic instead of forcing a
// pipeline. Every other type is a rep's explicit statement of document shape
// and is trusted outright - see IngestPage.multiSku.test.tsx for the case this
// preserves (default type, no explicit selection, still auto-detects a bulk list).
type IngestPipeline = "plain" | "bulk" | "compare" | "auto";

function pipelineForRequestType(type: RequestType): IngestPipeline {
  if (type === "BOM / competitor list" || type === "Formal RFQ") return "bulk";
  if (type === "Direct competitor comparison") return "compare";
  if (type === "Email / message") return "auto";
  return "plain";
}

const requestTypeEffect: Record<IngestPipeline, string> = {
  auto: "Detect product lists automatically, or extract requirements and missing details.",
  bulk: "Review product lines for WyreStorm substitutions and items that need comparison.",
  compare: "Open Compare when Wingman finds a competitor SKU.",
  plain: "Extract requirements and missing details for review.",
};

function requestTypeGuidance(type: RequestType) {
  if (type === "Email / message") {
    return {
      title: "Reply-ready decoder",
      output: "Create a concise response, ask for missing details and avoid over-technical wording.",
      voice: "Helpful, practical and clear."
    };
  }

  if (type === "RFI / information request") {
    return {
      title: "Information response",
      output: "Extract what the customer is really asking and produce structured information points with assumptions.",
      voice: "Customer-safe and evidence-led."
    };
  }

  if (type === "Formal RFQ") {
    return {
      title: "Tender / RFQ product review",
      output: "Treat the named product lines as a defined bill of materials: identify WyreStorm relevance, substitution paths and items needing comparison, same as a BOM.",
      voice: "Controlled, cautious and review-ready."
    };
  }

  if (type === "BOM / competitor list") {
    return {
      title: "Substitution review",
      output: "Identify likely WyreStorm relevance, competitor substitution paths and items needing comparison.",
      voice: "Fit-based, not like-for-like unless proven."
    };
  }

  if (type === "Room brief / feature list") {
    return {
      title: "Room brief decoder",
      output: "Turn a described range of features and capabilities into firm requirements, an implied system shape and the gaps to confirm before product selection.",
      voice: "Design-consultant style, capability-led not product-led."
    };
  }

  if (type === "Multi-space scope") {
    return {
      title: "Multi-space review",
      output: "Review the extracted requirements, then confirm the rooms and their needs in Discovery.",
      voice: "Design-consultant style with clear next actions."
    };
  }

  if (type === "Direct competitor comparison") {
    return {
      title: "Direct comparison handoff",
      output: "Detect the named competitor brand/product and hand straight off to Compare - no requirement analysis needed for a like-for-like ask.",
      voice: "Fast, single-purpose handoff."
    };
  }

  return {
    title: "Rough notes clean-up",
    output: "Turn messy notes into questions, risks, likely system shape and next workflow.",
    voice: "Plain, structured and practical."
  };
}

function buildSystemShape(system: IngestAnalysis["system"], wireless: boolean | undefined) {
  if (system === "presentation") {
    return wireless
      ? "Wireless presentation. Confirm whether guests also need a cable connection or access to the room camera and microphones."
      : "Presentation switching. Confirm how guests connect and what the room screens should show.";
  }

  if (system === "wall") {
    return "Video wall or display-wall workflow. Confirm wall type, layout, source behaviour, processing and whether fixed wall processing or NetworkHD is required.";
  }

  if (system === "capture") {
    return "Camera, capture or streaming workflow. Confirm camera type, host, USB/HDMI/NDI path, audio ownership and control.";
  }

  if (system === "meeting") {
    return "Meeting-room / UC workflow. Confirm host ownership, USB devices, display count, source inputs and cable landing points.";
  }

  if (system === "routing") {
    return "Routed AV workflow. Confirm source count, display count, zones, distances, network ownership and control requirements.";
  }

  return "System shape is not yet safe to call. Use Discovery to confirm application, source count, display count, USB, audio, control and infrastructure.";
}

function cleanList(items: string[], fallback: string[]) {
  const cleaned = items.map((item) => item.trim()).filter(Boolean);
  if (cleaned.length) return cleaned;
  return fallback;
}

function resolveBulkAnalysis(pipeline: IngestPipeline, text: string): MultiSkuCompetitorAnalysis | null {
  if (pipeline === "bulk") return analyzeMultiSkuCompetitorDocument(text);
  if (pipeline !== "auto") return null;

  const detected = analyzeMultiSkuCompetitorDocument(text);
  return detected.documentType === "multi_sku_competitor_list" ? detected : null;
}

export function IngestPage() {
  const navigate = useNavigate();
  const [selectedFiles, setSelectedFiles] = useState<string[]>([]);
  const [extractState, setExtractState] = useState<"idle" | "extracting" | "complete" | "error">("idle");
  const [requestType, setRequestType] = useState<RequestType>("Email / message");
  const [pastedText, setPastedText] = useState("");
  const [hasVoiceTranscript, setHasVoiceTranscript] = useState(false);
  const [voiceBusy, setVoiceBusy] = useState(false);
  const [bulkAnalysis, setBulkAnalysis] = useState<MultiSkuCompetitorAnalysis | null>(null);
  const [analysis, setAnalysis] = useState<IngestAnalysis>({
    requirements: [],
    unknowns: ["Paste a customer message, RFQ, RFI, notes or upload readable files to decode the request."],
    skippedFiles: [],
    files: [],
  });
  const [visualAttachments, setVisualAttachments] = useState<VisualAttachmentAnalysis[]>([]);
  const [attachmentStatus, setAttachmentStatus] = useState<"idle" | "analyzing" | "error">("idle");
  const [attachmentError, setAttachmentError] = useState("");
  const [isEditingRequest, setIsEditingRequest] = useState(false);
  const [saveWarning, setSaveWarning] = useState("");

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const attachmentInputRef = useRef<HTMLInputElement | null>(null);

  const requestGuidance = useMemo(() => requestTypeGuidance(requestType), [requestType]);
  const nextStep = useMemo(() => {
    if (requestType === "BOM / competitor list" || requestType === "Formal RFQ") {
      return {
        label: "Next: build response",
        path: routeCatalogByKey.responsePack.path,
        summary: "Take the extracted product requirement straight into the customer response.",
      };
    }

    if (requestType === "Multi-space scope") {
      return {
        label: "Next: complete discovery",
        path: routeCatalogByKey.discovery.path,
        summary: "Confirm the remaining room and workflow details before product selection.",
      };
    }

    if (requestType === "Direct competitor comparison") {
      return {
        label: "Next: open Compare",
        path: routeCatalogByKey.compare.path,
        summary: "Decode to detect the competitor brand/product and jump straight into Compare.",
      };
    }

    if (analysis.system === "presentation" && extractState === "complete") {
      return {
        label: "Next: find a presentation switcher",
        path: routeCatalogByKey.productFinder.path,
        summary: "Continue with the presentation questions and find a WyreStorm match.",
        state: { presentationFromIngest: true, wirelessPresentation: analysis.wirelessPresentation },
      };
    }

    return {
      label: "Next: create response",
      path: routeCatalogByKey.responsePack.path,
      summary: "Turn the decoded request into a concise customer response.",
    };
  }, [analysis.system, analysis.wirelessPresentation, extractState, requestType]);
  const unknowns = cleanList(analysis.unknowns, ["No missing details extracted yet."]);
  const systemShape = buildSystemShape(analysis.system, analysis.wirelessPresentation);
  const hasDecodedResult = extractState === "complete";
  const showCaptureWorkspace = !hasDecodedResult || isEditingRequest;
  const decodedSourceSummary = [
    pastedText.trim() ? `${pastedText.trim().length.toLocaleString()} characters ${hasVoiceTranscript ? "of customer wording" : "pasted"}` : "",
    selectedFiles.length ? `${selectedFiles.length} readable file${selectedFiles.length === 1 ? "" : "s"}` : "",
    visualAttachments.length ? `${visualAttachments.length} visual attachment${visualAttachments.length === 1 ? "" : "s"}` : "",
  ].filter(Boolean);

  const redirectToCompare = (text: string) => {
    if (!text.trim()) return false;

    const detected = analyzeMultiSkuCompetitorDocument(text);
    const sku = detected.skus[0]?.sku;
    if (!sku) return false;

    const params = new URLSearchParams();
    if (detected.manufacturer && detected.manufacturer !== "Not confirmed") {
      params.set("brand", detected.manufacturer);
    }
    params.set("sku", sku);
    navigate(`${routeCatalogByKey.compare.path}?${params.toString()}`);
    return true;
  };

  const analyseText = (text: string, warnings: string[] = [], files: string[] = []) => {
    const pipeline = pipelineForRequestType(requestType);

    if (pipeline === "compare") {
      if (redirectToCompare(text)) return;
      setBulkAnalysis(null);
      setAnalysis({
        requirements: [],
        unknowns: ["No competitor brand or SKU could be detected in this text. Add the product name/SKU, or open Compare directly."],
        skippedFiles: [],
        files,
      });
      setExtractState("error");
      return;
    }

    const parsed = analyzeRequirementsText(text, warnings);
    const nextAnalysis: IngestAnalysis = {
      ...parsed,
      skippedFiles: [],
      files,
    };

    const multiSku = resolveBulkAnalysis(pipeline, text);

    setAnalysis(nextAnalysis);
    setBulkAnalysis(multiSku);
    const saved = saveIngestAnalysisToProject(
      { ...nextAnalysis, multiSkuIntelligence: multiSku ?? undefined, visualContext: visualAttachments },
      { requireExistingProject: true },
    );
    setSaveWarning(saved ? "" : "Open or start a project first. The decoded analysis is shown below but was not attached to a project.");
    setExtractState("complete");
    setIsEditingRequest(false);
  };

  const updateBulkRowQuantity = (rowId: string, quantity: number) => {
    setBulkAnalysis((current) =>
      current
        ? {
            ...current,
            triage: {
              ...current.triage,
              rows: current.triage.rows.map((row) => (row.id === rowId ? { ...row, quantity } : row)),
            },
          }
        : current,
    );
  };

  const saveBulkOpportunity = () => {
    if (!bulkAnalysis) return;
    saveIngestAnalysisToProject({
      requirements: analysis.requirements,
      unknowns: analysis.unknowns,
      skippedFiles: analysis.skippedFiles,
      files: analysis.files,
      multiSkuIntelligence: bulkAnalysis,
      visualContext: visualAttachments,
    });
  };

  const continueBulkToResponse = () => {
    saveBulkOpportunity();
    navigate(routeCatalogByKey.responsePack.path);
  };

  const handleAttachmentChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []).filter(isSupportedVisualAttachment);
    if (!files.length) return;

    setAttachmentStatus("analyzing");
    setAttachmentError("");

    try {
      const results = await Promise.all(files.map((file) => analyzeVisualAttachment(file, requestType)));
      const nextAttachments = [...visualAttachments, ...results];
      setVisualAttachments(nextAttachments);
      const saved = saveIngestAnalysisToProject(
        {
          requirements: analysis.requirements,
          unknowns: analysis.unknowns,
          skippedFiles: analysis.skippedFiles,
          files: analysis.files,
          multiSkuIntelligence: bulkAnalysis ?? undefined,
          visualContext: nextAttachments,
        },
        { requireExistingProject: true },
      );
      setSaveWarning(saved ? "" : "Open or start a project first. The attachment was analyzed but was not attached to a project.");
      setAttachmentStatus("idle");
    } catch (error) {
      setAttachmentError(error instanceof Error ? error.message : "Could not analyze the attached image.");
      setAttachmentStatus("error");
    } finally {
      if (attachmentInputRef.current) attachmentInputRef.current.value = "";
    }
  };

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    setSelectedFiles(files.map((file) => file.name));
    setExtractState("extracting");

    let extracted: Awaited<ReturnType<typeof extractDocuments>>;
    try {
      extracted = await extractDocuments(files);
    } catch (error) {
      setAnalysis({
        requirements: [],
        unknowns: [
          error instanceof Error
            ? `Could not read the uploaded files: ${error.message}`
            : "Could not read the uploaded files. Paste the customer request manually instead.",
        ],
        skippedFiles: files.map((file) => file.name),
        files: files.map((file) => file.name),
      });
      setExtractState("error");
      return;
    }

    const text = extracted.map((item) => item.text).filter(Boolean).join("\n\n");
    const extractionWarnings = extracted.flatMap((item) => item.warnings);
    const skippedFiles = extracted.filter((item) => !item.text).map((item) => item.fileName);
    const combinedText = [pastedText, text].filter(Boolean).join("\n\n");

    if (!combinedText.trim()) {
      setAnalysis({
        requirements: [],
        unknowns: [
          ...extractionWarnings,
          "No usable text could be extracted. Paste the customer request manually or convert the file to text first.",
        ],
        skippedFiles,
        files: files.map((file) => file.name),
      });
      setExtractState("error");
      return;
    }

    const pipeline = pipelineForRequestType(requestType);

    if (pipeline === "compare") {
      if (redirectToCompare(combinedText)) return;
      setBulkAnalysis(null);
      setAnalysis({
        requirements: [],
        unknowns: ["No competitor brand or SKU could be detected in this file. Add the product name/SKU, or open Compare directly."],
        skippedFiles,
        files: files.map((file) => file.name),
      });
      setExtractState("error");
      return;
    }

    const parsed = analyzeRequirementsText(combinedText, extractionWarnings);
    const nextAnalysis: IngestAnalysis = {
      ...parsed,
      skippedFiles,
      files: files.map((file) => file.name),
    };

    const multiSku = resolveBulkAnalysis(pipeline, combinedText);

    setAnalysis(nextAnalysis);
    setBulkAnalysis(multiSku);
    const saved = saveIngestAnalysisToProject(
      { ...nextAnalysis, multiSkuIntelligence: multiSku ?? undefined, visualContext: visualAttachments },
      { requireExistingProject: true },
    );
    setSaveWarning(saved ? "" : "Open or start a project first. The decoded analysis is shown below but was not attached to a project.");
    setExtractState(extractionWarnings.length && !text ? "error" : "complete");
    if (!(extractionWarnings.length && !text)) setIsEditingRequest(false);
  };

  const runPasteAnalysis = () => {
    analyseText(pastedText, [], selectedFiles);
  };

  const resetStandardRequest = () => {
    setSelectedFiles([]);
    setExtractState("idle");
    setPastedText("");
    setHasVoiceTranscript(false);
    setBulkAnalysis(null);
    setAnalysis({
      requirements: [],
      unknowns: ["Paste a customer message, RFQ, RFI, notes or upload readable files to decode the request."],
      skippedFiles: [],
      files: [],
    });
    setVisualAttachments([]);
    setAttachmentStatus("idle");
    setAttachmentError("");
    setIsEditingRequest(false);

    if (fileInputRef.current) fileInputRef.current.value = "";
    if (attachmentInputRef.current) attachmentInputRef.current.value = "";
  };

  if (bulkAnalysis) {
    return (
      <div className="pb-8" data-wingman-request-decoder="true">
        <PageHero
          eyebrow="Request Decoder"
          title="Bulk enquiry ready"
          purpose="Wingman separated the competitor product list from supporting analysis. Review the WyreStorm direction, then carry it into the customer response."
          nextMove="Carry the batch-eligible items into Responses."
          actions={[{ label: "Continue to response", onClick: continueBulkToResponse }]}
        />
        {saveWarning ? (
          <div className="wm-ingest-inline-alert" role="alert">
            <strong>Not saved to a project.</strong>
            <span>{saveWarning}</span>
          </div>
        ) : null}
        <BulkEnquiryResults
          analysis={bulkAnalysis}
          visualAttachments={visualAttachments}
          onSave={saveBulkOpportunity}
          onQuantityChange={updateBulkRowQuantity}
          onReset={() => {
            setBulkAnalysis(null);
            setPastedText("");
            setHasVoiceTranscript(false);
            setExtractState("idle");
          }}
        />
      </div>
    );
  }

  return (
    <div
      className="wm-ingest-page"
      data-wingman-request-decoder="true"
      data-workspace-view={showCaptureWorkspace ? "capture" : "results"}
    >
      <header className="wm-ingest-compact-header min-h-0! py-3!">
        <div className="wm-ingest-header-copy">
          <p className="wm-ingest-kicker">Request Decoder</p>
          <h1>{showCaptureWorkspace ? "Decode the incoming request" : "Decoded request"}</h1>
          <p>
            {showCaptureWorkspace
              ? "Speak, paste or upload the customer request, then let Wingman separate requirements from missing information."
              : "Review the requirements, system direction and open questions before moving into the next workflow."}
          </p>
        </div>

        <div className="wm-ingest-header-actions">
          <Link
            className="wm-ingest-button wm-ingest-button-secondary"
            data-ingest-next-step="true"
            to={nextStep.path}
            state={nextStep.state}
          >
            {nextStep.label}
          </Link>
          {hasDecodedResult && !showCaptureWorkspace ? (
            <>
              <button
                type="button"
                className="wm-ingest-button wm-ingest-button-secondary"
                onClick={() => setIsEditingRequest(true)}
              >
                Edit request
              </button>
              <Link className="wm-ingest-button wm-ingest-button-primary" to={nextStep.path} state={nextStep.state}>
                {nextStep.label}
              </Link>
            </>
          ) : null}
        </div>
      </header>

      {showCaptureWorkspace ? (
        <main className="wm-ingest-capture-layout grid-cols-1!">
          <section className="wm-ingest-panel wm-ingest-input-panel" aria-label="Customer input">
            {hasDecodedResult && <button type="button" className="wm-ingest-text-button justify-self-end" onClick={() => setIsEditingRequest(false)}>
              Cancel edit
            </button>}

            <div className="wm-ingest-request-controls grid-cols-[minmax(0,1fr)]! sm:grid-cols-[minmax(13rem,19rem)_minmax(0,1fr)]!">
              <label>
                <span>Request type</span>
                <select
                  aria-describedby="ingest-request-type-effect"
                  value={requestType}
                  onChange={(event) => setRequestType(event.target.value as RequestType)}
                >
                  {requestTypes.map((item) => (
                    <option key={item} value={item}>{item === "Email / message" ? "Auto-detect / email or message" : item}</option>
                  ))}
                </select>
              </label>
              <p className="wm-ui-copy m-0! self-end pb-1 text-sm" id="ingest-request-type-effect">
                {requestTypeEffect[pipelineForRequestType(requestType)]}
              </p>
            </div>

            <div className="grid min-w-0 items-start gap-3 xl:grid-cols-[minmax(0,1.5fr)_minmax(17rem,1fr)]" role="group" aria-label="Request capture tools">
              <div className="min-w-0 [&_.wm-voice-capture]:m-0! [&_.wm-voice-capture]:gap-2! [&_.wm-voice-capture]:p-3!">
                <VoiceRequestCapture disabled={extractState === "extracting"} onBusyChange={setVoiceBusy} onTranscript={(text) => {
                  if (!text.trim()) return;
                  setHasVoiceTranscript(true);
                  setPastedText((current) => appendTranscriptNote(current, text));
                }} />
              </div>
              <div className="wm-ingest-upload-grid xl:grid-cols-1!">
                <section className="wm-ingest-upload-card">
                  <input
                    ref={fileInputRef}
                    type="file"
                    aria-label="Upload readable documents"
                    multiple
                    className="hidden"
                    onChange={handleFileChange}
                    accept=".pdf,.doc,.docx,.txt,.rtf,.md,.csv,.eml"
                  />
                  <div>
                    <strong>Readable documents</strong>
                    <span>PDF, Word, text, CSV, email or markdown</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={extractState === "extracting"}
                    className="wm-ingest-button wm-ingest-button-secondary"
                  >
                    {extractState === "extracting" ? "Extracting..." : "Select files"}
                  </button>
                  {selectedFiles.length ? (
                    <small>{selectedFiles.length} selected: {selectedFiles.slice(0, 2).join(", ")}{selectedFiles.length > 2 ? "…" : ""}</small>
                  ) : null}
                </section>

                <section className="wm-ingest-upload-card">
                  <input
                    ref={attachmentInputRef}
                    type="file"
                    aria-label="Upload photos or diagrams"
                    multiple
                    className="hidden"
                    onChange={handleAttachmentChange}
                    accept="image/*"
                  />
                  <div>
                    <strong>Photos or diagrams</strong>
                    <span>Extract equipment and layout observations</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => attachmentInputRef.current?.click()}
                    disabled={attachmentStatus === "analyzing"}
                    className="wm-ingest-button wm-ingest-button-secondary"
                  >
                    {attachmentStatus === "analyzing" ? "Analysing..." : "Add attachment"}
                  </button>
                  {visualAttachments.length ? (
                    <small>{visualAttachments.length} visual attachment{visualAttachments.length === 1 ? "" : "s"}</small>
                  ) : null}
                </section>
              </div>
            </div>

            <label className="wm-ingest-textarea-label">
              <span>Customer wording</span>
              <textarea
                value={pastedText}
                onChange={(event) => {
                  const text = event.target.value;
                  setPastedText(text);
                  if (!text.trim()) setHasVoiceTranscript(false);
                }}
                placeholder="Paste the email, RFQ text, notes, BOM lines or customer message here."
                rows={5}
                className="min-h-32!"
              />
            </label>

            <button
              type="button"
              onClick={runPasteAnalysis}
              disabled={!pastedText.trim() || extractState === "extracting" || voiceBusy}
              className="wm-ingest-button wm-ingest-button-primary wm-ingest-decode-button justify-self-start!"
            >
              {extractState === "extracting" ? "Decoding…" : "Submit request"}
            </button>

            {extractState === "error" ? (
              <div className="wm-ingest-inline-alert" role="alert">
                <strong>Wingman could not complete the decode.</strong>
                <span>{unknowns[0]}</span>
              </div>
            ) : null}

            {attachmentStatus === "error" && attachmentError ? (
              <div className="wm-ingest-inline-alert" role="alert">
                <strong>Attachment analysis failed.</strong>
                <span>{attachmentError}</span>
              </div>
            ) : null}

            {saveWarning ? (
              <div className="wm-ingest-inline-alert" role="alert">
                <strong>Not saved to a project.</strong>
                <span>{saveWarning}</span>
              </div>
            ) : null}
          </section>

          <details className="wm-ingest-panel wm-ingest-guidance-panel"><summary>How document review works</summary>
            <div className="wm-ingest-panel-heading">
              <div>
                <span>{requestGuidance.title}</span>
                <h2>How Wingman will handle it</h2>
              </div>
            </div>

            <div className="wm-ingest-guidance-summary">
              <strong>Suggested response tone</strong>
              <p>{requestGuidance.voice}</p>
            </div>

            <div className="wm-ingest-process-list">
              <article>
                <span>1</span>
                <div>
                  <strong>Decode</strong>
                  <p>Separate firm requirements from assumptions and missing information.</p>
                </div>
              </article>
              <article>
                <span>2</span>
                <div>
                  <strong>Review</strong>
                  <p>{requestGuidance.output}</p>
                </div>
              </article>
              <article>
                <span>3</span>
                <div>
                  <strong>Move forward</strong>
                  <p>{nextStep.summary}</p>
                </div>
              </article>
            </div>

            
          </details>
        </main>
      ) : (
        <>
          <section className="wm-ingest-result-toolbar">
            <div>
              <span>Source</span>
              <strong>{hasVoiceTranscript ? "Voice transcript" : requestType}</strong>
              <small>{decodedSourceSummary.join(" · ") || "Decoded customer wording"}</small>
              {hasVoiceTranscript && pastedText.trim() ? (
                <details>
                  <summary>Review captured wording</summary>
                  <p className="wm-ingest-result-copy whitespace-pre-wrap">{pastedText}</p>
                </details>
              ) : null}
            </div>

            <div className="wm-ingest-result-toolbar-actions">
              <button
                type="button"
                className="wm-ingest-button wm-ingest-button-secondary"
                onClick={() => setIsEditingRequest(true)}
              >
                Edit request
              </button>
              <button
                type="button"
                className="wm-ingest-text-button"
                onClick={resetStandardRequest}
              >
                Start new request
              </button>
            </div>
          </section>

          <main className="wm-ingest-results-grid">
            <article className="wm-ingest-panel wm-ingest-result-card">
              <div className="wm-ingest-panel-heading">
                <div>
                  <span>Extracted requirements</span>
                  <h2>{analysis.requirements.length} captured</h2>
                </div>
              </div>
              {analysis.requirements.length ? <ul className="wm-ingest-compact-list">
                {analysis.requirements.slice(0, 10).map((requirement, index) => (
                  <li key={`${requirement}-${index}`}>
                    <span>{index + 1}</span>
                    <p>{requirement}</p>
                  </li>
                ))}
              </ul> : <p className="wm-ingest-result-copy">No structured AV requirements were detected. Review the customer wording and add any missing details.</p>}
            </article>

            <div className="wm-ingest-result-stack">
              <article className="wm-ingest-panel wm-ingest-result-card">
                <div className="wm-ingest-panel-heading">
                  <div>
                    <span>Likely system shape</span>
                    <h2>Architecture direction</h2>
                  </div>
                </div>
                <p className="wm-ingest-result-copy">{systemShape}</p>
              </article>

              <article className="wm-ingest-panel wm-ingest-result-card wm-ingest-voice-card">
                <div className="wm-ingest-panel-heading">
                  <div>
                    <span>{requestGuidance.title}</span>
                    <h2>Response voice</h2>
                  </div>
                </div>
                <p className="wm-ingest-result-copy">{requestGuidance.voice}</p>
                <p className="wm-ingest-result-muted">{requestGuidance.output}</p>
              </article>
            </div>

            <aside className="wm-ingest-result-stack">
              <article className="wm-ingest-panel wm-ingest-result-card">
                <div className="wm-ingest-panel-heading">
                  <div>
                    <span>Unknowns / next actions</span>
                    <h2>{analysis.unknowns.length} to confirm</h2>
                  </div>
                </div>
                <ul className="wm-ingest-compact-list wm-ingest-unknown-list">
                  {unknowns.slice(0, 8).map((unknown, index) => (
                    <li key={`${unknown}-${index}`}>
                      <span>?</span>
                      <p>{unknown}</p>
                    </li>
                  ))}
                </ul>
              </article>

              <article className="wm-ingest-panel wm-ingest-next-card">
                <span>Next workflow</span>
                <h2>{nextStep.label.replace(/^Next:\s*/i, "")}</h2>
                <p>{nextStep.summary}</p>
                <Link className="wm-ingest-button wm-ingest-button-primary" to={nextStep.path} state={nextStep.state}>
                  {nextStep.label}
                </Link>
              </article>
            </aside>
          </main>

          {visualAttachments.length ? (
            <section className="wm-ingest-panel wm-ingest-visual-strip">
              <div className="wm-ingest-panel-heading">
                <div>
                  <span>Visual context</span>
                  <h2>{visualAttachments.length} attachment{visualAttachments.length === 1 ? "" : "s"}</h2>
                </div>
              </div>
              <div className="wm-ingest-visual-grid">
                {visualAttachments.map((item) => (
                  <article key={item.id}>
                    <strong>{item.fileName}</strong>
                    <p>{item.summary}</p>
                  </article>
                ))}
              </div>
            </section>
          ) : null}
        </>
      )}
    </div>
  );
}
