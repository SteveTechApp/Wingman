import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { deleteStoredProject, readProjectStore, upsertStoredProject } from "../data/projectStore";
import { routeCatalogByKey } from "../app/routeCatalog";
import { saveCustomRoomTemplate } from "../lib/customRoomTemplates";
import { roomTemplates } from "../lib/roomTemplates";
import { WALL_ENTRY_INTRO, WALL_ENTRY_NAME } from "../lib/wallEntry";
import { DashboardPage } from "./DashboardPage";
import { UiModeProvider } from "../data/uiMode";
import type { StoredProject } from "../features/projects/model/projectTypes";

function renderDashboard() {
  render(
    <MemoryRouter initialEntries={["/wingman"]}>
      <UiModeProvider>
        <DashboardPage />
      </UiModeProvider>
    </MemoryRouter>,
  );

  return within(screen.getByLabelText("Recent projects"));
}

describe("DashboardPage", () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.localStorage.setItem("wingman-ui-mode-v1", "unguided");
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("shows the initial demo projects for a new project store", () => {
    const recentProjects = renderDashboard();

    expect(recentProjects.getByText("Northbridge Meeting Room Refresh")).not.toBeNull();
    expect(recentProjects.getByText("Harbour Retail Signage Rollout")).not.toBeNull();
    expect(recentProjects.getByText("Westbrook Classroom Standard")).not.toBeNull();
  });

  it("keeps all deleted examples absent when Home reloads", () => {
    const names = readProjectStore().projects.map((project) => project.name);
    renderDashboard();
    for (const name of names) {
      fireEvent.click(screen.getByRole("button", { name: `Project actions for ${name}` }));
      fireEvent.click(screen.getByRole("button", { name: "Delete project" }));
      fireEvent.click(screen.getByRole("button", { name: "Confirm delete" }));
    }
    expect(readProjectStore().projects).toHaveLength(0);
    expect(screen.queryByText("Northbridge Meeting Room Refresh")).toBeNull();
    expect(screen.queryByText("Harbour Retail Signage Rollout")).toBeNull();
    expect(screen.queryByText("Westbrook Classroom Standard")).toBeNull();
  });

  it("shows an empty dashboard for a persisted empty project store", () => {
    for (const project of readProjectStore().projects) deleteStoredProject(project.id);
    const recentProjects = renderDashboard();
    expect(recentProjects.queryByText("Northbridge Meeting Room Refresh")).toBeNull();
    expect(recentProjects.getByText("No projects yet. Create a new project to get started.")).not.toBeNull();
    expect(within(screen.getByLabelText("Dashboard focus panel")).queryByText("Continue discovery")).toBeNull();
  });

  it("keeps governance administration off the Home landing page", () => {
    renderDashboard();

    expect(screen.queryByLabelText("Profiles awaiting human confirmation")).toBeNull();
    expect(screen.queryByLabelText("Human-verified profiles")).toBeNull();
    expect(screen.queryByLabelText("Approved competitor decisions")).toBeNull();
  });

  it("links each primary action to its Wingman route", () => {
    renderDashboard();

    expect(screen.getByRole("link", { name: /New Opportunity/ }).getAttribute("href")).toBe(
      routeCatalogByKey.discovery.path,
    );
    expect(screen.getByRole("link", { name: /Compare Products/ }).getAttribute("href")).toBe(
      routeCatalogByKey.compare.path,
    );
    expect(screen.getByRole("link", { name: /Build Response/ }).getAttribute("href")).toBe(
      routeCatalogByKey.responsePack.path,
    );
    expect(screen.getByRole("link", { name: /My Projects/ }).getAttribute("href")).toBe(
      routeCatalogByKey.projects.path,
    );
  });

  it("renders a real project from the store with its Discovery progress", () => {
    upsertStoredProject({
      id: "acme-hq-boardroom",
      name: "Acme HQ Boardroom",
      owner: "Steve",
      stage: "Discovery",
      status: "recommended",
      updated: "Just now",
      resumeTo: routeCatalogByKey.discovery.path,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      discoveryBrief: { capturedPercent: 42 } as never,
    });

    const recentProjects = renderDashboard();

    expect(recentProjects.getByText("Acme HQ Boardroom")).not.toBeNull();
    expect(recentProjects.getByLabelText("Discovery: 42%")).not.toBeNull();
  });

  it("shows the interview resume position and jumps straight back into the interview", () => {
    upsertStoredProject({
      id: "acme-hq-boardroom",
      name: "Acme HQ Boardroom",
      owner: "Steve",
      stage: "Discovery",
      status: "recommended",
      updated: "Just now",
      resumeTo: routeCatalogByKey.discovery.path,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      discoveryBrief: {
        capturedPercent: 42,
        nextBestQuestion: "Confirm the USB host requirement",
        discoveryConversation: [
          { stepId: "opportunity", question: "What type of opportunity is this?", answer: "Meeting room / boardroom", note: "" },
          { stepId: "scale", question: "What is the room scale?", answer: "Single large room", note: "" },
        ],
      } as never,
    });

    const recentProjects = renderDashboard();

    const resumeLine = recentProjects.getByTestId("dashboard-resume-position");
    expect(resumeLine.textContent).toContain("Resume interview");
    expect(resumeLine.textContent).toContain("Confirm the USB host requirement");
    expect(resumeLine.textContent).toContain("2 answered");

    const card = recentProjects.getByText("Acme HQ Boardroom").closest("a");
    expect(card!.getAttribute("href")).toContain("resume=project");
    expect(card!.getAttribute("href")).toContain("interview=1");
  });

  it("shows the next best action on the expert card and focus rail, and hides it when the deal is closed", () => {
    const now = new Date().toISOString();
    upsertStoredProject({
      id: "acme-readiness",
      name: "Acme Readiness Room",
      owner: "Steve",
      stage: "Proposal Builder",
      status: "alternative",
      updated: "Just now",
      resumeTo: routeCatalogByKey.proposal.path,
      createdAt: now,
      updatedAt: now,
      proposal: {
        title: "Draft",
        summary: "Draft",
        sections: [],
        products: [],
        assumptions: [],
        updatedAt: now,
        readinessScore: 62,
      },
    });
    upsertStoredProject({
      id: "acme-closed",
      name: "Acme Closed Room",
      owner: "Steve",
      stage: "Proposal Builder",
      status: "recommended",
      updated: "Just now",
      resumeTo: routeCatalogByKey.proposal.path,
      createdAt: now,
      updatedAt: now,
      dealOutcome: "won",
    });

    const recentProjects = renderDashboard();
    const openCard = recentProjects.getByText("Acme Readiness Room").closest("article")!;
    const action = within(openCard).getByTestId("project-next-best-action");
    expect(action.getAttribute("data-next-action-kind")).toBe("proposal-readiness");
    expect(action.textContent).toContain("Finish the proposal");
    expect(action.textContent).toContain("62%");
    expect(openCard.querySelector(".wm-reference-project-open")?.getAttribute("href"))
      .toBe("/wingman/proposal?projectId=acme-readiness");

    const closedCard = recentProjects.getByText("Acme Closed Room").closest("article")!;
    expect(within(closedCard).queryByTestId("project-next-best-action")).toBeNull();
    expect(within(closedCard).queryByTestId("dashboard-resume-position")).toBeNull();

    const focus = within(screen.getByLabelText("Dashboard focus panel"));
    expect(focus.getByText("Finish the proposal")).toBeTruthy();
    expect(focus.queryByText("Acme Closed Room")).toBeNull();
  });

  it("flags a project whose last survey review cleared rows", () => {
    const reviewedAt = "2026-10-20T14:12:00.000Z";
    upsertStoredProject({
      id: "harbour-survey-review",
      name: "Harbour Survey Review",
      owner: "Steve",
      stage: "Proposal Builder",
      status: "recommended",
      updated: "Just now",
      resumeTo: routeCatalogByKey.projects.path,
      createdAt: reviewedAt,
      updatedAt: reviewedAt,
      videowall: {
        savedAt: reviewedAt,
        wallType: "lcd",
        summary: {
          version: 2,
          requirements: {
            surveyReview: {
              reviewedAt,
              photoCount: 1,
              confidence: 0.8,
              rows: [
                { id: "display-1", label: "Panel 1", metres: 4, confidence: 0.9, decision: "accepted" },
                { id: "display-2", label: "Panel 2", metres: 9, confidence: 0.4, decision: "rejected" },
              ],
            },
          },
        },
      },
    });

    const recentProjects = renderDashboard();

    // The card names the follow-up and offers the way in: the flag is a link to
    // the review panel, not just a label beside it.
    const chip = recentProjects.getByText("1 survey row cleared");
    expect(chip.closest(".wm-status-chip")?.getAttribute("title")).toContain("Requirements section");
    const flag = recentProjects.getByTestId("survey-review-flag");
    expect(flag.tagName).toBe("A");
    expect(flag.getAttribute("data-survey-review")).toBe("cleared");
    // The address names the row the chip counted, not only the table it is in.
    expect(flag.getAttribute("href")).toBe(
      "/wingman/projects/harbour-survey-review?view=confirm#wall-survey-review-row-display-2",
    );
    expect(flag.getAttribute("data-survey-review-row")).toBe("display-2");
  });

  it("says a review that kept every row happened, without the cleared warning", () => {
    const reviewedAt = "2026-10-20T14:12:00.000Z";
    upsertStoredProject({
      id: "harbour-survey-accepted",
      name: "Harbour Survey Accepted",
      owner: "Steve",
      stage: "Proposal Builder",
      status: "recommended",
      updated: "Just now",
      resumeTo: routeCatalogByKey.projects.path,
      createdAt: reviewedAt,
      updatedAt: reviewedAt,
      videowall: {
        savedAt: reviewedAt,
        wallType: "lcd",
        summary: {
          version: 2,
          requirements: {
            surveyReview: {
              reviewedAt,
              photoCount: 1,
              confidence: 0.8,
              rows: [{ id: "display-1", label: "Panel 1", metres: 4, confidence: 0.9, decision: "accepted" }],
            },
          },
        },
      },
    });

    const recentProjects = renderDashboard();

    // Without this the card would read like a room nobody has surveyed yet, so
    // the clean review is stated — just quietly, and without inventing a count.
    const flag = recentProjects.getByTestId("survey-review-flag");
    expect(flag.textContent).toContain("Survey reviewed");
    expect(flag.getAttribute("data-survey-review")).toBe("reviewed");
    expect(flag.className).toContain("wm-status-neutral");
    expect(flag.className).not.toContain("wm-status-warning");
    expect(flag.getAttribute("href")).toBe("/wingman/projects/harbour-survey-accepted?view=confirm#wall-survey-review");
    expect(recentProjects.queryByText(/survey rows? cleared/)).toBeNull();
  });

  it("flags the same survey follow-up in the focused dashboard", () => {
    window.localStorage.setItem("wingman-ui-mode-v1", "guided");
    const reviewedAt = "2026-10-20T14:12:00.000Z";
    upsertStoredProject({
      id: "focused-survey-review",
      name: "Focused Survey Review",
      owner: "Steve",
      stage: "Proposal Builder",
      status: "recommended",
      updated: "Just now",
      resumeTo: routeCatalogByKey.projects.path,
      createdAt: reviewedAt,
      updatedAt: reviewedAt,
      videowall: {
        savedAt: reviewedAt,
        wallType: "lcd",
        summary: {
          version: 2,
          requirements: {
            surveyReview: {
              reviewedAt,
              photoCount: 1,
              confidence: 0.8,
              rows: [
                { id: "display-1", label: "Panel 1", metres: 4, confidence: 0.9, decision: "rejected" },
              ],
            },
          },
        },
      },
    });

    render(
      <MemoryRouter initialEntries={["/wingman"]}>
        <UiModeProvider>
          <DashboardPage />
        </UiModeProvider>
      </MemoryRouter>,
    );

    const recent = within(screen.getByLabelText("Continue where you left off"));
    const chip = recent.getByText("1 survey row cleared");
    expect(chip.closest(".wm-status-chip")?.getAttribute("title")).toContain("Requirements section");
    // The focused card is not a link itself, so the flag links on its own rather
    // than sitting inside the card's destination.
    const flag = recent.getByTestId("survey-review-flag");
    expect(flag.getAttribute("href")).toBe(
      "/wingman/projects/focused-survey-review?view=confirm#wall-survey-review-row-display-1",
    );
    expect(flag.closest("a")).toBe(flag);
  });

  it("shows the quiet reviewed state on the focused card too", () => {
    window.localStorage.setItem("wingman-ui-mode-v1", "guided");
    const reviewedAt = "2026-10-20T14:12:00.000Z";
    upsertStoredProject({
      id: "focused-survey-clean",
      name: "Focused Clean Survey",
      owner: "Steve",
      stage: "Proposal Builder",
      status: "recommended",
      updated: "Just now",
      resumeTo: routeCatalogByKey.projects.path,
      createdAt: reviewedAt,
      updatedAt: reviewedAt,
      videowall: {
        savedAt: reviewedAt,
        wallType: "lcd",
        summary: {
          version: 2,
          requirements: {
            surveyReview: {
              reviewedAt,
              photoCount: 1,
              confidence: 0.8,
              rows: [
                { id: "display-1", label: "Panel 1", metres: 4, confidence: 0.9, decision: "accepted" },
              ],
            },
          },
        },
      },
    });

    render(
      <MemoryRouter initialEntries={["/wingman"]}>
        <UiModeProvider>
          <DashboardPage />
        </UiModeProvider>
      </MemoryRouter>,
    );

    // The focused reading is where most reps live, so a clean review cannot be
    // visible only on the expert dashboard's card.
    const recent = within(screen.getByLabelText("Continue where you left off"));
    const flag = recent.getByTestId("survey-review-flag");
    expect(flag.textContent).toContain("Survey reviewed");
    expect(flag.getAttribute("data-survey-review")).toBe("reviewed");
    expect(flag.className).not.toContain("wm-status-warning");
    // Same landing as the cleared flag: the rows the review decided are one
    // click away, not just a label on the card.
    expect(flag.getAttribute("href")).toBe("/wingman/projects/focused-survey-clean?view=confirm#wall-survey-review");
    expect(flag.closest("a")).toBe(flag);
  });

  it("sets the clicked project as the active project", () => {
    upsertStoredProject({
      id: "acme-hq-boardroom",
      name: "Acme HQ Boardroom",
      owner: "Steve",
      stage: "Discovery",
      status: "recommended",
      updated: "Just now",
      resumeTo: routeCatalogByKey.discovery.path,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });

    const recentProjects = renderDashboard();

    fireEvent.click(recentProjects.getByText("Acme HQ Boardroom"));

    expect(readProjectStore().activeProjectId).toBe("acme-hq-boardroom");
  });
});

describe("dashboard survey re-confirm", () => {
  const DAY_MS = 86_400_000;
  const staleAt = () => new Date(Date.now() - 200 * DAY_MS).toISOString();
  const SAVED_AT = "2026-01-15T09:00:00.000Z";

  function wall(reviewedAt: string) {
    return {
      savedAt: SAVED_AT,
      wallType: "lcd",
      summary: {
        version: 2,
        requirements: {
          surveyReview: {
            reviewedAt,
            photoCount: 1,
            confidence: 0.8,
            rows: [
              { id: "display-1", label: "Panel 1", metres: 4, confidence: 0.9, decision: "accepted" },
              { id: "display-2", label: "Panel 2", metres: 4, confidence: 0.9, decision: "accepted" },
            ],
          },
        },
      },
    };
  }

  function project(id: string, name: string, videowall: ReturnType<typeof wall>) {
    return {
      id,
      name,
      owner: "Steve",
      stage: "Proposal Builder" as const,
      status: "recommended" as const,
      updated: "Just now",
      resumeTo: routeCatalogByKey.projects.path,
      createdAt: SAVED_AT,
      updatedAt: SAVED_AT,
      videowall,
    };
  }

  beforeEach(() => {
    window.localStorage.clear();
    window.localStorage.setItem("wingman-ui-mode-v1", "unguided");
  });

  it("renews a stale clean reading from the card, and the chip reads as current again", () => {
    const reviewedAt = staleAt();
    upsertStoredProject(project("acme-survey", "Acme Survey Refresh", wall(reviewedAt)));

    const recentProjects = renderDashboard();
    const card = recentProjects.getByText("Acme Survey Refresh").closest("article")!;
    const chip = within(card).getByTestId("survey-review-flag");
    expect(chip.getAttribute("data-survey-review-age")).toBe("stale");
    expect(chip.textContent).toContain("re-confirm");

    fireEvent.click(within(card).getByRole("button", { name: "Re-confirm the survey for Acme Survey Refresh" }));

    // The same card, re-read from the store: the doubt is settled in one tap and
    // the action that raised it is gone, without the wall builder being opened.
    const renewed = within(
      within(screen.getByLabelText("Recent projects")).getByText("Acme Survey Refresh").closest("article")!,
    );
    const renewedChip = renewed.getByTestId("survey-review-flag");
    expect(renewedChip.getAttribute("data-survey-review-age")).toBe("fresh");
    expect(renewedChip.textContent).toContain("today");
    expect(renewedChip.textContent).not.toContain("re-confirm");
    expect(renewed.queryByRole("button", { name: /Re-confirm/ })).toBeNull();

    // Only the date moved: the rows the review kept and the wall's own save time
    // stay as they were, and the trail records the check rather than a re-save.
    const saved = readProjectStore().projects.find((entry) => entry.id === "acme-survey")!;
    const requirements = (saved.videowall!.summary as { requirements: Record<string, any> }).requirements;
    expect(requirements.surveyReview.reviewedAt).not.toBe(reviewedAt);
    expect(requirements.surveyReview.rows).toHaveLength(2);
    expect(saved.videowall!.savedAt).toBe(SAVED_AT);
    expect(saved.auditTrail?.[0]).toMatchObject({ action: "wall-survey-reconfirm", scope: "videowall" });
  });

  it("offers the same tap on the focused dashboard's card, beside its chip", () => {
    window.localStorage.setItem("wingman-ui-mode-v1", "guided");
    upsertStoredProject(project("focused-survey-stale", "Focused Stale Survey", wall(staleAt())));

    render(
      <MemoryRouter initialEntries={["/wingman"]}>
        <UiModeProvider>
          <DashboardPage />
        </UiModeProvider>
      </MemoryRouter>,
    );

    const recent = within(screen.getByLabelText("Continue where you left off"));
    const action = recent.getByRole("button", { name: "Re-confirm the survey for Focused Stale Survey" });

    // The chip is a link, so the tap sits beside it rather than inside it — and
    // outside the card's own hit area, which would otherwise open the project.
    expect(action.closest("a")).toBeNull();
    expect(recent.getByTestId("survey-review-flag").getAttribute("data-survey-review-age")).toBe("stale");
  });
});

describe("dashboard saved-as-a-template flag", () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.localStorage.setItem("wingman-ui-mode-v1", "unguided");
  });

  function saveTemplateFrom(
    projectId: string,
    id = "custom-acme",
    name = "Acme standard room",
  ) {
    saveCustomRoomTemplate(
      { ...roomTemplates[0], id, name },
      { id, sourceProjectId: projectId },
    );
  }

  function recentProject(id: string, name: string, extra: Partial<StoredProject> = {}) {
    upsertStoredProject({
      id,
      name,
      owner: "Steve",
      stage: "Proposal Builder",
      status: "recommended",
      updated: "Just now",
      resumeTo: routeCatalogByKey.projects.path,
      createdAt: "2026-10-20T14:12:00.000Z",
      updatedAt: "2026-10-20T14:12:00.000Z",
      ...extra,
    });
  }

  it("marks the recent room that is already a template, and opens that template", () => {
    recentProject("acme-boardroom", "Acme Boardroom");
    saveTemplateFrom("acme-boardroom");

    const recentProjects = renderDashboard();
    const card = recentProjects.getByText("Acme Boardroom").closest("article")!;

    // The card answers the question the gallery card does, without the rep
    // opening the projects page to find out.
    const chip = within(card).getByRole("link", {
      name: "Saved as a template: Acme standard room",
    });
    expect(chip.getAttribute("href")).toBe("/wingman/templates/custom-acme");
  });

  it("offers the same template from the card's action menu", () => {
    recentProject("acme-menu", "Acme Menu Room");
    saveTemplateFrom("acme-menu");

    const recentProjects = renderDashboard();
    const card = recentProjects.getByText("Acme Menu Room").closest("article")!;

    // The chip is a link of its own; this is the way in when the rep already has
    // the menu open to act on the room.
    fireEvent.click(
      within(card).getByRole("button", { name: "Project actions for Acme Menu Room" }),
    );
    const entry = within(card).getByRole("link", {
      name: "Open template: Acme standard room",
    });
    expect(entry.getAttribute("href")).toBe("/wingman/templates/custom-acme");
  });

  it("says nothing about templates for a room nobody has saved", () => {
    recentProject("acme-unpublished", "Acme Unpublished");

    const recentProjects = renderDashboard();
    const card = recentProjects.getByText("Acme Unpublished").closest("article")!;

    expect(within(card).queryByRole("link", { name: /Saved as a template/ })).toBeNull();
  });

  it("prints one entry per saved design on the focused card, and no count beside it", () => {
    window.localStorage.setItem("wingman-ui-mode-v1", "guided");
    recentProject("focused-template", "Focused Template Room");
    saveTemplateFrom("focused-template");
    saveTemplateFrom("focused-template", "custom-acme-second", "Acme review room");

    render(
      <MemoryRouter initialEntries={["/wingman"]}>
        <UiModeProvider>
          <DashboardPage />
        </UiModeProvider>
      </MemoryRouter>,
    );

    const recent = within(screen.getByLabelText("Continue where you left off"));

    // Two designs, two entries: the card answers "how many" by listing them.
    expect(recent.getByRole("link", { name: "Open template: Acme standard room" })).toBeTruthy();
    expect(recent.getByRole("link", { name: "Open template: Acme review room" })).toBeTruthy();

    // So it carries no chip counting them: "Saved as 2 templates" above the two
    // names would be the same answer a third time, on a card whose flag row has
    // one row to spare at 360px.
    expect(recent.queryByRole("link", { name: /Saved as .*templates?/ })).toBeNull();

    const trigger = recent.getByRole("button", { name: "Project actions for Focused Template Room" });
    fireEvent.click(trigger);
    const menu = within(document.getElementById(trigger.getAttribute("aria-controls")!)!);
    expect(menu.getByRole("link", { name: "Open template: Acme standard room" }).getAttribute("href"))
      .toBe("/wingman/templates/custom-acme");
    expect(menu.getByRole("link", { name: "Open template: Acme review room" }).getAttribute("href"))
      .toBe("/wingman/templates/custom-acme-second");
  });

  it("copies and confirms deletion of the selected project from the focused strip", () => {
    window.localStorage.setItem("wingman-ui-mode-v1", "guided");
    recentProject("focused-actions", "Focused Actions Room");
    render(
      <MemoryRouter initialEntries={["/wingman"]}>
        <UiModeProvider><DashboardPage /></UiModeProvider>
      </MemoryRouter>,
    );

    const recent = within(screen.getByLabelText("Continue where you left off"));
    const trigger = recent.getByRole("button", { name: "Project actions for Focused Actions Room" });
    fireEvent.click(trigger);
    fireEvent.click(recent.getByRole("button", { name: "Copy project" }));
    expect(recent.getByRole("link", { name: "Open Focused Actions Room Copy" })).toBeTruthy();

    fireEvent.click(trigger);
    fireEvent.click(recent.getByRole("button", { name: "Delete project" }));
    expect(readProjectStore().projects.some(({ id }) => id === "focused-actions")).toBe(true);
    fireEvent.click(recent.getByRole("button", { name: "Confirm delete" }));
    expect(readProjectStore().projects.some(({ id }) => id === "focused-actions")).toBe(false);
    expect(recent.queryByRole("link", { name: "Open Focused Actions Room" })).toBeNull();
    expect(recent.getByRole("link", { name: "Open Focused Actions Room Copy" })).toBeTruthy();
  });

  it("opens Discovery for the selected project when editing from the focused strip", () => {
    window.localStorage.setItem("wingman-ui-mode-v1", "guided");
    recentProject("focused-edit", "Focused Edit Room");
    recentProject("different-active", "Another Room");

    function DiscoveryDestination() {
      return <output>{useLocation().search}</output>;
    }

    render(
      <MemoryRouter initialEntries={["/wingman"]}>
        <UiModeProvider>
          <Routes>
            <Route path="/wingman" element={<DashboardPage />} />
            <Route path={routeCatalogByKey.discovery.path} element={<DiscoveryDestination />} />
          </Routes>
        </UiModeProvider>
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Project actions for Focused Edit Room" }));
    fireEvent.click(screen.getByRole("button", { name: "Edit project" }));
    expect(screen.getByRole("status").textContent).toBe("?resume=project&interview=1&projectId=focused-edit");
    expect(readProjectStore().activeProjectId).toBe("focused-edit");
  });

  it("shows the next best action on an open focused project card", () => {
    window.localStorage.setItem("wingman-ui-mode-v1", "guided");
    recentProject("focused-readiness", "Focused Readiness Room", {
      stage: "Proposal Builder",
      resumeTo: "/wingman/proposal",
      updatedAt: new Date().toISOString(),
      createdAt: new Date().toISOString(),
      proposal: {
        title: "Draft",
        summary: "Draft",
        sections: [],
        products: [],
        assumptions: [],
        updatedAt: new Date().toISOString(),
        readinessScore: 62,
      },
    });

    render(
      <MemoryRouter initialEntries={["/wingman"]}>
        <UiModeProvider><DashboardPage /></UiModeProvider>
      </MemoryRouter>,
    );

    const recent = within(screen.getByLabelText("Continue where you left off"));
    const card = recent.getByText("Focused Readiness Room").closest("article")!;
    const action = within(card).getByTestId("project-next-best-action");
    expect(action.getAttribute("data-next-action-kind")).toBe("proposal-readiness");
    expect(action.textContent).toContain("Finish the proposal");
    expect(action.textContent).toContain("62%");
    expect(within(card).getByRole("link", { name: "Open proposal draft for Focused Readiness Room" }).getAttribute("href"))
      .toBe("/wingman/proposal?projectId=focused-readiness");
  });

  it("offers the way to every unfinished room from the focused strip", () => {
    window.localStorage.setItem("wingman-ui-mode-v1", "guided");
    recentProject("focused-extra-one", "Focused Extra One");
    recentProject("focused-extra-two", "Focused Extra Two");

    render(
      <MemoryRouter initialEntries={["/wingman"]}>
        <UiModeProvider>
          <DashboardPage />
        </UiModeProvider>
      </MemoryRouter>,
    );

    const recent = within(screen.getByLabelText("Continue where you left off"));

    // Three cards, and the strip says where the rest of them are: the rooms it
    // drops are the older ones, so a rep who cannot leave this page would lose
    // the work that was started first.
    expect(recent.getAllByRole("article")).toHaveLength(3);
    const all = recent.getByRole("link", { name: "See all projects" });
    expect(all.getAttribute("href")).toBe(routeCatalogByKey.projects.path);
    // A link beside the heading, not the page's second primary action: the hero's
    // room-template CTA is the only one of those.
    expect(all.className).not.toContain("wm-guided-primary-action");
  });

  it("keeps a closed room out of the slots an unfinished one needs", () => {
    window.localStorage.setItem("wingman-ui-mode-v1", "guided");
    recentProject("open-one", "Open One");
    recentProject("open-two", "Open Two");
    recentProject("open-three", "Open Three");
    // Upserted last, so it is the newest row and would lead a recency-only strip.
    recentProject("closed-one", "Closed One", { dealOutcome: "won" });

    render(
      <MemoryRouter initialEntries={["/wingman"]}>
        <UiModeProvider>
          <DashboardPage />
        </UiModeProvider>
      </MemoryRouter>,
    );

    const recent = within(screen.getByLabelText("Continue where you left off"));
    const names = recent.getAllByRole("article").map((card) => card.textContent ?? "");

    // The strip is headed "In progress", so a room whose deal has an outcome is
    // not the work it promises to continue: three open rooms fill the three
    // slots, and the closed one is what "See all projects" is for.
    expect(recent.getAllByRole("article")).toHaveLength(3);
    expect(names.some((text) => text.includes("Open One"))).toBe(true);
    expect(names.some((text) => text.includes("Open Two"))).toBe(true);
    expect(names.some((text) => text.includes("Open Three"))).toBe(true);
    expect(names.some((text) => text.includes("Closed One"))).toBe(false);
  });

  it("offers the video wall designer as a feature entry, not a second primary action", () => {
    window.localStorage.setItem("wingman-ui-mode-v1", "guided");

    render(
      <MemoryRouter initialEntries={["/wingman"]}>
        <UiModeProvider>
          <DashboardPage />
        </UiModeProvider>
      </MemoryRouter>,
    );

    const entry = screen.getByRole("link", { name: "Video wall designer" });
    expect(entry.getAttribute("href")).toBe("/wingman/videowall");
    // The hero already owns the page's primary action; this one is its own card,
    // so it says what it builds instead of repeating the CTA's treatment.
    expect(entry.className).toContain("wm-guided-wall-entry");
    expect(entry.className).not.toContain("wm-guided-primary-action");
    // The beginning is the shared sentence rather than a phrase written here: the
    // step it describes changed once, and a literal copy of the old wording kept
    // passing nothing.
    expect(entry.textContent).toContain(WALL_ENTRY_INTRO);
  });

  it("offers the wall entry under one name and one start in both readings", () => {
    render(
      <MemoryRouter initialEntries={["/wingman"]}>
        <UiModeProvider>
          <DashboardPage />
        </UiModeProvider>
      </MemoryRouter>,
    );

    // The unguided reading's card: one of six equal cards, so its title is the
    // entry's name and its body opens on how a design begins.
    const hub = within(screen.getByLabelText("Primary Wingman actions"));
    const card = hub.getByRole("link", { name: `Open ${WALL_ENTRY_NAME} in Wingman` });
    expect(card.getAttribute("href")).toBe(routeCatalogByKey.videowall.path);
    expect(card.textContent).toContain(WALL_ENTRY_INTRO);

    cleanup();
    window.localStorage.setItem("wingman-ui-mode-v1", "guided");
    render(
      <MemoryRouter initialEntries={["/wingman"]}>
        <UiModeProvider>
          <DashboardPage />
        </UiModeProvider>
      </MemoryRouter>,
    );

    // The focused reading's card says the same two things, so a rep who
    // switches readings is not told a different story about where a wall
    // design starts.
    const focused = screen.getByRole("link", { name: WALL_ENTRY_NAME });
    expect(focused.getAttribute("href")).toBe(routeCatalogByKey.videowall.path);
    expect(focused.textContent).toContain(WALL_ENTRY_INTRO);
  });

  it("offers the same template entry on the focused dashboard's card", () => {
    window.localStorage.setItem("wingman-ui-mode-v1", "guided");
    recentProject("focused-entry", "Focused Entry Room");
    saveTemplateFrom("focused-entry");

    render(
      <MemoryRouter initialEntries={["/wingman"]}>
        <UiModeProvider>
          <DashboardPage />
        </UiModeProvider>
      </MemoryRouter>,
    );

    const recent = within(screen.getByLabelText("Continue where you left off"));
    const entry = recent.getByRole("link", { name: "Open template: Acme standard room" });

    // The wording and destination the unguided card's menu and the gallery
    // card's action row use, so the two Home readings offer one action.
    expect(entry.getAttribute("href")).toBe("/wingman/templates/custom-acme");
  });
});
