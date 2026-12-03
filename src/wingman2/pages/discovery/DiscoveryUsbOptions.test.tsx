import { useState } from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { DiscoveryUsbOptions } from "./DiscoveryUsbOptions";
import { wmDiscoveryToggleMultiSelectAnswer } from "./discoveryAnswerUtils";
import { baseDiscoveryQuestions } from "./discoveryQuestionCatalog";

const question = baseDiscoveryQuestions.find(({ id }) => id === "usb")!;

describe("Discovery USB choices", () => {
  it("reads a saved shared setup as one host choice and keeps its other requirements when edited", () => {
    function Capture() {
      const [answer, setAnswer] = useState([
        "room-pc-uc", "byod-byom", "switchable-host-usb", "interactive-usb", "usb3-high-bandwidth-path",
      ]);
      return <DiscoveryUsbOptions options={question.options} answer={answer}
        onSelect={value => setAnswer(previous => wmDiscoveryToggleMultiSelectAnswer(question, previous, value))} />;
    }

    render(<Capture />);
    const hosts = within(screen.getByRole("group", { name: "Who uses the room devices?" }));
    const room = hosts.getByRole("button", { name: /^The room system uses room devices/ });
    const guest = hosts.getByRole("button", { name: /^Guest laptops/ });
    const shared = hosts.getByRole("button", { name: /^Share the same devices/ });
    const touch = screen.getByRole("button", { name: /^Use a touchscreen/ });
    const fast = screen.getByRole("button", { name: /^A device needs USB 3.x/ });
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
    render(<DiscoveryUsbOptions options={question.options.filter(option => option.value !== "no-usb")}
      answer={undefined} onSelect={() => {}} />);
    expect(screen.getByText("USB speed and cable distance (optional)").closest("details")).not.toHaveAttribute("open");
    expect(screen.queryByRole("button", { name: /^No USB transport required/ })).toBeNull();
  });
});
