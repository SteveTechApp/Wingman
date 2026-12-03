import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { AdminProductRecordEditor } from "./AdminProductRecordEditor";
import { postWingmanJson } from "../api/wingmanApi";

vi.mock("../api/wingmanApi", () => ({
  getWingmanSession: vi.fn().mockResolvedValue({ session: { workspaceRole: "admin" } }),
  getWingmanJson: vi.fn().mockResolvedValue({
    ok: true,
    records: [{ sku: "TEST", name: "Original", inputs: [{ type: "HDMI", count: 2 }], video: { hdr: false }, internalEvidence: ["retain"] }],
  }),
  postWingmanJson: vi.fn(async (_url, record) => ({ ok: true, record })),
}));

it("saves structured edits through the Product Pitch editor and preserves other record fields", async () => {
  const onSaved = vi.fn();
  render(<AdminProductRecordEditor product={{ sku: "TEST" }} onSaved={onSaved} />);
  fireEvent.click(await screen.findByRole("button", { name: "Edit product" }));
  expect(await screen.findByLabelText("Model / SKU (read-only)")).toHaveValue("TEST");
  expect(screen.getByLabelText("HDR support")).toHaveValue("false");
  fireEvent.change(screen.getByLabelText("Inputs 1 quantity"), { target: { value: "4" } });
  fireEvent.click(screen.getByRole("button", { name: "Save record" }));
  await waitFor(() => expect(onSaved).toHaveBeenCalledWith(expect.objectContaining({
    sku: "TEST", inputs: [{ type: "HDMI", count: 4 }], internalEvidence: ["retain"],
  })));

  fireEvent.click(screen.getByText("Advanced JSON"));
  fireEvent.change(screen.getByLabelText("TEST product JSON"), { target: { value: "null" } });
  fireEvent.click(screen.getByRole("button", { name: "Save record" }));
  expect(screen.getByRole("status")).toHaveTextContent("The product record must be a JSON object.");
  expect(postWingmanJson).toHaveBeenCalledOnce();
});
