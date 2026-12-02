export const COPPER_ETHERNET_CHANNEL_METRES = 100;
export const PASSIVE_HDMI_PLANNING_METRES = { "1080p60": 15, "4k60-444": 5 } as const;

export const AV_VIDEO_TIMINGS = [
  { value: "1080p60", label: "1080p60" },
  { value: "4k30", label: "4K30 4:4:4" },
  { value: "4k60-420", label: "4K60 4:2:0" },
  { value: "4k60-444", label: "4K60 4:4:4" },
] as const;

export const AV_COPPER_CATEGORIES = ["Cat5e", "Cat6", "Cat6A"] as const;
export type AvVideoTiming = typeof AV_VIDEO_TIMINGS[number]["value"];
export type AvCopperCategory = typeof AV_COPPER_CATEGORIES[number];

export function avVideoTiming(value: unknown): AvVideoTiming | undefined {
  return AV_VIDEO_TIMINGS.find(item => item.value === value)?.value;
}

export function avCopperCategory(value: unknown): AvCopperCategory | undefined {
  return AV_COPPER_CATEGORIES.find(category => category === value);
}

export const HD_BASE_T_PROFILES = {
  "hdbaset-2": {
    transmitter: "EX-100-KVM TX",
    receiver: "EX-100-KVM RX",
    equipment: ["EX-100-KVM"],
    limitMetres: 100,
    inputUsbC: false,
    source: "https://www.wyrestorm.com/global/product/ex-100-kvm/",
  },
  "hdbaset-3": {
    transmitter: "SW-120-TX3",
    receiver: "RX3-100",
    equipment: ["SW-120-TX3", "RX3-100"],
    limitMetres: 100,
    inputUsbC: true,
    source: "https://www.wyrestorm.com/global/product/sw-120-tx3/",
  },
} as const;

export type HdBaseTGeneration = keyof typeof HD_BASE_T_PROFILES;

export function hdBaseTCheck(generation: HdBaseTGeneration, timing?: AvVideoTiming, category?: AvCopperCategory) {
  if (generation === "hdbaset-2" && timing === "4k60-444") {
    return { limitMetres: null, incompatible: true, detail: "HDBaseT 2.0 does not establish a 4K60 4:4:4 path. Verify a supported lower-chroma mode or use a verified 4K60 4:4:4 pair." };
  }
  if (!timing || !category) {
    return { limitMetres: null, incompatible: false, detail: "Confirm video timing, cable category and the matched HDBaseT transmitter and receiver before assigning a maximum run." };
  }
  if (generation === "hdbaset-3" && category === "Cat5e") {
    return { limitMetres: null, incompatible: false, detail: "Confirm that both HDBaseT 3.0 endpoints support Cat5e at this timing. Plan for manufacturer-approved category cable." };
  }
  const limitMetres = generation === "hdbaset-2" && category === "Cat5e" && timing !== "1080p60" ? 90 : 100;
  return { limitMetres, incompatible: false, detail: `${limitMetres} m HDBaseT planning ceiling on ${category}. Use the lower published limit of the matched TX/RX and installed channel.` };
}
