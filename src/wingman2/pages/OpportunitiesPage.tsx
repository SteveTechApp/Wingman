import { lazy, Suspense, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { routeCatalogByKey } from "../app/routeCatalog";
import { useUiMode } from "../data/uiMode";
import { WALL_ENTRY_NAME } from "../lib/wallEntry";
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
  const [resumeBuilder] = useState(() => ["projectId", "edit", "resume"].some(key => params.has(key)));
  useEffect(() => { if (resumeBuilder && !interview) setMode("unguided"); }, [resumeBuilder, interview, setMode]);
  useEffect(() => { if (expert) setMode("unguided"); }, [expert, setMode]);
  return <>
    {isGuided && <nav className="wm-discovery-entry-actions wm-ui-card flex flex-wrap gap-2 p-3" aria-label="Start with a product or discover a room">
      <span className="wm-ui-button wm-ui-button-primary" aria-current="page">Build a room</span>
      <Link className="wm-ui-button wm-ui-button-secondary" to={routeCatalogByKey.productFinder.path}>Find one product</Link>
      <Link className="wm-ui-button wm-ui-button-secondary" to={routeCatalogByKey.templates.path}>Start from a room template</Link>
      {/* Named as the entry names itself, like every other starting point here
          that opens the wall page: a rep who follows it lands on that name. */}
      <Link className="wm-ui-button wm-ui-button-secondary" to={routeCatalogByKey.videowall.path}>{WALL_ENTRY_NAME}</Link>
      <Link className="wm-ui-button wm-ui-button-secondary" to={routeCatalogByKey.callCoach.path}>Prepare a conversation</Link>
    </nav>}
    <DiscoveryPage roomBuilder />
  </>;
}
