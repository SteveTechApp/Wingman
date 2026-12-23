import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import index from "../../public/product-intelligence-summary.json";

import { DiscoveryPage } from "@/wingman2/pages/DiscoveryPage";
import { TemplateReviewPage } from "@/wingman2/pages/TemplateReviewPage";
import { UiModeProvider } from "@/wingman2/data/uiMode";
import { roomTemplates } from "@/wingman2/lib/roomTemplates";
import { normaliseProjectTopology, type ProjectTopology } from "@/wingman2/lib/projectTopology";
import { templateRoomBuilderHandoff } from "@/wingman2/lib/templateRoomBuilderHandoff";
import {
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
