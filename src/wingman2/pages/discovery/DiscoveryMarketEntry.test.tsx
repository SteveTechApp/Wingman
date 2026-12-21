import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import { DiscoveryMarketEntry, resolveDiscoveryEntryMode } from "./DiscoveryMarketEntry";
import { applyDiscoveryEnvironmentInference, clearUnchangedDiscoveryEnvironmentInference, inferDiscoveryEnvironment } from "./discoveryMarketContext";
import { baseDiscoveryQuestions } from "./discoveryQuestions";
import { updateOperationalAnswer } from "./operationalDiscovery";

describe("Discovery market entry", () => {
  it("offers a blank design without selecting a market or inferred application", () => {
    const onEnvironmentSelect = vi.fn();
    render(<DiscoveryMarketEntry marketId="" environmentId="" onMarketChange={vi.fn()} onEnvironmentSelect={onEnvironmentSelect} />);

    fireEvent.click(screen.getByRole("button", { name: /Start with a blank AV design/ }));

    expect(onEnvironmentSelect).toHaveBeenCalledWith(
      "custom-room",
      undefined,
      expect.stringContaining("no market or template assumptions"),
    );
  });

  it("starts with markets and searches their environments", () => {
    const onMarketChange = vi.fn();
    render(<DiscoveryMarketEntry marketId="" environmentId="" onMarketChange={onMarketChange} onEnvironmentSelect={vi.fn()} />);
    expect(screen.getByText("Where will the AV be used?")).toBeTruthy();
    fireEvent.change(screen.getByRole("textbox", { name: "Filter market and room examples" }), { target: { value: "incident" } });
    expect(screen.getByRole("button", { name: /Emergency services/ })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Emergency services/ }));
    expect(onMarketChange).toHaveBeenCalledWith("emergency");
  });

  it("shows specific environments and suggests an existing application", () => {
    const onEnvironmentSelect = vi.fn();
    render(<MemoryRouter><DiscoveryMarketEntry marketId="emergency" environmentId="" onMarketChange={vi.fn()} onEnvironmentSelect={onEnvironmentSelect} /></MemoryRouter>);
    expect(screen.getByText("Start from a pre-built room design")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Describe this environment for a custom design/ }));
    fireEvent.click(screen.getByRole("button", { name: /Incident command room/ }));
    expect(onEnvironmentSelect).toHaveBeenCalledWith("incident", "av-over-ip");
  });

  it("offers market-relevant pre-built templates before custom discovery", () => {
    render(<MemoryRouter><DiscoveryMarketEntry marketId="education" environmentId="" onMarketChange={vi.fn()} onEnvironmentSelect={vi.fn()} /></MemoryRouter>);
    expect(screen.getAllByRole("link", { name: /Review & use template/ }).length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: /Describe this environment for a custom design/ })).toBeTruthy();
  });

  it("lets the rep choose the environment directly in Simplified Discovery", () => {
    const select = vi.fn();
    render(<MemoryRouter><DiscoveryMarketEntry prioritizeEnvironments marketId="education" environmentId="" onMarketChange={vi.fn()} onEnvironmentSelect={select} /></MemoryRouter>);
    fireEvent.click(screen.getByTestId("discovery-environment-lecture"));
    expect(select).toHaveBeenCalledWith("lecture", "classroom");
    expect(screen.getByText("Browse pre-built room designs")).toBeVisible();
  });

  it("leads a fresh room-builder entry with room questions and reveals templates on request", () => {
    const select = vi.fn();
    const onMarketChange = vi.fn();
    render(<MemoryRouter><DiscoveryMarketEntry prioritizeEnvironments entryMode="room-questions-first" marketId="" environmentId=""
      onMarketChange={onMarketChange} onEnvironmentSelect={select} /></MemoryRouter>);

    expect(screen.getByRole("heading", { name: "Not sure where to start?" })).toBeVisible();
    const start = screen.getByRole("button", { name: "Start with room questions" });
    expect(start.className).toContain("wm-ui-button-primary");
    expect(screen.queryByTestId("discovery-market-corporate")).toBeNull();
    expect(screen.queryByRole("textbox", { name: "Filter market and room examples" })).toBeNull();
    const browse = screen.getByRole("button", { name: "Browse room templates" });
    expect(browse).toHaveAttribute("aria-expanded", "false");
    expect(browse).not.toHaveAttribute("aria-controls");
    fireEvent.click(browse);
    expect(screen.getByRole("button", { name: "Hide room templates" })).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("button", { name: "Hide room templates" })).toHaveAttribute("aria-controls", "discovery-template-browser");
    expect(screen.getByRole("textbox", { name: "Filter market and room examples" })).toBeVisible();
    expect(screen.getByTestId("discovery-market-corporate")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Hide room templates" }));
    expect(screen.getByRole("button", { name: "Browse room templates" })).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("textbox", { name: "Filter market and room examples" })).toBeNull();
    expect(screen.queryByTestId("discovery-market-corporate")).toBeNull();
    fireEvent.click(screen.getByTestId("discovery-browse-room-templates"));
    expect(screen.getByTestId("discovery-market-corporate")).toBeVisible();
    fireEvent.click(screen.getByTestId("discovery-market-corporate"));
    expect(onMarketChange).toHaveBeenCalledWith("corporate");
    fireEvent.click(start);
    expect(select).toHaveBeenCalledWith("custom-room", undefined, expect.stringContaining("no market or template assumptions"));
  });

  it("previews stadium fit and example connections before opening the template or starting the walk", () => {
    const select = vi.fn();
    render(<MemoryRouter><DiscoveryMarketEntry prioritizeEnvironments entryMode="template-first" marketId="venues" environmentId=""
      onMarketChange={vi.fn()} onEnvironmentSelect={select} /></MemoryRouter>);
    fireEvent.click(screen.getByTestId("discovery-environment-arena"));

    const preview = within(screen.getByTestId("discovery-template-match"));
    expect(preview.getByRole("heading", { name: "Arena or stadium" })).toHaveFocus();
    expect(preview.getByRole("region", { name: "What this template covers" })).toHaveTextContent("VIP rooms get independent, approved channel selection.");
    expect(preview.getByRole("region", { name: "Confirm with the customer" })).toHaveTextContent("Confirm the content rights");
    const examples = within(preview.getByRole("region", { name: "Example connections" }));
    const concourse = examples.getByText("Concourse display").closest("li")!;
    expect(concourse).toHaveTextContent("four public zones");
    expect(within(concourse).getByText("40", { exact: true })).toBeVisible();
    expect(examples.getByText("head end", { exact: true })).toBeVisible();
    expect(preview.queryByText("Reference equipment and allowances")).toBeNull();
    expect(preview.getByRole("link", { name: "Use this template" })).toHaveAttribute(
      "href", "/wingman/templates/hospitality-stadium-concourse-vip-nhd500?fromDiscoveryMarket=venues&step=schedule",
    );
    expect(preview.getByRole("button", { name: "Answer room questions" })).toBeVisible();
    expect(select).not.toHaveBeenCalled();
    fireEvent.click(preview.getByRole("button", { name: "Answer room questions" }));
    expect(select).toHaveBeenCalledWith("arena", "av-over-ip", undefined, "venues", "hospitality-stadium-concourse-vip-nhd500");
  });

  it("starts the walk from the second design a rep picks inside the room card", () => {
    const select = vi.fn();
    render(<MemoryRouter><DiscoveryMarketEntry prioritizeEnvironments entryMode="template-first" marketId="corporate" environmentId=""
      onMarketChange={vi.fn()} onEnvironmentSelect={select} /></MemoryRouter>);
    fireEvent.click(screen.getByTestId("discovery-environment-meeting"));

    const preview = within(screen.getByTestId("discovery-template-match"));
    fireEvent.click(preview.getByRole("radio", { name: /Laptop-First Presentation/i }));
    expect((preview.getByRole("radio", { name: /Laptop-First Presentation/i }) as HTMLInputElement).checked).toBe(true);

    expect(preview.getByRole("link", { name: "Use this template" })).toHaveAttribute(
      "href", "/wingman/templates/corporate-boardroom-laptop-first-matrix?fromDiscoveryMarket=corporate&step=schedule",
    );
    fireEvent.click(preview.getByRole("button", { name: "Answer room questions" }));
    expect(select).toHaveBeenCalledWith("meeting", "meeting-room", undefined, "corporate", "corporate-boardroom-laptop-first-matrix");
  });

  it("captures an environment outside the catalogue in the customer's words", () => {
    const onEnvironmentSelect = vi.fn();
    render(<MemoryRouter><DiscoveryMarketEntry marketId="other" environmentId="" onMarketChange={vi.fn()} onEnvironmentSelect={onEnvironmentSelect} /></MemoryRouter>);
    fireEvent.click(screen.getByRole("button", { name: /Describe the environment/ }));
    fireEvent.change(screen.getByPlaceholderText("e.g. Mobile incident support vehicle…"), { target: { value: "Mobile incident support vehicle" } });
    fireEvent.click(screen.getByRole("button", { name: "Continue with this environment" }));
    expect(onEnvironmentSelect).toHaveBeenCalledWith("other", undefined, "Mobile incident support vehicle");
  });

  it("starts a lecture theatre as a large room with a clearly qualified capacity estimate", () => {
    const inference = inferDiscoveryEnvironment("education", "lecture");
    expect(inference.answers).toEqual({ scale: "single-large-room", "room-occupancy": "100" });
    expect(inference.note).toMatch(/Starting estimate.*capacity is approximate/);
    expect(inference.note).toMatch(/Confirm the actual number of seats and record measured length, width and height/);
  });

  it("starts a sports venue as one viewing area without assuming dimensions or a screen count", () => {
    const result = applyDiscoveryEnvironmentInference({}, {}, "hospitality", "sports");
    expect(result.answers).toMatchObject({ scale: "single-venue-area", "environment-inferred-scale": "single-venue-area" });
    expect(result.answers).not.toHaveProperty("displays");
    expect(result.answers).not.toHaveProperty("room-length");
    expect(result.notes.scale).toContain("one viewing area");
    expect(clearUnchangedDiscoveryEnvironmentInference(result.answers, result.notes).answers.scale).toBeUndefined();
    expect(clearUnchangedDiscoveryEnvironmentInference({ ...result.answers, scale: "multi-room" }, result.notes).answers.scale)
      .toBe("multi-room");
  });

  it("derives coverage when the hospitality purpose is picked first and clears only its assumption", () => {
    const purpose = baseDiscoveryQuestions.find(question => question.id === "opportunity")!;
    const initial = updateOperationalAnswer({}, purpose, "hospitality");
    expect(initial.scale).toBe("single-venue-area");
    expect(updateOperationalAnswer(initial, purpose, "meeting-room").scale).toBeUndefined();
    const scale = baseDiscoveryQuestions.find(question => question.id === "scale")!;
    const corrected = updateOperationalAnswer(initial, scale, "multi-room");
    expect(updateOperationalAnswer(corrected, purpose, "meeting-room").scale).toBe("multi-room");
  });

  it("carries the classroom selection as one room and leaves room size and capacity open", () => {
    const { answers, notes } = applyDiscoveryEnvironmentInference({}, {}, "education", "classroom");
    expect(answers).toMatchObject({ opportunity: "classroom", scale: "single-room", "environment-inferred-scale": "single-room" });
    expect(answers).not.toHaveProperty("room-length");
    expect(answers).not.toHaveProperty("room-occupancy");
    expect(notes.scale).toContain("one teaching space");
    expect(clearUnchangedDiscoveryEnvironmentInference(answers, notes).answers.scale).toBeUndefined();
    expect(applyDiscoveryEnvironmentInference({ scale: "building-wide" }, {}, "education", "classroom").answers.scale).toBe("building-wide");
    expect(applyDiscoveryEnvironmentInference({ "physical-space-count": "3" }, {}, "education", "classroom").answers.scale).toBe("multi-room");
  });

  it.each([
    ["education", "school-hall", "single-large-room"],
    ["corporate", "huddle", "single-small-room"],
    ["corporate", "meeting", "single-room"],
    ["venues", "arena", "multi-room"],
    ["education", "campus", "building-wide"],
  ])("starts %s/%s with %s as editable coverage", (market, room, scale) => {
    const { answers, notes } = applyDiscoveryEnvironmentInference({}, {}, market, room);
    expect(answers).toMatchObject({ scale, "environment-inferred-scale": scale });
    for (const field of ["room-length", "room-width", "room-height", "room-occupancy", "displays", "source-device-workflows"]) {
      expect(answers).not.toHaveProperty(field);
    }
    expect(clearUnchangedDiscoveryEnvironmentInference(answers, notes).answers.scale).toBeUndefined();
  });

  it("leaves variable coverage open and lets actual site coverage override a hall starting point", () => {
    expect(inferDiscoveryEnvironment("hospitality", "hotel").answers.scale).toBeUndefined();
    expect(inferDiscoveryEnvironment("", "custom-room").answers.scale).toBeUndefined();
    expect(applyDiscoveryEnvironmentInference({ "physical-space-count": "2" }, {}, "education", "school-hall").answers.scale).toBe("multi-room");
    expect(applyDiscoveryEnvironmentInference({ scale: "single-room" }, {}, "education", "school-hall").answers.scale).toBe("single-room");
  });

  it("preserves facts already captured while inferring only the missing lecture-theatre facts", () => {
    const result = applyDiscoveryEnvironmentInference(
      { "room-occupancy": "220" },
      {},
      "education",
      "lecture",
    );
    expect(result.answers).toMatchObject({ "room-occupancy": "220", scale: "single-large-room" });
    expect(result.notes.scale).toMatch(/Starting room-scale assumption/);
    expect(result.notes.scale).not.toMatch(/100 seats/);
  });

  it("clears only unchanged lecture-theatre assumptions when the market changes", () => {
    const inferred = applyDiscoveryEnvironmentInference({ "room-length": "24" }, {}, "education", "lecture");
    const result = clearUnchangedDiscoveryEnvironmentInference(inferred.answers, inferred.notes);
    expect(result.answers).toEqual({ "room-length": "24" });
    expect(result.notes).toEqual({});

    const edited = clearUnchangedDiscoveryEnvironmentInference(
      { ...inferred.answers, "room-occupancy": "220" },
      inferred.notes,
    );
    expect(edited.answers).toEqual({ "room-length": "24", "room-occupancy": "220" });
  });

  it("keeps a large-room answer entered before or explicitly selected after the theatre estimate", () => {
    const explicit = { scale: "single-large-room" };
    const prefilled = applyDiscoveryEnvironmentInference(explicit, {}, "education", "lecture");
    expect(clearUnchangedDiscoveryEnvironmentInference(prefilled.answers, prefilled.notes).answers).toEqual(explicit);

    const inferred = applyDiscoveryEnvironmentInference({}, {}, "education", "lecture");
    const scale = baseDiscoveryQuestions.find(question => question.id === "scale")!;
    const confirmed = updateOperationalAnswer(inferred.answers, scale, explicit.scale);
    expect(clearUnchangedDiscoveryEnvironmentInference(confirmed, inferred.notes).answers).toEqual(explicit);
    expect(clearUnchangedDiscoveryEnvironmentInference(inferred.answers, inferred.notes, { scale: true }).answers)
      .toEqual(explicit);
  });

  it("updates an untouched suggested application and preserves an explicitly selected application", () => {
    const worship = applyDiscoveryEnvironmentInference({}, {}, "venues", "auditorium");
    expect(worship.answers.opportunity).toBe("av-over-ip");
    const next = clearUnchangedDiscoveryEnvironmentInference(worship.answers, worship.notes);
    expect(applyDiscoveryEnvironmentInference(next.answers, next.notes, "residential", "living").answers.opportunity)
      .toBe("meeting-room");

    const application = baseDiscoveryQuestions.find(question => question.id === "opportunity")!;
    const selected = updateOperationalAnswer(worship.answers, application, "av-over-ip");
    const retained = clearUnchangedDiscoveryEnvironmentInference(selected, worship.notes);
    expect(applyDiscoveryEnvironmentInference(retained.answers, retained.notes, "residential", "living").answers.opportunity)
      .toBe("av-over-ip");
  });

  it("preserves a legacy large-room answer when the only inference evidence is a capacity note", () => {
    const result = clearUnchangedDiscoveryEnvironmentInference(
      { scale: "single-large-room", "room-occupancy": "100" },
      { "room-occupancy": "Starting estimate from Education · Lecture theatre: approximately 100 seats." },
    );
    expect(result.answers).toEqual({ scale: "single-large-room" });
  });
});

describe("Discovery entry mode resolution", () => {
  it("uses room questions first for a fresh simplified room or fresh guided interview", () => {
    expect(resolveDiscoveryEntryMode({ freshSimplifiedRoom: true, freshInterviewRoom: false, templateEntry: true }))
      .toBe("room-questions-first");
    expect(resolveDiscoveryEntryMode({ freshSimplifiedRoom: true, freshInterviewRoom: false, templateEntry: true, startChoice: "template" }))
      .toBe("template-first");
    expect(resolveDiscoveryEntryMode({ freshSimplifiedRoom: false, freshInterviewRoom: true, templateEntry: false }))
      .toBe("room-questions-first");
  });

  it("keeps resumed and editing flows on their template-first or environment-first entry", () => {
    expect(resolveDiscoveryEntryMode({ freshSimplifiedRoom: false, freshInterviewRoom: false, templateEntry: true }))
      .toBe("template-first");
    expect(resolveDiscoveryEntryMode({ freshSimplifiedRoom: false, freshInterviewRoom: false, templateEntry: false }))
      .toBe("environment-first");
  });
});
