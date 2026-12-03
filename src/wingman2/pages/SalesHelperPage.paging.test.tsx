import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SalesHelperPage } from "./SalesHelperPage";

function renderCoach() {
  return render(<MemoryRouter><SalesHelperPage /></MemoryRouter>);
}

describe("Call Coach drafts", () => {
  beforeEach(() => window.sessionStorage.clear());

  it("copies a plan and keeps the draft when navigating away and back", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    const originalClipboard = Object.getOwnPropertyDescriptor(navigator, "clipboard");
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    try {
      const first = renderCoach();
      fireEvent.change(screen.getByLabelText(/Customer or account/), { target: { value: "Acme" } });
      fireEvent.change(screen.getByLabelText("WyreStorm product"), { target: { value: "NHD-0401-MV" } });
      fireEvent.click(screen.getByRole("button", { name: "Copy plan" }));
      await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Call plan copied."));
      expect(writeText).toHaveBeenCalledWith(expect.stringContaining("Acme · NHD-0401-MV"));
      first.unmount();

      renderCoach();
      expect(screen.getByLabelText(/Customer or account/)).toHaveValue("Acme");
      expect(screen.getByLabelText("WyreStorm product")).toHaveValue("NHD-0401-MV");
    } finally {
      if (originalClipboard) Object.defineProperty(navigator, "clipboard", originalClipboard);
      else Reflect.deleteProperty(navigator, "clipboard");
    }
  });

  it("clears the previous interpretation when the notes change", () => {
    renderCoach();
    fireEvent.click(screen.getByRole("button", { name: "Understand a customer request" }));
    const notes = screen.getByLabelText("Customer’s words or call notes");
    fireEvent.change(notes, { target: { value: "Show several HDMI sources at the same time." } });
    fireEvent.click(screen.getByRole("button", { name: "Interpret notes" }));
    expect(screen.getByText(/Consider WyreStorm multiview/)).toBeVisible();
    fireEvent.change(notes, { target: { value: "Help with presenting wirelessly." } });
    expect(screen.queryByText(/Consider WyreStorm multiview/)).toBeNull();
  });

  it("appends microphone dictation and waits for the rep to interpret it", () => {
    const recognition = {
      onstart: vi.fn(),
      onend: vi.fn(),
      onresult: vi.fn(),
      start() { this.onstart(); },
      stop() { this.onend(); },
      abort: vi.fn(),
    };
    vi.stubGlobal("SpeechRecognition", function () { return recognition; });
    try {
      renderCoach();
      fireEvent.click(screen.getByRole("button", { name: "Understand a customer request" }));
      const notes = screen.getByLabelText("Customer’s words or call notes");
      const interpret = screen.getByRole("button", { name: "Interpret notes" });
      fireEvent.change(notes, { target: { value: "We have one media player." } });
      fireEvent.click(screen.getByRole("button", { name: "Dictate notes" }));
      expect(interpret).toBeDisabled();
      act(() => recognition.onresult({ results: [{ isFinal: true, 0: { transcript: "We need the same picture on four TVs." } }] }));
      fireEvent.click(screen.getByRole("button", { name: "Stop microphone" }));
      expect(notes).toHaveValue("We have one media player.\nWe need the same picture on four TVs.");
      expect(screen.queryByText("Position WyreStorm")).toBeNull();
      fireEvent.click(interpret);
      expect(screen.getByRole("heading", { name: "Position WyreStorm" })).toBeVisible();
      expect(screen.getByRole("heading", { name: "Conversation guidance" })).toHaveFocus();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
