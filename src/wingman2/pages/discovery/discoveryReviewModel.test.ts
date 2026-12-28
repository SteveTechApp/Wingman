import { describe, expect, it } from "vitest";
import { buildDiscoveryReviewModel } from "./discoveryReviewModel";
import { resolveDiscovery } from "./discoveryQuestionResolver";
import type { DiscoveryAnswers } from "./discoveryTypes";

describe("shared Discovery review model", () => {
  const questions = resolveDiscovery({}, { application: "meeting-room" }).questions;
  const answers: DiscoveryAnswers = {
    opportunity: "meeting-room",
    scale: "single-small-room",
    partition: "yes",
    displays: "one-display",
    "display-behaviour": "independent-routing-per-display",
    "remote-management": ["manage-status-alerts"],
  };

  it("groups missing answers, contradictions, site checks and next questions with owning questions", () => {
    const model = buildDiscoveryReviewModel({ questions, answers, notes: {} });

    expect(model.missingAnswers.length).toBeGreaterThan(0);
    expect(model.missingAnswers.every((item) => item.kind === "missing-answer" && item.ownerQuestionId)).toBe(true);

    expect(model.contradictions.some((item) => item.title === "Display count contradicts display behaviour")).toBe(true);
    expect(model.contradictions.some((item) => /movable partition/i.test(item.detail))).toBe(true);
    expect(model.contradictions.every((item) => item.kind === "contradiction" && item.ownerQuestionId)).toBe(true);

    expect(model.siteChecks.some((item) => item.ownerQuestionId === "site-survey" && /site survey/i.test(item.detail))).toBe(true);
    expect(model.siteChecks.some((item) => item.ownerQuestionId === "remote-management")).toBe(true);
    expect(model.siteChecks.every((item) => item.kind === "site-check" && item.ownerQuestionId)).toBe(true);

    expect(model.nextQuestions.length).toBeGreaterThanOrEqual(model.contradictions.length + model.siteChecks.length);
    expect(model.nextQuestions[0]?.question).toContain("display");
    expect(model.nextQuestions.every((item) => item.ownerQuestionId && item.question && item.questionIds?.length)).toBe(true);
    expect(model.canProceedToRecommendation).toBe(false);
    expect(model.roomDecision).toBeDefined();
  });

  it("returns the same reading for the same room record and keeps supplied issues without duplicates", () => {
    const first = buildDiscoveryReviewModel({
      questions,
      answers,
      notes: {},
      issues: [{
        kind: "underspecified",
        questionIds: ["locations-connections"],
        title: "Location is open",
        detail: "The equipment position is missing.",
        followUpQuestion: "Where will the main rack go?",
      }],
    });
    const second = buildDiscoveryReviewModel({
      questions,
      answers,
      notes: {},
      issues: [{
        kind: "underspecified",
        questionIds: ["locations-connections"],
        title: "Location is open",
        detail: "The equipment position is missing.",
        followUpQuestion: "Where will the main rack go?",
      }],
    });

    expect(first).toEqual(second);
    expect(first.missingAnswers.filter((item) => item.ownerQuestionId === "locations-connections")).toHaveLength(1);
    expect(first.missingAnswers.find((item) => item.ownerQuestionId === "locations-connections")?.title).toBe("Location is open");
    expect(first.nextQuestions.filter((item) => item.ownerQuestionId === "locations-connections")).toHaveLength(1);
  });

  it("keeps the answer-driven site checks in one shared list", () => {
    const model = buildDiscoveryReviewModel({ questions, answers, notes: {} });
    expect(model.siteChecks.some((item) => item.title === "Remote support ownership check"
      && item.detail === "Confirm support ownership, managed devices, IT-approved access and remote actions with the customer’s IT or AV team.")).toBe(true);
  });

  it("keeps distinct supplied issues that share a question scope", () => {
    const model = buildDiscoveryReviewModel({
      questions, answers, notes: {},
      issues: [
        { kind: "contradiction", questionIds: ["display-behaviour"], title: "First display conflict", detail: "The first conflict.", followUpQuestion: "Which display answer should change first?" },
        { kind: "contradiction", questionIds: ["display-behaviour"], title: "Second display conflict", detail: "The second conflict.", followUpQuestion: "Which display answer should change second?" },
      ],
    });
    expect(model.contradictions.filter((item) => item.title === "First display conflict" || item.title === "Second display conflict")).toHaveLength(2);
    expect(model.nextQuestions.map((item) => item.question)).toEqual(expect.arrayContaining([
      "Which display answer should change first?", "Which display answer should change second?",
    ]));
  });

  it("keeps a next-question link for every room-decision misfit owner", () => {
    const misfitAnswers: DiscoveryAnswers = {
      opportunity: "av-over-ip",
      "display-behaviour": "independent-routing-per-display",
      "network-path": "no-network-distribution",
    };
    const model = buildDiscoveryReviewModel({
      questions: resolveDiscovery(misfitAnswers, { application: "av-over-ip" }).questions,
      answers: misfitAnswers, notes: {},
    });
    const misfits = model.contradictions.filter((item) => item.id.startsWith("room-decision-contradiction"));
    const misfitOwners = new Set(misfits.map((item) => item.ownerQuestionId));
    expect(misfitOwners).toEqual(new Set(["display-behaviour", "network-path"]));
    const nextOwners = model.nextQuestions
      .filter((item) => item.source === "contradiction" && item.reason === "Answer does not fit the room decision")
      .map((item) => item.ownerQuestionId);
    for (const owner of misfitOwners) expect(nextOwners).toContain(owner);
  });

  it("links a room-decision misfit to the network question its wording also calls a screen", () => {
    const networkAnswers: DiscoveryAnswers = {
      opportunity: "av-over-ip", "network-path": "no-network-distribution",
    };
    const model = buildDiscoveryReviewModel({
      questions: resolveDiscovery(networkAnswers, { application: "av-over-ip" }).questions,
      answers: networkAnswers, notes: {},
    });
    const mismatch = model.contradictions.find((item) => item.id.startsWith("room-decision-contradiction"));
    expect(mismatch?.detail).toMatch(/self-contained/);
    expect(mismatch).toMatchObject({ ownerQuestionId: "network-path" });
    expect(mismatch?.questionIds).toContain("network-path");
  });
});
