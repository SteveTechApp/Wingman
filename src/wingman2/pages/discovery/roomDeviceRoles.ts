import type { ProjectDevice, ProjectDeviceSignalRole } from "../../lib/projectTopology";

export const roomDeviceRoles = {
  source: { label: "Source", color: "#9de3b8" },
  processor: { label: "Processing", color: "#ccb7ff" },
  destination: { label: "Destination", color: "#a9d4ff" },
  infrastructure: { label: "Infrastructure", color: "#f7b9a4" },
  other: { label: "Other equipment", color: "#c4cdd8" },
} satisfies Record<ProjectDeviceSignalRole, { label: string; color: string }>;

export function roomDeviceRole(device: ProjectDevice): ProjectDeviceSignalRole {
  return device.signalRole ?? "other";
}
