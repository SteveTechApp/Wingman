import { useEffect, useMemo } from "react";
import { updateStoredProject } from "../../features/projects";
import type { StoredProject } from "../../features/projects/model/projectTypes";
import { buildRecommendationEvidence } from "../../lib/recommendationEvidence";

/** Keeps project recommendation evidence current and replaces stale saved copies. */
export function useProjectRecommendationEvidence(project: StoredProject | null) {
  const savedRecommendationEvidence = project
    ? project.recommendationEvidence ?? project.discoveryBrief?.recommendationEvidence ?? null
    : null;
  const recommendationEvidence = useMemo(() => {
    if (!project) return null;
    if (savedRecommendationEvidence && !savedRecommendationEvidence.stale) return savedRecommendationEvidence;
    return buildRecommendationEvidence({
      source: savedRecommendationEvidence?.source ?? "Project Detail",
      project,
      discoveryBrief: project.discoveryBrief,
      product: project.productSelections?.[0] ?? null,
      compare: project.compareRuns?.[0] ?? null,
    });
  }, [project, savedRecommendationEvidence]);

  // Recompute stale saved evidence from the current brief and governed product
  // data, then write the refreshed result back so the saved panel stops
  // explaining an old answer or an old SKU record.
  useEffect(() => {
    if (!project || !recommendationEvidence) return;
    const briefStale = Boolean(project.discoveryBrief?.recommendationEvidence?.stale);
    const projectStale = Boolean(project.recommendationEvidence?.stale);
    if (!briefStale && !projectStale) return;
    updateStoredProject(project.id, (current) => ({
      ...current,
      recommendationEvidence,
      discoveryBrief: current.discoveryBrief && current.discoveryBrief.recommendationEvidence?.stale
        ? {
            ...current.discoveryBrief,
            recommendationEvidence,
            quoteSafetyStatus: recommendationEvidence.quoteSafetyStatus,
          }
        : current.discoveryBrief,
      updated: "Just now",
      updatedAt: new Date().toISOString(),
    }));
  }, [project, recommendationEvidence]);

  return recommendationEvidence;
}
