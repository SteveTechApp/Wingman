import { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { purposeFirstRooms, type PurposeFirstRoom } from "../../lib/discoveryPurposeFirst";
import { DiscoveryPurposeFirst } from "./DiscoveryPurposeFirst";
import { resolveDiscovery } from "./discoveryQuestionResolver";
import type { DiscoveryAnswers, DiscoveryQuestion } from "./discoveryTypes";

const huddleRoom = purposeFirstRooms.find(room => room.environment === "huddle")!;
const sportsBar = purposeFirstRooms.find(room => room.environment === "sports")!;

function Harness({ room, initialAnswers, questions }: {
  room: PurposeFirstRoom;
  initialAnswers: DiscoveryAnswers;
  questions: DiscoveryQuestion[];
}) {
  const [answers, setAnswers] = useState(initialAnswers);
  return <DiscoveryPurposeFirst room={room} answers={answers} questions={questions} resume={false}
    onChange={(_id, update, afterApply) => {
      setAnswers(previous => update(previous));
      afterApply?.();
    }}
    onReview={vi.fn()} onDetails={vi.fn()} />;
}

describe("purpose-first capture", () => {
  it("filters the sports-bar routing choices through the resolved question options", () => {
    const answers: DiscoveryAnswers = {
      market: "hospitality", environment: "sports", opportunity: "hospitality", displays: "one-display",
    };
    const resolved = resolveDiscovery(answers, { application: "hospitality" });
    expect(resolved.questions.find(question => question.id === "display-behaviour")?.options
      .map(option => option.value)).not.toContain("independent-routing-per-display");

    render(<DiscoveryPurposeFirst room={sportsBar} answers={answers} questions={resolved.questions} resume={false}
      onChange={vi.fn()} onReview={vi.fn()} onDetails={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));

    expect(screen.getByRole("heading", { name: "Should areas show different things at the same time?" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Show the same programme everywhere" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Choose separately by area or screen" })).toBeNull();
  });

  it("reads the huddle call and screen choices from the resolved question options", () => {
    const initialAnswers: DiscoveryAnswers = { market: "corporate", environment: "huddle", opportunity: "meeting-room" };
    const resolved = resolveDiscovery(initialAnswers, { application: "meeting-room" });
    const questions = resolved.questions.map(question => {
      if (question.id === "primary-display") {
        return { ...question, options: question.options.filter(option => option.value !== "dual-large-flat-panels") };
      }
      if (question.id === "uc-purpose") {
        return { ...question, options: question.options.filter(option => option.value !== "no-uc") };
      }
      return question;
    });

    render(<Harness room={huddleRoom} initialAnswers={initialAnswers} questions={questions} />);
    expect(screen.getByRole("button", { name: "A visitor's laptop" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Screen sharing only, no calls" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "A visitor's laptop" }));
    expect(screen.getByRole("heading", { name: "How many screens will the room use?" })).toBeVisible();
    expect(screen.getByRole("button", { name: "One shared screen" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Two shared screens" })).toBeNull();
    expect(screen.getByRole("button", { name: "Not sure yet" })).toBeVisible();
  });
});
