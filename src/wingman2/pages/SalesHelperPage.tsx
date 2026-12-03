import { ArrowUpRight, Clipboard, MessageSquare, Phone } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { routeCatalogByKey } from "../app/routeCatalog";
import { appendTranscriptNote, VoiceRequestCapture } from "../components/VoiceRequestCapture";
import { getProductPositioningCardBySku, PRODUCT_POSITIONING_CARDS } from "../data/productPositioningCards";
import { coachCustomerRequest } from "../lib/callCoachGuidance";
import { workflowTelemetry } from "../features/navigation";

type CoachMode = "plan" | "interpret";
type CoachDraft = {
  mode: CoachMode;
  account: string;
  sku: string;
  goal: string;
  notes: string;
  interpretedNotes: string;
};

const DRAFT_KEY = "wingman:call-coach-draft";
const DISCOVERY_NOTE_KEY = "wingman:use-call-notes-in-discovery";
const NOTES_LIMIT = 4000;
const EMPTY_DRAFT: CoachDraft = { mode: "plan", account: "", sku: "", goal: "", notes: "", interpretedNotes: "" };
const products = [...PRODUCT_POSITIONING_CARDS].sort((a, b) => a.sku.localeCompare(b.sku));

function readDraft(): CoachDraft {
  try {
    const saved = JSON.parse(window.sessionStorage.getItem(DRAFT_KEY) ?? "{}") as Partial<CoachDraft>;
    return {
      mode: saved.mode === "interpret" ? "interpret" : "plan",
      account: typeof saved.account === "string" ? saved.account.slice(0, 160) : "",
      sku: typeof saved.sku === "string" ? saved.sku : "",
      goal: typeof saved.goal === "string" ? saved.goal.slice(0, 500) : "",
      notes: typeof saved.notes === "string" ? saved.notes.slice(0, NOTES_LIMIT) : "",
      interpretedNotes: typeof saved.interpretedNotes === "string" && saved.interpretedNotes === saved.notes?.trim()
        ? saved.interpretedNotes.slice(0, NOTES_LIMIT) : "",
    };
  } catch {
    return EMPTY_DRAFT;
  }
}

export function SalesHelperPage() {
  const [draft, setDraft] = useState(readDraft);
  const [copyStatus, setCopyStatus] = useState("");
  const [capturingNotes, setCapturingNotes] = useState(false);
  const outputHeading = useRef<HTMLHeadingElement>(null);
  const planning = draft.mode === "plan";
  const product = getProductPositioningCardBySku(draft.sku);
  const reading = !planning && draft.interpretedNotes ? coachCustomerRequest(draft.interpretedNotes) : null;

  useEffect(() => {
    try {
      window.sessionStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
    } catch {
      // Editing and interpretation still work when browser storage is unavailable.
    }
  }, [draft]);

  function change(patch: Partial<CoachDraft>) {
    setCopyStatus("");
    setDraft(current => ({ ...current, ...patch }));
  }

  function interpret(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (capturingNotes || !draft.notes.trim()) return;
    change({ interpretedNotes: draft.notes.trim() });
    outputHeading.current?.focus();
    workflowTelemetry.complete("sales-conversation", { completion: "customer-request-interpreted" });
  }

  function addSpokenNotes(text: string) {
    setCopyStatus("");
    setDraft(current => {
      const notes = appendTranscriptNote(current.notes, text).slice(0, NOTES_LIMIT);
      return notes === current.notes ? current : { ...current, notes, interpretedNotes: "" };
    });
  }

  const opener = product?.openingQuestions[0] ?? "";
  const questions = product ? [...new Set([...product.openingQuestions.slice(1), ...product.qualificationQuestions])].slice(0, 3) : [];
  const checks = product ? [...new Set([...product.technicalCheckQuestions, ...product.caveats])].slice(0, 2) : [];
  const nextStep = "Agree what to check, who will confirm it, and when to follow up.";

  async function copyGuidance() {
    const text = planning && product
      ? [
          [draft.account.trim(), product.sku, product.productName].filter(Boolean).join(" · "),
          draft.goal.trim(),
          opener && "Open with\n" + opener,
          questions.length > 0 && "Ask\n" + questions.map(question => "• " + question).join("\n"),
          "Position WyreStorm\n" + product.oneLinePositioning,
          checks.length > 0 && "Confirm before committing\n" + checks.map(check => "• " + check).join("\n"),
          "Agree the next step\n" + nextStep,
        ].filter(Boolean).join("\n\n")
      : reading ? [
          "Customer notes\n" + draft.interpretedNotes,
          "Say back\n" + reading.readback,
          "Ask next\n" + reading.questions.map(question => "• " + question).join("\n"),
          "Position WyreStorm\n" + reading.position,
        ].join("\n\n") : "";
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopyStatus(planning ? "Call plan copied." : "Conversation guidance copied.");
    } catch {
      setCopyStatus("Clipboard unavailable. Select the text to copy it manually.");
    }
  }

  const productCards = routeCatalogByKey.productCallCards.path;
  const productSku = planning && product && !product.sku.includes(" ") ? product.sku : "";
  const productCardsLink = productSku ? productCards + "/" + encodeURIComponent(productSku) : productCards;

  return (
    <div className="wm-call-coach" data-wingman-page="call-coach">
      <section className="wm-polish-hero wm-call-coach-hero" aria-labelledby="call-coach-title">
        <span className="wm-polish-hero-icon" aria-hidden="true"><Phone /></span>
        <div className="wm-polish-hero-copy">
          <h1 id="call-coach-title">Plan a call or interpret a request</h1>
          <p>Prepare a WyreStorm product call or turn a customer’s words into questions and a solution to explore.</p>
        </div>
      </section>

      <div className="wm-call-coach-modes" role="group" aria-label="Call Coach task">
        <button type="button" aria-pressed={planning} onClick={() => change({ mode: "plan" })}>
          <Phone size={18} aria-hidden="true" /> Plan a sales call
        </button>
        <button type="button" aria-pressed={!planning} onClick={() => change({ mode: "interpret" })}>
          <MessageSquare size={18} aria-hidden="true" /> Understand a customer request
        </button>
      </div>

      <div className="wm-call-coach-workspace">
        <section className="wm-call-coach-input" aria-labelledby="coach-input-title">
          <h2 id="coach-input-title">{planning ? "Set up the call" : "What did the customer say?"}</h2>
          {planning ? (
            <div className="wm-call-coach-fields">
              <label>WyreStorm product
                <select value={draft.sku} onChange={event => change({ sku: event.target.value })}>
                  <option value="">Choose a product or range</option>
                  {products.map(card => <option key={card.sku} value={card.sku}>{card.sku} · {card.productName}</option>)}
                </select>
              </label>
              <label>Customer or account <span>Optional</span>
                <input value={draft.account} onChange={event => change({ account: event.target.value })} maxLength={160} />
              </label>
              <label>What do you want to achieve? <span>Optional</span>
                <textarea rows={3} value={draft.goal} onChange={event => change({ goal: event.target.value })} maxLength={500}
                  placeholder="Agree a demo for their next meeting room upgrade." />
              </label>
            </div>
          ) : (
            <form className="wm-call-coach-fields" onSubmit={interpret}>
              <label>Customer’s words or call notes
                <textarea rows={5} value={draft.notes} maxLength={NOTES_LIMIT} required
                  onChange={event => change({ notes: event.target.value, interpretedNotes: "" })}
                  placeholder="We have one media player and need the same picture on four TVs." />
              </label>
              <div className="wm-call-coach-actions">
                <button type="submit" className="wm-ui-button wm-ui-button-primary" disabled={capturingNotes || !draft.notes.trim()}>Interpret notes</button>
                {draft.notes && <button type="button" className="wm-ui-button wm-ui-button-secondary" disabled={capturingNotes} onClick={() => change({ notes: "", interpretedNotes: "" })}>Clear notes</button>}
                <VoiceRequestCapture microphoneOnly onTranscript={addSpokenNotes} onBusyChange={setCapturingNotes} />
              </div>
            </form>
          )}
        </section>

        <section className="wm-call-coach-output" aria-labelledby="coach-output-title">
          <div className="wm-call-coach-output-head">
            <h2 id="coach-output-title" tabIndex={-1} ref={outputHeading}>{planning ? "Your call plan" : "Conversation guidance"}</h2>
            {(planning ? Boolean(product) : Boolean(reading)) &&
              <button type="button" className="wm-ui-button wm-ui-button-secondary" onClick={copyGuidance}>
                <Clipboard size={16} aria-hidden="true" /> {planning ? "Copy plan" : "Copy guidance"}
              </button>}
          </div>
          {copyStatus && <p role="status">{copyStatus}</p>}
          {planning && product ? (
            <>
              <div className="wm-call-coach-identity">
                <strong>{product.sku}</strong><span>{product.productName}</span>
                {draft.account.trim() && <span>{draft.account.trim()}</span>}
              </div>
              {draft.goal.trim() && <div><h3>Call goal</h3><p>{draft.goal.trim()}</p></div>}
              {opener && <div><h3>Open with</h3><blockquote>{opener}</blockquote></div>}
              {questions.length > 0 && <div><h3>Ask next</h3><ul>{questions.map(question => <li key={question}>{question}</li>)}</ul></div>}
              <div><h3>Position WyreStorm</h3><p>{product.oneLinePositioning}</p></div>
              {checks.length > 0 && <div><h3>Confirm before committing</h3><ul>{checks.map(check => <li key={check}>{check}</li>)}</ul></div>}
              <div><h3>Agree the next step</h3><p>{nextStep}</p></div>
            </>
          ) : reading ? (
            <>
              <div><h3>Say back to the customer</h3><blockquote>{reading.readback}</blockquote></div>
              {reading.facts.length > 0 && <div><h3>Details mentioned</h3><ul>{reading.facts.map(fact => <li key={fact}>{fact}</li>)}</ul></div>}
              <div><h3>Ask next</h3><ul>{reading.questions.map(question => <li key={question}>{question}</li>)}</ul></div>
              <div><h3>Position WyreStorm</h3><p>{reading.position}</p></div>
            </>
          ) : <p className="wm-call-coach-empty">{planning
            ? "Choose a product to get an opening question, talking points and checks for the call."
            : "Enter the customer’s words to get a suggested readback, questions to ask, and a WyreStorm direction."}</p>}
        </section>
      </div>

      <nav className="wm-call-coach-tools" aria-label="Related tools">
        <strong>Related tools</strong>
        <Link to={productCardsLink}>{productSku ? "Product details" : "Product call cards"} <ArrowUpRight size={14} aria-hidden="true" /></Link>
        <Link to={routeCatalogByKey.discovery.path} onClick={() => {
          if (!reading) return;
          try {
            window.sessionStorage.setItem(DISCOVERY_NOTE_KEY, draft.interpretedNotes);
          } catch {
            // Discovery is still available when the browser cannot carry notes.
          }
        }}>{reading ? "Continue in Discovery with notes" : "Discovery"} <ArrowUpRight size={14} aria-hidden="true" /></Link>
        <Link to={routeCatalogByKey.productFinder.path}>Product Finder <ArrowUpRight size={14} aria-hidden="true" /></Link>
        <Link to={routeCatalogByKey.ingest.path}>Request Decoder <ArrowUpRight size={14} aria-hidden="true" /></Link>
      </nav>
    </div>
  );
}

export default SalesHelperPage;
