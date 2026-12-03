import { useLayoutEffect, useRef, useState, type PointerEvent } from "react";
import { PROJECT_TRANSPORT_OPTIONS } from "../../../lib/projectTopology";
import {
  clamp, designMountHeight, hasDrawnCablePath, worldPoint, type DesignRun, type DesignZone, type PlanPoint, type VisualDesign,
} from "../../../lib/visualDesign";
import { roomAxisPoints } from "../../../lib/projectRoomGeometry";

import { CEILING_SPEAKER, equipmentSymbol, WALL_SPEAKER } from "./equipmentSymbols";
import { furnitureFootprints, type FurnitureFootprint } from "./zoneFurniture";
import { CABLE_COLORS, cableTag } from "./schematicLayout";

export type DesignSelection = { kind: "device" | "run" | "zone"; id: string };

const WIDTH = 1000;
const HEIGHT = 620;
const ZONE_COLOR = { room: "#f8fafc", divisible: "#eef3fb", overflow: "#eaf5f3", zone: "#f4f6fa", rack: "#e8edf3" };
const INK = "#1b3042";
const GRID = "#d9e2ea";
const ACCENT = "#24677d";

type Point3 = PlanPoint & { y: number };
type ScreenPoint = { x: number; y: number };

function bounds(points: PlanPoint[]) {
  return {
    minX: Math.min(0, ...points.map((p) => p.x)), maxX: Math.max(8, ...points.map((p) => p.x)),
    minZ: Math.min(0, ...points.map((p) => p.z)), maxZ: Math.max(6, ...points.map((p) => p.z)),
  };
}

function corners(zone: Pick<DesignZone, "x" | "z" | "width" | "depth">, y = 0): Point3[] {
  const { x, z, width, depth } = zone;
  return [{ x, z, y }, { x: x + width, z, y }, { x: x + width, z: z + depth, y }, { x, z: z + depth, y }];
}

function pathPoints(points: ScreenPoint[]) {
  return points.map(({ x, y }) => `${x},${y}`).join(" ");
}

function furnitureParts(item: FurnitureFootprint) {
  const { x, z, width, depth, height } = item;
  if (item.kind === "lectern" || item.kind === "rack") return [{ ...item, bottom: 0, top: height }];
  const chair = item.kind === "chair";
  const legWidth = width * (chair ? .12 : .065);
  const legDepth = depth * (chair ? .12 : .065);
  const platform = height * .86;
  const legs = [x + width * .08, x + width * .92 - legWidth].flatMap((legX) =>
    [z + depth * .08, z + depth * .92 - legDepth].map((legZ) => ({
      x: legX, z: legZ, width: legWidth, depth: legDepth, bottom: 0, top: platform,
    })));
  return [
    ...legs, { x, z, width, depth, bottom: platform, top: height },
    ...(chair ? [{ x, z: z + depth * .85, width, depth: depth * .15, bottom: height, top: height * 1.75 }] : []),
  ];
}

function runPath(run: DesignRun, from: Point3, to: Point3): Point3[] {
  if (hasDrawnCablePath(run)) {
    const route = [from, ...run.waypoints.map((point) => ({ ...point, y: point.elevation ?? 0 })), to];
    return roomAxisPoints(route.map(({ x, z, y }) => ({ x, y: z, z: y }))).map(({ x, y, z }) => ({ x, z: y, y: z }));
  }
  const points = run.waypoints.length ? run.waypoints : [{ x: (from.x + to.x) / 2, z: from.z }, { x: (from.x + to.x) / 2, z: to.z }];
  const route = points.map((point) => ({ ...point, y: point.elevation ?? 0.06 }));
  const cable = [from, { ...from, y: route[0].y }, ...route, { ...to, y: route[route.length - 1].y }, to];
  return [from, ...cable.slice(1).flatMap((point, i) => {
    const previous = cable[i];
    return [{ x: point.x, z: previous.z, y: previous.y }, { ...point, y: previous.y }, point];
  })];
}

function labelText(text: string, limit = 27) {
  return text.length > limit ? `${text.slice(0, limit - 1)}…` : text;
}

type Props = {
  design: VisualDesign;
  selection: DesignSelection | null;
  onSelect(selection: DesignSelection): void;
  showLabels: boolean;
  zoom: number;
  pan: ScreenPoint;
  onPan(point: ScreenPoint): void;
  orbit: { azimuth: number; pitch: number };
  onOrbit(azimuth: number, pitch: number): void;
  focus: Point3 | null;
  svgRef: React.RefObject<SVGSVGElement>;
};

export default function DesignScene({ design, selection, onSelect, showLabels,
  zoom, pan, onPan, orbit, onOrbit, focus, svgRef }: Props) {
  const [viewport, setViewport] = useState({ width: WIDTH, height: HEIGHT });
  useLayoutEffect(() => {
    const canvas = svgRef.current;
    if (!canvas) return;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      if (width > 0 && height > 0) setViewport({ width, height });
    });
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [svgRef]);
  const panDrag = useRef<{ pointer: number; start: ScreenPoint; origin: ScreenPoint; dx: number; dy: number } | null>(null);
  const orbitDrag = useRef<{ pointer: number; x: number; y: number; azimuth: number; pitch: number } | null>(null);
  const zones = new Map(design.zones.map((zone) => [zone.id, zone]));
  const visibleZones = design.zones.filter((zone) => !zone.positionOpen);
  const devices = new Map(design.devices.map((device) => [device.id, device]));
  const visibleDevices = design.devices.filter((device) => !device.positionOpen);
  const extent = bounds([...visibleZones.flatMap((zone) => corners(zone)),
    ...visibleDevices.map((device) => worldPoint(device, zones.get(device.zoneId)!)), ...design.runs.filter(hasDrawnCablePath).flatMap((run) => run.waypoints)]);
  const spanX = extent.maxX - extent.minX;
  const spanZ = extent.maxZ - extent.minZ;
  const center = focus ?? { x: (extent.minX + extent.maxX) / 2, z: (extent.minZ + extent.maxZ) / 2, y: 0 };
  const maxHeight = Math.max(3, ...visibleZones.map((zone) => zone.height), ...visibleDevices.map(designMountHeight));
  const scale = zoom * Math.min(viewport.width * 0.75 / Math.hypot(spanX, spanZ),
    viewport.height * 0.76 / (Math.hypot(spanX, spanZ) * 0.7 + maxHeight));
  const azimuthCos = Math.cos(orbit.azimuth);
  const azimuthSin = Math.sin(orbit.azimuth);
  const pitchCos = Math.cos(orbit.pitch);
  const pitchSin = Math.sin(orbit.pitch);

  function project(point: Point3): ScreenPoint {
    const x = point.x - center.x;
    const z = point.z - center.z;
    return {
      x: viewport.width / 2 + pan.x + scale * (x * azimuthCos - z * azimuthSin),
      y: viewport.height / 2 + pan.y + scale * ((x * azimuthSin + z * azimuthCos) * pitchSin - (point.y - center.y) * pitchCos),
    };
  }

  function selectDrawingItem(event: PointerEvent<SVGGElement>, item: DesignSelection) {
    if (event.button !== 0 || event.shiftKey) return;
    event.stopPropagation();
    onSelect(item);
  }

  function beginBackground(event: PointerEvent<SVGSVGElement>) {
    if (event.button !== 0) return;
    if (event.shiftKey) {
      const matrix = event.currentTarget.getScreenCTM();
      if (!matrix) return;
      panDrag.current = { pointer: event.pointerId, start: { x: event.clientX, y: event.clientY }, origin: pan, dx: matrix.a, dy: matrix.d };
      event.currentTarget.setPointerCapture(event.pointerId);
      return;
    }
    orbitDrag.current = { pointer: event.pointerId, x: event.clientX, y: event.clientY, ...orbit };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function movePointer(event: PointerEvent<SVGSVGElement>) {
    const shifting = panDrag.current;
    if (shifting?.pointer === event.pointerId) onPan({
      x: shifting.origin.x + (event.clientX - shifting.start.x) / shifting.dx,
      y: shifting.origin.y + (event.clientY - shifting.start.y) / shifting.dy,
    });
    const turning = orbitDrag.current;
    if (turning?.pointer === event.pointerId) {
      onOrbit(turning.azimuth + (event.clientX - turning.x) / 180, clamp(turning.pitch + (event.clientY - turning.y) / 180, 0.15, 1.5));
    }
  }

  function endPointer(event: PointerEvent<SVGSVGElement>) {
    if (orbitDrag.current?.pointer === event.pointerId) orbitDrag.current = null;
    if (panDrag.current?.pointer === event.pointerId) panDrag.current = null;
  }

  const world = new Map(visibleDevices.map((device) => [device.id, {
    ...worldPoint(device, zones.get(device.zoneId)!),
    y: designMountHeight(device),
  }]));
  const paintedDevices = visibleDevices.sort((a, b) => project(world.get(a.id)!).y - project(world.get(b.id)!).y);

  return <svg ref={svgRef} xmlns="http://www.w3.org/2000/svg" width={WIDTH} height={HEIGHT}
    viewBox={`0 0 ${viewport.width} ${viewport.height}`}
    aria-label="Interactive 3D deployment"
    className="block h-auto max-h-[70dvh] min-h-64 w-full select-none [@media(min-width:1100px)_and_(min-height:620px)]:h-0 [@media(min-width:1100px)_and_(min-height:620px)]:min-h-0 [@media(min-width:1100px)_and_(min-height:620px)]:max-h-none [@media(min-width:1100px)_and_(min-height:620px)]:flex-1" style={{ touchAction: "none", cursor: "grab" }}
    onPointerDown={beginBackground} onPointerMove={movePointer}
    onPointerUp={endPointer} onPointerCancel={endPointer} onLostPointerCapture={endPointer}>
    <defs>
      <pattern id="designer-grid" width="25" height="25" patternUnits="userSpaceOnUse"><path d="M 25 0 L 0 0 0 25" fill="none" stroke={GRID} strokeWidth="0.65" /></pattern>
    </defs>
    <rect width={viewport.width} height={viewport.height} fill="#edf3f7" />
    <rect width={viewport.width} height={viewport.height} fill="url(#designer-grid)" />
    <g fontFamily="system-ui, sans-serif">
      {visibleZones.sort((a, b) => project({ ...a, y: 0 }).y - project({ ...b, y: 0 }).y).map((zone) => {
        const active = selection?.kind === "zone" && selection.id === zone.id;
        const edge = active ? ACCENT : "#9aabba";
        const ground = corners(zone).map(project);
        const top = corners(zone, zone.height).map(project);
        const low = corners(zone, Math.min(.17, zone.height)).map(project);
        const middle = project({ x: zone.x + zone.width / 2, z: zone.z + zone.depth / 2, y: 0 });
        return <g key={zone.id} data-zone-id={zone.id}>
          <polygon points={pathPoints(ground.map((point) => ({ x: point.x + 3, y: point.y + 6 })))} fill="#cad5df" />
          <polygon points={pathPoints(ground)} fill={ZONE_COLOR[zone.kind]} stroke={edge} strokeWidth={active ? 2.5 : 1.3} />
          {ground.map((point, index) => {
            const next = (index + 1) % ground.length;
            const rear = (point.y + ground[next].y) / 2 < middle.y;
            const wall = rear && zone.kind !== "rack" && zone.kind !== "divisible" ? top : low;
            return <polygon key={index} data-wall-height={wall === top ? "full" : "cutaway"} points={pathPoints([point, ground[next], wall[next], wall[index]])}
              fill={wall === low ? "#c6d2dc" : index % 2 ? "#e1eaf2" : "#d0dfeb"} stroke={edge} strokeWidth=".9"
              strokeDasharray={zone.kind === "divisible" ? "5 4" : undefined} />;
          })}
          {showLabels && <g onPointerDown={(event) => selectDrawingItem(event, { kind: "zone", id: zone.id })} style={{ cursor: "pointer" }}>
            <text data-drawing-label="true" x={middle.x} y={Math.max(...ground.map((point) => point.y)) + 23} textAnchor="middle" fontSize="15" fontWeight="700"
              fill={INK} stroke="#edf3f7" strokeWidth="4" paintOrder="stroke">{labelText(zone.name)}</text>
          </g>}
        </g>;
      })}
      <g pointerEvents="none" aria-hidden="true">
        {visibleZones.flatMap(furnitureFootprints)
          .sort((a, b) => project({ ...a, y: 0 }).y - project({ ...b, y: 0 }).y)
          .map((item, index) => {
            const fill = item.kind === "chair" ? "#788d9f" : item.kind === "rack" ? "#647c91" : "#c3a385";
            return <g key={index} data-furniture-kind={item.kind}>{furnitureParts(item).map((part, piece) => {
              const top = corners(part, part.top).map(project);
              const base = corners(part, part.bottom).map(project);
              return <g key={piece}>
                {base.map((point, edge) => {
                  const next = (edge + 1) % base.length;
                  return <polygon key={edge} points={pathPoints([point, base[next], top[next], top[edge]])}
                    fill={fill} fillOpacity={edge % 2 ? 0.72 : 0.50} stroke="#687c8a" strokeWidth=".5" />;
                })}
                <polygon points={pathPoints(top)} fill={fill} stroke="#687c8a" strokeWidth=".65" />
              </g>;
            })}</g>;
          })}
      </g>
      {design.runs.map((run, index) => {
        const active = selection?.kind === "run" && selection.id === run.id;
        const from = world.get(run.from);
        const to = world.get(run.to);
        if (!from || !to || run.surveyPathOpen) return null;
        const nodes = runPath(run, from, to).map(project);
        const labelAt = nodes[Math.floor((nodes.length - 1) / 2)];
        const points = pathPoints(nodes);
        const transport = PROJECT_TRANSPORT_OPTIONS.find((item) => item.value === run.transport)?.label;
        const label = `${cableTag(run, index)} · ${run.transport === "unknown" ? "Transport open" : transport ?? run.transport}`;
        const color = CABLE_COLORS[run.transport];
        const details = [run.fromPort, run.toPort, run.length ? `${run.length} m${run.measured ? "" : " estimated"}` : ""].filter(Boolean);
        return <g key={run.id} data-run-id={run.id} style={{ cursor: "pointer" }}
          onPointerDown={(event) => selectDrawingItem(event, { kind: "run", id: run.id })}>
          <title>{[devices.get(run.from)?.name + " → " + devices.get(run.to)?.name, label, ...details].join(" · ")}</title>
          <polyline points={points} fill="none" stroke="transparent" strokeWidth="15" />
          <polyline points={points} fill="none" stroke={color} strokeWidth={active ? 3.5 : 1.7}
            strokeOpacity={active || run.waypoints.length ? 1 : .5} strokeDasharray={run.transport === "unknown" || !run.waypoints.length ? "5 5" : undefined} />
          {showLabels && active && <text data-drawing-label="true" x={labelAt.x + 8} y={labelAt.y - 8} fontSize="13" stroke="#edf3f7" strokeWidth="4" paintOrder="stroke" fill={color}>{label}</text>}
        </g>;
      })}
      {paintedDevices.map((device) => {
        const point = world.get(device.id)!;
        const { x, y } = project(point);
        const active = selection?.kind === "device" && selection.id === device.id;
        const name = device.sku || device.name;
        const { Icon } = equipmentSymbol(device.category);
        const deviceKind = /rack|matrix|switch/i.test(device.category) ? "rack" : /display|screen/i.test(device.category) ? "display" : "device";
        const ceiling = device.category === CEILING_SPEAKER;
        const wall = device.category === WALL_SPEAKER;
        const dimensions = ceiling ? [0.28, 0.28, 0.06] : wall ? [0.25, 0.14, 0.34] : deviceKind === "rack" ? [0.48, 0.50, 0.20] : deviceKind === "display" ? [1.2, 0.13, 0.68] : [0.45, 0.38, 0.24];
        const [width, depth, height] = dimensions;
        const angle = (device.rotation ?? 0) * Math.PI / 180;
        const cos = Math.cos(angle);
        const sin = Math.sin(angle);
        const box = { x: -width / 2, z: -depth / 2, width, depth };
        const rotate = (corner: Point3) => project({
          x: point.x + corner.x * cos - corner.z * sin, z: point.z + corner.x * sin + corner.z * cos, y: corner.y,
        });
        const bottom = ceiling ? Math.max(0, point.y - height) : point.y;
        const outline = (y: number) => ceiling ? Array.from({ length: 16 }, (_, i) => {
          const bearing = i * Math.PI / 8;
          return { x: Math.cos(bearing) * width / 2, z: Math.sin(bearing) * depth / 2, y };
        }) : corners(box, y);
        const base = outline(bottom).map(rotate);
        const top = outline(ceiling ? point.y : point.y + height).map(rotate);
        return <g key={device.id} data-device-id={device.id} style={{ cursor: "pointer" }}
          onPointerDown={(event) => selectDrawingItem(event, { kind: "device", id: device.id })}>
          <title>{device.name}{device.sku ? ` · ${device.sku}` : ""}</title>
          <>
            <circle cx={x} cy={y} r="13" fill="transparent" />
            <polygon points={pathPoints(base)} fill="#133c4c" stroke="#3a9a9d" />
            {base.map((corner, index) => {
              const next = (index + 1) % base.length;
              if (base[next].x >= corner.x) return null;
              return <polygon key={index} points={pathPoints([corner, base[next], top[next], top[index]])}
                fill={index === 0 ? "#499ab1" : "#174651"} stroke="#4aa8af" strokeWidth=".8" />;
            })}
            <polygon points={pathPoints(top)} fill={active ? "#b7fffa" : "#50b9bb"} stroke={ACCENT} />
            {showLabels && <g>
              <line x1={x} y1={y} x2={x + 10} y2={y - 14} stroke={ACCENT} strokeWidth="1.3" />
              <circle cx={x + 10} cy={y - 14} r={active ? 10 : 8} fill={ACCENT} stroke="#fff" strokeWidth="1.2" />
              <svg x={x + 5} y={y - 19} width="10" height="10" viewBox="0 0 24 24" aria-hidden="true">
                <Icon size={24} color="#fff" />
              </svg>
            </g>}
            {showLabels && active && <text data-drawing-label="true" x={x + 24} y={y - 19} fill={INK} fontSize="15" stroke="#edf3f7" strokeWidth="4" paintOrder="stroke">{labelText(name)}</text>}
          </>
        </g>;
      })}
    </g>
  </svg>;
}
