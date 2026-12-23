import { lazy, Suspense } from "react";
import { useSearchParams } from "react-router-dom";
import CompetitorComparePage from "./ComparePageNew.advanced";
import "../styles/wingman-route-compare.css";

const BattleCardsPage = lazy(() => import("./BattleCardsPage"));

export function ComparePageNew() {
  const [searchParams] = useSearchParams();
  return searchParams.get("mode") === "battle-cards" ? (
    <Suspense fallback={null}>
      <BattleCardsPage />
    </Suspense>
  ) : (
    <CompetitorComparePage />
  );
}

export default ComparePageNew;
