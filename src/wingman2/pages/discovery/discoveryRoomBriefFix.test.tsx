import { act, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { createBlankProjectTopology } from "../../lib/projectTopology";
import { decisionForCapturedRoom } from "../../lib/roomBrief";
import { RoomDecisionReading } from "../../components/RoomDecisionReading";
import { baseDiscoveryQuestions } from "./discoveryQuestions";
import { resolveDiscovery } from "./discoveryQuestionResolver";
import { DiscoveryAnswerReview } from "./DiscoveryAnswerReview";
import { DiscoveryEssentialCapture } from "./DiscoveryEssentialCapture";
import { DiscoveryExpertBuilder } from "./DiscoveryExpertBuilder";
import { DiscoveryRoomWizard } from "./DiscoveryRoomWizard";
import { useDiscoveryRoomBriefSave } from "./useDiscoveryRoomBriefSave";

describe("room decision contradiction", () => {
  it("names a single-small-room partition under Does not fit", () => {
    const decision = decisionForCapturedRoom({
      opportunity: "meeting-room",
      scale: "single-small-room",
      partition: "yes",
    });
    expect(decision?.contradictions?.join("\n")).toContain("movable partition");
    render(<RoomDecisionReading decision={decision!} />);
    expect(screen.getByText("Does not fit")).toBeVisible();
  });
});

describe("answer review card", () => {
  it("is a non-modal alert that keeps or applies the change", () => {
    const onKeep = vi.fn();
    const onApply = vi.fn();
    render(<DiscoveryAnswerReview advice={["Display count needs review."]} onKeep={onKeep} onApply={onApply} />);
    expect(screen.getByRole("alert", { name: "This change affects earlier answers" })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Keep current answers" }));
    fireEvent.click(screen.getByRole("button", { name: "Apply change" }));
    expect(onKeep).toHaveBeenCalledOnce();
    expect(onApply).toHaveBeenCalledOnce();
  });

  it("keeps the current answers on Escape", () => {
    const onKeep = vi.fn();
    render(<DiscoveryAnswerReview advice={["Display count needs review."]} onKeep={onKeep} onApply={vi.fn()} />);
    fireEvent.keyDown(screen.getByRole("alert"), { key: "Escape" });
    expect(onKeep).toHaveBeenCalledOnce();
  });
});

describe("room-brief save state", () => {
  it("numbers each save and holds the pending guard", async () => {
    const { result } = renderHook(() => useDiscoveryRoomBriefSave({
      isTemplateAuthoring: false,
      saveAsCustomTemplate: vi.fn(),
      buildBrief: () => ({ roomModel: { roomType: "Test" }, savedAt: new Date().toISOString(), capturedPercent: 10 }),
      ownershipRef: { current: null },
      navigate: vi.fn(),
    }));

    let first: Promise<void>;
    act(() => { first = result.current.saveDiscoveryToProject(); });
    expect(result.current.savePending).toBe(true);
    await act(async () => { await first; });
    expect(result.current.savePending).toBe(false);
    expect(result.current.savedMessage).toContain("(save 1)");

    await act(async () => { await result.current.saveDiscoveryToProject(); });
    expect(result.current.savedMessage).toContain("(save 2)");
  });

  it("saves the route review room and returns to the same project's proposal", () => {
    const navigate = vi.fn();
    const { result } = renderHook(() => useDiscoveryRoomBriefSave({
      isTemplateAuthoring: false,
      saveAsCustomTemplate: vi.fn(),
      buildBrief: () => ({ roomModel: { roomType: "Test" }, savedAt: new Date().toISOString(), capturedPercent: 10 }),
      ownershipRef: { current: null },
      navigate,
    }));

    act(() => result.current.saveRouteReviewToProposal("purpose"));
    expect(navigate).toHaveBeenCalledWith(expect.stringMatching(/^\/wingman\/proposal\?projectId=.+&roomFlow=purpose$/));
  });

  it("disables Save room brief while the write is pending on all three surfaces", () => {
    const question = baseDiscoveryQuestions.find(row => row.id === "display-behaviour")!;
    const wizard = render(<DiscoveryRoomWizard questions={[question]} answers={{}} notes={{}} activeIndex={0}
      onActiveIndexChange={vi.fn()} onAnswersChange={vi.fn()} onNotesChange={vi.fn()}
      onConfirm={vi.fn()} onConfirmCaptureSuggestion={vi.fn()} topology={createBlankProjectTopology()}
      onTopologyChange={vi.fn()} onSave={vi.fn()} savePending onExport={vi.fn()} onComplete={vi.fn()}
      savedMessage="" designDirection="" />);
    fireEvent.click(screen.getByTestId("discovery-continue"));
    fireEvent.click(screen.getByTestId("discovery-review-brief"));
    expect(screen.getByTestId("discovery-save-brief")).toBeDisabled();
    wizard.unmount();

    const essential = render(<DiscoveryEssentialCapture questions={baseDiscoveryQuestions.filter(row => row.id === "opportunity")}
      answers={{}} notes={{}} onAnswersChange={vi.fn()} onNotesChange={vi.fn()} onChanged={vi.fn()}
      onSave={vi.fn()} savePending onContinue={vi.fn()} onDetails={vi.fn()} />);
    expect(screen.getByRole("button", { name: "Save answers" })).toBeDisabled();
    essential.unmount();

    render(<DiscoveryExpertBuilder questions={resolveDiscovery({}, { application: "meeting-room" }).questions}
      answers={{}} notes={{}} confirmed={{}} topology={createBlankProjectTopology()} issues={[]}
      onAnswersChange={vi.fn()} onNotesChange={vi.fn()} onConfirm={vi.fn()}
      onConfirmCaptureSuggestion={vi.fn()} onTopologyChange={vi.fn()} onSave={vi.fn()}
      savePending onExport={vi.fn()} onContinue={vi.fn()} savedMessage="" />);
    expect(screen.getByRole("button", { name: "Save room brief" })).toBeDisabled();
  });
});
