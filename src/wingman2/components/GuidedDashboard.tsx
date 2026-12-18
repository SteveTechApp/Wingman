import { ArrowRight, Search, Zap, ArrowLeftRight, Sparkles, ChevronRight, LayoutGrid, PackageSearch } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { GURU_ENTRY_NAME, SEE_ALL_PROJECTS_LABEL } from "../app/appLabels";
import { GUIDED_ROUTE_LABELS, routeCatalogByKey, SIMPLIFIED_DISCOVERY_LABEL } from "../app/routeCatalog";
import { setActiveProjectId, useProjectStore } from "../data/projectStore";
import { ProjectActionMenu } from "./ProjectActionMenu";
import { StatusChip } from "./StatusChip";
import { SurveyReviewChip } from "./SurveyReviewChip";
import { SurveyReconfirmAction } from "./SurveyReconfirmAction";
import { OpenTemplateLink } from "./OpenTemplateLink";
import { templatesSavedFromProject } from "../lib/templateLineage";
import { useCustomRoomTemplates } from "../lib/customRoomTemplates";
import { discoveryResumeInfo, discoveryResumeUrl, purposeFirstDiscoveryUrl } from "../lib/discoveryResume";
import { purposeFirstRoom } from "../lib/discoveryPurposeFirst";
import { projectNextBestAction } from "../lib/projectNextBestAction";
import { ProjectNextBestAction } from "./ProjectNextBestAction";
import { projectIsOpen } from "../features/projects";
import { WALL_ENTRY_INTRO, WALL_ENTRY_NAME } from "../lib/wallEntry";

/* ------------------------------------------------------------------ */
/*  Start cards                                                       */
/* ------------------------------------------------------------------ */

type JourneyCard = {
  title: string;
  description: string;
  icon: typeof Search;
  to: string;
  accent: string;
  placeholder: string;
  step: string;
  ariaLabel?: string;
  className?: string;
};

const journeys: JourneyCard[] = [
  {
    title: SIMPLIFIED_DISCOVERY_LABEL,
    description:
      "Start from a room template or answer a few room questions. Wingman turns the answers into a brief and matched WyreStorm products.",
    icon: Search,
    to: routeCatalogByKey.discovery.path,
    accent: "aqua",
    placeholder: "e.g. Boardroom with 2 displays, HDMI in, USB-C for laptop",
    step: "Work out what the room is",
  },
  {
    title: GUIDED_ROUTE_LABELS.compare,
    description:
      "Enter a competitor SKU or paste a product name. Wingman finds the closest WyreStorm match and shows what to check before quoting.",
    icon: ArrowLeftRight,
    to: routeCatalogByKey.compare.path,
    accent: "amber",
    placeholder: "e.g. Lightware MMX8X8-HDMI-4K-A",
    step: "Find the WyreStorm alternative",
  },
  {
    title: GUIDED_ROUTE_LABELS.ingest,
    description:
      "Paste, dictate or upload an email, RFQ, BOM or rough notes. Wingman extracts the requirements, flags unknowns and suggests what to do next.",
    icon: Zap,
    to: routeCatalogByKey.ingest.path,
    accent: "violet",
    placeholder: "e.g. Customer email about a 12-room classroom rollout",
    step: "Turn notes into requirements",
  },
  {
    title: GUIDED_ROUTE_LABELS.productFinder,
    description:
      "Choose what the product must do, then answer a few questions about the job. Wingman finds suitable WyreStorm products and shows the fit checks to review.",
    icon: PackageSearch,
    to: routeCatalogByKey.productFinder.path,
    accent: "blue",
    placeholder: "e.g. USB-C presentation switcher for a meeting room",
    step: "Find a product for one need",
  },
  {
    title: WALL_ENTRY_NAME,
    description: WALL_ENTRY_INTRO,
    icon: LayoutGrid,
    to: routeCatalogByKey.videowall.path,
    accent: "green",
    placeholder: "e.g. 3 by 2 display wall with one canvas",
    step: "Plan a multi-display wall",
    ariaLabel: WALL_ENTRY_NAME,
    className: "wm-guided-wall-entry",
  },
];

function JourneyCard({ card, index }: { card: JourneyCard; index: number }) {
  const Icon = card.icon;

  return (
    <Link
      to={card.to}
      className={`wm-guided-journey wm-polish-card wm-polish-${card.accent}${card.className ? ` ${card.className}` : ""}`}
      data-testid="dashboard-journey-card"
      aria-label={card.ariaLabel}
      style={{ animationDelay: `${index * 80}ms` }}
    >
      <div>
        <div className="wm-guided-journey-icon">
          <Icon size={26} strokeWidth={1.8} />
        </div>
      </div>
      <div className="wm-guided-journey-copy">
        <div className="wm-guided-journey-step-label">{card.step}</div>
        <h3>{card.title}</h3>
        <p>{card.description}</p>
        <span className="wm-guided-journey-cta">
          Get started <ArrowRight size={14} />
        </span>
      </div>
      <ChevronRight size={18} />
    </Link>
  );
}

function GuruJourneyCard() {
  return (
    <button
      type="button"
      className="wm-guided-journey wm-guided-guru-card"
      data-wingman-guru-launcher="true"
      aria-haspopup="dialog"
      aria-labelledby="wm-guided-guru-title"
      aria-describedby="wm-guided-guru-description"
      onClick={(event) => window.dispatchEvent(new CustomEvent("wingman:open-guru", {
        detail: { trigger: event.currentTarget },
      }))}
    >
      <img src="/wingman-guru-icon.png" alt="" width={48} height={48} decoding="async" />
      <span className="wm-guided-journey-copy">
        <strong id="wm-guided-guru-title">{GURU_ENTRY_NAME}</strong>
        <span id="wm-guided-guru-description">Get help with AV connections, terminology and WyreStorm products.</span>
        <span className="wm-guided-journey-cta" aria-hidden="true">Open assistant <ArrowRight size={14} /></span>
      </span>
    </button>
  );
}

/* ------------------------------------------------------------------ */
/*  Recent projects strip                                              */
/* ------------------------------------------------------------------ */

function RecentProjects() {
  const { projects, copyProject, deleteProject } = useProjectStore();
  const navigate = useNavigate();
  // One read for the strip, so each card can open the designs its room was saved
  // as without a subscription per card.
  const customTemplates = useCustomRoomTemplates();
  if (projects.length === 0) return null;

  // Three, which is what the strip lays out in one row: two left a third of the
  // width unused on a laptop and the third card a row of its own under the two.
  // Open rooms come first, because the strip says "In progress": a room whose
  // deal has an outcome is not the work it promises to continue, and recency
  // alone would let one that was closed yesterday and touched today take a slot
  // from a room nobody has finished. Sorting is stable, so recency still orders
  // each group.
  const recent = [...projects]
    .sort((a, b) => Number(projectIsOpen(b)) - Number(projectIsOpen(a)))
    .slice(0, 3);

  return (
    <section className="wm-guided-recent" aria-label="Continue where you left off">
      <div className="wm-guided-recent-heading">
        <div className="wm-guided-recent-heading-copy">
          <span>In progress</span>
          <h2>Continue your work</h2>
        </div>
        {/* The strip prints three rooms, so the way to the rest belongs on the
            page rather than only in the sidebar: a rep on the focused home can
            hold more unfinished work than the strip does, and the ones it drops
            are the older open rooms, which is exactly the work that gets
            forgotten.
            It is a text link on the same wording and treatment the expert home's
            rail uses to reach the same list, not a second button — the hero owns
            the page's one primary action. */}
        <Link to={routeCatalogByKey.projects.path} className="wm-reference-text-link">
          {SEE_ALL_PROJECTS_LABEL}
          <ArrowRight size={14} aria-hidden="true" />
        </Link>
      </div>
      <div className="wm-guided-recent-list">
        {recent.map((project) => {
          // One link per design the room was saved as, each naming it and opening
          // it — the same action the unguided card's menu offers. The list is the
          // count, so the card does not also carry a chip above it saying how
          // many there are; one read of the store feeds both readings.
          const savedTemplates = templatesSavedFromProject(project.id, customTemplates);
          const resume = discoveryResumeInfo(project.discoveryBrief);
          const resumeInterview = resume && resume.hasContent && !resume.complete;
          const hasProposal = Boolean(project.proposal);
          const roomFlow = purposeFirstRoom(project.discoveryBrief?.discoveryAnswers);
          const discoveryHref = roomFlow ? purposeFirstDiscoveryUrl(project.id) : discoveryResumeUrl(project.id);
          const href = hasProposal
            ? `${routeCatalogByKey.proposal.path}?${new URLSearchParams({ projectId: project.id, ...(roomFlow && { roomFlow: "purpose" }) })}`
            : roomFlow ? discoveryHref : resumeInterview
            ? discoveryResumeUrl()
            : `${routeCatalogByKey.projects.path}/${project.id}`;
          const action = hasProposal
            ? project.proposal?.approvalStatus === "approved" || project.proposal?.approvalStatus === "pending" ? "Open proposal" : "Open proposal draft"
            : roomFlow ? "Review room" : undefined;

          return (
            <article key={project.id} className="wm-guided-recent-card">
              <StatusChip label={project.status} variant={project.status} />
              <span className="wm-guided-recent-copy">
                <strong>{project.name}</strong>
                <small>{action ?? project.stage}</small>
                <ProjectNextBestAction project={project} variant="guided" />
                {/* The short flags a card can carry, grouped so a phone can put
                    two on a line: each is a reading rather than a sentence, and
                    one per line turned a room with a survey into rows of chips.
                    What the room was saved as is not one of them — those designs
                    print below as a link each, so a count chip here would name
                    them twice and spend a row saying it. */}
                <span className="wm-guided-recent-flags">
                  <SurveyReviewChip project={project} />
                  {/* The quiet card is also where an old reading is settled: the
                      action records today and the chip above it turns current,
                      without opening the wall. It sits above the card's own hit
                      area, like the chip, so a tap reaches it instead. */}
                  <SurveyReconfirmAction project={project} className="wm-guided-recent-reconfirm" />
                </span>
                {savedTemplates.map((template) => (
                  // The verb is the first thing a narrow column clips, and a
                  // clipped verb leaves two designs reading the same. The phone
                  // drops it so the name leads; the accessible name keeps it at
                  // every width, which is `OpenTemplateLink`'s rule.
                  <OpenTemplateLink
                    key={template.id}
                    template={template}
                    className="wm-guided-recent-template"
                    verbClassName="wm-guided-recent-template-verb"
                    title={template.name}
                  />
                ))}
              </span>
              <ArrowRight size={16} aria-hidden="true" className="wm-guided-recent-arrow" />
              {/* The card's destination lies under its content instead of around
                  it: the survey flag is a link of its own, and a control cannot
                  be nested inside another one. The flag sits above this hit area. */}
              <Link className="wm-guided-recent-hit" to={href} onClick={() => setActiveProjectId(project.id)}
                aria-label={action ? `${action} for ${project.name}` : `Open ${project.name}`} />
              <ProjectActionMenu
                name={project.name}
                projectId={project.id}
                templates={customTemplates}
                onEdit={() => {
                  setActiveProjectId(project.id);
                  navigate(discoveryHref);
                }}
                onCopy={() => copyProject(project.id)}
                onDelete={() => deleteProject(project.id)}
              />
            </article>
          );
        })}
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/*  Onboarding tip — contextual help for new users                      */
/* ------------------------------------------------------------------ */

function OnboardingTip() {
  const { projects } = useProjectStore();

  if (projects.length > 0) return null;

  return (
    <div className="wm-guided-tip" role="status">
      <Sparkles size={16} className="wm-guided-tip-icon" />
      <p>
        <strong>Welcome to Wingman.</strong> Open <strong>{SIMPLIFIED_DISCOVERY_LABEL}</strong>, pick a room template or answer a few room questions.
        Wingman turns the answers into a brief and matched WyreStorm products. No technical knowledge needed.
      </p>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Unlock full view — prompt when user has done enough                 */
/* ------------------------------------------------------------------ */

export function GuidedDashboard({ greeting, displayName }: { greeting: string; displayName: string }) {
  return (
    <main
      className="wm-guided-dashboard wm-page wm-polish-shell"
      data-wingman-page="guided-home"
      aria-label="Wingman guided home"
    >
      <header className="wm-guided-hero" data-testid="dashboard-hero">
        <div className="wm-guided-hero-copy">
          <div className="wm-polish-eyebrow">WyreStorm sales intelligence</div>
          <h1>{greeting}{displayName ? `, ${displayName}` : ""}</h1>
          <p>What would you like to achieve today?</p>
        </div>
        <aside className="wm-guided-hero-path" aria-label="What Wingman does next">
          <span className="wm-guided-hero-path-label">From the room to a proposal</span>
          <div><strong>Describe</strong><small>What the room has to do, and for how many</small></div>
          <div><strong>Decide</strong><small>The room type and what it needs to work</small></div>
          <div><strong>Carry</strong><small>Into the brief, the scope and the proposal</small></div>
        </aside>
      </header>

      <OnboardingTip />
      <section className="wm-guided-journeys" aria-label="Quick start">
        <div className="wm-guided-journeys-header">
          <div><span>Choose your input</span><h2>How do you want to begin?</h2></div>
        </div>
        <div className="wm-guided-journeys-cards">
          {journeys.map((card, index) => <JourneyCard key={card.title} card={card} index={index} />)}
          <GuruJourneyCard />
        </div>
      </section>

      <RecentProjects />
    </main>
  );
}

export default GuidedDashboard;
