import type { StoredProject } from "../../../features/projects";
import { MAX_FURNITURE_SEATS, type DesignZone, type FurniturePreset, type ZoneFurniture } from "../../../lib/visualDesign";

export const FURNITURE_LABELS: Record<FurniturePreset, string> = {
  empty: "No seating", boardroom: "Boardroom table", "u-shape": "U-shaped tables", classroom: "Classroom tables",
  theatre: "Theatre rows", cabaret: "Cabaret tables",
};

const STANDARD_SEATS: Record<FurniturePreset, number> = {
  empty: 0, boardroom: 10, "u-shape": 12, classroom: 18, theatre: 30, cabaret: 20,
};

export function typicalFurniture(preset: FurniturePreset): ZoneFurniture {
  return { preset, seats: STANDARD_SEATS[preset], lectern: preset === "theatre" || preset === "classroom", rack: false };
}

type DiscoveryArchetype = NonNullable<NonNullable<StoredProject["discoveryBrief"]>["roomDecision"]>["archetype"];
const ARCHETYPE_PRESETS: Partial<Record<DiscoveryArchetype, FurniturePreset>> = {
  "huddle-byod": "boardroom", "meeting-single": "boardroom", "meeting-dual": "boardroom", "divisible-boardroom": "boardroom",
  classroom: "classroom", "lecture-capture": "theatre", "all-hands": "theatre", "control-room": "empty",
  "signage-wall": "empty", "campus-distribution": "empty",
};

function applicationPreset(type: string): FurniturePreset {
  if (/lecture theatre|lecture theater|auditorium|all.hands/.test(type)) return "theatre";
  if (/classroom|teaching room|training room/.test(type)) return "classroom";
  if (/huddle|boardroom|meeting room|conference room/.test(type)) return "boardroom";
  return "empty";
}

function capturedSeatingLayout(layout: string): FurniturePreset | undefined {
  if (/\b(?:no|without) seating\b/.test(layout)) return "empty";
  if (/\bu[- ]shaped\b/.test(layout)) return "u-shape";
  if (/\bcabaret\b/.test(layout)) return "cabaret";
  if (/\b(?:theatre|theater)[- ](?:style|seating|rows)\b|\brows of (?:chairs|seats)\b/.test(layout)) return "theatre";
  if (/\bclassroom[- ](?:style|tables)\b|\brows of (?:desks|tables)\b/.test(layout)) return "classroom";
  if (/\b(?:boardroom table|seats around a table)\b/.test(layout)) return "boardroom";
  return undefined;
}

export function startingFurniture(zone: DesignZone, brief: StoredProject["discoveryBrief"]): ZoneFurniture {
  if (zone.furniture) return zone.furniture;
  if (zone.kind === "rack") return { ...typicalFurniture("empty"), rack: true };
  // Discovery supplies a room-wide decision. Only its primary zone owns it.
  if (zone.id !== "room" || !brief) return typicalFurniture("empty");
  const room = brief.roomModel;
  const site = room?.siteConditions as Record<string, unknown> | undefined;
  const recordedLayout = String(brief.discoveryAnswers?.["room-layout"] || site?.["site-room-use-layout"] || "").toLowerCase();
  const type = [room?.environment, room?.application, room?.roomType].filter(Boolean).join(" ").toLowerCase();
  const archetype = brief.roomDecision?.archetype;
  const preset = capturedSeatingLayout(recordedLayout) ?? (archetype ? ARCHETYPE_PRESETS[archetype] : undefined) ?? applicationPreset(type);
  const furniture = typicalFurniture(preset);
  const headcount = /^(\d+)\s*(?:seats|people|persons|attendees)?$/i.exec(String(brief.roomModel?.roomOccupancy ?? "").trim());
  const seats = Number(headcount?.[1]);
  if (preset !== "empty" && seats > 0 && seats <= MAX_FURNITURE_SEATS) return { ...furniture, seats };
  if (preset === "boardroom" && (archetype === "huddle-byod" || type.includes("huddle"))) return { ...furniture, seats: 4 };
  return furniture;
}

type FurnitureKind = "table" | "chair" | "lectern" | "rack";
export type FurnitureFootprint = { x: number; z: number; width: number; depth: number; height: number; kind: FurnitureKind };

export function furnitureFootprints(zone: DesignZone): FurnitureFootprint[] {
  const furniture = zone.furniture;
  if (!furniture) return [];
  const pieces: FurnitureFootprint[] = [];
  const { preset, seats, lectern, rack } = furniture;
  function add(kind: FurnitureKind, x: number, z: number, w: number, d: number, h: number) {
    if (kind === "chair") {
      w = Math.min(w, 0.58 / zone.width);
      d = Math.min(d, 0.6 / zone.depth);
    }
    pieces.push({ x: zone.x + (x - w / 2) * zone.width, z: zone.z + (z - d / 2) * zone.depth,
      width: w * zone.width, depth: d * zone.depth, height: Math.min(h, zone.height * 0.85), kind });
  }
  function linear(count: number, start: number, end: number, place: (at: number, size: number) => void) {
    const step = (end - start) / Math.max(count, 1);
    for (let i = 0; i < count; i += 1) place(start + (i + 0.5) * step, step);
  }

  if (preset === "boardroom" || preset === "u-shape") {
    if (preset === "boardroom") add("table", 0.5, 0.55, 0.25, 0.55, 0.74);
    else {
      for (const x of [0.32, 0.68]) add("table", x, 0.51, 0.11, 0.49, 0.74);
      add("table", 0.5, 0.79, 0.47, 0.1, 0.74);
    }
    const chairX = preset === "boardroom" ? 0.31 : 0.22;
    const endSeats = preset === "boardroom" ? Number(seats > 3) * 2 : Math.floor(seats / 4);
    const sideSeats = seats - endSeats;
    for (const [x, count] of [[chairX, Math.ceil(sideSeats / 2)], [1 - chairX, Math.floor(sideSeats / 2)]]) {
      linear(count, 0.29, preset === "boardroom" ? 0.81 : 0.73, (z, step) => add("chair", x, z, 0.075, Math.min(0.082, step * 0.8), 0.48));
    }
    if (preset === "u-shape") linear(endSeats, 0.27, 0.73, (x, step) => add("chair", x, 0.89, Math.min(0.075, step * 0.8), 0.074, 0.48));
    else if (endSeats) for (const z of [0.21, 0.89]) add("chair", 0.5, z, 0.075, 0.074, 0.48);
  } else if (preset === "cabaret") {
    const groups = Math.ceil(seats / 5);
    const columns = Math.ceil(Math.sqrt(groups * Math.min(2, zone.width / zone.depth)));
    const rows = Math.ceil(groups / columns);
    for (let i = 0; i < groups; i += 1) {
      const cellW = 0.82 / columns;
      const cellD = 0.69 / rows;
      const x = 0.09 + (i % columns + 0.5) * cellW;
      const z = 0.22 + (Math.floor(i / columns) + 0.5) * cellD;
      add("table", x, z, cellW * 0.39, cellD * 0.36, 0.74);
      for (let chair = 0; chair < Math.min(5, seats - i * 5); chair += 1) {
        const angle = Math.PI / 6 + chair * Math.PI / 3;
        add("chair", x + Math.cos(angle) * cellW * 0.35, z + Math.sin(angle) * cellD * 0.35, cellW * 0.17, cellD * 0.16, 0.48);
      }
    }
  } else if (preset !== "empty" && seats) {
    const columns = Math.max(1, Math.min(seats, Math.ceil(Math.sqrt(seats * zone.width / zone.depth))));
    const rows = Math.ceil(seats / columns);
    const cellW = 0.8 / columns;
    const cellD = 0.7 / rows;
    for (let i = 0; i < seats; i += 1) {
      const column = i % columns;
      const aisle = columns > 3 ? (column < Math.ceil(columns / 2) ? -0.025 : 0.025) : 0;
      const x = 0.1 + (column + 0.5) * cellW + aisle;
      const z = 0.23 + Math.floor(i / columns) * cellD;
      if (preset === "classroom") add("table", x, z + cellD * 0.23, cellW * 0.81, cellD * 0.36, 0.74);
      add("chair", x, z + cellD * (preset === "classroom" ? 0.68 : 0.49), cellW * 0.65, cellD * 0.36, 0.52);
    }
  }

  if (lectern) add("lectern", 0.19, 0.13, Math.min(0.15, 0.7 / zone.width), Math.min(0.14, 0.55 / zone.depth), 1.13);
  if (rack) add("rack", 0.86, 0.15, Math.min(0.17, 0.65 / zone.width), Math.min(0.18, 0.85 / zone.depth), 1.85);
  return pieces;
}
