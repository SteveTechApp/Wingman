import { describe, expect, it } from "vitest";
import { matchExtenderMode, matchRoomDisplayExtender, roomExtenderRun } from "../../lib/avExtenderModes";

const video = { "extend-signal": "extend-video" };
const kvm = { "extend-signal": "extend-av-usb", "usb-standard": "usb-two" };
const keyboard = { ...kvm, "usb-standard": "usb-hid" };

describe("documented extender modes", () => {
  it("checks HDMI format, cable grade, reach and ARC on the same row", () => {
    const picture = { "extension-format": ["uhdFull"], "extension-services": ["arc"] };
    expect(matchExtenderMode("EX-40-H2-ARC", video, { ...picture, "extension-cable": ["cat6"] }, { metres: 40 })).toBeUndefined();
    expect(matchExtenderMode("EX-40-H2-ARC", video, { ...picture, "extension-cable": ["cat6a"] }, { metres: 40 })?.metres).toBe(40);
    expect(matchExtenderMode("EX-40-H2-ARC", video, { ...picture, "extension-cable": ["cat6a"] }, { metres: 70 })).toBeUndefined();
    expect(matchExtenderMode("EX-40-H2-ARC", video, { ...picture, "extension-format": ["hd"], "extension-cable": ["cat6a"] }, { metres: 70 })?.metres).toBe(70);
  });

  it("uses the actual uplink speed and keeps keyboard-only long reach distinct", () => {
    expect(matchExtenderMode("EX-100-KVM", kvm, { "extension-usb-bandwidth": ["190"] }, { metres: 100 })).toBeDefined();
    expect(matchExtenderMode("EX-100-KVM", kvm, { "extension-usb-bandwidth": ["255"] }, { metres: 100 })).toBeUndefined();
    expect(matchExtenderMode("EX-100-KVM-H2", kvm, {}, { metres: 100, exclusive: true })).toBeUndefined();
    expect(matchExtenderMode("EX-100-KVM-H2", keyboard, {}, { metres: 100, exclusive: true })?.metres).toBe(150);
    expect(matchExtenderMode("EX-80-KVM", kvm, {}, { metres: 61 })).toBeUndefined();
    expect(matchExtenderMode("EX-80-KVM", keyboard, {}, { metres: 80 })?.metres).toBe(80);
  });

  it("does not treat transport over Ethernet as a separate Ethernet pass-through", () => {
    expect(matchExtenderMode("EX-100-KVM-IP", kvm, { "extension-cable": ["ip"] }, { metres: 100 })).toBeDefined();
    expect(matchExtenderMode("EX-100-KVM-IP", kvm, { "extension-cable": ["ip"], "extension-services": ["ethernet"] })).toBeUndefined();
    expect(matchExtenderMode("EX3-100-EARC", video, {
      "extension-format": ["uhdFull"], "extension-cable": ["cat6a"], "extension-services": ["ethernet", "earc", "serial"],
    }, { metres: 100 })).toBeDefined();
  });

  it("checks optional USB requirements on a non-HDMI source and drops hidden HDMI refinements for USB-only", () => {
    const input = { "extend-signal": "extend-other-video", "usb-standard": "usb-three" };
    const usbC = { "extension-input": ["usbc"] };
    expect(matchExtenderMode("SWX-100-HDBT3", input, usbC)).toBeUndefined();
    expect(matchExtenderMode("SWX-100-HDBT3", { ...input, "usb-standard": "usb-two" }, usbC)).toBeUndefined();
    expect(matchExtenderMode("EX-100-USB3", { "extend-signal": "extend-usb", "usb-standard": "usb-three" }, {
      ...usbC, "extension-format": ["uhdFull"],
    })).toBeDefined();
  });

  it("does not combine mutually exclusive control modes on fibre", () => {
    expect(matchExtenderMode("EXF-300-H2", video, { "extension-cable": ["om3"], "extension-services": ["serial"] })).toBeDefined();
    expect(matchExtenderMode("EXF-300-H2", video, { "extension-cable": ["om3"], "extension-services": ["serial", "ir"] })).toBeUndefined();
  });
});


describe("Discovery display runs", () => {
  it("keeps the measured run or the upper end of an approximate range", () => {
    expect(roomExtenderRun("35–70 m")).toEqual({ metres: 70 });
    expect(roomExtenderRun("100m+")).toEqual({ metres: 100, exclusive: true });
    expect(roomExtenderRun("125 metres to the display")).toEqual({ metres: 125 });
    expect(matchRoomDisplayExtender("EX-40-H2-ARC", { cableRun: "70 m" }, "4K60 4:4:4")).toBeUndefined();
    expect(matchRoomDisplayExtender("EX-40-H2-ARC", { cableRun: "70 m" }, "1080p")?.metres).toBe(70);
    expect(matchRoomDisplayExtender("EXF-300-H2", { cableRun: "120 m" }, "4K60 4:4:4")?.metres).toBe(300);
  });
});
