import { useState } from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { DiscoveryUsbOptions } from "./DiscoveryUsbOptions";
import { wmDiscoveryToggleMultiSelectAnswer } from "./discoveryAnswerUtils";
import { baseDiscoveryQuestions } from "./discoveryQuestionCatalog";
import { plainDiscoveryOption } from "./discoveryPlainLanguage";

const question = baseDiscoveryQuestions.find(({ id }) => id === "usb")!;
const plainOptions = question.options.map(option => plainDiscoveryOption("usb", option));

describe("Discovery USB choices", () => {
  it("reads a saved shared setup as one host choice and keeps its other requirements when edited", () => {
    function Capture() {
      const [answer, setAnswer] = useState([
        "room-pc-uc", "byod-byom", "switchable-host-usb", "interactive-usb", "usb3-high-bandwidth-path",
      ]);
      return <DiscoveryUsbOptions options={plainOptions} answer={answer}
        onSelect={value => setAnswer(previous => wmDiscoveryToggleMultiSelectAnswer(question, previous, value))} />;
    }

    render(<Capture />);
    const hosts = within(screen.getByRole("group", { name: "Which computer uses the room camera and microphone?" }));
    const room = hosts.getByRole("button", { name: /^A room computer uses the room camera/ });
    const guest = hosts.getByRole("button", { name: /^Visitor laptops use the room camera/ });
    const shared = hosts.getByRole("button", { name: /^Switch between a room computer/ });
    const touch = screen.getByRole("button", { name: /^Touch the screen to control/ });
    const fast = screen.getByRole("button", { name: /^A device needs faster USB 3/ });
    expect(shared).toHaveAttribute("aria-pressed", "true");
    expect(room).toHaveAttribute("aria-pressed", "false");
    expect(guest).toHaveAttribute("aria-pressed", "false");

    fireEvent.click(room);
    fireEvent.click(guest);
    expect(shared).toHaveAttribute("aria-pressed", "false");
    expect(room).toHaveAttribute("aria-pressed", "true");
    expect(guest).toHaveAttribute("aria-pressed", "true");

    fireEvent.click(shared);
    expect(room).toHaveAttribute("aria-pressed", "false");
    expect(guest).toHaveAttribute("aria-pressed", "false");
    expect(touch).toHaveAttribute("aria-pressed", "true");
    expect(fast).toHaveAttribute("aria-pressed", "true");
  });

  it("keeps technical details collapsed on a fresh question and respects filtered USB options", () => {
    render(<DiscoveryUsbOptions options={plainOptions.filter(option => option.value !== "no-usb")}
      answer={undefined} onSelect={() => {}} />);
    expect(screen.getByText("USB speed and cable length (optional)").closest("details")).not.toHaveAttribute("open");
    expect(screen.queryByRole("button", { name: /^No USB connection needed/ })).toBeNull();
  });
});
