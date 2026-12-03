import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import { readProjectStore } from "../data/projectStore";
import { BLUSTREAM_PACIFIC_EMAIL_FIXTURE } from "../../__tests__/fixtures/documentIngest/blustreamPacific.fixture";

vi.mock("../lib/documentExtract", () => ({
  extractDocuments: vi.fn().mockRejectedValue(new Error("the document parser failed")),
}));

import { IngestPage } from "./IngestPage";

function renderIngestPage() {
  render(
    <MemoryRouter initialEntries={["/wingman/ingest"]}>
      <IngestPage />
    </MemoryRouter>,
  );
}

describe("IngestPage error handling", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("shows an error instead of hanging when file extraction throws", async () => {
    renderIngestPage();

    const fileInput = screen.getByLabelText('Upload readable documents') as HTMLInputElement;
    const file = new File(["not real content"], "brief.pdf", { type: "application/pdf" });
    fireEvent.change(fileInput, { target: { files: [file] } });

    expect(await screen.findByText("Wingman could not complete the decode.")).not.toBeNull();
    expect(await screen.findByText(/Could not read the uploaded files: the document parser failed/)).not.toBeNull();
  });

  it("warns instead of silently dropping the analysis when there is no active project", () => {
    renderIngestPage();

    fireEvent.change(screen.getByPlaceholderText(/Paste the email, RFQ text/i), {
      target: { value: BLUSTREAM_PACIFIC_EMAIL_FIXTURE },
    });
    fireEvent.click(screen.getByRole("button", { name: "Submit request" }));

    expect(screen.getByText("Not saved to a project.")).not.toBeNull();
    expect(readProjectStore().projects.every((project) => project.isDemo)).toBe(true);
  });

  it("shows zero captured requirements without inferring a camera workflow from follow-ups", () => {
    renderIngestPage();
    fireEvent.change(screen.getByLabelText("Customer wording"), { target: { value: "We need some help." } });
    fireEvent.click(screen.getByRole("button", { name: "Submit request" }));

    expect(screen.getByRole("heading", { name: "0 captured" })).not.toBeNull();
    expect(screen.queryByText(/Camera, capture or streaming workflow/)).toBeNull();
  });
});
