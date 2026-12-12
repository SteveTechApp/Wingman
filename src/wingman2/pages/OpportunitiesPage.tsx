import { lazy, Suspense, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { routeCatalogByKey, SIMPLIFIED_DISCOVERY_LABEL } from "../app/routeCatalog";
import { useUiMode } from "../data/uiMode";
import { DiscoveryPage } from "./DiscoveryPage";

const DiscoveryDrawingReview = lazy(() => import("./discovery/DiscoveryDrawingReview"));

export function OpportunitiesPage() {
  const [params] = useSearchParams();
  return params.get("view") === "drawings"
    ? <Suspense fallback={<p className="wm-ui-copy">Loading Discovery drawings…</p>}><DiscoveryDrawingReview /></Suspense>
    : <OpportunitiesCapture />;
}

function OpportunitiesCapture() {
  const { isGuided, setMode } = useUiMode();
  const [params] = useSearchParams();
  const expert = params.get("expert") === "1";
  const interview = params.get("interview") === "1";
  const purposeResume = params.get("roomFlow") === "purpose";
  const [resumeBuilder] = useState(() => ["projectId", "edit", "resume"].some(key => params.has(key)));
  useEffect(() => { if (resumeBuilder && !interview && !purposeResume) setMode("unguided");
  }, [resumeBuilder, interview, purposeResume, setMode]);
  useEffect(() => { if (expert) setMode("unguided"); }, [expert, setMode]);
  return <>
    {isGuided && <nav className="wm-discovery-entry-actions wm-ui-card flex flex-wrap gap-2 p-3" aria-label="What are you helping the customer with?">
      <span className="wm-ui-button wm-ui-button-primary" aria-current="page">{SIMPLIFIED_DISCOVERY_LABEL}</span>
      <Link className="wm-ui-button wm-ui-button-secondary" to={routeCatalogByKey.productFinder.path}>Find a product for a job</Link>
      <Link className="wm-ui-button wm-ui-button-secondary" to={routeCatalogByKey.templates.path}>Browse template library</Link>
    </nav>}
    <DiscoveryPage roomBuilder />
  </>;
}
