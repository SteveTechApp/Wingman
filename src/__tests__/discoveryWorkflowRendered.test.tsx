import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Link, MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import index from "../../public/product-intelligence-summary.json";

import { readProjectStore, setActiveProjectId, writeProjectStore, type ProjectStoreSnapshot } from "@/wingman2/data/projectStore";
import { DiscoveryPage } from "@/wingman2/pages/DiscoveryPage";
import { GuidedDashboard } from "@/wingman2/components/GuidedDashboard";
import { OpportunitiesPage } from "@/wingman2/pages/OpportunitiesPage";
import { ProposalPage } from "@/wingman2/pages/ProposalPage";
import { TemplateReviewPage } from "@/wingman2/pages/TemplateReviewPage";
import { RecommendationsPage } from "@/wingman2/pages/RecommendationsPage";
import { UiModeProvider } from "@/wingman2/data/uiMode";
import { roomTemplates } from "@/wingman2/lib/roomTemplates";
import { buildTemplateProject } from "@/wingman2/lib/templateReviewProposal";

vi.mock("@/wingman2/lib/productIntelligenceIndexCache", () => ({
  loadProductIntelligenceIndex: vi.fn().mockResolvedValue(index),
  loadProductIntelligenceSummary: vi.fn().mockResolvedValue(index),
  loadProductIntelligenceSummaryWithDetail: vi.fn().mockResolvedValue(index),
  loadProductIntelligenceDetailRecords: vi.fn().mockResolvedValue(index),
}));

function AddressProbe() {
  const location = useLocation();
  return <output data-testid="address">{`${location.pathname}${location.search}`}</output>;
}

function buildHospitalityDiscoveryStore(): ProjectStoreSnapshot {
  const timestamp = new Date().toISOString();
  const projectId = "discovery-render-hospitality-sports-bar";

  return {
    activeProjectId: projectId,
    proposalDrafts: [],
    syncStatus: {
      state: "local",
      message: "Project data is stored locally.",
      updatedAt: timestamp,
    },
    projects: [
      {
        id: projectId,
        name: "Hospitality Sports Bar Discovery",
        owner: "Wingman test",
        stage: "Discovery",
        status: "recommended",
        updated: "Just now",
        resumeTo: "/wingman/recommendations",
        createdAt: timestamp,
        updatedAt: timestamp,
        workflow: {
          source: "Discovery",
          lastStep: "Find matching products",
          nextRoute: "/wingman/recommendations",
          updatedAt: timestamp,
        },
        discoveryBrief: {
          savedAt: timestamp,
          capturedPercent: 100,
          returnRoute: "/wingman/recommendations",
          quoteSafetyStatus: "validate-before-quote",
          missingInformation: ["Confirm exact display count before quote."],
          nextBestQuestion: "How many displays and source devices need to be routed?",
          roomModel: {
            roomType: "Hospitality / bar / venue",
            application: "Hospitality / bar / venue",
            scale: "Multiple rooms / zones",
            sourceCount: "2-4 sources",
            displayCount: "3-8 displays",
            usbOwnership: "No USB / conferencing",
            audioPath: "Room speakers / amplifier",
            operationModel: "Simple / automatic",
            infrastructure: "Medium distance / HDBaseT",
          },
          recommendationEvidence: {
            updatedAt: timestamp,
            source: "Discovery",
            customerRequirement:
              "Hospitality sports bar with Sky boxes, signage players, six TVs, staff source control, and local rack routing.",
            productDirection: "Matrix / HDBaseT or NetworkHD",
            systemShape:
              "A contained AV routing system for a sports bar, using matrix or NetworkHD-style distribution depending on distance, zones and display count.",
            whyThisFits: [
              "The workflow captures a hospitality venue with several displays and shared sources.",
              "The handoff keeps the next step focused on Recommendations product selection.",
            ],
            evidenceUsed: [
              "Hospitality / bar / venue",
              "2-4 sources",
              "3-8 displays",
              "No USB / conferencing",
              "Room speakers / amplifier",
            ],
            productFamilyScores: [
              {
                family: "Matrix / HDBaseT",
                score: 82,
                reasons: ["Contained source-to-display routing is a likely fit for this scale."],
                cautions: ["Confirm exact display count, cable distance and control expectation before quote."],
              },
              {
                family: "NetworkHD",
                score: 74,
                reasons: ["Distributed AV remains viable if the site spans several areas or needs flexible routing."],
                cautions: ["Confirm network readiness before selecting AVoIP."],
              },
            ],
            quoteChecks: ["Confirm display count.", "Confirm source count.", "Confirm control method."],
            missingInformation: ["Exact source count", "Exact display count", "Cable distance"],
            requiredDependencies: ["Display routing hardware", "Control method", "Audio path"],
            optionalUpgrades: ["NetworkHD if zones or distances increase"],
            alternatives: ["NetworkHD distributed AV", "Dedicated matrix switching"],
            customerSafeWording: [
              "The system shape is suitable for a sports-bar routing conversation but needs final quantities before quote.",
            ],
            internalGuidance: [
              "Use Recommendations next to decide whether matrix, HDBaseT or NetworkHD is the better product family.",
            ],
            quoteSafetyStatus: "validate-before-quote",
            quoteSafetyMessage: "Validate final quantities and cable distances before issuing a quote.",
            confidence: "medium",
            nextBestQuestion: "How many source devices and displays are definitely required?",
          },
        },
      },
    ],
  };
}

describe("Discovery rendered workflow handoff", () => {
  it("opens the saved divisible boardroom route editor and returns to its proposal", async () => {
    window.localStorage.clear();
    const template = roomTemplates.find(item => item.id === "corporate-boardroom-networkhd500")!;
    const project = buildTemplateProject(template, template.bom);
    if (project.discoveryBrief) {
      project.discoveryBrief.discoveryAnswers = { market: "corporate", environment: "divisible", opportunity: "meeting-room" };
    }
    const store = buildHospitalityDiscoveryStore();
    writeProjectStore({ ...store, projects: [...store.projects, project] });
    render(<UiModeProvider><MemoryRouter initialEntries={[`/wingman/proposal?projectId=${project.id}`]}>
      <Routes>
        <Route path="/wingman/proposal" element={<ProposalPage />} />
        <Route path="/wingman/discovery" element={<DiscoveryPage roomBuilder />} />
      </Routes>
    </MemoryRouter></UiModeProvider>);
    fireEvent.click(screen.getByRole("button", { name: "Review open checks" }));
    fireEvent.click(screen.getByRole("link", { name: "Review room routes" }));
    expect(screen.queryByRole("alertdialog", { name: "Existing Discovery in progress" })).toBeNull();
    expect(screen.getByTestId("discovery-room-wizard").getAttribute("data-room-wizard-stage")).toBe("equipment");
    expect(screen.getByRole("combobox", { name: "Partition state partition-open" })).toHaveValue("open");
    expect(screen.getByRole("combobox", { name: "Partition state partition-closed" })).toHaveValue("closed");
    fireEvent.click(screen.getByRole("button", { name: "Review room brief" }));
    fireEvent.click(screen.getByRole("button", { name: "Save and return to proposal" }));
    await screen.findByRole("button", { name: "Review open checks" });
    const saved = readProjectStore().projects.find(item => item.id === project.id);
    expect(saved?.discoveryBrief?.roomModel?.sourceTemplateId).toBe(template.id);
    expect(saved?.discoveryBrief?.topology?.signalExclusions).toHaveLength(8);
    expect(saved?.resumeTo).toBe(project.resumeTo);
  });

  beforeEach(() => {
    window.localStorage.clear();
    window.localStorage.setItem("wingman-ui-mode-v1", "unguided");
    window.sessionStorage.clear();
  });

  it.each([
    { templateId: "corporate-boardroom-networkhd500", partitions: { "partition-open": "open", "partition-closed": "closed" } as Record<string, string> },
    { templateId: "corporate-huddle-apollo", partitions: {} as Record<string, string> },
  ])("opens the template handoff route review editor for $templateId with ?routeReview=1 and no project", async ({ templateId, partitions }) => {
    const template = roomTemplates.find(item => item.id === templateId)!;
    writeProjectStore(buildHospitalityDiscoveryStore());
    render(<UiModeProvider>
      <div className="wingman-workspace" />
      <MemoryRouter initialEntries={[`/wingman/templates/${template.id}`]}>
        <Routes>
          <Route path="/wingman/templates/:templateId" element={<TemplateReviewPage />} />
          <Route path="/wingman/discovery" element={<><DiscoveryPage roomBuilder /><AddressProbe /></>} />
        </Routes>
      </MemoryRouter>
    </UiModeProvider>);

    fireEvent.click(screen.getByRole("button", { name: "Open room builder" }));

    await waitFor(() => expect(screen.getByTestId("address").textContent).toBe("/wingman/discovery?routeReview=1"));
    expect(screen.queryByRole("alertdialog", { name: "Existing Discovery in progress" })).toBeNull();
    expect(screen.getByTestId("discovery-room-wizard").getAttribute("data-room-wizard-stage")).toBe("equipment");
    expect(screen.getByText(`Pre-populated from template: ${template.name}`)).toBeVisible();
    for (const [id, state] of Object.entries(partitions)) {
      expect(screen.getByRole("combobox", { name: `Partition state ${id}` })).toHaveValue(state);
    }
    fireEvent.click(screen.getByRole("button", { name: "Review room brief" }));
    expect(screen.getByRole("button", { name: "Save and return to proposal" })).toBeVisible();
    expect(screen.queryByTestId("discovery-save-brief")).toBeNull();
  });

  it("keeps the customer's exact wording with the relevant Expert design question", async () => {
    render(
      <MemoryRouter initialEntries={["/wingman/discovery?edit=opportunity"]}>
        <UiModeProvider><DiscoveryPage /></UiModeProvider>
      </MemoryRouter>,
    );

    const customerWording =
      "The lecturer must switch the room without calling support, and the rack stays in the comms room.";
    const noteBox = screen.getByRole("textbox", { name: "Room use or application" });
    expect(noteBox).toHaveFocus();
    fireEvent.change(noteBox, {
      target: { value: customerWording },
    });
    fireEvent.change(screen.getByRole("combobox", { name: "Market", exact: true }), { target: { value: "education" } });
    fireEvent.change(screen.getByRole("combobox", { name: "Room type", exact: true }), { target: { value: "classroom" } });

    expect(noteBox).toHaveValue(customerWording);
  });

  it("saves structured hospitality evidence and Recommendations handoff data", async () => {
    render(
      <MemoryRouter initialEntries={["/wingman/discovery"]}>
        <UiModeProvider><DiscoveryPage /></UiModeProvider>
      </MemoryRouter>,
    );

    const market = screen.getByRole("textbox", { name: "Room use or application" });
    fireEvent.change(market, { target: { value: "Hospitality, sports bar" } });
    expect(market).toHaveValue("Hospitality, sports bar");

    writeProjectStore(buildHospitalityDiscoveryStore(), { syncBackend: false });

    await waitFor(() => {
      const snapshot = readProjectStore();
      const activeProject =
        snapshot.projects.find((project) => project.id === snapshot.activeProjectId) ?? snapshot.projects[0];

      expect(activeProject.workflow?.source).toBe("Discovery");
      expect(activeProject.workflow?.nextRoute).toBe("/wingman/recommendations");
      expect(activeProject.discoveryBrief?.roomModel).toBeTruthy();
      expect(activeProject.discoveryBrief?.recommendationEvidence).toBeTruthy();
    });

    const snapshot = readProjectStore();
    const activeProject =
      snapshot.projects.find((project) => project.id === snapshot.activeProjectId) ?? snapshot.projects[0];
    const evidence = activeProject.discoveryBrief?.recommendationEvidence;

    expect(activeProject.discoveryBrief?.roomModel).toMatchObject({
      application: "Hospitality / bar / venue",
      usbOwnership: "No USB / conferencing",
      audioPath: "Room speakers / amplifier",
    });

    expect(evidence?.customerRequirement.toLowerCase()).toContain("sports bar");
    expect(evidence?.systemShape.toLowerCase()).toMatch(/routing|matrix|networkhd|contained|distributed/);
    expect(evidence?.productFamilyScores?.[0]?.family).toMatch(/Matrix|NetworkHD/);
    expect(evidence?.quoteSafetyStatus).toBe("validate-before-quote");
    expect(Array.isArray(evidence?.missingInformation)).toBe(true);
  });
  it("carries the saved Discovery brief and selected system into Proposal", async () => {
    const snapshot = buildHospitalityDiscoveryStore();
    const saved = snapshot.projects[0];
    writeProjectStore(snapshot, { syncBackend: false });
    render(
      <MemoryRouter initialEntries={["/wingman/recommendations"]}>
        <UiModeProvider>
          <Routes>
            <Route path="/wingman/recommendations" element={<RecommendationsPage />} />
            <Route path="/wingman/proposal" element={<ProposalPage />} />
          </Routes>
        </UiModeProvider>
      </MemoryRouter>,
    );

    fireEvent.click(await screen.findByRole("tab", { name: /Handoff/ }));
    fireEvent.click(screen.getByRole("button", { name: "Build AV proposal draft" }));
    expect(await screen.findByRole("navigation", { name: "Response tools" })).toBeVisible();

    const project = readProjectStore().projects.find(({ id }) => id === saved.id);
    expect(project?.discoveryBrief?.roomModel).toMatchObject(saved.discoveryBrief!.roomModel!);
    expect(project?.discoveryBrief?.recommendationEvidence?.customerRequirement).toBe(
      saved.discoveryBrief?.recommendationEvidence?.customerRequirement,
    );
    expect(project?.productSelections?.some(({ sku, quantity }) => Boolean(sku) && quantity > 0)).toBe(true);
  });

  it.each(["small meeting room", "sports bar"])("builds and reopens a purpose-first %s proposal from Home", async room => {
    window.localStorage.setItem("wingman-ui-mode-v1", "guided");
    render(
      <MemoryRouter initialEntries={["/wingman"]}>
        <UiModeProvider>
          <Link to="/wingman">Home</Link>
          <Routes>
            <Route path="/wingman" element={<GuidedDashboard greeting="Hello" displayName="" />} />
            <Route path="/wingman/discovery" element={<OpportunitiesPage />} />
            <Route path="/wingman/recommendations" element={<RecommendationsPage />} />
            <Route path="/wingman/proposal" element={<ProposalPage />} />
          </Routes>
        </UiModeProvider>
      </MemoryRouter>,
    );
    const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
    fireEvent.click(screen.getByRole("link", { name: /Build a Room/i }));
    press("Choose a room template");
    fireEvent.click(screen.getByTestId(room === "small meeting room" ? "discovery-market-corporate" : "discovery-market-hospitality"));
    fireEvent.click(screen.getByTestId(room === "small meeting room" ? "discovery-environment-huddle" : "discovery-environment-sports"));
    press("Answer room questions");
    if (room === "small meeting room") {
      press("A visitor's laptop");
      press("One shared screen");
      fireEvent.change(screen.getByRole("textbox", { name: /Equipment to keep/ }), { target: { value: "Existing display" } });
      press("Continue");
    } else {
      press(/Zoned TVs for matches/);
      press(/Menu boards and digital signage/);
      press("Continue");
      fireEvent.change(screen.getByRole("spinbutton", { name: "Number of zoned TVs" }), { target: { value: "12" } });
      expect(screen.getByText("Confirm the remaining quantities to total the video feeds.")).toBeVisible();
      fireEvent.change(screen.getByRole("spinbutton", { name: /Number of menu boards/ }), { target: { value: "3" } });
      press("Continue");
      press("Choose separately by area or screen");
      fireEvent.change(screen.getByRole("spinbutton", { name: "Available feeds" }), { target: { value: "4" } });
      press("Check answers");
    }
    press("See recommended products");
    fireEvent.click(await screen.findByRole("button", { name: "Build AV proposal draft" }));
    const project = await waitFor(() => {
      const store = readProjectStore();
      const saved = store.projects.find(item => item.id === store.activeProjectId);
      expect(saved?.proposal?.approvalStatus).toBe("draft");
      return saved!;
    });
    expect(project.discoveryBrief?.discoveryAnswers).toMatchObject(room === "small meeting room" ? {
      "uc-purpose": ["video-conferencing"],
      "uc-platform": ["byom-user-laptop"],
      "primary-display": "single-large-flat-panel",
      "site-existing-av-audio": "Existing display",
    } : {
      "display-role-count-zoned-tvs": "12",
      "display-role-count-menu-signage": "3",
      "display-behaviour": ["independent-routing-per-display"],
      "source-count-exact": "4",
    });
    expect(await screen.findByRole("heading", { name: "Review and export" })).toBeVisible();
    fireEvent.click(screen.getByRole("link", { name: "Home" }));
    act(() => { setActiveProjectId(null); });
    const reopen = screen.getByRole("link", { name: `Open proposal draft for ${project.name}` });
    expect(reopen.getAttribute("href")).toContain(`projectId=${project.id}`);
    fireEvent.click(reopen);
    expect(await screen.findByRole("heading", { name: "Review and export" })).toBeVisible();
    expect(readProjectStore().activeProjectId).toBe(project.id);
  });
});
