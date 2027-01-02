import { FinderHistory, type FinderSelections } from "../pages/productFinder/finderHistory";
import { isDiscoveryResolveFollowUp } from "../lib/discoveryResume";
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Database, Menu, Plus, X, CheckCircle } from "lucide-react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useUiMode } from "../data/uiMode";
import {
  HELP_CONTROL_ARIA_LABEL,
  HELP_CONTROL_LABEL,
  HELP_CONTROL_TITLE,
  NAVIGATION_CLOSE_LABEL,
  NAVIGATION_MENU_LABEL,
  NAVIGATION_OPEN_LABEL,
} from "../app/appLabels";

import {
  consolidatedPrimaryNavKeys,
  guidedRouteLabel,
  primarySectionForRoute,
  routeByPath,
  routeCatalog,
  routeCatalogByKey,
  SIMPLIFIED_DISCOVERY_LABEL,
  type WingmanRouteKey,
} from "../app/routeCatalog";
import { UiModeToggle } from "../components/UiModeToggle";
import { WingmanGuruLauncher } from "../components/WingmanGuruLauncher";
import { WingmanViewportFitControl } from "../components/WingmanViewportFitControl";
import type { StoredProject } from "../features/projects";
import { useWingmanLanguage } from "../data/wingmanLanguage";
import { PROJECT_STORE_EVENT } from "../lib/projectStoreEvents";
import wingmanBrandLogo from "../../assets/branding/wingman-brand-logo.png";
import { getWingmanSession, type WingmanWorkspaceSession } from "../api/wingmanApi";

// The floating Guru button has a drag engine, and the drawer is heavy, so
// both stay in a lazy chunk out of the eager app-core bundle.
const WingmanGuruFab = lazy(() => import("../components/WingmanGuruFab"));
const WingmanGuruDrawer = lazy(() => import("../components/WingmanGuruDrawer"));
const DiscoveryWorkflowLinks = lazy(() => import("./DiscoveryWorkflowLinks"));
const FeatureJourneyStrip = lazy(() =>
  import("../components/FeatureJourneyStrip").then((module) => ({ default: module.FeatureJourneyStrip })),
);

// The shell only reads a small slice of the project store. Keep its command
// modules and heavy codecs out of the eager bundle by loading the public facade
// on demand; the first shell render restores the slice and every route that
// needs the full store fetches the same on-demand chunk.
type ProjectShellStore = typeof import("../features/projects");
let projectShellStorePromise: Promise<ProjectShellStore> | null = null;

function loadProjectShellStore(): Promise<ProjectShellStore> {
  if (!projectShellStorePromise) {
    projectShellStorePromise = import("../features/projects").catch((error) => {
      projectShellStorePromise = null;
      throw error;
    });
  }
  return projectShellStorePromise;
}

function useShellProjectStore() {
  const [projects, setProjects] = useState<StoredProject[]>([]);
  const [currentProject, setCurrentProject] = useState<StoredProject | null>(null);

  useEffect(() => {
    let active = true;
    let detach: (() => void) | null = null;

    void loadProjectShellStore()
      .then((store) => {
        if (!active) return;
        const refresh = () => {
          const snapshot = store.readProjectStore();
          setProjects(snapshot.projects);
          setCurrentProject(store.getCurrentWorkflowProject(snapshot) ?? null);
        };
        refresh();
        window.addEventListener(PROJECT_STORE_EVENT, refresh);
        window.addEventListener("storage", refresh);
        detach = () => {
          window.removeEventListener(PROJECT_STORE_EVENT, refresh);
          window.removeEventListener("storage", refresh);
        };
        store.hydrateProjectStoreFromBackend().catch((error) => {
          console.error("[wingman] projectStore: hydrateProjectStoreFromBackend failed", error);
        });
      })
      .catch((error) => {
        console.error("[wingman] projectStore: load failed", error);
      });

    return () => {
      active = false;
      detach?.();
    };
  }, []);

  return { projects, currentProject };
}

type AppShellProps = {
  children?: ReactNode;
};

type GuruSupportCue = {
  label: string;
  summary: string;
  prompts: string[];
};

const routeClassNames = routeCatalog.map((route) => `wm-route-${route.segment}`);
const navigationPanelId = "wingman-navigation-panel";

const storedProjectKeys = [
  "wingman-current-project",
  "wingman-current-project-id",
  "wingman-active-project",
  "wingman-active-project-id",
  "wingman-project-context",
  "wingman-workflow-context",
  "wingman-discovery-brief",
  "wingman-proposal-draft",
];

const transientStoragePrefixes = [
  "wingman-current-",
  "wingman-active-",
  "wingman-workflow-",
  "wingman-discovery-",
  "wingman-proposal-draft",
  "wingman-room-draft",
  "wingman-brief-draft",
];

const preservedStorageKeys = [
  "wingman-project-store-v1",
  "wingman-project-product-selections-v1",
  "wingman-guru-local-memory-v1",
  "wingman-guru-glossary-v1",
];

function shouldRemoveTransientKey(key: string) {
  if (storedProjectKeys.includes(key)) {
    return true;
  }

  if (preservedStorageKeys.includes(key)) {
    return false;
  }

  return transientStoragePrefixes.some((prefix) => key.startsWith(prefix));
}

function removeTransientStorage(storage: Storage) {
  const keys = Array.from({ length: storage.length }, (_, index) => storage.key(index)).filter(
    (key): key is string => Boolean(key),
  );

  keys.forEach((key) => {
    if (shouldRemoveTransientKey(key)) {
      storage.removeItem(key);
    }
  });
}

async function clearStoredProjectContext() {
  if (typeof window === "undefined") {
    return;
  }

  removeTransientStorage(window.localStorage);
  removeTransientStorage(window.sessionStorage);
  try {
    const store = await loadProjectShellStore();
    store.clearActiveProject();
  } catch (error) {
    console.error("[wingman] projectStore: clear failed", error);
  }

  window.dispatchEvent(new CustomEvent("wingman:project-context-cleared"));
  window.dispatchEvent(new CustomEvent("wingman:page-reset-requested"));
}

function resetMainScrollPosition() {
  if (typeof window === "undefined") {
    return;
  }

  const main = window.document.querySelector(".wingman-app-main");

  if (main instanceof HTMLElement) {
    main.scrollTo({ top: 0, left: 0, behavior: "auto" });
  }
}

function navDisplayLabel(key: WingmanRouteKey, navLabel: string) {
  const compactLabels: Partial<Record<WingmanRouteKey, string>> = {
    profile: "Settings",
  };

  return compactLabels[key] ?? navLabel;
}

const GURU_SUPPORT_BY_ROUTE: Partial<Record<WingmanRouteKey, GuruSupportCue>> = {
  discovery: {
    label: "Discovery help ready",
    summary: "Guru can help turn messy customer language into room purpose, signal flow, distance, USB and quote-risk questions.",
    prompts: [
      "Help me turn this customer requirement into a discovery checklist.",
      "What should I confirm before I quote this room?",
      "What architecture questions matter most here?",
    ],
  },
  recommendations: {
    label: "Recommendation guidance ready",
    summary: "Guru can explain what a product actually does in a system, where it fits, and what should be confirmed before it is shortlisted.",
    prompts: [
      "Explain where this WyreStorm product fits in a real system.",
      "What should I avoid saying about this product?",
      "What dependencies should I confirm before adding it to a project?",
    ],
  },
  productFamilies: {
    label: "Architecture help ready",
    summary: "Guru can explain why a family fits, what problem it solves, and what would push the answer toward a different WyreStorm path.",
    prompts: [
      "Explain when I should use this product family.",
      "What customer wording usually points to this architecture?",
      "What would rule this family out?",
    ],
  },
  productPitch: {
    label: "Sales talk-track ready",
    summary: "Guru can help with customer-safe wording, internal caution notes, objections and the next discovery question.",
    prompts: [
      "Give me a safer customer talk track for this product.",
      "What should I not promise yet?",
      "What question should I ask next before quote?",
    ],
  },
  compare: {
    label: "Compare help ready",
    summary: "Guru can explain what the competitor product appears to be, why the WyreStorm direction was chosen, and what still needs checking before quote.",
    prompts: [
      "Explain this competitor product in plain English.",
      "Why did Wingman choose this WyreStorm direction?",
      "What must I confirm before treating this as a replacement?",
    ],
  },
  proposal: {
    label: "Proposal checks ready",
    summary: "Guru can surface assumptions, missing facts, dependency checks and safer wording before the quote leaves the building.",
    prompts: [
      "What assumptions should stay visible in this proposal?",
      "What quote blockers should I call out internally?",
      "Give me a safer external summary for this proposal.",
    ],
  },
  salesHelper: {
    label: "Conversation help ready",
    summary: "Guru can support the current sales conversation with next questions, AV terminology help and commercial framing.",
    prompts: [
      "What should I ask next in this conversation?",
      "Explain this AV term simply for a salesperson.",
      "What product direction should I explore from this requirement?",
    ],
  },
  proposalVisuals: {
    label: "Diagram help ready",
    summary: "Guru can explain what the system diagram means, what assumptions it is making, and what should be verified against the live design.",
    prompts: [
      "Explain this diagram in plain English.",
      "What assumptions is this diagram making?",
      "What should I verify before sharing this drawing?",
    ],
  },
};

export function AppShell({ children }: AppShellProps) {
  const [guruOpen, setGuruOpen] = useState(false);
  const [guruMounted, setGuruMounted] = useState(false);
  const [guruSeedPrompt, setGuruSeedPrompt] = useState<string | null>(null);
  const guruTrigger = useRef<HTMLElement | null>(null);
  const closeGuru = useCallback(() => {
    setGuruOpen(false);
    const trigger = guruTrigger.current;
    guruTrigger.current = null;
    if (!trigger) return;

    const restoreFocus = () => {
      if (trigger.isConnected) {
        trigger.focus({ preventScroll: true });
        return;
      }
      if (trigger.id === "wingman-guru-launcher") {
        document.getElementById("wingman-guru-launcher")?.focus({ preventScroll: true });
      }
    };

    if (trigger.isConnected) {
      restoreFocus();
    } else {
      // The floating launcher unmounts while its drawer is open. Wait for its
      // replacement to render, then return focus to it.
      window.requestAnimationFrame(restoreFocus);
    }
  }, []);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const navButton = useRef<HTMLButtonElement>(null);
  const focusedMenu = useRef<HTMLDivElement>(null);
  const [pageResetVersion, setPageResetVersion] = useState(0);
  const [workspaceSession, setWorkspaceSession] = useState<WingmanWorkspaceSession | null>(null);
  const { projects, currentProject } = useShellProjectStore();
  useEffect(() => {
    if (guruOpen) setGuruMounted(true);
  }, [guruOpen]);
  const location = useLocation();
  const navigate = useNavigate();
  const { uiText } = useWingmanLanguage();

  const activeRoute = useMemo(() => routeByPath(location.pathname), [location.pathname]);
  const { isGuided } = useUiMode();
  const isGuidedHome = isGuided && activeRoute?.key === "dashboard";
  const [finderHistory] = useState(() => new Map<string, FinderSelections>());
  const PageContainer = activeRoute?.key === "discovery" ? "div" : "main";
  const isDataManagerRoute = location.pathname.includes("/admin/data-manager");
  const guidedLabel = isGuided && activeRoute ? guidedRouteLabel(activeRoute.key) : undefined;
  const activeLabel = isDataManagerRoute ? "Data Manager" : guidedLabel ?? activeRoute?.label ?? "Home";
  const activeSummary = isDataManagerRoute ? "Governed product intelligence" : activeRoute?.summary ?? "WyreStorm technical sales workspace.";
  const activeRouteClass = isDataManagerRoute ? "wm-route-data-manager" : activeRoute ? `wm-route-${activeRoute.segment}` : "wm-route-dashboard";
  const guruSupportCue = activeRoute ? GURU_SUPPORT_BY_ROUTE[activeRoute.key] : undefined;
  const guruActivityContext = useMemo(() => {
    const project = currentProject;
    return {
      route: activeRoute?.key ?? "dashboard",
      activity: activeSummary,
      project: project
        ? {
            id: project.id,
            name: project.name,
            stage: project.stage,
            discoveryPercent: Number(project.discoveryBrief?.capturedPercent ?? 0),
            selectedSkus: (project.productSelections ?? []).map((item) => item.sku),
            unresolvedItems: Array.from(new Set([
              ...(project.discoveryBrief?.missingInformation ?? []),
              ...(project.ingest?.unknowns ?? []),
              ...(project.proposal?.governanceWarnings ?? []),
            ])).slice(0, 8),
          }
        : undefined,
    };
  }, [activeRoute?.key, activeSummary, currentProject]);
  const primaryNav = useMemo(() => consolidatedPrimaryNavKeys.map(key => key === "discovery" && isGuided
    ? { ...routeCatalogByKey[key], navLabel: SIMPLIFIED_DISCOVERY_LABEL }
    : routeCatalogByKey[key]), [isGuided]);
  // The surveys that still ask for a rep, counted by the same rule the cards
  // use, so the navigation says there is work before the list is opened. The
  // review model is imported on demand: the shell is on every route, so a static
  // import here would put that model in the eager chunk.
  const [surveyAttention, setSurveyAttention] = useState(0);
  useEffect(() => {
    let active = true;
    import("../lib/wallSurveyReview")
      .then(({ projectsNeedingSurveyAttention }) => {
        if (active) setSurveyAttention(projectsNeedingSurveyAttention(projects).length);
      })
      .catch(() => {
        if (active) setSurveyAttention(0);
      });
    return () => {
      active = false;
    };
  }, [projects]);
  const canManageData =
  import.meta.env.DEV ||
  Boolean(workspaceSession?.permissions?.canManageWorkspace || [workspaceSession?.workspaceRole, workspaceSession?.user?.role].some((role) => ["admin", "owner"].includes(String(role).toLowerCase())));

  useEffect(() => {
    let active = true;
    getWingmanSession().then((response) => { if (active) setWorkspaceSession(response.session || null); }).catch(() => { if (active) setWorkspaceSession(null); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (typeof document === "undefined") {
      return;
    }

    const root = document.documentElement;
    root.classList.remove(...routeClassNames);
    root.classList.add(activeRouteClass);
    root.dataset.wingmanRoute = activeRoute?.key ?? "dashboard";

    return () => {
      root.classList.remove(...routeClassNames);
      delete root.dataset.wingmanRoute;
    };
  }, [activeRoute?.key, activeRouteClass]);

  useEffect(() => {
    setMobileNavOpen(false);
  }, [isGuided, location.pathname]);

  const closeFocusedMenu = useCallback(() => {
    setMobileNavOpen(false);
    navButton.current?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    if (!isGuided || !mobileNavOpen) return;

    function dismissOutsideMenu(event: PointerEvent) {
      if (event.target instanceof Node && !focusedMenu.current?.contains(event.target)) {
        setMobileNavOpen(false);
      }
    }

    function dismissOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape" && !event.defaultPrevented) {
        event.preventDefault();
        closeFocusedMenu();
      }
    }

    document.addEventListener("pointerdown", dismissOutsideMenu);
    document.addEventListener("keydown", dismissOnEscape);
    return () => {
      document.removeEventListener("pointerdown", dismissOutsideMenu);
      document.removeEventListener("keydown", dismissOnEscape);
    };
  }, [closeFocusedMenu, isGuided, mobileNavOpen]);

  useEffect(() => {
    function handleOpenGuru(event: Event) {
      const customEvent = event as CustomEvent<{ prompt?: string; trigger?: HTMLElement }>;
      const nextPrompt = typeof customEvent.detail?.prompt === "string" ? customEvent.detail.prompt.trim() : "";

      if (nextPrompt) {
        setGuruSeedPrompt(nextPrompt);
      }

      if (customEvent.detail?.trigger instanceof HTMLElement) {
        guruTrigger.current = customEvent.detail.trigger;
      }
      setGuruOpen(true);
    }

    window.addEventListener("wingman:open-guru", handleOpenGuru);

    return () => {
      window.removeEventListener("wingman:open-guru", handleOpenGuru);
    };
  }, []);

  useEffect(() => {
    async function handleNewProjectRequest() {
      await clearStoredProjectContext();
      setPageResetVersion((current) => current + 1);
      navigate(routeCatalogByKey.discovery.path);
      window.setTimeout(resetMainScrollPosition, 0);
    }

    window.addEventListener("wingman:new-project", handleNewProjectRequest);
    return () => window.removeEventListener("wingman:new-project", handleNewProjectRequest);
  }, [navigate]);

  async function handleNewProject() {
    await clearStoredProjectContext();
    setPageResetVersion((current) => current + 1);
    navigate(routeCatalogByKey.discovery.path);
    window.setTimeout(resetMainScrollPosition, 0);
  }

  const wingmanPageKey =

    location.pathname.includes("/admin/data-manager")

      ? "data-manager"

      : activeRoute?.key ?? "dashboard";

  const isProjectDetailPage = /^\/wingman\/projects\/[^/]+\/?$/.test(location.pathname);

  useEffect(() => {
    document.documentElement.dataset.wingmanRoute = wingmanPageKey;

    return () => {
      if (document.documentElement.dataset.wingmanRoute === wingmanPageKey) {
        delete document.documentElement.dataset.wingmanRoute;
      }
    };
  }, [wingmanPageKey]);

  const onNavigationClick = isGuided ? closeFocusedMenu : undefined;
  const navigation = (
    <>
        <nav className={`wingman-nav ${isGuided ? "wingman-nav--guided" : ""}`} aria-label={NAVIGATION_MENU_LABEL}>
          {primaryNav.map(({ path, navLabel, icon: Icon, summary, key }) => (
            <NavLink
              key={path}
              to={path}
              end={key === "dashboard"}
              title={summary}
              onClick={onNavigationClick}
              // The count is part of the link's own name, so a screen reader
              // hears there is work without the badge having to be read out.
              aria-label={`${navLabel}: ${summary}${key === "projects" && surveyAttention > 0 ? `. ${surveyAttention} survey${surveyAttention === 1 ? " needs" : "s need"} attention` : ""}`}
              className={() =>
                ["wingman-nav-link", activeRoute && primarySectionForRoute(activeRoute.key) === key ? "wingman-nav-link-active" : ""].filter(Boolean).join(" ")
              }
            >
              <Icon className="wingman-nav-icon" />
              <span className="wingman-nav-copy">
                <span>{navDisplayLabel(key, navLabel)}</span>
              </span>
              {key === "projects" && surveyAttention > 0 ? (
                <span className="wingman-nav-attention" aria-hidden="true">{surveyAttention}</span>
              ) : null}
              <span className="wingman-nav-tooltip" role="tooltip">
                {summary}
              </span>
            </NavLink>
          ))}
          {!isGuided && activeRoute?.key === "discovery" ? <Suspense fallback={null}><DiscoveryWorkflowLinks /></Suspense> : null}
          {canManageData ? (
            <>
              <span className="wingman-nav-section-label">Admin</span>
              <NavLink to="/wingman/admin/data-manager" onClick={onNavigationClick} title="Maintain governed product intelligence" aria-label="Data Manager: Maintain governed product intelligence" className={({ isActive }) => ["wingman-nav-link", isActive ? "wingman-nav-link-active" : ""].filter(Boolean).join(" ")}>
                <Database className="wingman-nav-icon" />
                <span className="wingman-nav-copy"><span>Data Manager</span></span>
                <span className="wingman-nav-tooltip" role="tooltip">Maintain governed product intelligence</span>
              </NavLink>
              <NavLink to="/wingman/approval-queue" onClick={onNavigationClick} title="Review and approve proposals" aria-label="Approval Queue: Review and approve proposals" className={({ isActive }) => ["wingman-nav-link", isActive ? "wingman-nav-link-active" : ""].filter(Boolean).join(" ")}>
                <CheckCircle className="wingman-nav-icon" />
                <span className="wingman-nav-copy"><span>Approvals</span></span>
                <span className="wingman-nav-tooltip" role="tooltip">Review and approve proposals</span>
              </NavLink>
            </>
          ) : null}
        </nav>

        <div className="wingman-sidebar-footer">
          <NavLink to={routeCatalogByKey.profile.path} onClick={onNavigationClick} title="Account and workspace settings" aria-label="Settings" className={({ isActive }) => ["wingman-sidebar-footer-link", isActive ? "wingman-sidebar-footer-link-active" : ""].filter(Boolean).join(" ")}>
            Settings
          </NavLink>
          <NavLink to={routeCatalogByKey.help.path} onClick={onNavigationClick} title={HELP_CONTROL_TITLE} aria-label={HELP_CONTROL_ARIA_LABEL} className={({ isActive }) => ["wingman-sidebar-footer-link", isActive ? "wingman-sidebar-footer-link-active" : ""].filter(Boolean).join(" ")}>
            {HELP_CONTROL_LABEL}
          </NavLink>
          <NavLink to={routeCatalogByKey.terms.path} onClick={onNavigationClick} title="Terms & legal disclaimer" aria-label="Terms and legal disclaimer" className={({ isActive }) => ["wingman-sidebar-footer-link", isActive ? "wingman-sidebar-footer-link-active" : ""].filter(Boolean).join(" ")}>
            Terms &amp; legal
          </NavLink>
        </div>
    </>
  );

  const navToggle = (
    <button
      ref={navButton}
      type="button"
      className="wingman-mobile-nav-button"
      onClick={() => setMobileNavOpen((current) => !current)}
      aria-label={mobileNavOpen ? NAVIGATION_CLOSE_LABEL : NAVIGATION_OPEN_LABEL}
      aria-expanded={mobileNavOpen}
      aria-controls={!isGuided || mobileNavOpen ? navigationPanelId : undefined}
    >
      {mobileNavOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
    </button>
  );

  if (activeRoute?.key === "discovery" && isDiscoveryResolveFollowUp(new URLSearchParams(location.search))) {
    return (
      <div className={`wingman-shell wingman-authority-shell ${activeRouteClass}`}>
        <div className="wingman-workspace" style={{ gridTemplateRows: "minmax(0, 1fr)" }}>
          <main className="wingman-app-main">
            <div data-wingman-visual-root="true" data-wingman-page-style="governed"
              data-wingman-page-key={wingmanPageKey} className="wingman-page-host wm-app-page-frame">
              {children ?? <Outlet />}
            </div>
          </main>
        </div>
      </div>
    );
  }

  return (
    <div className={`wingman-shell wingman-authority-shell ${activeRouteClass}`}>
      {!isGuided && (
        <>
          <aside id={navigationPanelId} className="wingman-sidebar" data-mobile-open={mobileNavOpen ? "true" : "false"}>
            <Link to={routeCatalogByKey.dashboard.path} className="wingman-brand" aria-label="Wingman home" onClick={() => setMobileNavOpen(false)}>
              <img
                src={wingmanBrandLogo}
                alt="WyreStorm Wingman"
                className="wingman-brand-image"
                width={280}
                height={92}
                decoding="async"
                loading="eager"
              />
            </Link>
            {navigation}
          </aside>
          <button
            type="button"
            className="wingman-mobile-shade"
            data-mobile-open={mobileNavOpen ? "true" : "false"}
            onClick={() => setMobileNavOpen(false)}
            aria-label="Close navigation"
            tabIndex={mobileNavOpen ? 0 : -1}
          />
        </>
      )}

      <div className="wingman-workspace">
        <header
          className={`wingman-topbar ${isProjectDetailPage ? "wm-topbar--compact-context" : ""}`}
        >
          {isGuided && (
            <Link to={routeCatalogByKey.dashboard.path} aria-label="Wingman home" onClick={() => setMobileNavOpen(false)} className="wingman-home-link">
            <img
              src={wingmanBrandLogo}
              alt="WyreStorm Wingman"
              className="wingman-guided-topbar-logo"
              width={140}
              height={46}
            />
            </Link>
          )}

          <div
            className="wingman-topbar-title"
            data-wingman-page-header="true"
            title={`${activeLabel}: ${activeSummary}`}
          >
            <strong className="wingman-topbar-page-label">{activeLabel}</strong>
            <span className="wingman-topbar-page-summary">{activeSummary}</span>
          </div>

          <div className="wm-topbar-mode-toggle"><UiModeToggle /></div>
          <WingmanViewportFitControl />
          {activeRoute?.key !== "dashboard" && (
            <button type="button" className="wingman-new-project-button" onClick={handleNewProject} aria-label="Create new Wingman project">
              <Plus className="h-4 w-4" />
              <span>{uiText.newProject}</span>
            </button>
          )}
          {isGuided ? (
            <div
              ref={focusedMenu}
              className="wingman-guided-menu-anchor"
              onBlur={(event) => {
                if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setMobileNavOpen(false);
              }}
            >
              {navToggle}
              {mobileNavOpen && (
                <div id={navigationPanelId} className="wingman-guided-menu">
                  {navigation}
                </div>
              )}
            </div>
          ) : navToggle}
        </header>

        <PageContainer className="wingman-app-main">
          <div
            data-wingman-visual-root="true"
            data-wingman-page-style="governed"
            data-wingman-page-key={wingmanPageKey}
            className="wingman-page-host wm-app-page-frame"
            key={`${location.pathname}-${pageResetVersion}`}
          >
            <FinderHistory.Provider value={finderHistory}>{children ?? <Outlet />}</FinderHistory.Provider>
            {activeRoute ? <Suspense fallback={null}><FeatureJourneyStrip routeKey={activeRoute.key} context={{ projectId: guruActivityContext.project?.id, sku: activeRoute.key === "compare" ? new URLSearchParams(location.search).get("wyrestormSku") || undefined : guruActivityContext.project?.selectedSkus[0] }} /></Suspense> : null}
          </div>
        </PageContainer>
        {!isGuidedHome && (
          <div className="wingman-mobile-guru-dock">
            <WingmanGuruLauncher
              variant="docked"
              className="wingman-mobile-guru-button"
              open={guruOpen}
              hasContextualTransfer={Boolean(guruSupportCue)}
              onClick={(event) => {
                guruTrigger.current = event.currentTarget;
                setGuruOpen((current) => !current);
              }}
            />
          </div>
        )}
      </div>

      <>
        <Suspense fallback={null}>
        <WingmanGuruFab
          open={guruOpen}
          visible={!isGuidedHome}
          onClick={(trigger) => {
            if (trigger) guruTrigger.current = trigger;
            setGuruOpen((current) => !current);
          }}
          hasContextualTransfer={Boolean(guruSupportCue)}
        />
        </Suspense>
        {guruMounted && (
        <Suspense fallback={null}>
          <WingmanGuruDrawer
            open={guruOpen}
            onClose={closeGuru}
            contextLabel={activeLabel}
            contextSummary={activeSummary}
            activityContext={guruActivityContext}
            supportCue={guruSupportCue}
            seedPrompt={guruSeedPrompt}
            onSeedHandled={() => setGuruSeedPrompt(null)}
          />
        </Suspense>
      )}
      </>
    </div>
  );
}

export default AppShell;
