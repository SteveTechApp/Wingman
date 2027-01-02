import { useLocation } from "react-router-dom";
import { readMatrixCount } from "./productFinderMatrix";
import type { getFinderWorkflowQuestions } from "./productFinderWorkflows";
import { createContext, useContext, useEffect, useState } from "react";
import type { FinderStage } from "./ProductFinderChrome";
import type { FinderConnection, FinderNeed } from "./productFinderRanking";
import type { SplitterAnswers } from "./productFinderSplitter";
import type { FinderFeatureAnswers } from "./productFinderFeatures";

export type FinderSelections = {
  need: FinderNeed | null;
  connections: FinderConnection[];
  workflowAnswers: Record<string, string>;
  workflowIndex: number;
  narrowHistory: string[];
  stage: FinderStage;
  splitterAnswers: SplitterAnswers;
  featureAnswers: FinderFeatureAnswers;
};

export const FinderHistory = createContext<Map<string, FinderSelections> | null>(null);

export function useFinderHistory() {
  const { key, state: handoff } = useLocation();
  const recentSearches = useContext(FinderHistory);
  const saved = recentSearches?.get(key);
  const fromIngest = handoff?.presentationFromIngest === true;
  const [need, setNeed] = useState<FinderNeed | null>(saved?.need ?? (fromIngest ? "present" : null));
  const [connections, setConnections] = useState<FinderConnection[]>(saved?.connections ?? []);
  const [workflowAnswers, setWorkflowAnswers] = useState<Record<string, string>>(saved?.workflowAnswers ?? {});
  const [workflowIndex, setWorkflowIndex] = useState(saved?.workflowIndex ?? 0);
  const [narrowHistory, setNarrowHistory] = useState<string[]>(saved?.narrowHistory ?? []);
  const [stage, setStage] = useState<FinderStage>(saved?.stage ?? (fromIngest ? "workflow" : "function"));
  const [splitterAnswers, setSplitterAnswers] = useState<SplitterAnswers>(saved?.splitterAnswers ?? {});
  const [featureAnswers, setFeatureAnswers] = useState<FinderFeatureAnswers>(saved?.featureAnswers ?? {});
  useEffect(() => {
    if (!recentSearches) return;
    recentSearches.set(key, { need, connections, workflowAnswers, workflowIndex, narrowHistory, stage, splitterAnswers, featureAnswers });
    if (recentSearches.size > 12) recentSearches.delete(recentSearches.keys().next().value!);
  }, [recentSearches, key, need, connections, workflowAnswers, workflowIndex, narrowHistory, stage, splitterAnswers, featureAnswers]);
  return { handoff, fromIngest, need, setNeed, connections, setConnections, workflowAnswers, setWorkflowAnswers, workflowIndex, setWorkflowIndex, narrowHistory, setNarrowHistory, stage, setStage, splitterAnswers, setSplitterAnswers, featureAnswers, setFeatureAnswers };
}

export function summarizeWorkflow(workflowQuestions: ReturnType<typeof getFinderWorkflowQuestions>, workflowAnswers: Record<string, string>) {
  return workflowQuestions.flatMap((question) => {
    const answer = workflowAnswers[question.id];
    return [
      ...question.options.filter((option) => option.id === answer).map((option) => option.label),
      ...(question.counts ?? []).flatMap(({ id, label }) => {
        const count = readMatrixCount(workflowAnswers[id]);
        return count ? [`${label} ${count}`] : [];
      }),
    ];
  });
}
