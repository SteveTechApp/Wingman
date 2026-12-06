import { renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { canonicalDiscoveryQuestions } from "./discoveryQuestions";
import { basicQuestionIds } from "./discoveryProgressiveDisclosure";
import { getDiscoveryRoomGuide } from "./discoveryRoomGuide";
import { useDiscoveryCaptureQuestions, useDiscoveryRoomGuide } from "./useDiscoveryCaptureQuestions";

const guide = getDiscoveryRoomGuide("education", "lecture")!;
const basic = canonicalDiscoveryQuestions.find(question => basicQuestionIds.has(question.id))!;
const promoted = canonicalDiscoveryQuestions.find(question => !basicQuestionIds.has(question.id) && Boolean(guide.questions[question.id]))!;
const unrelated = canonicalDiscoveryQuestions.find(question => !basicQuestionIds.has(question.id) && !guide.questions[question.id])!;
const questions = [basic, promoted, unrelated];
const ids = (result: typeof questions) => result.map(question => question.id);

describe("capture question selection", () => {
  it("promotes the named room's follow-ups only in essential capture", () => {
    expect(ids(renderHook(() => useDiscoveryCaptureQuestions(questions, true, true, guide)).result.current))
      .toEqual([basic.id, promoted.id]);
    expect(ids(renderHook(() => useDiscoveryCaptureQuestions(questions, true, true, undefined)).result.current))
      .toEqual([basic.id]);
    expect(ids(renderHook(() => useDiscoveryCaptureQuestions(questions, false, true, guide)).result.current))
      .toEqual(questions.map(question => question.id));
  });

  it("looks the room guide up only for the guided walk", () => {
    expect(renderHook(() => useDiscoveryRoomGuide(true, "education", "lecture")).result.current?.template.id)
      .toBe(guide.template.id);
    expect(renderHook(() => useDiscoveryRoomGuide(false, "education", "lecture")).result.current).toBeUndefined();
    expect(renderHook(() => useDiscoveryRoomGuide(true, "", "custom-room")).result.current).toBeUndefined();
  });
});
