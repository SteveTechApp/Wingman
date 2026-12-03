import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it } from "vitest";
import { routeCatalogByKey } from "../app/routeCatalog";
import { CallCoachPage } from "./NavigationHubPages";

function LocationProbe() {
  return <output data-testid="route">{useLocation().pathname}</output>;
}

function renderCoach() {
  return render(
    <MemoryRouter initialEntries={["/wingman/call-coach"]}>
      <LocationProbe /><CallCoachPage />
    </MemoryRouter>,
  );
}

describe("Call Coach", () => {
  beforeEach(() => window.sessionStorage.clear());

  it("prepares a product call in place and keeps other workflows in related tools", () => {
    renderCoach();
    expect(screen.getByRole("heading", { name: "Your call plan" })).toBeVisible();
    fireEvent.change(screen.getByLabelText("WyreStorm product"), { target: { value: "NHD-0401-MV" } });
    const guidance = screen.getByRole("region", { name: "Your call plan" });
    expect(within(guidance).getByText("How many sources need to be visible at the same time?")).toBeVisible();
    expect(within(guidance).getByRole("heading", { name: "Position WyreStorm" })).toBeVisible();
    expect(screen.getByTestId("route")).toHaveTextContent("/wingman/call-coach");

    const tools = screen.getByRole("navigation", { name: "Related tools" });
    expect(within(tools).getByRole("link", { name: "Product details" })).toHaveAttribute("href", "/wingman/product-call-cards/NHD-0401-MV");
    expect(within(tools).getByRole("link", { name: "Discovery" })).toHaveAttribute("href", routeCatalogByKey.discovery.path);
    expect(within(tools).getByRole("link", { name: "Product Finder" })).toHaveAttribute("href", routeCatalogByKey.productFinder.path);
    expect(within(tools).getByRole("link", { name: "Request Decoder" })).toHaveAttribute("href", routeCatalogByKey.ingest.path);
  });

  it("interprets customer words in place and carries the original notes into Discovery", () => {
    renderCoach();
    fireEvent.click(screen.getByRole("button", { name: "Understand a customer request" }));
    const message = "We have one media player and need the same picture on four TVs.";
    fireEvent.change(screen.getByLabelText("Customer’s words or call notes"), { target: { value: message } });
    fireEvent.click(screen.getByRole("button", { name: "Interpret notes" }));
    const guidance = screen.getByRole("region", { name: "Conversation guidance" });
    expect(within(guidance).getByRole("heading", { name: "Conversation guidance" })).toHaveFocus();
    expect(within(guidance).getByText(/all the screens should show the same picture/)).toBeVisible();
    expect(within(guidance).getByText(/4 display\/output position/)).toBeVisible();
    expect(within(guidance).getByText(/WyreStorm HDMI distribution/)).toBeVisible();
    expect(screen.getByTestId("route")).toHaveTextContent("/wingman/call-coach");
    fireEvent.click(screen.getByRole("link", { name: "Continue in Discovery with notes" }));
    expect(screen.getByTestId("route")).toHaveTextContent(routeCatalogByKey.discovery.path);
    expect(window.sessionStorage.getItem("wingman:use-call-notes-in-discovery")).toBe(message);
  });
});
