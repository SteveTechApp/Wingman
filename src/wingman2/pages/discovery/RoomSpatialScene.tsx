import { useEffect, useRef, useState, type PointerEvent } from "react";
import type { ProjectDeviceSignalRole } from "../../lib/projectTopology";
import { roomDeviceRoles } from "./roomDeviceRoles";
import { pointInRoom, type RoomDimensions, type RoomPoint, type RoomWaypoint } from "../../lib/projectRoomGeometry";

export type RoomSceneEquipment = { key: string; label: string; category: string; role: ProjectDeviceSignalRole; point: RoomPoint; fixture?: "screen" | "table-input" | "camera" | "ceiling" | "cabinet" | "rack" };
export type RoomSceneRoute = { id: string; points: RoomPoint[] };
export type RoomSceneView = "plan" | "iso";
type Point2 = { x: number; y: number };
const WIDTH = 880;
const HEIGHT = 480;
const FLOOR = "#122b3a";
const GRID = "#284658";
const FRAME = "#527583";
const CABLE = "#f2c771";
const SELECTED = "#6ce5df";

function sceneProjection(dimensions: RoomDimensions, view: RoomSceneView, rotation: number) {
  const angle = (Math.PI / 4) + (rotation * Math.PI / 2);
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const box = (z: number): RoomPoint[] => [
    { x: 0, y: 0, z }, { x: dimensions.width, y: 0, z },
    { x: dimensions.width, y: dimensions.depth, z }, { x: 0, y: dimensions.depth, z },
  ];
  const raw = ({ x, y, z }: RoomPoint): Point2 => view === "plan" ? { x, y } : {
    x: cos * x - sin * y,
    y: (sin * x + cos * y) * 0.54 - z * 0.82,
  };
  const corners = [...box(0), ...box(dimensions.height)].map(raw);
  const minX = Math.min(...corners.map((point) => point.x));
  const maxX = Math.max(...corners.map((point) => point.x));
  const minY = Math.min(...corners.map((point) => point.y));
  const maxY = Math.max(...corners.map((point) => point.y));
  const scale = Math.min((WIDTH - 120) / (maxX - minX), (HEIGHT - 108) / (maxY - minY));
  const offsetX = WIDTH / 2 - (minX + maxX) * scale / 2;
  const offsetY = HEIGHT / 2 - (minY + maxY) * scale / 2;
  const at = (point: RoomPoint): Point2 => {
    const projected = raw(point);
    return { x: projected.x * scale + offsetX, y: projected.y * scale + offsetY };
  };
  const from = (point: Point2, z: number): RoomPoint => {
    const x = (point.x - offsetX) / scale;
    const y = (point.y - offsetY) / scale;
    if (view === "plan") return { x, y, z };
    const rotatedY = (y + z * 0.82) / 0.54;
    return { x: cos * x + sin * rotatedY, y: -sin * x + cos * rotatedY, z };
  };
  return { at, from, box, raw };
}

type SceneProps = {
  dimensions: RoomDimensions;
  equipment: RoomSceneEquipment[];
  routes: RoomSceneRoute[];
  waypoints: RoomWaypoint[];
  view: RoomSceneView;
  rotation: number;
  selectedEquipment: string;
  selectedRoute?: string;
  action?: { kind: "equipment" | "waypoint"; z: number };
  onSelect: (key: string) => void;
  onMove?: (key: string, point: RoomPoint) => void;
  onPlace?: (point: RoomPoint) => void;
  referenceLayout?: { partition: boolean; dimensionsLabel: string };
};

function polyline(ctx: CanvasRenderingContext2D, points: Point2[], color: string, width = 1, fill?: string) {
  if (points.length < 2) return;
  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  for (const point of points.slice(1)) ctx.lineTo(point.x, point.y);
  if (fill) {
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
  }
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke();
}

function marker(ctx: CanvasRenderingContext2D, { x, y }: Point2, category: string, color: string) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = "#0d202c";
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(-13, -10, 26, 19, 4);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = color;
  if (/screen|display|projector|monitor/.test(category)) {
    ctx.fillRect(-8, -6, 16, 10);
    ctx.fillRect(-3, 4, 6, 3);
  } else if (/camera/.test(category)) {
    ctx.beginPath();
    ctx.arc(0, -1, 5, 0, 2 * Math.PI);
    ctx.fill();
  } else if (/rack|network|switch|encoder|decoder|receiver|transmitter/.test(category)) {
    ctx.fillRect(-8, -5, 16, 2);
    ctx.fillRect(-8, 1, 16, 2);
  } else {
    ctx.fillRect(-8, -5, 16, 9);
    ctx.fillRect(-10, 5, 20, 2);
  }
  ctx.restore();
}

function drawDirection(ctx: CanvasRenderingContext2D, points: Point2[]) {
  for (const [index, to] of points.slice(1).entries()) {
    const from = points[index];
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const length = Math.hypot(dx, dy);
    if (length < 34) continue;
    const tip = { x: from.x + dx * 0.69, y: from.y + dy * 0.69 };
    const ux = dx / length;
    const uy = dy / length;
    const chevron = [
      { x: tip.x - 10 * ux + 5 * uy, y: tip.y - 10 * uy - 5 * ux },
      tip,
      { x: tip.x - 10 * ux - 5 * uy, y: tip.y - 10 * uy + 5 * ux },
    ];
    polyline(ctx, chevron, "#0a1724", 6);
    polyline(ctx, chevron, CABLE, 3);
  }
}

function drawRoom(ctx: CanvasRenderingContext2D, props: SceneProps, equipment: RoomSceneEquipment[]) {
  const { dimensions, routes, waypoints, view, rotation, selectedRoute, selectedEquipment } = props;
  const { at, box, raw } = sceneProjection(dimensions, view, rotation);
  ctx.clearRect(0, 0, WIDTH, HEIGHT);
  ctx.fillStyle = "#0a1724";
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  const floor = box(0);
  const ceiling = box(dimensions.height);
  polygon(floor, FRAME, 1, FLOOR);
  if (view === "iso") {
    const farCorner = floor.map(raw).reduce((best, point, i, all) => point.y < all[best].y ? i : best, 0);
    for (const next of [(farCorner + 3) % 4, (farCorner + 1) % 4]) {
      polygon([floor[farCorner], floor[next], ceiling[next], ceiling[farCorner]], FRAME, 1, "#173343");
    }
  }
  const step = Math.max(1, Math.ceil(Math.max(dimensions.width, dimensions.depth) / 14));
  for (let x = step; x < dimensions.width; x += step) {
    polygon([{ x, y: 0, z: 0 }, { x, y: dimensions.depth, z: 0 }], GRID);
  }
  for (let y = step; y < dimensions.depth; y += step) {
    polygon([{ x: 0, y, z: 0 }, { x: dimensions.width, y, z: 0 }], GRID);
  }
  if (view === "iso") {
    ctx.setLineDash([5, 7]);
    polygon([...ceiling, ceiling[0]], FRAME);
    for (const [i, corner] of ceiling.entries()) polygon([floor[i], corner], FRAME);
    ctx.setLineDash([]);
  }

  if (props.referenceLayout?.partition) {
    const x = dimensions.width / 2;
    ctx.setLineDash([5, 5]);
    polygon([{ x, y: 0, z: 0 }, { x, y: dimensions.depth, z: 0 }], CABLE, 2);
    ctx.setLineDash([]);
    for (const [index, offset] of [-0.25, 0.25].entries()) {
      const center = x + dimensions.width * offset;
      const left = center - dimensions.width * 0.15;
      const right = center + dimensions.width * 0.15;
      const near = dimensions.depth * 0.65;
      const far = dimensions.depth * 0.32;
      const top = Math.min(0.72, dimensions.height * 0.85);
      solid(left, far, right, near, top - 0.09, top, "#a98461", "#715740");
      for (const y of [far + (near - far) * 0.23, near - (near - far) * 0.23]) {
        for (const side of [left, right]) {
          const chair = dimensions.width * 0.044;
          const edge = side === left ? side - chair : side;
          solid(edge, y - 0.22, edge + chair, y + 0.22, 0.36, 0.46, "#587081", "#374f5e");
        }
      }
      solid(left, dimensions.depth * 0.76, right, dimensions.depth * 0.86, 0, top, "#a98461", "#715740");
      roomLabel(index === 0 ? "Half A" : "Half B", { x: center, y: dimensions.depth * 0.58, z: top });
    }
    if (equipment.some(device => device.fixture === "rack")) {
      solid(dimensions.width * 0.87, dimensions.depth * 0.84, dimensions.width * 0.96, dimensions.depth * 0.94, 0, 1.22, "#536c7c", "#2b4353");
      roomLabel("Shared AV rack", { x: dimensions.width * 0.915, y: dimensions.depth * 0.89, z: 1.42 });
    }
  }
  for (const route of routes.filter((item) => item.id !== selectedRoute)) polygon(route.points, "#477f98", 2);
  const active = routes.find((route) => route.id === selectedRoute);
  if (active) {
    polygon(active.points, "#0a1724", 7);
    polygon(active.points, CABLE, 3);
    drawDirection(ctx, active.points.map(at));
  }
  for (const [index, waypoint] of waypoints.entries()) {
    if (!pointInRoom(waypoint, dimensions)) continue;
    const point = at(waypoint);
    ctx.beginPath();
    ctx.arc(point.x, point.y, 8, 0, 2 * Math.PI);
    ctx.fillStyle = CABLE;
    ctx.fill();
    ctx.textAlign = "center";
    ctx.fillStyle = "#142331";
    ctx.font = "bold 10px system-ui";
    ctx.fillText(String(index + 1), point.x, point.y + 3.5);
  }
  const ordered = [...equipment].sort((a, b) => Number(a.key === selectedEquipment) - Number(b.key === selectedEquipment) || at(a.point).y - at(b.point).y);
  for (const device of ordered) {
    const position = at(device.point);
    const selected = device.key === selectedEquipment;
    const { color } = roomDeviceRoles[device.role];
    if (props.referenceLayout?.partition && device.fixture) {
      referenceDevice(device, selected);
      if (!selected) continue;
    } else if (view === "iso" && device.point.z > 0) {
      ctx.setLineDash([3, 5]);
      polygon([{ ...device.point, z: 0 }, device.point], color);
      ctx.setLineDash([]);
    }
    if (selected) {
      ctx.strokeStyle = SELECTED;
      ctx.lineWidth = 2;
      ctx.strokeRect(position.x - 18, position.y - 15, 36, 29);
    }
    if (!props.referenceLayout?.partition || !device.fixture) marker(ctx, position, device.category, color);
    if (props.referenceLayout && (!selected || device.fixture === "rack")) continue;
    const label = device.label.length > 23 ? device.label.slice(0, 22) + "…" : device.label;
    ctx.textAlign = "center";
    ctx.font = `${selected ? "bold " : ""}13px system-ui`;
    ctx.strokeStyle = "#0a1724";
    ctx.lineWidth = 4;
    ctx.strokeText(label, position.x, position.y - 21);
    ctx.fillStyle = color;
    ctx.fillText(label, position.x, position.y - 21);
  }
  ctx.textAlign = "left";
  ctx.font = "13px system-ui";
  ctx.fillStyle = "#a5bfca";
  ctx.fillText(view === "plan" ? `Floor plan · ${step} m grid` :
    props.referenceLayout?.partition ? "Divisible room · Dashed line marks the partition" : "3D room · Dashed lines mark mounting heights", 22, 29);
  ctx.fillText(props.referenceLayout?.dimensionsLabel ?? `${dimensions.width} m wide × ${dimensions.depth} m deep × ${dimensions.height} m high`, 22, HEIGHT - 20);

  function polygon(points: RoomPoint[], color: string, width?: number, fill?: string) {
    polyline(ctx, points.map(at), color, width, fill);
  }

  function solid(x1: number, y1: number, x2: number, y2: number, base: number, top: number, topColor: string, sideColor: string) {
    const corners = [{ x: x1, y: y1 }, { x: x2, y: y1 }, { x: x2, y: y2 }, { x: x1, y: y2 }];
    const upper = corners.map(point => ({ ...point, z: top }));
    if (view === "iso") {
      const sides = corners.map((point, index) => {
        const next = (index + 1) % 4;
        return { polygon: [{ ...point, z: base }, { ...corners[next], z: base }, upper[next], upper[index]],
          depth: raw(upper[index]).y + raw(upper[next]).y };
      }).sort((a, b) => a.depth - b.depth);
      for (const side of sides.slice(2)) polygon(side.polygon, "#263a45", 1, sideColor);
    }
    polygon(upper, "#263a45", 1, topColor);
  }

  function roomLabel(text: string, point: RoomPoint) {
    const position = at(point);
    ctx.textAlign = "center";
    ctx.font = "bold 12px system-ui";
    ctx.strokeStyle = "#0a1724";
    ctx.lineWidth = 4;
    ctx.strokeText(text, position.x, position.y);
    ctx.fillStyle = "#ecf5fa";
    ctx.fillText(text, position.x, position.y);
  }

  function referenceDevice(device: RoomSceneEquipment, selected: boolean) {
    const { x, y, z } = device.point;
    if (device.fixture === "screen") {
      const width = Math.min(1.66, dimensions.width * 0.19);
      const height = Math.min(0.94, dimensions.height * 0.35);
      const left = x - width / 2;
      const right = x + width / 2;
      if (view === "plan") {
        solid(left, y, right, y + 0.13, 0, z, selected ? SELECTED : "#72a4be", "#1e333f");
      } else {
        const backing = Math.max(0, y - 0.035);
        const top = Math.min(dimensions.height, z + height / 2 + 0.17);
        polygon([{ x: left - 0.14, y: backing, z: 0 }, { x: right + 0.14, y: backing, z: 0 },
          { x: right + 0.14, y: backing, z: top }, { x: left - 0.14, y: backing, z: top }], "#486575", 1, "#244453");
        polygon([{ x: left, y, z: z - height / 2 }, { x: right, y, z: z - height / 2 },
          { x: right, y, z: z + height / 2 }, { x: left, y, z: z + height / 2 }],
        selected ? SELECTED : "#8bbbd0", 2, "#112c41");
      }
      return;
    }
    if (device.fixture === "rack" || device.fixture === "cabinet") return;
    const position = at(device.point);
    ctx.beginPath();
    ctx.arc(position.x, position.y, device.fixture === "table-input" ? 5 : 3.5, 0, Math.PI * 2);
    ctx.fillStyle = selected ? SELECTED : "#a9bdc8";
    ctx.fill();
    ctx.strokeStyle = "#0a1724";
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }
}

export function RoomSpatialScene(props: SceneProps) {
  const { dimensions, equipment, view, rotation, action, onSelect, onMove, onPlace } = props;
  const canvas = useRef<HTMLCanvasElement>(null);
  const [dragged, setDragged] = useState<{ key: string; point: RoomPoint }>();
  const gesture = useRef<{ pointerId: number; key: string; start: Point2; point: RoomPoint }>();
  const visible = equipment.filter((entry) => pointInRoom(entry.point, dimensions));
  const projection = sceneProjection(dimensions, view, rotation);

  useEffect(() => {
    const viewCanvas = canvas.current?.getContext("2d");
    if (!viewCanvas) return;
    drawRoom(viewCanvas, props, visible.map((entry) => dragged?.key === entry.key ? { ...entry, point: dragged.point } : entry));
  }, [props, visible, dragged]);

  function canvasPoint(event: PointerEvent<HTMLCanvasElement>): Point2 {
    const rect = event.currentTarget.getBoundingClientRect();
    return { x: (event.clientX - rect.left) * WIDTH / rect.width, y: (event.clientY - rect.top) * HEIGHT / rect.height };
  }

  function roomPoint(point: Point2, z: number): RoomPoint {
    const projected = projection.from(point, z);
    const snap = (value: number, limit: number) => Math.max(0, Math.min(limit, Math.round(value * 10) / 10));
    return { x: snap(projected.x, dimensions.width), y: snap(projected.y, dimensions.depth), z };
  }

  function start(event: PointerEvent<HTMLCanvasElement>) {
    if (event.button !== 0) return;
    const point = canvasPoint(event);
    if (action) {
      const projected = projection.from(point, action.z);
      if (pointInRoom(projected, dimensions)) onPlace?.(roomPoint(point, action.z));
      return;
    }
    const hit = [...visible].reverse().find((entry) => {
      const icon = projection.at(entry.point);
      return Math.hypot(icon.x - point.x, icon.y - point.y) <= 18;
    });
    if (!hit) return;
    onSelect(hit.key);
    if (!onMove) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    gesture.current = { pointerId: event.pointerId, key: hit.key, point: hit.point, start: point };
  }

  function movedPoint(event: PointerEvent<HTMLCanvasElement>) {
    const active = gesture.current;
    if (!active || active.pointerId !== event.pointerId) return undefined;
    const current = canvasPoint(event);
    const dx = current.x - active.start.x;
    const dy = current.y - active.start.y;
    if (Math.hypot(dx, dy) < 3) return undefined;
    const icon = projection.at(active.point);
    return { key: active.key, point: roomPoint({ x: icon.x + dx, y: icon.y + dy }, active.point.z) };
  }

  function finish(event: PointerEvent<HTMLCanvasElement>) {
    const next = movedPoint(event);
    gesture.current = undefined;
    setDragged(undefined);
    if (next) onMove?.(next.key, next.point);
  }

  return <canvas ref={canvas} width={WIDTH} height={HEIGHT} className="wm-room-plan-canvas" data-testid="room-plan-canvas"
    data-placing={Boolean(action)} data-readonly={!onMove} aria-label={view === "plan" ? "Scaled floor plan" : "Isometric 3D room"}
    onPointerDown={start} onPointerMove={(event) => setDragged(movedPoint(event))} onPointerUp={finish}
    onPointerCancel={() => { gesture.current = undefined; setDragged(undefined); }}>
    {onMove ? "Edit device and waypoint coordinates with the controls below." : "Inspect equipment using the component selector."}
  </canvas>;
}
