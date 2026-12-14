import { useEffect, useRef, useState } from "react";
import { runCompetitorMatch, WingmanApiError, type CompetitorMatchResponse } from "../../api/wingmanApi";
import type { LiveCompetitorResearchStatus } from "../../lib/liveCompetitorResearch";
import { liveLookupFailed, liveLookupPlan, liveLookupSettled } from "./compareRunLookup";

export function useCompareLiveLookup({
  onResults, hasCompared, requestLiveLookup, effectiveBrand, competitorInput, preferLive, liveResearchAttempt,
}: {
  onResults: boolean;
  hasCompared: boolean;
  requestLiveLookup: boolean;
  effectiveBrand: string;
  competitorInput: string;
  preferLive: boolean;
  liveResearchAttempt: number;
}) {
  const [liveResearchStatus, setLiveResearchStatus] = useState<LiveCompetitorResearchStatus>("idle");
  const [liveResearchResult, setLiveResearchResult] = useState<CompetitorMatchResponse | null>(null);
  const [liveResearchError, setLiveResearchError] = useState("");
  const [liveResearchNeedsSignIn, setLiveResearchNeedsSignIn] = useState(false);
  const liveResearchSequence = useRef(0);

  useEffect(() => {
    const sequence = ++liveResearchSequence.current;
    setLiveResearchNeedsSignIn(false);
    const plan = liveLookupPlan({
      onResults,
      hasCompared,
      requestLiveLookup,
      manufacturer: effectiveBrand,
      sku: competitorInput,
    });

    if (!plan.run) {
      setLiveResearchStatus("idle");
      setLiveResearchResult(null);
      setLiveResearchError("");
      return;
    }

    let cancelled = false;
    setLiveResearchStatus("loading");
    setLiveResearchResult(null);
    setLiveResearchError("");

    runCompetitorMatch(preferLive ? { ...plan.request, preferLive: true } : plan.request)
      .then((response) => {
        if (cancelled || sequence !== liveResearchSequence.current) return;
        const outcome = liveLookupSettled(response);
        setLiveResearchResult(outcome.result);
        setLiveResearchStatus(outcome.status);
        setLiveResearchError(outcome.error);
      })
      .catch((error) => {
        if (cancelled || sequence !== liveResearchSequence.current) return;
        setLiveResearchNeedsSignIn(error instanceof WingmanApiError && error.status === 401);
        const outcome = liveLookupFailed(error);
        setLiveResearchResult(outcome.result);
        setLiveResearchStatus(outcome.status);
        setLiveResearchError(outcome.error);
      });

    return () => {
      cancelled = true;
    };
  }, [
    onResults,
    competitorInput,
    effectiveBrand,
    hasCompared,
    liveResearchAttempt,
    preferLive,
    requestLiveLookup,
  ]);

  function resetLiveResearch() {
    setLiveResearchStatus("idle");
    setLiveResearchResult(null);
    setLiveResearchError("");
  }

  return { liveResearchStatus, liveResearchResult, liveResearchError, liveResearchNeedsSignIn, resetLiveResearch };
}
