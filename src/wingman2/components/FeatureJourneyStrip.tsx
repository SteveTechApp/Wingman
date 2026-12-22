import { lazy, Suspense, useState } from "react";
import type { WingmanRouteKey } from "../app/routeCatalog";
import type { FeatureJourneyContext } from "../features/navigation";
import { hasFeatureJourneyRoute } from "../lib/featureJourneyRoutes";

const FeatureJourneyActions = lazy(() =>
  import("./FeatureJourneyActions").then((module) => ({ default: module.FeatureJourneyActions })),
);

export function FeatureJourneyStrip({ routeKey, context = {} }: { routeKey: WingmanRouteKey; context?: FeatureJourneyContext }) {
  const [opened, setOpened] = useState(false);
  if (!hasFeatureJourneyRoute(routeKey)) return null;

  return <details
    className="wm-feature-journey"
    aria-label="Useful next tools"
    onToggle={(event) => {
      if (event.currentTarget.open) setOpened(true);
    }}
  >
    <summary>More tools</summary>
    {opened ? (
      <Suspense fallback={null}>
        <FeatureJourneyActions routeKey={routeKey} context={context} />
      </Suspense>
    ) : null}
  </details>;
}
