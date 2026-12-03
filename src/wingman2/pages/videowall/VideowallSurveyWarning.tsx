import { wallSurveyGapHeadline, wallSurveyGapLinkText, type WallSurveyGap } from "../../lib/wallSurvey";
import type { WallRequirements } from "../../lib/videowallOptions";

export function VideowallSurveyWarning({ gaps, linkCount, requirements }: {
  gaps: WallSurveyGap[];
  linkCount: number;
  requirements: WallRequirements;
}) {
  const surveyStarted = requirements.surveyReview
    || Object.keys(requirements.measuredRuns ?? {}).length > 0
    || Object.values(requirements.displayMounts ?? {}).some(Boolean)
    || Object.values(requirements.linkDetails ?? {}).some((detail) => Object.values(detail).some(Boolean));
  if (!gaps.length || !surveyStarted) return null;

  return (
    <div className="vw-builder-warning" role="alert" data-testid="videowall-survey-gaps">
      <p><strong>Survey incomplete.</strong> {wallSurveyGapHeadline(gaps, linkCount)}</p>
      <ul>
        {gaps.map((gap) => <li key={gap.id}>{wallSurveyGapLinkText(gap)}</li>)}
      </ul>
      <p>Record the missing cells in the transport table before this design is handed off.</p>
    </div>
  );
}
