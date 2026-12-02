import { useEffect } from "react";
import { ArrowRight, ListChecks, Mic } from "lucide-react";
import { getStoredWingmanCaptureLanguage } from "../../data/wingmanLanguage";
import { DISCOVERY_CAPTURE_PRESENTATION } from "./discoveryProgressiveDisclosure";
import { prefetchInterviewLanguage } from "./discoveryGuidedInterviewI18n";

// Entry card for the hands-free interview. Shows as "Start" on an empty
// Discovery, and as "Continue" when a discovery is partially complete so a
// rep can resume at the first open question instead of re-answering.
export function DiscoveryGuidedInterviewEntry({
  onStart,
  onStartReviewOpen,
  answeredCount = 0,
  total = 0,
  reviewing = false,
  openCount = 0,
}: {
  onStart: () => void;
  onStartReviewOpen?: () => void;
  answeredCount?: number;
  total?: number;
  /** All questions answered — the entry becomes a review walk, not a resume. */
  reviewing?: boolean;
  /** Questions still marked "to be confirmed" — offered as a focused re-verify walk. */
  openCount?: number;
}) {
  const resuming = total > 0 && answeredCount > 0 && answeredCount < total;

  // Prefetch the capture language's phrase/stem tables as soon as the entry
  // card renders, scheduled on the browser's idle callback so the chunk fetch
  // happens during the Discovery page's idle time — the tables are already in
  // the registry by the time the rep clicks Start, and the first question
  // never flashes the English fallback. English is always loaded, so this is a
  // no-op there (and for languages already fetched in this session).
  useEffect(() => {
    const { speechLang } = getStoredWingmanCaptureLanguage();
    prefetchInterviewLanguage(speechLang);
  }, []);

  return (
    <div className="wm-guided-entry" data-wingman-guided-interview="true" data-guided-interview-entry="true">
      <button type="button" onClick={onStart} className="wm-guided-entry-card">
        <span className="wm-guided-entry-icon" aria-hidden="true"><Mic /></span>
        <span className="wm-guided-entry-copy">
          <strong>{reviewing ? `Review ${DISCOVERY_CAPTURE_PRESENTATION.label.toLowerCase()}` : resuming ? `Continue ${DISCOVERY_CAPTURE_PRESENTATION.label.toLowerCase()}` : DISCOVERY_CAPTURE_PRESENTATION.label}</strong>
          <small>
            {reviewing
              ? `${answeredCount} of ${total} captured`
              : resuming
                ? `${answeredCount} of ${total} captured — pick up at the first open question`
                : "Answer aloud — Wingman asks each question and keeps the wording you answer with"}
            {reviewing && <span className="sr-only"> Re-walk every question.</span>}
          </small>
        </span>
        <span className="wm-guided-entry-go" aria-hidden="true">
          {reviewing ? "Review" : resuming ? "Continue" : "Start"}
          <ArrowRight />
        </span>
      </button>
      {reviewing && openCount > 0 && onStartReviewOpen && (
        <button type="button" onClick={onStartReviewOpen} className="wm-guided-entry-card is-open">
          <span className="wm-guided-entry-icon" aria-hidden="true"><ListChecks /></span>
          <span className="wm-guided-entry-copy">
            <strong>Re-verify open questions — voice Q&A</strong>
            <small>{openCount} question{openCount === 1 ? " is" : "s are"} still marked “to be confirmed” — walk only those before sign-off, answers stay saved.</small>
          </span>
          <span className="wm-guided-entry-go" aria-hidden="true">
            Open
            <ArrowRight />
          </span>
        </button>
      )}
    </div>
  );
}
