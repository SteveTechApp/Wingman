import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const readDiscoveryEntry = () => readFileSync(join(process.cwd(), "src/wingman2/pages/useDiscoveryEntry.ts"), "utf8");
const readDiscoveryPage = () =>
  readFileSync(join(process.cwd(), "src/wingman2/pages/DiscoveryPage.tsx"), "utf8");

describe("existing Discovery resume warning", () => {
  it("renders only the state-controlled warning and wires its resume action", () => {
    const source = readFileSync(join(process.cwd(), "src/wingman2/pages/DiscoveryPage.tsx"), "utf8");

    expect(source.match(/<ExistingDiscoveryWarning/g)).toHaveLength(1);
    expect(source).toContain("onContinue={continueExistingDiscovery}");
    expect(source).toContain("setShowExistingDiscoveryWarning(false)");
  });

  it("does not nest a second page host inside the AppShell page host", () => {
    const source = readFileSync(join(process.cwd(), "src/wingman2/pages/DiscoveryPage.tsx"), "utf8");

    expect(source).not.toMatch(/<main[^>]+className="[^"]*wingman-page-host/);
    expect(source).toContain('className="wm-discovery-capture-page wm-ui-page"');
  });

  it("chooses the opening draft through the entry rule, not the newest snapshot", () => {
    const source = readDiscoveryPage();

    // The active project's capture must beat a draft that names no project, so
    // the page cannot read the snapshot straight into the draft.
    expect(source).toContain("useDiscoveryEntry(roomBuilder, templateHandoff)");
    expect(readDiscoveryEntry()).toContain("discoveryEntryDraft({");
    expect(readDiscoveryEntry()).not.toMatch(/const snapshot = readLatestDiscoverySnapshot\(\),[\s\S]{0,120}if \(!id\) return snapshot/);
  });

  it("auto-starts the guided interview from the dashboard resume link", () => {
    const source = readDiscoveryPage();

    // The dashboard/project-card resume links land on `?resume=project&interview=1`;
    // the page must open straight into the interview and treat the visit as intentional
    // (no existing-discovery warning), so the interview resumes at the first open question.
    expect(readDiscoveryEntry()).toContain('const interviewRequested = searchParams.get("interview") === "1";');
    expect(readDiscoveryEntry()).toContain("const hasIntentionalDiscoveryEntry = interviewRequested || hasDiscoveryEntryIntent;");
    expect(source).toContain("() => interviewRequested,");
  });
});

describe("voice interview entry", () => {
  it("invites the rep with the progress card rather than a bare mode toggle", () => {
    const source = readDiscoveryPage();

    // The interview is a way of capturing the room, not a third question set,
    // so the tool row keeps only the two question readings and the entry card
    // carries the progress the rep would resume.
    expect(source.match(/<DiscoveryGuidedInterviewEntry/g)).toHaveLength(1);
    expect(source).not.toMatch(/>\s*Voice interview\s*</);
    expect(source).toContain("resolveCapturePresentationQuestions(modeQuestions, answers)");
    expect(source).toContain("resolveCapturePresentationQuestions(modeQuestions, answers, { showInferredScale: true })");
    expect(source).toContain("total={guidedCaptureQuestions.length}");
    expect(source).toContain("reviewing={guidedCaptureQuestions.length > 0 && guidedCaptureAnsweredCount >= guidedCaptureQuestions.length}");
    expect(source).toContain("openCount={guidedReviewQuestions.filter((question) => confirmedSteps[question.id] !== true).length}");
  });

  it("starts the open-row walk when the rep takes the re-verify card", () => {
    const source = readDiscoveryPage();

    // The focused re-verify entry only narrows the walk because the page hands
    // the interview `reviewScope="open"`; without this wiring the card would
    // start a full re-walk while promising open rows only.
    expect(source).toContain('onStartReviewOpen={() => { setReviewScope("open");');
    expect(source).toContain('onStart={() => { setReviewScope("all");');
  });
});
