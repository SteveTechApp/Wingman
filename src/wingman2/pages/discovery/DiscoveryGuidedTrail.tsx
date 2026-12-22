import type { Dispatch, SetStateAction } from "react";
import { ChevronDown, ListChecks } from "lucide-react";
import { hasFocusedAnswer } from "./DiscoveryInputQuestion";
import { getOptionLabel } from "./discoveryAnswerUtils";
import { translateInterviewQuestion, type InterviewLangId } from "./discoveryGuidedInterviewI18n";
import type { DiscoveryRoomGuide } from "./discoveryRoomGuide";
import { plainDiscoveryQuestion, plainQuestionShortLabel } from "./discoveryPlainLanguage";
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
  roomGuide?: DiscoveryRoomGuide;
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
  roomGuide,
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
                Answers so far ({answeredCount})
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
                    No answers yet. Answer the first question to begin.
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
                        const plainQuestion = plainDiscoveryQuestion(question, roomGuide);
                        const localized = translateInterviewQuestion(plainQuestion, activeInterviewLang);
                        const localizedDiffers = localized.question !== plainQuestion.question;
                        return (
                          <li key={question.id} className="wm-guided-trail-row">
                            <div className="wm-guided-trail-copy">
                              <p>
                                <strong>{plainQuestionShortLabel(question)}</strong>
                                <span>
                                  {hasFocusedAnswer(answers, question.id)
                                    ? getOptionLabel(plainQuestion, answers[question.id], application)
                                    : "Note only"}
                                  {notes[question.id]?.trim()
                                    ? ` — ${notes[question.id].trim()}`
                                    : ""}
                                </span>
                              </p>
                              {localizedDiffers && (
                                <p lang={activeSpeechLang} className="wm-guided-stem">
                                  {plainQuestion.question} — {localized.question}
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
