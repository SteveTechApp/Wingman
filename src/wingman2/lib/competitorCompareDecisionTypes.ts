import type { ProductTechnologyProfile } from "../types/technologyProfile";
import type { CompareSpecFacts } from "./compareSpecFacts";

export type CompareDecisionOutcome = "GOOD MATCH" | "PARTIAL MATCH" | "NO MATCH" | "VERIFY";

export type CompareRequirementTier = "necessary" | "conditional" | "beneficial";
export type CompareRequirementStatus = "meets" | "exceeds" | "fails" | "unknown" | "not-applicable";

export type CompareRequirementAssessment = {
  key: string;
  label: string;
  tier: CompareRequirementTier;
  status: CompareRequirementStatus;
  competitorValue: string;
  wyrestormValue: string;
  evidence: string;
};

export type { CompareSpecFacts } from "./compareSpecFacts";

export type CompareDecisionProfile = {
  sku?: string;
  title?: string;
  domain?: string;
  role?: string;
  transport?: string;
  technology?: ProductTechnologyProfile;
  inputCount?: number;
  outputCount?: number;
  maxResolution?: string;
  audioOnly?: boolean;
  chroma?: string;
  latency?: string;
  features?: Record<string, boolean | undefined>;
  specs?: CompareSpecFacts;
  sourceUrl?: string;
  sourceTier?: "verified-profile" | "official-structured" | "text-inferred" | "missing";
  sourceLabel?: string;
  profileEvidence?: string[];
  profileWarnings?: string[];
  specTier?: string;
  readiness?: string;
  /**
   * Whether this product operates on its own. `false` means it is one component
   * of a larger system - see `systemRequirements` for what else is needed. Used
   * to stop a single SKU being positioned as a one-box replacement for a
   * competitor's complete system.
   */
  standalone?: boolean;
  systemRequirements?: string[];
};

export type CompareDecisionInput = {
  competitor: CompareDecisionProfile;
  wyrestorm: CompareDecisionProfile;
  score?: number;
  evidence?: string[];
  warnings?: string[];
};

export type CompareDecisionResult = {
  outcome: CompareDecisionOutcome;
  confidence: number;
  blockers: string[];
  gaps: string[];
  matches: string[];
  verify: string[];
  summary: string;
  nextAction: string;
  /**
   * Concrete evidence steps that would raise the verdict. Empty for a
   * GOOD MATCH; names the blocking differences for NO MATCH, and the missing
   * requirements or tier upgrades for VERIFY/PARTIAL MATCH.
   */
  raiseVerdict: string[];
  /**
   * What else the WyreStorm candidate needs to operate as a system (empty when
   * it works standalone). Surfaced so a single component is never presented as a
   * one-box replacement for a competitor's complete system.
   */
  systemRequirements: string[];
  /** Structured proof used by the UI to separate essentials from advantages. */
  requirements: CompareRequirementAssessment[];
  necessaryCoverage: { confirmed: number; total: number; unknown: number; failed: number };
  evidenceCompleteness: number;
  solutionType: "direct-equivalent" | "qualified-alternative" | "architecture-alternative" | "insufficient-evidence" | "no-match";
};
