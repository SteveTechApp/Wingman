import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it } from "vitest";

import { DiscoveryPage } from "@/wingman2/pages/DiscoveryPage";
import { readProjectStore } from "@/wingman2/data/projectStore";
import { UiModeProvider } from "@/wingman2/data/uiMode";

describe("Expert room design workspace", () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.localStorage.setItem("wingman-ui-mode-v1", "unguided");
    window.sessionStorage.clear();
  });

  it("organizes technical discovery into independently navigable room sections", async () => {
    render(
      <MemoryRouter>
        <UiModeProvider><DiscoveryPage /></UiModeProvider>
      </MemoryRouter>,
    );

    expect(await screen.findByRole("heading", { name: "Room requirements" })).toBeVisible();
    expect(screen.getByRole("heading", { name: "What type of opportunity is this?" })).toBeVisible();
    fireEvent.click(screen.getByText("Room identity, use and layout"));
    expect(screen.getByRole("textbox", { name: "Room or space type" })).toBeVisible();
    expect(screen.getByRole("checkbox", { name: "Divisible room" })).toBeVisible();
    expect(screen.getByRole("checkbox", { name: "Overflow space" })).toBeVisible();
    expect(screen.getByRole("checkbox", { name: "Outdoor area" })).toBeVisible();
    expect(screen.getByRole("spinbutton", { name: "Number of spaces or zones" })).toBeVisible();
    expect(screen.queryByText("Purpose and market context (optional)")).not.toBeInTheDocument();
    fireEvent.change(screen.getByRole("textbox", { name: "Market / application" }), { target: { value: "Education, lecture capture" } });
    fireEvent.change(screen.getByRole("textbox", { name: "Room or space type" }), { target: { value: "Seminar suite" } });
    fireEvent.change(screen.getByRole("spinbutton", { name: "Number of spaces or zones" }), { target: { value: "3" } });
    fireEvent.click(screen.getByRole("checkbox", { name: "Divisible room" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Overflow space" }));
    fireEvent.click(screen.getByRole("button", { name: /Site conditions/ }));
    fireEvent.click(screen.getByRole("button", { name: /These details need an onsite check/ }));
    fireEvent.change(screen.getByRole("spinbutton", { name: "Length (m)" }), { target: { value: "12" } });
    expect(screen.getByRole("button", { name: /These details need an onsite check/ })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: /Verification & handover/ }));
    fireEvent.click(screen.getByRole("button", { name: /Verify the required AV functions/ }));
    fireEvent.click(screen.getByText("Add an exact detail or voice note (optional)"));
    fireEvent.change(screen.getByRole("textbox", { name: "Design notes and exact details" }), {
      target: { value: "Test every lectern route with the site AV lead." },
    });
    const saveButton = screen.getByRole("button", { name: "Save room brief" });
    fireEvent.click(saveButton);
    expect(screen.getByText("Saving room brief…")).toBeVisible();
    expect(saveButton).toBeDisabled();
    const firstConfirmation = (await screen.findByText(/Room brief saved to your project/)).textContent;
    expect(saveButton).toBeEnabled();
    expect(firstConfirmation).toContain("(save 1)");
    fireEvent.click(saveButton);
    await waitFor(() => expect(screen.getByText(/Room brief saved to your project/).textContent).not.toBe(firstConfirmation));
    expect(screen.getByText(/Room brief saved to your project/).textContent).toContain("(save 2)");
    expect(screen.getByText(/Room brief saved to your project/)).toBeVisible();
    const snapshot = readProjectStore();
    const saved = snapshot.projects.find(project => project.id === snapshot.activeProjectId);
    expect(saved?.discoveryBrief?.roomModel).toMatchObject({
      physicalRoomType: "Seminar suite", marketApplication: "Education, lecture capture", spaceCount: "3", roomDimensions: "Length: 12 m",
      commissioningRequirements: ["Verify the required AV functions"],
      commissioningDetails: "Test every lectern route with the site AV lead.",
    });
    expect(saved?.discoveryBrief?.discoveryAnswers).toMatchObject({
      "physical-space-features": ["Divisible room", "Overflow space"], "site-survey": "site-visit-needed",
    });
    const sections = screen.getByRole("navigation", { name: "Room design sections" });
    fireEvent.click(within(sections).getByRole("button", { name: /Sources & inputs/ }));
    expect(screen.getByRole("region", { name: "Expert room design" })).toHaveAttribute("data-expert-section", "inputs");
    expect(screen.getByRole("navigation", { name: "Expert survey navigation" })).toBeInTheDocument();
  });

  it("opens the requested technical section from a Proposal edit link, ahead of the market lead-in", async () => {
    render(
      <MemoryRouter initialEntries={["/wingman/discovery?edit=signal-standard"]}>
        <UiModeProvider><DiscoveryPage /></UiModeProvider>
      </MemoryRouter>,
    );

    expect(screen.queryByRole("button", { name: /Describe the environment/i })).not.toBeInTheDocument();
    expect(screen.queryByTestId("escalation-confirm")).not.toBeInTheDocument();
    expect(await screen.findByRole("region", { name: "Expert room design" })).toHaveAttribute("data-expert-section", "outputs");
    expect(screen.getByRole("heading", { name: "Which video formats and compatibility constraints must the system support?" })).toBeInTheDocument();
  });

  it("opens room requirements when a linked question is unavailable", async () => {
    render(
      <MemoryRouter initialEntries={["/wingman/discovery?edit=mtr-av-integration"]}>
        <UiModeProvider><DiscoveryPage /></UiModeProvider>
      </MemoryRouter>,
    );

    expect(screen.getByRole("heading", { name: "Room requirements" })).toBeVisible();
  });
});
