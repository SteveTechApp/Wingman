import type { Dispatch, SetStateAction } from "react";
import { ArrowRight, ChevronLeft, Languages, Mic, MicOff, Volume1, Volume2, VolumeX } from "lucide-react";
import {
  normalizeInterviewLang,
  SPOKEN_LANGUAGE_OPTIONS,
  type InterviewLangId,
} from "./discoveryGuidedInterviewI18n";

type Props = {
  safeIndex: number;
  answeredThisQuestion: boolean;
  onBack: () => void;
  onSkip: () => void;
  onExit: () => void;
  onAdvance: () => void;
  ttsSupported: boolean;
  onSpeak: () => void;
  listening: boolean;
  onToggleListening: () => void;
  autoSpeak: boolean;
  setAutoSpeak: Dispatch<SetStateAction<boolean>>;
  onPreviewVoice: () => void;
  activeSpeechLang: string;
  activeInterviewLang: InterviewLangId;
  interviewLang: InterviewLangId;
  setSpokenLangOverride: (value: string | null) => void;
  micSupported: boolean;
};

export function DiscoveryGuidedNavigation({
  safeIndex,
  answeredThisQuestion,
  onBack: goBack,
  onSkip: skipQuestion,
  onExit: exitInterview,
  onAdvance: advance,
  ttsSupported,
  onSpeak: speakCurrent,
  listening,
  onToggleListening: beginListening,
  autoSpeak,
  setAutoSpeak,
  onPreviewVoice: previewVoice,
  activeSpeechLang,
  activeInterviewLang,
  interviewLang,
  setSpokenLangOverride,
  micSupported,
}: Props) {
  return (
          <nav className="wm-guided-navigation" aria-label="Interview navigation">
            <div className="wm-guided-navigation-row">
              <div className="wm-guided-tools">
                {safeIndex > 0 && (
                  <button type="button" onClick={goBack} className="wm-guided-chip">
                    <ChevronLeft />
                    Previous question
                  </button>
                )}
                <button type="button" onClick={skipQuestion} className="wm-guided-chip">
                  Skip for now
                </button>
                <button type="button" onClick={exitInterview} className="wm-guided-chip">
                  Exit to standard questions
                </button>
              </div>
              <button
                type="button"
                onClick={advance}
                className={answeredThisQuestion
                  ? "wm-ui-button wm-ui-button-primary wm-guided-next"
                  : "wm-ui-button wm-ui-button-secondary wm-guided-next"}
              >
                Next question
                <ArrowRight />
              </button>
            </div>
            <div className="wm-guided-tools wm-guided-voice-settings" role="group" aria-label="Voice controls">
              {ttsSupported && (
                <button type="button" onClick={speakCurrent} className="wm-guided-chip">
                  <Volume2 />
                  Read question
                </button>
              )}
              <button
                type="button"
                onClick={beginListening}
                aria-pressed={listening}
                className={listening ? "wm-guided-mic is-listening" : "wm-guided-chip"}
              >
                {listening ? <MicOff /> : <Mic />}
                {listening ? "Listening — tap to stop" : "Open mic — answer by voice"}
              </button>
              {ttsSupported && (
                <button
                  type="button"
                  onClick={() => setAutoSpeak((current) => !current)}
                  className={autoSpeak ? "wm-guided-chip is-active" : "wm-guided-chip"}
                  aria-pressed={autoSpeak}
                  title={autoSpeak ? "Wingman reads each question aloud" : "Questions are not read aloud"}
                >
                  {autoSpeak ? <Volume2 /> : <VolumeX />}
                  {autoSpeak ? "Speak on" : "Speak off"}
                </button>
              )}
              {ttsSupported && (
                <button
                  type="button"
                  onClick={previewVoice}
                  className="wm-guided-chip"
                  title={`Hear the voice for ${activeSpeechLang}`}
                >
                  <Volume1 />
                  Preview voice
                </button>
              )}
              {ttsSupported && (
                <label
                  className="wm-guided-chip"
                  title="Spoken language for this call — the profile capture language is unchanged"
                >
                  <Languages />
                  <span>Speak in</span>
                  <select
                    value={activeInterviewLang}
                    onChange={(event) => {
                      const next = event.target.value;
                      // Selecting the profile language clears the override so the
                      // stored profile stays the source of truth.
                      setSpokenLangOverride(
                        normalizeInterviewLang(next) === interviewLang ? null : next,
                      );
                    }}
                    aria-label="Spoken language"
                  >
                    {SPOKEN_LANGUAGE_OPTIONS.map((option) => (
                      <option key={option.lang} value={option.lang}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>
            {!micSupported && (
              <p className="wm-guided-warning">
                Voice capture needs Chrome or Edge.
              </p>
            )}
          </nav>
  );
}
