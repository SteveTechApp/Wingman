import { renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { canonicalDiscoveryQuestions } from "./discoveryQuestions";
import { getDiscoveryRoomGuide } from "./discoveryRoomGuide";
import { useDiscoveryCaptureQuestions, useDiscoveryRoomGuide } from "./useDiscoveryCaptureQuestions";

const guide = getDiscoveryRoomGuide("education", "lecture")!;
const questions = canonicalDiscoveryQuestions.filter(question => question.id !== "source-connection");
const ids = (result: typeof questions) => result.map(question => question.id).sort();

describe("capture question selection", () => {
  it("keeps the same resolved question set in Guided and Expert", () => {
    const guided = renderHook(() => useDiscoveryCaptureQuestions(questions, true)).result.current;
    expect(ids(guided)).toEqual(ids(questions));
    const expert = renderHook(() => useDiscoveryCaptureQuestions(questions, false)).result.current;
    expect(ids(expert)).toEqual(ids(questions));
    expect(expert.map(question => question.id)).toEqual(questions.map(question => question.id));
  });

  it("looks the room guide up for both capture views", () => {
    expect(renderHook(() => useDiscoveryRoomGuide("education", "lecture")).result.current?.template.id)
      .toBe(guide.template.id);
    expect(renderHook(() => useDiscoveryRoomGuide("", "custom-room")).result.current).toBeUndefined();
  });
});
