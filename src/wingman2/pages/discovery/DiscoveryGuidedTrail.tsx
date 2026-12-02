import type { Dispatch, SetStateAction } from "react";
import { ChevronDown, ListChecks } from "lucide-react";
import { hasFocusedAnswer } from "./DiscoveryInputQuestion";
import { getOptionLabel } from "./discoveryAnswerUtils";
import { translateInterviewQuestion, type InterviewLangId } from "./discoveryGuidedInterviewI18n";
import type { DiscoveryAnswers, DiscoveryNotes, DiscoveryQuestion } from "./discoveryTypes";

type Props = {
  questions: DiscoveryQuestion[];
  answers: DiscoveryAnswers;
  notes: DiscoveryNotes;
  application: string;
  answeredCount: number;
  trailOpen: boolean;
  setTrailOpen: Dispatch<SetStateAction<boolean>>;
  activeInterviewLang: InterviewLangId;
  activeSpeechLang: string;
  confirmed: Record<string, boolean>;
  onConfirmedChange?: (value: Record<string, boolean> | ((previous: Record<string, boolean>) => Record<string, boolean>)) => void;
  toggleConfirmed: (questionId: string) => void;
};

export function DiscoveryGuidedTrail({
  questions,
  answers,
  notes,
  application,
  answeredCount,
  trailOpen,
  setTrailOpen,
  activeInterviewLang,
  activeSpeechLang,
  confirmed,
  onConfirmedChange,
  toggleConfirmed,
}: Props) {
  return (
          <section className="wm-guided-panel wm-guided-trail">
            <button
              type="button"
              onClick={() => setTrailOpen((current) => !current)}
              className="wm-guided-trail-toggle"
              aria-expanded={trailOpen}
            >
              <span>
                <ListChecks />
                Notes captured so far ({answeredCount})
              </span>
              <ChevronDown
                className={trailOpen ? "wm-guided-trail-chevron is-open" : "wm-guided-trail-chevron"}
              />
            </button>
            {trailOpen && (
              <div className="wm-guided-trail-body">
                {questions.filter(
                  (question) =>
                    hasFocusedAnswer(answers, question.id) ||
                    Boolean(notes[question.id]?.trim()),
                ).length === 0 ? (
                  <p className="wm-guided-trail-empty">
                    No notes yet — answer the first question to get started.
                  </p>
                ) : (
                  <ul className="wm-guided-trail-list">
                    {questions
                      .filter(
                        (question) =>
                          hasFocusedAnswer(answers, question.id) ||
                          Boolean(notes[question.id]?.trim()),
                      )
                      .map((question) => {
                        const localized = translateInterviewQuestion(question, activeInterviewLang);
                        const localizedDiffers = localized.question !== question.question;
                        return (
                          <li key={question.id} className="wm-guided-trail-row">
                            <div className="wm-guided-trail-copy">
                              <p>
                                <strong>{question.shortLabel}</strong>
                                <span>
                                  {hasFocusedAnswer(answers, question.id)
                                    ? getOptionLabel(question, answers[question.id], application)
                                    : "Note only"}
                                  {notes[question.id]?.trim()
                                    ? ` — ${notes[question.id].trim()}`
                                    : ""}
                                </span>
                              </p>
                              {localizedDiffers && (
                                <p lang={activeSpeechLang} className="wm-guided-stem">
                                  {question.question} — {localized.question}
                                </p>
                              )}
                            </div>
                            {onConfirmedChange && (
                              <button
                                type="button"
                                className="wm-guided-confirm"
                                aria-pressed={confirmed[question.id] === true}
                                onClick={() => toggleConfirmed(question.id)}
                              >
                                {confirmed[question.id] === true ? "Confirmed" : "Confirm with customer"}
                              </button>
                            )}
                          </li>
                        );
                      })}
                  </ul>
                )}
              </div>
            )}
          </section>
  );
}
