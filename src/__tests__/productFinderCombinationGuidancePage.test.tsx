import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import index from "../../public/product-intelligence-summary.json";
import { ProductFinderPage } from "../wingman2/pages/ProductFinderPage";

vi.mock("../wingman2/lib/productIntelligenceIndexCache", () => ({
  loadProductIntelligenceIndex: vi.fn().mockResolvedValue(index),
  loadProductIntelligenceSummary: vi.fn().mockResolvedValue(index),
  loadProductIntelligenceSummaryWithDetail: vi.fn().mockResolvedValue(index),
  loadProductIntelligenceDetailRecords: vi.fn().mockResolvedValue(index),
}));

vi.mock("../wingman2/data/productMedia", () => ({
  loadProductMediaIndex: vi.fn().mockResolvedValue({}),
  getProductMediaBySku: vi.fn().mockReturnValue(undefined),
  getProductDisplayImage: vi.fn().mockReturnValue(undefined),
}));

beforeEach(() => {
  window.localStorage.clear();
  window.sessionStorage.clear();
});

async function answerQuestion(questionId: string, label: string) {
  const container = await waitFor(() => {
    const node = document.querySelector<HTMLElement>(`[data-finder-question="${questionId}"]`);
    expect(node, questionId).toBeTruthy();
    return node!;
  });
  const button = within(container).getAllByRole("button")
    .find((candidate) => candidate.querySelector("strong")?.textContent === label);
  expect(button, `${questionId}: ${label}`).toBeTruthy();
  fireEvent.click(button!);
}

async function openPresentationGuidance(wirelessMethod: "AirPlay from Apple devices" | "A WyreStorm USB-C dongle") {
  render(
    <MemoryRouter>
      <ProductFinderPage />
    </MemoryRouter>,
  );

  fireEvent.click(screen.getByRole("button", { name: /Presentation \/ BYOD/ }));
  await answerQuestion("presentation-connection", "HDMI, USB-C and wireless sharing");
  await answerQuestion("presentation-meeting", "Screen sharing only");
  await answerQuestion("presentation-sharing", "One source on one screen");
  await answerQuestion("presentation-wired-sources", "4");
  await answerQuestion("presentation-usbc-sources", "2");
  await answerQuestion("presentation-wireless-method", wirelessMethod);
  await answerQuestion("presentation-display-link", "Direct HDMI from the switcher");
  await answerQuestion("presentation-wired-video", "Full HD (1080p)");
  await answerQuestion("presentation-charging", "Charging is optional");

  const lead = await screen.findByTestId("product-finder-lead", {}, { timeout: 8000 });
  expect(within(lead).getByText("SW-640L-TX-W")).toBeTruthy();
  return screen.findByRole("region", { name: "How it combines with other WyreStorm products" });
}

describe("Product Finder combination guidance page flow", () => {
  it("shows the dongle combination guidance when the answers choose a USB-C dongle", async () => {
    const guidance = await openPresentationGuidance("A WyreStorm USB-C dongle");

    expect(within(guidance).getByRole("heading", { name: "How it combines: APO-DG2 wireless casting dongle kit" })).toBeTruthy();
    expect(within(guidance).getByRole("link", { name: "APO-DG2" })).toBeTruthy();
    expect(within(guidance).getByText("Compatibility checks (3)")).toBeTruthy();
    expect(within(guidance).getByText(/APO-DG2 is a USB-C 4K30 casting dongle/)).toBeTruthy();

    const why = screen.getByTestId("product-finder-why-lead");
    expect(why.textContent).toContain("Why this lead");
    expect(why.textContent).toContain(
      "Your answers (A WyreStorm USB-C dongle) match the documented combination APO-DG2 wireless casting dongle kit.",
    );
    expect(why.textContent).not.toContain("HDMI, USB-C and wireless sharing");
    expect(why.textContent).toContain("Trade-off with SW-660-TX-W");
    expect(why.textContent).toContain("offers 4 HDMI inputs instead of 2");
    expect(why.textContent).toContain("verify the conflicting 4K60 input and dynamic charging claims");
  });

  it("shows the BYOD combination guidance when the answers choose AirPlay", async () => {
    const guidance = await openPresentationGuidance("AirPlay from Apple devices");

    expect(within(guidance).getByRole("heading", { name: "How it combines: Wired and wireless BYOD presentation with SW-640L-TX-W" })).toBeTruthy();
    expect(within(guidance).getByRole("link", { name: "SYN-TOUCH10-V3" })).toBeTruthy();
    expect(within(guidance).getByText("Compatibility checks (3)")).toBeTruthy();
    expect(within(guidance).getByText(/SW-640L-TX-W has 2 HDMI \+ 2 USB-C inputs/)).toBeTruthy();
  });

  it("shows the hinted amplifier lead and the explanation for that ranked lead", async () => {
    render(
      <MemoryRouter>
        <ProductFinderPage />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole("button", { name: /Audio/ }));
    await answerQuestion("audio-function", "Power passive loudspeakers");
    await answerQuestion("audio-transport", "Dante / AES67 network audio");

    await waitFor(() => {
      expect(screen.queryByRole("button", { name: "See matches" }) ?? screen.queryByTestId("product-finder-lead")).toBeTruthy();
    }, { timeout: 8000 });
    const seeMatches = screen.queryByRole("button", { name: "See matches" });
    if (seeMatches) fireEvent.click(seeMatches);

    const lead = await screen.findByTestId("product-finder-lead", {}, { timeout: 8000 });
    expect(within(lead).getByText("AMP-260-DNT")).toBeTruthy();
    const why = await screen.findByTestId("product-finder-why-lead");
    expect(why.textContent).toContain("Why this lead");
    expect(why.textContent).toContain("Room audio amplification with AMP-2120 or AMP-260-DNT");
    expect(why.textContent).toContain("Dante / AES67 network audio");
  });

  it("uses the honest fallback wording when no named answer matches the combination terms", async () => {
    render(
      <MemoryRouter>
        <ProductFinderPage />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole("button", { name: /Duplicate a source/ }));
    await answerQuestion("duplicate-outputs", "2 displays");

    await waitFor(() => {
      expect(screen.queryByRole("button", { name: "See matches" }) ?? screen.queryByTestId("product-finder-why-lead")).toBeTruthy();
    }, { timeout: 8000 });
    const seeMatches = screen.queryByRole("button", { name: "See matches" });
    if (seeMatches) fireEvent.click(seeMatches);

    const why = await screen.findByTestId("product-finder-why-lead", {}, { timeout: 8000 });
    expect(why.textContent).toContain("Why this lead");
    expect(why.textContent).toContain("Your answers (2 displays) match this product’s evidence best.");
    expect(why.textContent).toContain("Product evidence: Downscaling on at least one output.");
    expect(why.textContent).not.toContain("Your answers (2 displays) set the requirement");
    expect(why.textContent).not.toContain("match the documented combination");
    expect(why.textContent).not.toContain("matched these requirement terms");
    expect(why.textContent).not.toContain("two displays");
  });
});
