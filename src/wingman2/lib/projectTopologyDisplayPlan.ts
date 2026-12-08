import { minimumDiscoveryDisplayFeeds } from "./discoveryDisplayCount";
import { readDiscoveryDisplayRoles } from "./discoveryDisplayRoles";
import type { ProjectDevice, ProjectDevicePort, ProjectLocation, ProjectLocationType } from "./projectTopologyTypes";

export type DiscoveryDisplayDestination = { device: ProjectDevice; key: string; inputPort?: string };

export function buildDiscoveryDisplayDestinations(
  answers: Record<string, unknown>,
  addLocation: (id: string, name: string, type: ProjectLocationType) => ProjectLocation,
  addDevice: (input: Omit<ProjectDevice, "id"> & { id?: string }) => ProjectDevice,
): DiscoveryDisplayDestination[] {
  const displayDestinations: DiscoveryDisplayDestination[] = [];
  if (minimumDiscoveryDisplayFeeds(answers) > 256) return displayDestinations;
  for (const role of readDiscoveryDisplayRoles(answers)) {
    if (!role.wall && role.feeds === undefined) continue;
    const location = addLocation(
      `location-${role.value}`,
      `${role.device} position`,
      role.value === "main-projector" ? "projector-position" : role.wall ? "display-wall" : "unknown",
    );
    if (role.wall) {
      const ports = Array.from({ length: role.feeds ?? 0 }, (_, index): ProjectDevicePort => ({
        id: `video-in-${index + 1}`,
        name: `Upstream video feed ${index + 1}`,
        connector: "Unknown",
        direction: "input",
        services: ["video", "embedded-audio"],
        status: "assumed",
      }));
      const device = addDevice({
        id: `device-${role.value}`, name: role.device, category: "display",
        locationId: location.id, quantity: 1, thirdParty: true, status: "assumed", ports,
      });
      for (const port of ports) displayDestinations.push({ device, key: `${device.id}-${port.id}`, inputPort: port.id });
    } else {
      for (let index = 1; index <= (role.feeds ?? 0); index += 1) {
        const device = addDevice({
          id: `device-${role.value}-${index}`,
          name: role.feeds === 1 ? role.device : `${role.device} ${index}`,
          category: "display", locationId: location.id, quantity: 1, thirdParty: true, status: "assumed",
        });
        displayDestinations.push({ device, key: device.id });
      }
    }
  }
  return displayDestinations;
}
