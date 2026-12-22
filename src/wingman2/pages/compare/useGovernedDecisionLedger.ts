import { useEffect, useMemo, useState } from "react";
import { fetchApprovedCompetitorDecisions } from "../../api/wingmanApi";
import {
  isApprovedCompetitorDecision,
  mergeApprovedLedgerDecisions,
  readCompetitorMatchDecisionLedger,
  type CompetitorMatchDecision,
} from "../../lib/competitorMatchDecisionLedger";

export type GovernedLedgerStatus = "loading" | "ready" | "unavailable";

function matchesCompetitor(
  decision: CompetitorMatchDecision,
  manufacturer: string,
  competitorSku: string,
): boolean {
  return (
    decision.competitorManufacturer.trim().toLowerCase() ===
      manufacturer.trim().toLowerCase() &&
    decision.competitorSku.trim().toUpperCase() ===
      competitorSku.trim().toUpperCase()
  );
}

/**
 * The approved decision that governs the live Compare result.
 *
 * Only an approved server row can govern live matching. Browser-local entries
 * are pending review notes for display and never become approval authority,
 * even when the server ledger cannot be reached.
 */
export function useGovernedDecisionLedger({
  manufacturer,
  competitorSku,
  decisionRevision,
}: {
  manufacturer: string;
  competitorSku: string;
  decisionRevision: number;
}) {
  const [approvedLedgerDecisions, setApprovedLedgerDecisions] = useState<
    CompetitorMatchDecision[]
  >([]);
  const [, setStatus] = useState<GovernedLedgerStatus>("loading");

  useEffect(() => {
    let cancelled = false;
    const fallback = () => {
      if (!cancelled) {
        setStatus((current) => (current === "ready" ? current : "unavailable"));
      }
    };

    fetchApprovedCompetitorDecisions()
      .then((response) => {
        if (cancelled) return;
        if (response.ok) {
          setApprovedLedgerDecisions(response.decisions ?? []);
          setStatus("ready");
        } else {
          fallback();
        }
      })
      .catch(fallback);

    return () => {
      cancelled = true;
    };
  }, [decisionRevision]);

  const effectiveLedger = useMemo(() => {
    // decisionRevision forces a fresh local read after a decision is saved.
    void decisionRevision;
    if (typeof window === "undefined") return null;
    return mergeApprovedLedgerDecisions(
      readCompetitorMatchDecisionLedger(window.localStorage),
      approvedLedgerDecisions,
    );
  }, [approvedLedgerDecisions, decisionRevision]);

  const serverApprovedDecision = useMemo(() => {
    if (!competitorSku.trim()) return null;
    return (
      approvedLedgerDecisions.find(
        (decision) =>
          isApprovedCompetitorDecision(decision) &&
          matchesCompetitor(decision, manufacturer, competitorSku),
      ) ?? null
    );
  }, [approvedLedgerDecisions, competitorSku, manufacturer]);

  const governedDecision = useMemo(() => {
    if (!competitorSku.trim()) return null;
    return serverApprovedDecision;
  }, [serverApprovedDecision, competitorSku]);

  const displayedDecision = useMemo(() => {
    if (!effectiveLedger || !competitorSku.trim()) return null;
    return (
      effectiveLedger.decisions.find((decision) =>
        matchesCompetitor(decision, manufacturer, competitorSku),
      ) ?? null
    );
  }, [effectiveLedger, manufacturer, competitorSku]);

  return {
    governedDecision,
    displayedDecision,
    serverApprovedDecision,
  };
}
