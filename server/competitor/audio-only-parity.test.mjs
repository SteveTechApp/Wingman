import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  audioOnlyRelationshipNotes as serverAudioOnlyRelationshipNotes,
  audioOnlySortRank as serverAudioOnlySortRank,
  competitorProfileIsAudioOnly as serverCompetitorProfileIsAudioOnly,
  isAudioOnlyCompetitorProfile as serverIsAudioOnlyCompetitorProfile,
  isAudioOnlyExtender as serverIsAudioOnlyExtender,
  isAudioOnlyProductProfile as serverIsAudioOnlyProductProfile,
  isAudioOnlyResolution as serverIsAudioOnlyResolution,
  isAudioOnlyTechnology as serverIsAudioOnlyTechnology,
  wyrestormProfileIsAudioOnly as serverWyrestormProfileIsAudioOnly,
} from "./audio-only.mjs";
import {
  audioOnlyRelationshipNotes as frontendAudioOnlyRelationshipNotes,
  audioOnlySortRank as frontendAudioOnlySortRank,
  competitorProfileIsAudioOnly as frontendCompetitorProfileIsAudioOnly,
  isAudioOnlyCompetitorRecord as frontendIsAudioOnlyCompetitorRecord,
  isAudioOnlyProductRecord as frontendIsAudioOnlyProductRecord,
  wyrestormProfileIsAudioOnly as frontendWyrestormProfileIsAudioOnly,
} from "../../src/wingman2/lib/compareAudioOnly.ts";
import {
  isAudioOnlyExtender as frontendIsAudioOnlyExtender,
  isAudioOnlyResolution as frontendIsAudioOnlyResolution,
  isAudioOnlyTechnology as frontendIsAudioOnlyTechnology,
} from "../../src/wingman2/lib/compareSpecShared.ts";

const fixturePath = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "audio-only-parity.fixture.json",
);
const fixture = JSON.parse(fs.readFileSync(fixturePath, "utf8"));

function frontendWording(kind, input) {
  if (kind === "technology") return frontendIsAudioOnlyTechnology(input);
  if (kind === "resolution") return frontendIsAudioOnlyResolution(input);
  return frontendIsAudioOnlyExtender([input]);
}

function serverWording(kind, input) {
  if (kind === "technology") return serverIsAudioOnlyTechnology(input);
  if (kind === "resolution") return serverIsAudioOnlyResolution(input);
  return serverIsAudioOnlyExtender([input]);
}

describe("audio-only frontend/server parity fixture", () => {
  it.each(fixture.wordingCases)("wording case: $name", ({ kind, input, expected }) => {
    expect(frontendWording(kind, input)).toBe(expected);
    expect(serverWording(kind, input)).toBe(expected);
    expect(serverWording(kind, input)).toBe(frontendWording(kind, input));
  });

  it.each(fixture.structuredCases)("structured case: $name", ({ record, productAudioOnly, competitorAudioOnly }) => {
    expect(frontendIsAudioOnlyProductRecord(record)).toBe(productAudioOnly);
    expect(serverIsAudioOnlyProductProfile(record)).toBe(productAudioOnly);
    expect(frontendIsAudioOnlyCompetitorRecord(record)).toBe(competitorAudioOnly);
    expect(serverIsAudioOnlyCompetitorProfile(record)).toBe(competitorAudioOnly);
  });

  it.each(fixture.profileCases)("profile case: $name", ({ side, record, expected }) => {
    if (side === "competitor") {
      expect(frontendCompetitorProfileIsAudioOnly(record)).toBe(expected);
      expect(serverCompetitorProfileIsAudioOnly(record)).toBe(expected);
      return;
    }
    expect(frontendWyrestormProfileIsAudioOnly(record)).toBe(expected);
    expect(serverWyrestormProfileIsAudioOnly(record)).toBe(expected);
  });

  it("returns the same relationship notes and sort ranks from both helpers", () => {
    for (const competitorAudioOnly of [true, false]) {
      for (const wyrestormAudioOnly of [true, false]) {
        expect(frontendAudioOnlyRelationshipNotes(competitorAudioOnly, wyrestormAudioOnly))
          .toEqual(serverAudioOnlyRelationshipNotes(competitorAudioOnly, wyrestormAudioOnly));
        for (const candidateAudioOnly of [true, false]) {
          expect(frontendAudioOnlySortRank(competitorAudioOnly, candidateAudioOnly))
            .toBe(serverAudioOnlySortRank(competitorAudioOnly, candidateAudioOnly));
        }
      }
    }
  });
});
