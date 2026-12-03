import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { expect, it, vi } from "vitest";
import ComparePageNew from "./ComparePageNew";

vi.mock("../lib/productIntelligenceIndexCache", () => ({
  loadProductIntelligenceIndex: vi.fn().mockResolvedValue({ products: [] }),
  loadProductIntelligenceSummary: vi.fn().mockResolvedValue({ products: [] }),
  loadProductIntelligenceDetailRecords: vi.fn().mockResolvedValue({ products: [] }),
}));

it("explains the receive-side dependency when a Crestron transceiver is compared with a WyreStorm encoder", async () => {
  render(
    <MemoryRouter initialEntries={["/wingman/compare?brand=Crestron&sku=DM-NVX-350"]}>
      <ComparePageNew />
    </MemoryRouter>,
  );

  const cards = await screen.findByLabelText("Compare product cards");
  expect(cards).toHaveTextContent("The WyreStorm encoder covers the source-side role");
  expect(cards).toHaveTextContent("requires a compatible decoder");
  expect(cards).not.toHaveTextContent(/eligibility correction|candidate inserted/i);
  expect(within(cards).getByRole("region", { name: "What to check before quoting" })).toBeVisible();
  const colorReference = within(cards).getByRole("list", { name: "WyreStorm card color reference" });
  const indicators = within(colorReference).getAllByRole("listitem");
  expect(indicators.map((indicator) => indicator.textContent)).toEqual([
    "Match",
    "Partial match",
    "No match",
  ]);
  expect(indicators.map((indicator) => indicator.firstElementChild?.getAttribute("data-match-tone")))
    .toEqual(["strong", "confirm", "none"]);
});

it.each([
  ["Kramer", "TP-580T"],
  ["AMX", "DXL-RX-4K60"],
])("shows a paired kit for the standalone %s %s endpoint", async (brand, sku) => {
  render(
    <MemoryRouter initialEntries={[`/wingman/compare?brand=${brand}&sku=${sku}`]}>
      <ComparePageNew />
    </MemoryRouter>,
  );

  const cards = await screen.findByLabelText("Compare product cards");
  expect(cards).toHaveTextContent("Replace both ends of the link with the transmitter and receiver from the same WyreStorm kit.");
  expect(cards).toHaveTextContent("A competitor HDBaseT endpoint cannot be used with one end of the WyreStorm kit.");
  const wyrestorm = within(cards).getByLabelText("WyreStorm product card");
  expect(wyrestorm).toHaveTextContent("WyreStorm replacement kit");
  expect(wyrestorm).toHaveTextContent(/EX[-\d]/);
  expect(screen.getByRole("button", { name: "Add to project for review" })).toBeVisible();
});

it("keeps the standalone-endpoint instruction off a complete competitor kit", async () => {
  render(
    <MemoryRouter initialEntries={["/wingman/compare?brand=Blustream&sku=HEX18G-KIT"]}>
      <ComparePageNew />
    </MemoryRouter>,
  );

  const cards = await screen.findByLabelText("Compare product cards");
  expect(cards).not.toHaveTextContent("A competitor HDBaseT endpoint cannot be used with one end of the WyreStorm kit.");
});

it("positions Synergy Flow as a control migration for the AMX NX-2200", async () => {
  render(
    <MemoryRouter initialEntries={["/wingman/compare?brand=AMX&sku=NX-2200"]}>
      <ComparePageNew />
    </MemoryRouter>,
  );

  const cards = await screen.findByLabelText("Compare product cards");
  expect(within(cards).getByRole("heading", { name: "Room control migration" })).toBeVisible();
  const wyrestorm = within(cards).getByLabelText("WyreStorm product card");
  expect(wyrestorm).toHaveTextContent("SYN-CTL-FL10");
  expect(wyrestorm).toHaveTextContent("2x serial, 2x IR/serial, 4x digital I/O, 2x relay");
  expect(wyrestorm).toHaveTextContent("Node-RED");
  expect(wyrestorm).not.toHaveTextContent(/HDMI input|video outputs|Max resolution/i);
  const checks = within(cards).getByRole("region", { name: "What to check before quoting" });
  expect(checks).toHaveTextContent(/rebuild.*NetLinx.*Node-RED/i);
  expect(checks).toHaveTextContent(/additional control I\/O/i);
  expect(checks).toHaveTextContent(/AxLink.*ICSLAN/i);
});
