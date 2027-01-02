import { useState } from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { expect, it } from "vitest";
import { generateProjectTopologyFromDiscovery } from "../lib/projectTopology";
import { saveLibraryEquipment } from "../lib/equipmentLibrary";
import { RoomLibrary } from "./EquipmentLibraryPanel";

function Room() {
  const [topology, setTopology] = useState(() => generateProjectTopologyFromDiscovery({
    answers: { "uc-purpose": ["video-conferencing"], "uc-camera": ["usb-ptz-camera"], "uc-camera-count": "one-camera" },
  }));
  return <RoomLibrary topology={topology} onChange={setTopology} />;
}

it("requires explicit consent for a change and offers the original model again on restore", () => {
  const item = saveLibraryEquipment({
    manufacturer: "Example", model: "PTZ-X", role: "Camera", relationship: "competitor",
    sourceUrl: "", checkedOn: "", connections: "USB", description: "", specifications: "", notes: "", accessories: "", preferred: false,
  });
  render(<Room />);
  const target = screen.getByLabelText(/Device to replace/);
  expect(within(target).getByText(/CAM-420-PTZ/)).toBeTruthy();
  fireEvent.change(target, { target: { value: "device-camera" } });
  fireEvent.change(screen.getByLabelText(/Replacement model/), { target: { value: item.id } });
  const confirm = screen.getByRole("button", { name: "Replace selected device" }) as HTMLButtonElement;
  fireEvent.change(screen.getByLabelText("Your name"), { target: { value: "Designer" } });
  fireEvent.change(screen.getByLabelText("Reason for replacement"), { target: { value: "Reuse site camera" } });
  expect(confirm.disabled).toBe(true);
  fireEvent.click(screen.getByLabelText(/accept responsibility/));
  fireEvent.click(confirm);
  expect(within(target).queryByText(/CAM-420-PTZ/)).toBeNull();
  expect(within(target).getByText(/PTZ-X/)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Restore recommended model" }));
  expect(within(target).getByText(/CAM-420-PTZ/)).toBeTruthy();
});
