import { renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { canonicalDiscoveryQuestions } from "./discoveryQuestions";
import { getDiscoveryRoomGuide } from "./discoveryRoomGuide";
import { useDiscoveryCaptureQuestions, useDiscoveryRoomGuide } from "./useDiscoveryCaptureQuestions";

const guide = getDiscoveryRoomGuide("education", "lecture")!;
const questions = canonicalDiscoveryQuestions.filter(question => !["source-connection", "sources"].includes(question.id));
const ids = (result: typeof questions) => result.map(question => question.id).sort();

describe("capture question selection", () => {
  it("keeps every visible question in essential and full capture", () => {
    expect(ids(renderHook(() => useDiscoveryCaptureQuestions(questions, true, true)).result.current))
      .toEqual(ids(questions));
    expect(ids(renderHook(() => useDiscoveryCaptureQuestions(questions, false, true)).result.current))
      .toEqual(ids(questions));
  });

  it("looks the room guide up only for the guided walk", () => {
    expect(renderHook(() => useDiscoveryRoomGuide(true, "education", "lecture")).result.current?.template.id)
      .toBe(guide.template.id);
    expect(renderHook(() => useDiscoveryRoomGuide(false, "education", "lecture")).result.current).toBeUndefined();
    expect(renderHook(() => useDiscoveryRoomGuide(true, "", "custom-room")).result.current).toBeUndefined();
  });
});
