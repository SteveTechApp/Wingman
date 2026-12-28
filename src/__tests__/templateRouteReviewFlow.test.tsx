import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import index from "../../public/product-intelligence-summary.json";

import { DiscoveryPage } from "@/wingman2/pages/DiscoveryPage";
import { TemplateReviewPage } from "@/wingman2/pages/TemplateReviewPage";
import { UiModeProvider } from "@/wingman2/data/uiMode";
import { roomTemplates } from "@/wingman2/lib/roomTemplates";
import { normaliseProjectTopology, type ProjectTopology } from "@/wingman2/lib/projectTopology";
import { projectTopologyTechnicalChecks } from "@/wingman2/lib/projectTopologyReview";
import { templateRoomBuilderHandoff } from "@/wingman2/lib/templateRoomBuilderHandoff";
import { createBlankCustomRoomTemplate, saveCustomRoomTemplate } from "@/wingman2/lib/customRoomTemplates";
import { DISCOVERY_BRIEF_KEY, DISCOVERY_SNAPSHOT_KEY } from "@/wingman2/data/workflowHandoff";
import { readTemplateRouteReviewRoomBuilderSession } from "@/wingman2/pages/discovery/discoveryTemplateDraft";
import {
  setReviewScope, syncTemplateRouteReview,
  readTemplateRouteReviewTopology,
  writeTemplateRouteReviewTopology,
} from "@/wingman2/lib/templateRouteReview";

vi.mock("@/wingman2/lib/productIntelligenceIndexCache", () => ({
  loadProductIntelligenceIndex: vi.fn().mockResolvedValue(index),
  loadProductIntelligenceSummary: vi.fn().mockResolvedValue(index),
  loadProductIntelligenceDetailRecords: vi.fn().mockResolvedValue(index),
}));

function AddressProbe() {
  const location = useLocation();
  return <output data-testid="address">{`${location.pathname}${location.search}`}</output>;
}

function renderTemplateWorkspace(initialEntry: string) {
  return render(
    <UiModeProvider>
      <div className="wingman-workspace" />
      <MemoryRouter initialEntries={[initialEntry]}>
        <Routes>
          <Route path="/wingman/templates/:templateId" element={<><TemplateReviewPage /><AddressProbe /></>} />
          <Route path="/wingman/discovery" element={<><DiscoveryPage roomBuilder /><AddressProbe /></>} />
        </Routes>
      </MemoryRouter>
    </UiModeProvider>,
  );
}

function huddleRouteTopology(): ProjectTopology {
  const huddle = roomTemplates.find((template) => template.id === "corporate-huddle-apollo")!;
  const topology = normaliseProjectTopology(templateRoomBuilderHandoff(huddle, huddle.bom).topology);
  const laptop = topology.devices.find((device) => device.signalRole === "source")!;
  const display = topology.devices.find((device) => device.signalRole === "destination")!;
  const processor = topology.devices.find((device) => device.signalRole === "processor")!;
  const ucHost = topology.devices.find((device) => device.id.endsWith("-uc-host"))!;
  laptop.ports = [
    { id: "out", name: "HDMI out", direction: "output", connector: "HDMI", services: ["video"], status: "confirmed" },
    { id: "host", name: "USB host", direction: "input", connector: "USB-C", services: ["usb-2"], status: "confirmed" },
  ];
  display.ports = [
    { id: "in", name: "HDMI in", direction: "input", connector: "HDMI", services: ["video"], status: "confirmed" },
  ];
  processor.ports = [
    { id: "in", name: "HDMI in", direction: "input", connector: "HDMI", services: ["video"], status: "confirmed" },
    { id: "out", name: "HDMI out", direction: "output", connector: "HDMI", services: ["video"], status: "confirmed" },
  ];
  ucHost.ports = [
    { id: "camera", name: "USB camera", direction: "output", connector: "USB-C", services: ["usb-2"], status: "confirmed" },
  ];
  topology.connections = [
    {
      id: "huddle-input",
      fromDeviceId: laptop.id,
      fromPort: "out",
      toDeviceId: processor.id,
      toPort: "in",
      services: ["video"],
      transport: "hdmi",
      lengthMode: "confirmed",
      lengthMetres: 1,
      status: "confirmed",
    },
    {
      id: "huddle-video",
      fromDeviceId: processor.id,
      fromPort: "out",
      toDeviceId: display.id,
      toPort: "in",
      services: ["video"],
      transport: "hdmi",
      lengthMode: "confirmed",
      lengthMetres: 2,
      status: "confirmed",
    },
    {
      id: "huddle-usb",
      fromDeviceId: ucHost.id,
      fromPort: "camera",
      toDeviceId: laptop.id,
      toPort: "host",
      services: ["usb-2"],
      transport: "usb-data",
      lengthMode: "confirmed",
      lengthMetres: 1,
      status: "confirmed",
    },
  ];
  topology.signalRequirements = [
    {
      id: "huddle-share",
      fromDeviceId: laptop.id,
      fromUnit: 1,
      toDeviceId: display.id,
      toUnit: 1,
      services: ["video"],
    },
    {
      id: "huddle-call",
      fromDeviceId: ucHost.id,
      fromUnit: 1,
      toDeviceId: laptop.id,
      toUnit: 1,
      services: ["usb-2"],
    },
  ];
  return topology;
}

describe("template route review flow", () => {
  beforeEach(() => {
    setReviewScope("");
    window.localStorage.clear();
    window.sessionStorage.clear();
    window.localStorage.setItem("wingman-ui-mode-v1", "unguided");
  });

  it.each([
    "corporate-boardroom-networkhd500",
    "corporate-huddle-apollo",
  ])("validates the built-in %s template from its handoff topology", (templateId) => {
    renderTemplateWorkspace(`/wingman/templates/${templateId}`);
    fireEvent.click(screen.getByRole("tab", { name: "Proposal" }));

    expect(screen.getByText(/Confirm the output interfaces and signal services for each source/)).toBeVisible();
    expect(screen.queryByText(/Add the sources, processing devices and destinations required by this room/)).toBeNull();
    expect(screen.queryByText(/transmitter\(s\) selected but no receiver/)).toBeNull();
    expect((screen.getByRole("button", { name: "Export proposal" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("saves route evidence in the template room builder and clears the export gate", async () => {
    const huddle = roomTemplates.find((template) => template.id === "corporate-huddle-apollo")!;
    writeTemplateRouteReviewTopology(huddle.id, huddleRouteTopology());

    renderTemplateWorkspace(`/wingman/templates/${huddle.id}`);
    fireEvent.click(screen.getByRole("tab", { name: "Proposal" }));
    expect(screen.getAllByText(/Verify interface compatibility/).length).toBeGreaterThan(0);
    expect((screen.getByRole("button", { name: "Export proposal" }) as HTMLButtonElement).disabled).toBe(true);

    fireEvent.click(screen.getByRole("tab", { name: "Room design" }));
    fireEvent.click(screen.getByRole("button", { name: "Open room builder" }));
    expect(screen.getByTestId("address").textContent).toBe("/wingman/discovery?routeReview=1");
    expect(screen.getByTestId("discovery-room-wizard").getAttribute("data-room-wizard-stage")).toBe("equipment");

    fireEvent.click(screen.getByRole("button", { name: "Review room brief" }));
    const checkIds = screen.getAllByRole("textbox", { name: /^Evidence for / })
      .map((field) => field.getAttribute("aria-label")!.replace("Evidence for ", ""));
    expect(checkIds).toEqual(expect.arrayContaining(["compatibility-huddle-video", "compatibility-huddle-usb"]));
    for (const checkId of checkIds) {
      const field = screen.getByRole("textbox", { name: `Evidence for ${checkId}`, exact: true });
      fireEvent.change(field, { target: { value: `Verified evidence for ${checkId}` } });
      fireEvent.click(within(field.closest("li")!).getByRole("button", { name: "Record verified evidence" }));
    }
    fireEvent.click(screen.getByRole("button", { name: "Save and return to proposal" }));

    await screen.findByRole("button", { name: "Export proposal" });
    expect(screen.getByTestId("address").textContent).toBe(`/wingman/templates/${huddle.id}?stage=blockers`);
    expect(screen.getByRole("tab", { name: "Proposal", exact: true }).getAttribute("aria-selected")).toBe("true");
    expect((screen.getByRole("button", { name: "Export proposal" }) as HTMLButtonElement).disabled).toBe(false);
    expect(screen.getByTestId("template-preissue-blockers-clear")).toBeVisible();

    const stored = readTemplateRouteReviewTopology(huddle.id);
    expect(stored?.technicalCheckRecords).toEqual(expect.arrayContaining([
      expect.objectContaining({ checkId: "compatibility-huddle-video", evidence: "Verified evidence for compatibility-huddle-video" }),
      expect.objectContaining({ checkId: "compatibility-huddle-usb", evidence: "Verified evidence for compatibility-huddle-usb" }),
    ]));
  });

  it("keeps the template route review handoff and stage across a reload without writing the shared Discovery snapshot", async () => {
    const huddle = roomTemplates.find((template) => template.id === "corporate-huddle-apollo")!;
    writeTemplateRouteReviewTopology(huddle.id, huddleRouteTopology());
    const first = renderTemplateWorkspace(`/wingman/templates/${huddle.id}`);
    const sharedBefore = {
      snapshot: window.localStorage.getItem(DISCOVERY_SNAPSHOT_KEY),
      brief: window.localStorage.getItem(DISCOVERY_BRIEF_KEY),
    };
    fireEvent.click(screen.getByRole("button", { name: "Open room builder" }));
    await waitFor(() => expect(screen.getByTestId("address").textContent).toBe("/wingman/discovery?routeReview=1"));
    expect(screen.getByTestId("discovery-room-wizard")).toHaveAttribute("data-room-wizard-stage", "equipment");
    expect(screen.getByText(`Pre-populated from template: ${huddle.name}`)).toBeVisible();

    fireEvent.click(screen.getByRole("button", { name: "Review room brief" }));
    expect(screen.getByTestId("discovery-room-wizard")).toHaveAttribute("data-room-wizard-stage", "review");
    await waitFor(() => expect(readTemplateRouteReviewRoomBuilderSession()).toMatchObject({
      stage: "review",
      handoff: { mode: "standard", routeReviewTemplateId: huddle.id },
    }));

    first.unmount();
    renderTemplateWorkspace("/wingman/discovery?routeReview=1");
    expect(screen.queryByRole("alertdialog", { name: "Existing Discovery in progress" })).toBeNull();
    expect(screen.getByTestId("discovery-room-wizard")).toHaveAttribute("data-room-wizard-stage", "review");
    expect(screen.getByText(`Pre-populated from template: ${huddle.name}`)).toBeVisible();
    expect(screen.getByRole("button", { name: "Save and return to proposal" })).toBeVisible();
    expect({
      snapshot: window.localStorage.getItem(DISCOVERY_SNAPSHOT_KEY),
      brief: window.localStorage.getItem(DISCOVERY_BRIEF_KEY),
    }).toEqual(sharedBefore);
  });

  it("reopens the template route-review room builder on the open room-size row", async () => {
    const huddle = roomTemplates.find((template) => template.id === "corporate-huddle-apollo")!;
    const custom = saveCustomRoomTemplate(createBlankCustomRoomTemplate({
      name: "Huddle size row template",
      vertical: "Corporate",
      application: "Meeting room / boardroom",
      scale: "Single small room",
      summary: "Route review room-size reload check.",
      discoveryAnswers: {
        market: "corporate", environment: "huddle", opportunity: "meeting-room",
        scale: "single-small-room", "environment-inferred-scale": "single-small-room",
      },
      discoveryNotes: {},
    }), { sourceTemplateId: huddle.id });
    writeTemplateRouteReviewTopology(custom.id, huddleRouteTopology());

    const first = renderTemplateWorkspace(`/wingman/templates/${custom.id}`);
    fireEvent.click(screen.getByRole("button", { name: "Open room builder" }));
    await waitFor(() => expect(screen.getByTestId("address").textContent).toBe("/wingman/discovery?routeReview=1"));
    expect(screen.getByTestId("discovery-room-wizard")).toHaveAttribute("data-room-wizard-stage", "equipment");

    fireEvent.click(screen.getByRole("button", { name: "Review room brief" }));
    fireEvent.click(screen.getByRole("button", { name: "Change room size" }));
    const wizard = screen.getByTestId("discovery-room-wizard");
    expect(wizard).toHaveAttribute("data-room-wizard-stage", "questions");
    expect(screen.getByRole("heading", { name: "How big is the space people will use?" })).toBeVisible();
    expect(within(wizard).queryByRole("button", { name: "Change room size" })).toBeNull();
    await waitFor(() => expect(readTemplateRouteReviewRoomBuilderSession()).toMatchObject({
      stage: "questions", builderEditScale: true, activeStepIndex: expect.any(Number),
    }));

    first.unmount();
    renderTemplateWorkspace("/wingman/discovery?routeReview=1");
    const reopened = screen.getByTestId("discovery-room-wizard");
    expect(reopened).toHaveAttribute("data-room-wizard-stage", "questions");
    expect(screen.getByRole("heading", { name: "How big is the space people will use?" })).toBeVisible();
    expect(within(reopened).queryByRole("button", { name: "Change room size" })).toBeNull();
  });

  it("reconciles a saved route review with current template equipment rows", () => {
    const huddle = roomTemplates.find((template) => template.id === "corporate-huddle-apollo")!;
    const saved = huddleRouteTopology();
    saved.devices.push({ ...saved.devices[0], id: "rep-added-device", name: "Rep added adapter" });
    writeTemplateRouteReviewTopology(huddle.id, saved);
    const row = huddle.bom.find((item) => item.type === "Required")!;
    const editedRows = huddle.bom.map((item) => item.id === row.id ? { ...item, qty: item.qty + 3 } : item);

    const handoff = templateRoomBuilderHandoff(huddle, editedRows);

    expect(handoff.routeReviewTemplateId).toBe(huddle.id);
    expect(handoff.topology?.devices.find((device) => device.id === row.id)?.quantity).toBe(row.qty + 3);
    expect(handoff.topology?.devices.some((device) => device.id === "rep-added-device")).toBe(true);
    expect(handoff.topology?.connections.map((connection) => connection.id)).toEqual(
      expect.arrayContaining(["huddle-input", "huddle-video", "huddle-usb"]),
    );
    expect(handoff.topology?.signalRequirements?.map((requirement) => requirement.id)).toEqual(
      expect.arrayContaining(["huddle-share", "huddle-call"]),
    );
  });

  it("clears stale device data when a template row changes product", () => {
    const huddle = roomTemplates.find((template) => template.id === "corporate-huddle-apollo")!;
    const saved = huddleRouteTopology();
    const target = saved.devices.find((device) => device.signalRole === "source")!;
    target.status = "confirmed";
    target.signalRole = "processor";
    target.ownership = "wyrestorm";
    target.unitLocationIds = { 1: "template-room" };
    writeTemplateRouteReviewTopology(huddle.id, saved);
    const row = huddle.bom.find((item) => item.id === target.id)!;
    const editedRows = huddle.bom.map((item) => item.id === row.id
      ? { ...item, model: "REPLACED-MODEL", manufacturer: "Extron", description: "Replacement source" }
      : item);

    const handoff = templateRoomBuilderHandoff(huddle, editedRows);
    const device = handoff.topology?.devices.find((item) => item.id === row.id);

    expect(device).toMatchObject({
      id: row.id,
      name: "Replacement source",
      manufacturer: "Extron",
      sku: "REPLACED-MODEL",
      quantity: row.qty,
      locationId: target.locationId,
      status: "assumed",
      ownership: "third-party",
    });
    expect(device?.ports).toBeUndefined();
    expect(device?.unitLocationIds).toBeUndefined();
    expect(device?.signalRole).not.toBe("processor");
    const incoming = handoff.topology?.connections.find((connection) => connection.id === "huddle-input");
    expect(incoming?.fromPort).toBeUndefined();
    expect(incoming?.status).toBe("assumed");
    const usb = handoff.topology?.connections.find((connection) => connection.id === "huddle-usb");
    expect(usb?.toPort).toBeUndefined();
    const unchanged = handoff.topology?.connections.find((connection) => connection.id === "huddle-video");
    expect(unchanged?.fromPort).toBe("out");
  });

  it("drops routes and required paths that reference an excluded template row", () => {
    const huddle = roomTemplates.find((template) => template.id === "corporate-huddle-apollo")!;
    const saved = huddleRouteTopology();
    const source = saved.devices.find((device) => device.signalRole === "source")!;
    const display = saved.devices.find((device) => device.signalRole === "destination")!;
    saved.signalExclusions = [{
      id: "exclude-source-cross",
      fromDeviceId: source.id,
      fromUnit: 1,
      toDeviceId: display.id,
      toUnit: 1,
      services: ["video"],
    }];
    writeTemplateRouteReviewTopology(huddle.id, saved);
    const row = huddle.bom.find((item) => item.id === source.id)!;
    const editedRows = huddle.bom.map((item) => item.id === row.id ? { ...item, status: "excluded", qty: 0 } : item);

    const handoff = templateRoomBuilderHandoff(huddle, editedRows);

    expect(handoff.topology?.devices.some((device) => device.id === row.id)).toBe(false);
    expect(handoff.topology?.connections.map((connection) => connection.id)).toEqual(["huddle-video"]);
    expect(handoff.topology?.signalRequirements).toEqual([]);
    expect(handoff.topology?.signalExclusions).toEqual([]);
  });

  it("isolates unsaved reviews and never automatically rebases a conflict", async () => {
    let workspace = "a";
    const revisions: string[] = [];
    const saved = huddleRouteTopology();
    vi.spyOn(window, "confirm").mockReturnValue(false);
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
      if (url.endsWith("/auth/session")) return Response.json({ session: { workspace: { id: workspace }, user: { id: "u" } } });
      if (init?.method === "POST") {
        revisions.push(JSON.parse(String(init.body)).baseServerTimestamp);
        return Response.json({ topology: saved, serverTimestamp: "new" }, { status: 409 });
      }
      return Response.json({ ok: true });
    });
    try {
      await syncTemplateRouteReview("room");
      writeTemplateRouteReviewTopology("room", saved);
      await syncTemplateRouteReview("room");
      await syncTemplateRouteReview("room");
      workspace = "b";
      expect(await syncTemplateRouteReview("room")).toBeNull();
      expect(revisions).toEqual([undefined, undefined]);
    } finally { vi.unstubAllGlobals(); vi.restoreAllMocks(); }
  });

  it("hydrates a template route review saved by another browser", async () => {
    const huddle = roomTemplates.find((template) => template.id === "corporate-huddle-apollo")!;
    const saved = huddleRouteTopology();
    saved.technicalCheckRecords = projectTopologyTechnicalChecks(saved).map((check) => ({
      checkId: check.id,
      evidence: `Server evidence for ${check.id}`,
      evidenceFingerprint: check.evidenceFingerprint,
      reviewedAt: "2026-12-23T00:00:00.000Z",
    }));
    const serverTimestamp = "2026-12-23T10:00:00.000Z";
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => ({
      ok: true,
      status: 200,
      json: async () => String(_input).endsWith("/auth/session")
        ? { session: { workspace: { id: "team" }, user: { id: "rep" } } }
        : (init?.method === "POST"
        ? { ok: true, serverTimestamp }
        : { ok: true, topology: saved, serverTimestamp }),
    }) as Response);
    vi.stubGlobal("fetch", fetchMock);
    try {
      expect(readTemplateRouteReviewTopology(huddle.id)).toBeNull();
      renderTemplateWorkspace(`/wingman/templates/${huddle.id}`);
      fireEvent.click(screen.getByRole("tab", { name: "Proposal" }));

      await waitFor(() => expect(readTemplateRouteReviewTopology(huddle.id)?.connections.map((connection) => connection.id))
        .toEqual(expect.arrayContaining(["huddle-video"])));
      await waitFor(() => expect((screen.getByRole("button", { name: "Export proposal" }) as HTMLButtonElement).disabled).toBe(false));
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringContaining("/api/wingman/template-route-review/sync"),
        expect.objectContaining({ credentials: "include" }),
      );
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("waits for a server-saved review before opening the template room builder", async () => {
    const huddle = roomTemplates.find((template) => template.id === "corporate-huddle-apollo")!;
    const saved = huddleRouteTopology();
    const serverTimestamp = "2026-12-23T11:00:00.000Z";
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => ({
      ok: true,
      status: 200,
      json: async () => String(_input).endsWith("/auth/session")
        ? { session: { workspace: { id: "team" }, user: { id: "rep" } } }
        : (init?.method === "POST"
        ? { ok: true, serverTimestamp }
        : { ok: true, topology: saved, serverTimestamp }),
    }) as Response);
    vi.stubGlobal("fetch", fetchMock);
    try {
      renderTemplateWorkspace(`/wingman/templates/${huddle.id}`);
      fireEvent.click(screen.getByRole("button", { name: "Open room builder" }));

      await waitFor(() => expect(screen.getByTestId("address").textContent).toBe("/wingman/discovery?routeReview=1"));
      expect(readTemplateRouteReviewTopology(huddle.id)?.connections.map((connection) => connection.id))
        .toEqual(expect.arrayContaining(["huddle-video"]));
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("keeps route review on a custom copy of a route-review template", () => {
    const huddle = roomTemplates.find((template) => template.id === "corporate-huddle-apollo")!;
    const custom = {
      ...huddle,
      id: "custom-huddle-copy",
      customTemplate: true as const,
      createdAt: "2026-12-23T00:00:00.000Z",
      updatedAt: "2026-12-23T00:00:00.000Z",
      schemaVersion: 4,
      sourceTemplateId: huddle.id,
      discoveryAnswers: {},
      discoveryNotes: {},
    };

    const handoff = templateRoomBuilderHandoff(custom, custom.bom);

    expect(handoff.routeReviewTemplateId).toBe(custom.id);
    expect(handoff.topology?.devices.length).toBeGreaterThan(0);
  });
});
