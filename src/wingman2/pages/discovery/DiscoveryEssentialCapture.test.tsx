import { useState } from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { DiscoveryEssentialCapture } from "./DiscoveryEssentialCapture";
import { baseDiscoveryQuestions, canonicalDiscoveryQuestions, orderFocusedDiscoveryQuestions } from "./discoveryQuestions";
import { resolveDiscovery } from "./discoveryQuestionResolver";
import { DISCOVERY_MARKETS } from "./discoveryMarketContext";
import { getDiscoveryRoomGuide } from "./discoveryRoomGuide";
import type { DiscoveryAnswers, DiscoveryNotes } from "./discoveryTypes";

describe("essential capture", () => {
  it("maps every named environment to a governed reference schedule and question set", () => {
    const canonicalById = new Map(canonicalDiscoveryQuestions.map(question => [question.id, question]));
    for (const market of DISCOVERY_MARKETS) {
      for (const environment of market.environments.filter(item => item.id !== "other")) {
        const guide = getDiscoveryRoomGuide(market.id, environment.id);
        expect(guide, `${market.id}/${environment.id}`).toBeDefined();
        expect(guide?.template.bom.some(row => row.type === "Required")).toBe(true);
        expect(guide?.template.concept?.sources.length).toBeGreaterThan(0);
        for (const [id, guidance] of Object.entries(guide?.questions ?? {})) {
          const question = canonicalById.get(id);
          expect(question, `${market.id}/${environment.id}: ${id}`).toBeDefined();
          for (const value of guidance?.options ?? []) {
            expect(question?.options.map(option => option.value), `${market.id}/${environment.id}: ${id}`).toContain(value);
          }
        }
      }
    }
    expect(getDiscoveryRoomGuide("", "custom-room")).toBeUndefined();
    expect(getDiscoveryRoomGuide("education", "other")).toBeUndefined();
  });

  it("uses the lecture guide to bring capture follow-ups forward only after recording is selected", () => {
    const guide = getDiscoveryRoomGuide("education", "lecture")!;
    function Capture() {
      const [answers, setAnswers] = useState<DiscoveryAnswers>({ opportunity: "classroom", market: "education", environment: "lecture" });
      const questions = resolveDiscovery(answers, { application: "classroom" }).questions
        .filter(question => question.id === "uc-purpose" || guide.questions[question.id]);
      return <DiscoveryEssentialCapture roomGuide={guide} questions={questions} answers={answers} notes={{}} onAnswersChange={setAnswers}
        onNotesChange={vi.fn()} onChanged={vi.fn()} onSave={vi.fn()} onContinue={vi.fn()} onDetails={vi.fn()} />;
    }
    render(<Capture />);
    const reference = screen.getByTestId("discovery-room-guide");
    fireEvent.click(within(reference).getByText(/Typical functions and equipment/));
    expect(within(reference).getByRole("heading", { name: "Reference equipment and allowances" })).toBeVisible();
    expect(within(reference).getAllByText(guide.template.bom[0].description, { exact: false }).length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole("button", { name: "Calls & streaming" }));
    const uc = screen.getByTestId("discovery-brief-question-uc-purpose");
    const recording = uc.querySelector('[data-answer-value="recording-streaming"]')!;
    expect(recording).toHaveAttribute("aria-pressed", "false");
    expect(recording).toHaveTextContent("Typical for this room");
    expect(screen.queryByTestId("discovery-brief-question-uc-camera")).toBeNull();
    fireEvent.click(recording);
    fireEvent.click(screen.getByTestId("discovery-simple-next"));
    expect(screen.getByTestId("discovery-brief-question-uc-camera")).toBeVisible();
    expect(screen.getByTestId("discovery-room-question-guidance")).toHaveTextContent("presenter, demonstration and audience views");
    for (const option of screen.getByTestId("discovery-brief-question-uc-camera").querySelectorAll('[data-answer-value]')) {
      expect(option).toHaveAttribute("aria-pressed", "false");
    }
  });
  it("leads menu-board capture with relevant sources and recovers an atypical saved source", () => {
    const guide = getDiscoveryRoomGuide("retail", "menu-boards")!;
    const context = { market: "retail", environment: "menu-boards", opportunity: "hospitality" };
    function Capture() {
      const [answers, setAnswers] = useState<DiscoveryAnswers>(context);
      return <DiscoveryEssentialCapture roomGuide={guide} questions={resolveDiscovery(answers, { application: "hospitality" }).questions}
        answers={answers} notes={{}} onAnswersChange={setAnswers} onNotesChange={vi.fn()} onChanged={vi.fn()}
        onSave={vi.fn()} onContinue={vi.fn()} onDetails={vi.fn()} />;
    }
    render(<Capture />);
    fireEvent.click(screen.getByRole("button", { name: "What connects" }));
    const player = screen.getByRole("button", { name: /Media or signage player/ });
    expect(player).toHaveAttribute("aria-pressed", "false");
    const laptop = screen.getByText("Laptops people bring").closest("button")!;
    expect(laptop).not.toBeVisible();
    fireEvent.click(screen.getByText("Other devices and feeds"));
    fireEvent.click(laptop);
    fireEvent.click(screen.getByRole("button", { name: "Check answers" }));
    fireEvent.click(screen.getByRole("button", { name: "What connects" }));
    expect(screen.getByRole("button", { name: /Laptops people bring/ })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByTestId("discovery-simple-next"));
    expect(screen.getByTestId("discovery-brief-question-byod-connection-points")).toBeVisible();

    fireEvent.click(screen.getByRole("button", { name: "Calls & streaming" }));
    expect(screen.getByRole("heading", { name: "Does the site need to capture any sound or video?" })).toBeVisible();
    expect(screen.getByText("Video calls in this room")).not.toBeVisible();
    expect(screen.getByTestId("discovery-brief-question-uc-purpose").querySelector('[data-answer-value="unknown-uc"]')).toBeVisible();
  });

  it("keeps specialist laptop connections available without leading with them in a huddle room", () => {
    const guide = getDiscoveryRoomGuide("corporate", "huddle")!;
    const answers = { market: "corporate", environment: "huddle", opportunity: "meeting-room", "source-device-workflows": ["user-laptops"] };
    const questions = resolveDiscovery(answers, { application: "meeting-room" }).questions.filter(row => row.id === "byod-connection-points");
    render(<DiscoveryEssentialCapture roomGuide={guide} questions={questions} answers={answers} notes={{}}
      onAnswersChange={vi.fn()} onNotesChange={vi.fn()} onChanged={vi.fn()} onSave={vi.fn()} onContinue={vi.fn()} onDetails={vi.fn()} />);
    expect(screen.getByRole("button", { name: /HDMI cable/ })).toBeVisible();
    const mst = screen.getByText("USB-C for two screens");
    expect(mst).not.toBeVisible();
    fireEvent.click(screen.getByText("Other laptop connections"));
    expect(mst).toBeVisible();
  });

  it("keeps a saved outgoing feed editable outside the incoming source choices", () => {
    const answers = { opportunity: "classroom", "source-device-workflows": ["streaming-feed-out"] };
    const questions = resolveDiscovery(answers, { application: "classroom" }).questions.filter(row => ["source-device-workflows", "sources"].includes(row.id));
    render(<DiscoveryEssentialCapture questions={questions} answers={answers} notes={{}}
      onAnswersChange={vi.fn()} onNotesChange={vi.fn()} onChanged={vi.fn()} onSave={vi.fn()} onContinue={vi.fn()} onDetails={vi.fn()} />);
    const inputs = screen.getByRole("group", { name: "What will send picture or sound into the room?" });
    expect(within(inputs).queryByText("Streaming feed from the room")).toBeNull();
    const outgoing = screen.getByRole("group", { name: "Video leaving this room" });
    expect(within(outgoing).getByRole("button", { name: "Streaming feed from the room" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Skip for now" })).toBeVisible();
  });

  it("asks a podcast studio for its outgoing stream before asking about cameras", () => {
    const guide = getDiscoveryRoomGuide("broadcast", "podcast")!;
    const context = { market: "broadcast", environment: "podcast", opportunity: "av-over-ip", "environment-inferred-opportunity": "av-over-ip" };
    function Capture() {
      const [answers, setAnswers] = useState<DiscoveryAnswers>(context);
      return <DiscoveryEssentialCapture roomGuide={guide} questions={resolveDiscovery(answers, { application: "av-over-ip" }).questions}
        answers={answers} notes={{}} onAnswersChange={setAnswers} onNotesChange={vi.fn()} onChanged={vi.fn()}
        onSave={vi.fn()} onContinue={vi.fn()} onDetails={vi.fn()} />;
    }
    render(<Capture />);
    fireEvent.click(screen.getByRole("button", { name: "Calls & streaming" }));
    const purpose = screen.getByTestId("discovery-brief-question-uc-purpose");
    const stream = purpose.querySelector('[data-answer-value="live-stream-out"]')!;
    expect(stream).toBeVisible();
    expect(purpose.querySelector('[data-answer-value="video-conferencing"]')).not.toBeVisible();
    fireEvent.click(stream);
    fireEvent.click(screen.getByTestId("discovery-simple-next"));
    const feed = screen.getByTestId("discovery-brief-question-stream-feed");
    fireEvent.click(feed.querySelector('[data-answer-value="stream-presentation"]')!);
    fireEvent.click(screen.getByTestId("discovery-simple-next"));
    expect(screen.getByTestId("discovery-brief-question-stream-audience")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Check answers" }));
    fireEvent.click(screen.getByText(/Calls & streaming \(\d+ open\)/));
    fireEvent.click(screen.getByText(/Room details \(\d+ open\)/));
    expect(screen.queryByRole("button", { name: /Edit .*camera/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /Edit .*video over the network/i })).toBeNull();
  });
  it("disables Save room brief while the write is in flight", () => {
    render(<DiscoveryEssentialCapture questions={baseDiscoveryQuestions.filter(question => question.id === "opportunity")} answers={{}} notes={{}}
      onAnswersChange={vi.fn()} onNotesChange={vi.fn()} onChanged={vi.fn()} onSave={vi.fn()}
      onContinue={vi.fn()} onDetails={vi.fn()} savePending />);
    expect(screen.getByRole("button", { name: "Save answers" })).toBeDisabled();
  });

  it("asks one question at a time and keeps unknown answers open", () => {
    const onContinue = vi.fn();
    const onChanged = vi.fn();
    function Capture() {
      const [answers, setAnswers] = useState<DiscoveryAnswers>({ displays: "two-displays", "room-length": "8", "room-width": "6", "room-height": "3.2", "room-layout": "24 seats around a table" });
      const [notes, setNotes] = useState<DiscoveryNotes>({ opportunity: "Use the existing room displays" });
      return <DiscoveryEssentialCapture questions={baseDiscoveryQuestions.filter(question => ["opportunity", "sources", "displays"].includes(question.id))} answers={answers} notes={notes} onAnswersChange={setAnswers} onNotesChange={setNotes} onChanged={onChanged} onSave={vi.fn()} onContinue={onContinue} onDetails={vi.fn()} />;
    }
    render(<Capture />);
    fireEvent.click(screen.getByText("Room measurements and notes (optional)"));
    expect(screen.getByLabelText("Length (m)")).toHaveValue(8);
    expect(screen.getByLabelText("Width (m)")).toHaveValue(6);
    expect(screen.getByLabelText("Height (m)")).toHaveValue(3.2);
    expect(screen.getByDisplayValue("24 seats around a table")).toBeVisible();
    expect(screen.getByDisplayValue("Use the existing room displays")).toBeVisible();
    expect(screen.queryByTestId("discovery-brief-question-sources")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Skip for now" }));
    fireEvent.click(screen.getByTestId("discovery-brief-question-sources").querySelector('[data-answer-value="one-source"]')!);
    expect(onChanged).toHaveBeenCalledWith("sources");
    expect(screen.queryByLabelText(/Confirmed with/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Check answers" }));
    fireEvent.click(screen.getByRole("button", { name: "See recommended products" }));
    expect(onContinue).toHaveBeenCalledOnce();
  });

  it("uses source quantities from the device step and offers an estimate after switching to unknown", () => {
    function Capture() {
      const [answers, setAnswers] = useState<DiscoveryAnswers>({});
      const questions = resolveDiscovery(answers, { application: "" }).questions
        .filter(question => ["sources", "source-device-workflows", "displays"].includes(question.id));
      return <DiscoveryEssentialCapture questions={questions} answers={answers} notes={{}}
        onAnswersChange={setAnswers} onNotesChange={vi.fn()} onChanged={vi.fn()} onSave={vi.fn()}
        onContinue={vi.fn()} onDetails={vi.fn()} />;
    }
    render(<Capture />);
    const devices = screen.getByTestId("discovery-brief-question-source-device-workflows");
    fireEvent.click(devices.querySelector('[data-answer-value="room-pc-uc-source"]')!);
    fireEvent.click(devices.querySelector('[data-answer-value="signage-media-players"]')!);
    expect(screen.getByText("2 inputs counted.")).toBeVisible();
    const mediaQuantity = screen.getByRole("spinbutton", { name: /Quantity for .*signage/i });
    expect(mediaQuantity).toBeVisible();
    fireEvent.change(mediaQuantity, { target: { value: "3" } });
    expect(screen.getByText("4 inputs counted.")).toBeVisible();
    fireEvent.click(screen.getByTestId("discovery-simple-next"));
    expect(screen.getByTestId("discovery-brief-question-displays")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    fireEvent.click(screen.getByTestId("discovery-brief-question-source-device-workflows").querySelector('[data-answer-value="unknown-source-devices"]')!);
    fireEvent.click(screen.getByTestId("discovery-simple-next"));
    expect(screen.getByTestId("discovery-brief-question-sources")).toBeVisible();
  });

  it("skips the display total for a known primary and repeater range, and restores it if the range is unknown", () => {
    function Capture() {
      const [answers, setAnswers] = useState<DiscoveryAnswers>({});
      const questions = resolveDiscovery(answers, { application: "" }).questions
        .filter(question => ["primary-display", "repeater-displays", "displays", "display-behaviour"].includes(question.id));
      return <DiscoveryEssentialCapture questions={questions} answers={answers} notes={{}}
        onAnswersChange={setAnswers} onNotesChange={vi.fn()} onChanged={vi.fn()} onSave={vi.fn()}
        onContinue={vi.fn()} onDetails={vi.fn()} />;
    }
    render(<Capture />);
    fireEvent.click(screen.getByTestId("discovery-brief-question-primary-display").querySelector('[data-answer-value="dual-large-flat-panels"]')!);
    fireEvent.click(screen.getByTestId("discovery-simple-next"));
    const repeaters = screen.getByTestId("discovery-brief-question-repeater-displays");
    fireEvent.click(repeaters.querySelector('[data-answer-value="one-two-repeater-displays"]')!);
    expect(screen.getByText("Planned video feeds: 3–4.")).toBeVisible();
    fireEvent.click(screen.getByTestId("discovery-simple-next"));
    expect(screen.getByTestId("discovery-brief-question-display-behaviour")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    fireEvent.click(screen.getByTestId("discovery-brief-question-repeater-displays").querySelector('[data-answer-value="unknown-repeater-displays"]')!);
    fireEvent.click(screen.getByTestId("discovery-simple-next"));
    expect(screen.getByTestId("discovery-brief-question-displays")).toBeVisible();
  });

  it("skips the inferred scale in the normal sports-bar flow and lets the rep edit it", () => {
    const answers = { market: "hospitality", environment: "sports", opportunity: "hospitality", scale: "single-venue-area", "environment-inferred-scale": "single-venue-area" };
    const questions = resolveDiscovery(answers, { application: "hospitality" }).questions
      .filter(question => ["opportunity", "scale", "sources", "source-device-workflows"].includes(question.id));
    render(<DiscoveryEssentialCapture questions={questions} answers={answers} notes={{}}
      onAnswersChange={vi.fn()} onNotesChange={vi.fn()} onChanged={vi.fn()} onSave={vi.fn()}
      onContinue={vi.fn()} onDetails={vi.fn()} />);
    expect(screen.getByTestId("discovery-brief-question-source-device-workflows")).toBeVisible();
    expect(screen.queryByTestId("discovery-brief-question-scale")).toBeNull();
    expect(screen.getByText(/This room covers one viewing area/)).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Change room size" }));
    const scale = screen.getByTestId("discovery-brief-question-scale");
    expect(scale).toBeVisible();
    expect(within(scale).getByRole("button", { name: /Several viewing areas/ })).toBeVisible();
    expect(within(scale).getByRole("button", { name: /One viewing area/ })).toBeVisible();
    expect(within(scale).getByRole("button", { name: /Coverage to confirm/ })).toBeVisible();
  });

  it("moves past an active scale row when the room context makes coverage inferred", () => {
    function Capture() {
      const [answers, setAnswers] = useState<DiscoveryAnswers>({
        market: "corporate", environment: "huddle", opportunity: "meeting-room", scale: "single-small-room",
      });
      const questions = resolveDiscovery(answers, { application: "meeting-room" }).questions
        .filter(question => ["opportunity", "scale", "source-device-workflows"].includes(question.id));
      return (
        <>
          <button type="button" onClick={() => setAnswers(previous => ({ ...previous, "environment-inferred-scale": previous.scale }))}>
            Apply inferred coverage
          </button>
          <DiscoveryEssentialCapture questions={questions} answers={answers} notes={{}}
            onAnswersChange={setAnswers} onNotesChange={vi.fn()} onChanged={vi.fn()} onSave={vi.fn()}
            onContinue={vi.fn()} onDetails={vi.fn()} />
        </>
      );
    }
    render(<Capture />);
    expect(screen.getByTestId("discovery-brief-question-scale")).toBeVisible();

    fireEvent.click(screen.getByRole("button", { name: "Apply inferred coverage" }));
    expect(screen.queryByTestId("discovery-brief-question-scale")).toBeNull();
    expect(screen.getByTestId("discovery-brief-question-source-device-workflows")).toBeVisible();
  });

  it("moves to the next visible row when the active source total drops out", () => {
    function Capture() {
      const [answers, setAnswers] = useState<DiscoveryAnswers>({});
      const questions = resolveDiscovery(answers, { application: "" }).questions
        .filter(question => ["source-device-workflows", "sources", "byod-connection-points"].includes(question.id));
      return (
        <>
          <button type="button" onClick={() => setAnswers(previous => ({ ...previous, "source-device-workflows": ["user-laptops"] }))}>
            Record a laptop source
          </button>
          <DiscoveryEssentialCapture questions={questions} answers={answers} notes={{}}
            onAnswersChange={setAnswers} onNotesChange={vi.fn()} onChanged={vi.fn()} onSave={vi.fn()}
            onContinue={vi.fn()} onDetails={vi.fn()} />
        </>
      );
    }
    render(<Capture />);
    expect(screen.getByTestId("discovery-brief-question-source-device-workflows")).toBeVisible();
    fireEvent.click(screen.getByTestId("discovery-simple-next"));
    expect(screen.getByTestId("discovery-brief-question-sources")).toBeVisible();

    fireEvent.click(screen.getByRole("button", { name: "Record a laptop source" }));
    expect(screen.queryByTestId("discovery-brief-question-sources")).toBeNull();
    expect(screen.getByTestId("discovery-brief-question-byod-connection-points")).toBeVisible();
  });

  it("moves to the closest remaining row when a dropped row has a nearer earlier row", () => {
    function Capture() {
      const [answers, setAnswers] = useState<DiscoveryAnswers>({ usb: ["remote-kvm"] });
      const questions = resolveDiscovery(answers, { application: "" }).questions
        .filter(question => ["usb", "usb-kvm-operation", "audio"].includes(question.id));
      return (
        <>
          <button type="button" onClick={() => setAnswers(previous => ({ ...previous, usb: ["byod-byom"] }))}>
            Change USB use
          </button>
          <DiscoveryEssentialCapture questions={questions} answers={answers} notes={{}}
            onAnswersChange={setAnswers} onNotesChange={vi.fn()} onChanged={vi.fn()} onSave={vi.fn()}
            onContinue={vi.fn()} onDetails={vi.fn()} />
        </>
      );
    }
    render(<Capture />);
    expect(screen.getByTestId("discovery-brief-question-usb")).toBeVisible();
    fireEvent.click(screen.getByTestId("discovery-simple-next"));
    expect(screen.getByTestId("discovery-brief-question-usb-kvm-operation")).toBeVisible();

    fireEvent.click(screen.getByRole("button", { name: "Change USB use" }));
    expect(screen.queryByTestId("discovery-brief-question-usb-kvm-operation")).toBeNull();
    expect(screen.getByTestId("discovery-brief-question-usb")).toBeVisible();
  });

  it.each([
    { market: "hospitality", environment: "sports", opportunity: "hospitality" },
    { market: "retail", environment: "store", opportunity: "hospitality" },
    { opportunity: "hospitality" },
  ])("offers total feed capture when a distribution-focused room has no display mix (%j)", context => {
    function Capture() {
      const [answers, setAnswers] = useState<DiscoveryAnswers>({ opportunity: context.opportunity,
        ...(context.market && { market: context.market }), ...(context.environment && { environment: context.environment }) });
      return <DiscoveryEssentialCapture questions={resolveDiscovery(answers, { application: context.opportunity }).questions}
        answers={answers} notes={{}} onAnswersChange={setAnswers} onNotesChange={vi.fn()} onChanged={vi.fn()}
        onSave={vi.fn()} onContinue={vi.fn()} onDetails={vi.fn()} />;
    }
    render(<Capture />);
    fireEvent.click(screen.getByRole("button", { name: "What people see" }));
    if (screen.queryByTestId("discovery-brief-question-display-roles")) {
      fireEvent.click(screen.getByRole("button", { name: "Skip for now" }));
    }
    expect(screen.getByTestId("discovery-brief-question-displays")).toBeVisible();
    fireEvent.change(screen.getByRole("spinbutton", { name: "Exact number of separate pictures" }), { target: { value: "6" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply quantity" }));
    fireEvent.click(screen.getByTestId("discovery-simple-next"));
    const routing = screen.getByTestId("discovery-brief-question-display-behaviour");
    expect(within(routing).getByRole("button", { name: /Different pictures on different screens or areas/ })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Check answers" }));
    fireEvent.click(screen.getByText(/What people see \(\d+ open\)/));
    expect(screen.getByText("6 separate pictures")).toBeVisible();
    expect(screen.queryByRole("button", { name: /Edit .*repeater/i })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "What people see" }));
    if (screen.queryByTestId("discovery-brief-question-display-roles")) {
      fireEvent.click(screen.getByRole("button", { name: "Skip for now" }));
    }
    fireEvent.click(screen.getByRole("button", { name: "Add main display and repeater details" }));
    expect(screen.getByTestId("discovery-brief-question-primary-display")).toBeVisible();
    fireEvent.click(screen.getByTestId("discovery-simple-next"));
    expect(screen.getByTestId("discovery-brief-question-repeater-displays")).toBeVisible();
  });

  it("keeps a previously captured main display and repeaters editable in the sports-bar path", () => {
    const answers = {
      market: "hospitality", environment: "sports", opportunity: "hospitality",
      "primary-display": "dual-large-flat-panels", "repeater-displays": "three-four-repeater-displays",
    };
    render(<DiscoveryEssentialCapture questions={resolveDiscovery(answers, { application: "hospitality" }).questions}
      answers={answers} notes={{}} onAnswersChange={vi.fn()} onNotesChange={vi.fn()} onChanged={vi.fn()}
      onSave={vi.fn()} onContinue={vi.fn()} onDetails={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "What people see" }));
    fireEvent.click(screen.getByRole("button", { name: "Skip for now" }));
    expect(screen.getByRole("button", { name: "Two large screens" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByTestId("discovery-simple-next"));
    expect(screen.getByText("Planned video feeds: 5–6.")).toBeVisible();
    fireEvent.click(screen.getByTestId("discovery-simple-next"));
    expect(screen.getByTestId("discovery-brief-question-display-behaviour")).toBeVisible();
  });

  it("captures zoned TVs, signage, a projector and a wall together", () => {
    function VenueCapture() {
      const [answers, setAnswers] = useState<DiscoveryAnswers>({ market: "hospitality", environment: "sports", opportunity: "hospitality" });
      return <DiscoveryEssentialCapture questions={resolveDiscovery(answers, { application: "hospitality" }).questions}
        answers={answers} notes={{}} onAnswersChange={setAnswers} onNotesChange={vi.fn()} onChanged={vi.fn()}
        onSave={vi.fn()} onContinue={vi.fn()} onDetails={vi.fn()} />;
    }
    render(<VenueCapture />);
    fireEvent.click(screen.getByRole("button", { name: "What people see" }));
    for (const role of ["Zoned TVs for matches and channels", "Menu boards and digital signage", "Main projector", "LED video wall for shared viewing"]) {
      fireEvent.click(screen.getByRole("button", { name: role }));
    }
    fireEvent.change(screen.getByLabelText("Number of zoned TVs"), { target: { value: "6" } });
    fireEvent.change(screen.getByLabelText("Number of menu boards or signage displays"), { target: { value: "2" } });
    expect(screen.getByText("Confirm the remaining quantities to total the video feeds.")).toBeVisible();
    fireEvent.change(screen.getByLabelText("Number of feeds to the LED wall"), { target: { value: "2" } });
    expect(screen.getByText("11 video feeds captured.")).toBeVisible();
    fireEvent.click(screen.getByTestId("discovery-simple-next"));
    if (screen.queryByTestId("discovery-brief-question-display-behaviour")) {
      fireEvent.click(screen.getByTestId("discovery-simple-next"));
    }
    expect(screen.getByTestId("discovery-brief-question-video-wall-purpose")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Check answers" }));
    fireEvent.click(screen.getByText(/What people see \(\d+ open\)/));
    expect(screen.getByText(/Main projector · LED video wall — 2 upstream feeds · Total separate pictures: 11/)).toBeVisible();
  });

  it("shows inferred lecture-theatre capacity as an estimate and leaves dimensions open", () => {
    render(<DiscoveryEssentialCapture
      questions={baseDiscoveryQuestions.filter(question => ["opportunity", "scale"].includes(question.id))}
      answers={{ opportunity: "classroom", scale: "single-large-room", "room-occupancy": "100" }}
      notes={{ "room-occupancy": "Starting estimate from Education · Lecture theatre: the capacity is approximate." }}
      onAnswersChange={vi.fn()} onNotesChange={vi.fn()} onChanged={vi.fn()} onSave={vi.fn()}
      onContinue={vi.fn()} onDetails={vi.fn()}
    />);
    fireEvent.click(screen.getByText("Room measurements and notes (optional)"));
    expect(screen.getByLabelText(/Expected number of people \(starting estimate\)/)).toHaveValue(100);
    expect(screen.getByText(/capacity is approximate/)).toBeVisible();
    expect(screen.getByLabelText("Length (m)")).toHaveValue(null);
    expect(screen.getByLabelText("Width (m)")).toHaveValue(null);
    expect(screen.getByLabelText("Height (m)")).toHaveValue(null);
  });
});

it("walks mixed equipment, livestreaming and existing AV through the same room brief", () => {
  const onContinue = vi.fn();
  function Capture() {
    const [answers, setAnswers] = useState<DiscoveryAnswers>({});
    const [notes, setNotes] = useState<DiscoveryNotes>({});
    return <DiscoveryEssentialCapture
      questions={resolveDiscovery(answers, { application: String(answers.opportunity || "") }).questions}
      answers={answers} notes={notes} onAnswersChange={setAnswers} onNotesChange={setNotes}
      onChanged={vi.fn()} onSave={vi.fn()} onContinue={onContinue} onDetails={vi.fn()}
      roomLayout={<button type="button">Add cable route</button>}
    />;
  }
  render(<Capture />);

  function choose(id: string, value: string) {
    fireEvent.click(screen.getByTestId(`discovery-brief-question-${id}`).querySelector(`[data-answer-value="${value}"]`)!);
  }

  expect(screen.getByRole("heading", { name: "What will people use this room for?" })).toBeVisible();
  expect(screen.queryByRole("button", { name: "See recommended products" })).toBeNull();
  choose("opportunity", "meeting-room");
  fireEvent.click(screen.getByRole("button", { name: "What connects" }));
  choose("source-device-workflows", "room-pc-uc-source");
  choose("source-device-workflows", "user-laptops");
  fireEvent.click(screen.getByText("Device names and notes (optional)"));
  fireEvent.change(screen.getByLabelText("Device names, equipment to keep, and cables"), {
    target: { value: "Keep the rack PC. Visitors connect laptops at the table." },
  });
  fireEvent.click(screen.getByTestId("discovery-simple-next"));
  expect(screen.getByTestId("discovery-brief-question-byod-connection-points")).toBeVisible();

  fireEvent.click(screen.getByRole("button", { name: "Calls & streaming" }));
  choose("uc-purpose", "live-stream-out");
  fireEvent.click(screen.getByTestId("discovery-simple-next"));
  choose("stream-feed", "stream-presentation");
  fireEvent.click(screen.getByTestId("discovery-simple-next"));
  choose("stream-audience", "stream-private");
  fireEvent.click(screen.getByRole("button", { name: "Sound & acoustics" }));
  choose("audio", "display-audio");

  fireEvent.click(screen.getByRole("button", { name: "Room details" }));
  choose("locations-connections", "source-position-table");
  fireEvent.click(screen.getByText("Record devices and cable routes (optional)"));
  expect(screen.getByRole("button", { name: "Add cable route" })).toBeVisible();
  fireEvent.change(screen.getByLabelText("What connects to what?"), { target: { value: "Table to the front wall, approximately 15 m." } });
  fireEvent.click(screen.getByTestId("discovery-simple-next"));
  fireEvent.change(screen.getByLabelText("Existing AV and sound system"), { target: { value: "Keep the front display." } });
  choose("site-survey", "site-visit-needed");

  fireEvent.click(screen.getByRole("button", { name: "Check answers" }));
  expect(screen.getByRole("heading", { name: "Check your answers" })).toHaveFocus();
  fireEvent.click(screen.getByText(/Room details \(\d+ open\)/));
  const survey = screen.getByText("Who will check the room and site details?").closest("li")!;
  expect(within(survey).getByText("To confirm")).toBeVisible();
  expect(within(survey).getByText("Existing AV: Keep the front display.")).toBeVisible();
  expect(screen.getByText("Table to the front wall, approximately 15 m.")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Edit Who will check the room and site details?" }));
  expect(screen.getByLabelText("Existing AV and sound system")).toHaveValue("Keep the front display.");
  fireEvent.click(screen.getByRole("button", { name: "Check answers" }));
  fireEvent.click(screen.getByRole("button", { name: "See recommended products" }));
  expect(onContinue).toHaveBeenCalledOnce();
});

it("edits the same site survey spaces, dimensions, conditions and status in a huddle room", () => {
  const context: DiscoveryAnswers = {
    market: "corporate", environment: "huddle", opportunity: "meeting-room",
    scale: "single-small-room",
  };
  function Capture() {
    const [answers, setAnswers] = useState<DiscoveryAnswers>(context);
    const questions = resolveDiscovery(answers, { application: "meeting-room" }).questions.filter(question => question.id === "site-survey");
    return <DiscoveryEssentialCapture questions={questions} answers={answers} notes={{}}
      onAnswersChange={setAnswers} onNotesChange={vi.fn()} onChanged={vi.fn()} onSave={vi.fn()}
      onContinue={vi.fn()} onDetails={vi.fn()} />;
  }
  render(<Capture />);

  expect(screen.getByTestId("discovery-brief-question-site-survey")).toBeVisible();
  expect(screen.getByRole("spinbutton", { name: "Number of spaces or zones" })).toBeVisible();
  expect(screen.getByRole("spinbutton", { name: "Length (m)" })).toBeVisible();
  fireEvent.click(screen.getByText("Cabling, power and existing AV"));
  expect(screen.getByLabelText("Existing AV and sound system")).toBeVisible();
  const notApplicable = screen.getByRole("region", { name: "Site fields not applicable to this room type" });
  expect(within(notApplicable).getByText("Floor type")).toBeVisible();
  expect(screen.getByRole("button", { name: "I have added what I know" })).toBeDisabled();
  fireEvent.change(screen.getByRole("spinbutton", { name: "Length (m)" }), { target: { value: "6" } });
  expect(screen.getByRole("button", { name: "I have added what I know" })).toBeEnabled();
  expect(screen.getByRole("button", { name: "I have added what I know" })).toHaveAttribute("aria-pressed", "true");
  const visit = screen.getByRole("button", { name: "A site visit is still needed" });
  fireEvent.click(visit);
  fireEvent.change(screen.getByRole("spinbutton", { name: "Expected number of people" }), { target: { value: "6" } });
  expect(screen.getByRole("button", { name: "A site visit is still needed" })).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByRole("button", { name: "I have added what I know" })).toHaveAttribute("aria-pressed", "false");
});

it("clears recorded site status when a room-size choice removes the only recorded field", () => {
  const context: DiscoveryAnswers = {
    market: "corporate", environment: "meeting", opportunity: "meeting-room", scale: "single-room",
    "site-floor-type": "Raised floor", "site-survey": "site-details-recorded",
  };
  function Capture() {
    const [answers, setAnswers] = useState<DiscoveryAnswers>(context);
    const questions = resolveDiscovery(answers, { application: "meeting-room" }).questions.filter(question => question.id === "scale");
    return <>
      <output data-testid="site-status">{answers["site-survey"] ?? "none"}</output>
      <DiscoveryEssentialCapture questions={questions} answers={answers} notes={{}}
        onAnswersChange={setAnswers} onNotesChange={vi.fn()} onChanged={vi.fn()} onSave={vi.fn()}
        onContinue={vi.fn()} onDetails={vi.fn()} />
    </>;
  }
  render(<Capture />);

  expect(screen.getByTestId("site-status")).toHaveTextContent("site-details-recorded");
  fireEvent.click(screen.getByTestId("discovery-brief-question-scale").querySelector('[data-answer-value="single-small-room"]')!);
  expect(screen.getByTestId("site-status")).toHaveTextContent("none");
});

it("routes a room-size change through site reconciliation and review in Simplified", () => {
  const context: DiscoveryAnswers = {
    market: "corporate", environment: "meeting", opportunity: "meeting-room", scale: "multi-room",
    control: ["touch-panel"], "control-operation": ["control-room-modes"],
    audio: ["room-audio"], "audio-zones": ["combinable-audio-zones"],
  };
  const onReviewAnswer = vi.fn();
  const questions = resolveDiscovery(context, { application: "meeting-room" }).questions
    .filter(question => question.id === "scale");
  render(<DiscoveryEssentialCapture questions={questions} answers={context} notes={{}}
    onAnswersChange={vi.fn()} onNotesChange={vi.fn()} onChanged={vi.fn()} onSave={vi.fn()}
    onContinue={vi.fn()} onDetails={vi.fn()} onReviewAnswer={onReviewAnswer} />);

  const room = screen.getByTestId("discovery-brief-question-scale");
  fireEvent.click(room.querySelector('[data-answer-value="single-large-room"]')!);
  const [id, update] = onReviewAnswer.mock.calls.at(-1)!;
  expect(id).toBe("scale");
  const next = update(context);
  expect(next).toMatchObject({ scale: "single-large-room" });
  expect(next).not.toHaveProperty("control-operation");
  expect(next).not.toHaveProperty("audio-zones");
});

it("skips the room type question for a named room and asks the full calls and sound chain", () => {
  const guide = getDiscoveryRoomGuide("corporate", "meeting")!;
  const context = {
    market: "corporate", environment: "meeting", opportunity: "meeting-room",
    scale: "single-room", "environment-inferred-scale": "single-room",
  };
  function Capture() {
    const [answers, setAnswers] = useState<DiscoveryAnswers>(context);
    const questions = orderFocusedDiscoveryQuestions(resolveDiscovery(answers, { application: "meeting-room" }).questions);
    return <DiscoveryEssentialCapture roomGuide={guide} questions={questions} answers={answers} notes={{}}
      onAnswersChange={setAnswers} onNotesChange={vi.fn()} onChanged={vi.fn()} onSave={vi.fn()}
      onContinue={vi.fn()} onDetails={vi.fn()} />;
  }
  render(<Capture />);
  function choose(id: string, value: string) {
    fireEvent.click(screen.getByTestId(`discovery-brief-question-${id}`).querySelector(`[data-answer-value="${value}"]`)!);
  }
  function next() {
    fireEvent.click(screen.getByTestId("discovery-simple-next"));
  }

  expect(screen.getByTestId("discovery-brief-question-source-device-workflows")).toBeVisible();
  expect(screen.queryByTestId("discovery-brief-question-opportunity")).toBeNull();
  expect(screen.queryByRole("button", { name: "Choose a room type" })).toBeNull();
  expect(screen.queryByLabelText("Call direction")).toBeNull();

  choose("source-device-workflows", "user-laptops");
  next();
  expect(screen.getByTestId("discovery-brief-question-byod-connection-points")).toBeVisible();
  choose("byod-connection-points", "byod-wireless-receiver");
  next();
  expect(screen.getByTestId("discovery-brief-question-wireless-presentation-operation")).toBeVisible();

  fireEvent.click(screen.getByRole("button", { name: "Calls & streaming" }));
  expect(screen.getByTestId("discovery-brief-question-uc-purpose")).toBeVisible();
  expect(screen.queryByLabelText("Call direction")).toBeNull();
  choose("uc-purpose", "video-conferencing");
  next();
  expect(screen.getByTestId("discovery-brief-question-uc-platform")).toBeVisible();
  choose("uc-platform", "byom-user-laptop");
  next();
  expect(screen.getByTestId("discovery-brief-question-uc-camera")).toBeVisible();
  choose("uc-camera", "fixed-usb-camera");
  next();
  expect(screen.getByTestId("discovery-brief-question-uc-camera-count")).toBeVisible();
  choose("uc-camera-count", "one-camera");
  next();
  expect(screen.getByTestId("discovery-brief-question-usb")).toBeVisible();
  choose("usb", "switchable-host-usb");
  next();
  expect(screen.getByTestId("discovery-brief-question-usb-peripheral-operation")).toBeVisible();
  choose("usb-peripheral-operation", "share-room-camera");
  next();
  expect(screen.getByTestId("discovery-brief-question-uc-microphones")).toBeVisible();
  choose("uc-microphones", "table-microphone");
  next();
  expect(screen.getByTestId("discovery-brief-question-uc-microphone-count")).toBeVisible();
  choose("uc-microphone-count", "one-microphone-feed");
  next();
  expect(screen.getByTestId("discovery-brief-question-uc-microphone-connection")).toBeVisible();
  choose("uc-microphone-connection", "usb-microphone-path");
  next();

  expect(screen.getByRole("button", { name: "Sound & acoustics" })).toHaveClass("is-active");
  expect(screen.getByTestId("discovery-brief-question-audio")).toBeVisible();
  choose("audio", "room-audio");
  next();
  expect(screen.getByTestId("discovery-brief-question-audio-route")).toBeVisible();
  choose("audio-route", "extract-at-switcher");
  next();
  expect(screen.getByTestId("discovery-brief-question-uc-audio-processing")).toBeVisible();
  choose("uc-audio-processing", "direct-integrated-audio");
  next();
  expect(screen.getByTestId("discovery-brief-question-audio-zones")).toBeVisible();
  choose("audio-zones", "one-audio-zone");
  next();
  expect(screen.getByTestId("discovery-brief-question-audio-programme")).toBeVisible();
  choose("audio-programme", "speech-background");
  next();
  expect(screen.getByTestId("discovery-brief-question-room-acoustics")).toBeVisible();
  choose("room-acoustics", "treated-room");
  next();

  expect(screen.getByRole("button", { name: "Room controls" })).toHaveClass("is-active");
  expect(screen.getByTestId("discovery-brief-question-control")).toBeVisible();
  choose("control", "simple-auto");
  next();
  expect(screen.getByTestId("discovery-brief-question-control-operation")).toBeVisible();
  choose("control-operation", "control-start-stop");
  next();
  expect(screen.getByTestId("discovery-brief-question-remote-management")).toBeVisible();
  choose("remote-management", "no-remote-management");
});

it("moves forward to video wall details revealed by the display behaviour answer", () => {
  const context = {
    market: "corporate", environment: "meeting", opportunity: "meeting-room",
    scale: "single-room", "environment-inferred-scale": "single-room",
  };
  function Capture() {
    const [answers, setAnswers] = useState<DiscoveryAnswers>(context);
    const questions = orderFocusedDiscoveryQuestions(resolveDiscovery(answers, { application: "meeting-room" }).questions);
    return <DiscoveryEssentialCapture questions={questions} answers={answers} notes={{}}
      onAnswersChange={setAnswers} onNotesChange={vi.fn()} onChanged={vi.fn()} onSave={vi.fn()}
      onContinue={vi.fn()} onDetails={vi.fn()} />;
  }
  render(<Capture />);
  fireEvent.click(screen.getByRole("button", { name: "What people see" }));
  while (!screen.queryByTestId("discovery-brief-question-display-behaviour")) {
    fireEvent.click(screen.getByTestId("discovery-simple-next"));
  }
  fireEvent.click(screen.getByTestId("discovery-brief-question-display-behaviour")
    .querySelector('[data-answer-value="video-wall-or-processor-feed"]')!);
  fireEvent.click(screen.getByTestId("discovery-simple-next"));
  expect(screen.getByTestId("discovery-brief-question-video-wall-technology")).toBeVisible();
});
