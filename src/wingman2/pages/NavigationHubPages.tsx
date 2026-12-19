import { ArrowRight } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { lazy, Suspense, useEffect } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { routeCatalogByKey, type WingmanRouteKey } from "../app/routeCatalog";
import { HubCardArt, type HubCardArtKind } from "../components/HubCardArt";
import {
  canonicalWorkflowForRoute,
  installWorkflowAbandonmentTracking,
  type CanonicalWorkflowId,
  workflowTelemetry,
} from "../features/navigation";
import { SalesHelperPage } from "./SalesHelperPage";

const ProductCatalogueView = lazy(() => import("./CatalogBrowserPage").then((module) => ({ default: module.CatalogBrowserPage })));
const ProductFamiliesView = lazy(() => import("./ProductFamilyPage").then((module) => ({ default: module.ProductFamilyPage })));
const ProductCallCardsView = lazy(() => import("./ProductCallCardsPage"));
const ProductPositioningView = lazy(() => import("./ProductPitchPage").then((module) => ({ default: module.ProductPitchPage })));

function ProductWorkspaceMode({ view }: { view: string }) {
  const Page = view === "catalogue" ? ProductCatalogueView : view === "families" ? ProductFamiliesView : view === "call-cards" ? ProductCallCardsView : ProductPositioningView;
  return <Suspense fallback={<div className="wm-ui-card p-6">Loading Product Workspace…</div>}><Page /></Suspense>;
}
type PolishAccent = "aqua" | "blue" | "violet" | "magenta" | "amber" | "green";

export type HubAction = {
  title: string;
  intent: string;
  to: string;
  action: string;
  icon: LucideIcon;
  accent: PolishAccent;
  note?: string;
  linkLabel?: string;
  art?: HubCardArtKind;
  routeKey: WingmanRouteKey;
};

type RouteActionOptions = {
  note?: string;
  accent?: PolishAccent;
  linkLabel?: string;
  art?: HubCardArtKind;
};

export function routeAction(
  routeKey: WingmanRouteKey,
  title: string,
  intent: string,
  action: string,
  options: RouteActionOptions = {},
): HubAction {
  return {
    title,
    intent,
    action,
    note: options.note,
    linkLabel: options.linkLabel,
    accent: options.accent ?? "aqua",
    icon: routeCatalogByKey[routeKey].icon,
    to: routeCatalogByKey[routeKey].path,
    art: options.art,
    routeKey,
  };
}

export function HubCard({ item, workflowId }: { item: HubAction; workflowId?: CanonicalWorkflowId }) {
  const Icon = item.icon;
  const destinationWorkflowId = canonicalWorkflowForRoute(item.routeKey);

  return (
    <Link
      to={item.to}
      className={`wm-sh-choice-card wm-polish-card wm-polish-${item.accent}`}
      aria-label={`Open ${item.title} in Wingman`}
      onClick={() => {
        const selectedWorkflowId = workflowId ?? destinationWorkflowId;
        if (selectedWorkflowId) {
          workflowTelemetry.handoff(selectedWorkflowId, {
            destinationRoute: item.routeKey,
            source: "hub-card",
          });
          workflowTelemetry.complete(selectedWorkflowId, {
            destinationRoute: item.routeKey,
            completion: "hub-handoff",
          });
        }
      }}
    >
      <span className="wm-polish-card-icon" aria-hidden="true">
        <Icon />
      </span>

      <span className="wm-sh-choice-content wm-polish-card-copy">
        
        <span className="wm-sh-choice-title wm-polish-card-title">{item.title}</span>
        <span className="wm-sh-choice-body wm-polish-card-body">{item.intent}</span>
        
        <span className="wm-sh-choice-action wm-polish-card-link">
          {item.linkLabel ?? "Open in Wingman"}
          <ArrowRight aria-hidden="true" />
        </span>
      </span>

      <span
        className={`wm-polish-card-art${item.art ? ` wm-polish-card-art-${item.art}` : ""}`}
        aria-hidden="true"
      >
        {item.art ? <HubCardArt kind={item.art} /> : <Icon />}
      </span>
    </Link>
  );
}

export function CallCoachPage() {
  useEffect(() => {
    installWorkflowAbandonmentTracking();
    workflowTelemetry.start("sales-conversation", { entryRoute: "callCoach" });
  }, []);

  return <SalesHelperPage />;
}

export function ProductsPage() {
  const [searchParams] = useSearchParams();
  const view = searchParams.get("view");
  const activeView = view === "focused" ? "call-cards"
    : view === "expert" ? "positioning"
    : view && ["catalogue", "families", "call-cards", "positioning"].includes(view)
      ? view
    : searchParams.has("sku") ? "positioning" : "catalogue";
  return <ProductWorkspaceMode view={activeView} />;
}
