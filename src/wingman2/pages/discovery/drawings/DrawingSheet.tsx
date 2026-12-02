import { useRef, type ReactNode, type RefObject, type PointerEvent } from "react";
import type { DesignSelection } from "./DesignScene";

export const INK = "#152739";
export const MUTED = "#526677";
export const RULE = "#8496a3";
export const PAPER = "#fff";
export const DRAFT_BLUE = "#175c8d";
export const FONT_MONO = "ui-monospace, Consolas, monospace";
export const clip = (text: string, limit: number) => text.length > limit ? `${text.slice(0, limit - 1)}…` : text;

type Point = { x: number; y: number };
export type DrawingViewProps = {
  projectName: string;
  selection: DesignSelection | null;
  onSelect(selection: DesignSelection): void;
  zoom: number;
  pan: Point;
  onPan(point: Point): void;
  svgRef: RefObject<SVGSVGElement>;
};

export function drawingAction(item: DesignSelection, selection: DesignSelection | null, onSelect: DrawingViewProps["onSelect"]) {
  return {
    role: "button", tabIndex: 0, "aria-pressed": selection?.kind === item.kind && selection.id === item.id,
    style: { cursor: "pointer" },
    onPointerDown(event: PointerEvent<SVGGElement>) {
      if (event.button !== 0 || event.shiftKey) return;
      event.stopPropagation();
      onSelect(item);
    },
    onClick(event: React.MouseEvent<SVGGElement>) {
      if (event.detail === 0) onSelect(item);
    },
    onKeyDown(event: React.KeyboardEvent<SVGGElement>) {
      if (event.key !== "Enter" && event.key !== " ") return;
      event.preventDefault();
      onSelect(item);
    },
  };
}

export function DrawingCanvas({ label, width, height, zoom, pan, onPan, svgRef, children }: Pick<DrawingViewProps, "zoom" | "pan" | "onPan" | "svgRef"> & {
  label: string; width: number; height: number; children: ReactNode;
}) {
  const drag = useRef<{ id: number; start: Point; origin: Point; scale: number }>();
  return <svg ref={svgRef} xmlns="http://www.w3.org/2000/svg" width={width} height={height}
    viewBox={`${(width - width / zoom) / 2 - pan.x} ${(height - height / zoom) / 2 - pan.y} ${width / zoom} ${height / zoom}`}
    aria-label={label}
    className="block h-auto max-h-[70dvh] min-h-72 w-full select-none bg-slate-300 [@media(min-width:1100px)_and_(min-height:620px)]:h-0 [@media(min-width:1100px)_and_(min-height:620px)]:min-h-0 [@media(min-width:1100px)_and_(min-height:620px)]:max-h-none [@media(min-width:1100px)_and_(min-height:620px)]:flex-1"
    style={{ touchAction: "none", cursor: "grab" }}
    onPointerDown={(event) => {
      const matrix = event.currentTarget.getScreenCTM();
      if (event.button !== 0 || !matrix || matrix.a <= 0) return;
      drag.current = { id: event.pointerId, start: { x: event.clientX, y: event.clientY }, origin: pan, scale: matrix.a };
      event.currentTarget.setPointerCapture(event.pointerId);
    }}
    onPointerMove={(event) => {
      const active = drag.current;
      if (active?.id === event.pointerId) onPan({
        x: active.origin.x + (event.clientX - active.start.x) / active.scale,
        y: active.origin.y + (event.clientY - active.start.y) / active.scale,
      });
    }}
    onLostPointerCapture={() => { drag.current = undefined; }}>
    <rect width={width} height={height} fill={PAPER} />
    <rect x="10" y="10" width={width - 20} height={height - 20} fill="none" stroke={INK} strokeWidth="2" />
    <rect x="16" y="16" width={width - 32} height={height - 32} fill="none" stroke={RULE} />
    {children}
  </svg>;
}

export function DrawingHeader({ width, title, projectName, number }: { width: number; title: string; projectName: string; number: string }) {
  return <g fontFamily="system-ui, sans-serif" fill={INK}>
    <text x="34" y="48" fontSize="23" fontWeight="750">{title}</text>
    <text x="35" y="71" fontSize="13" fill={MUTED}>{clip(projectName, 84)}</text>
    <text x={width - 35} y="47" textAnchor="end" fontFamily={FONT_MONO} fontSize="13" fontWeight="700" fill={DRAFT_BLUE}>{number}</text>
    <path d={`M32 83H${width - 32}`} stroke={RULE} />
  </g>;
}

export function DrawingTitleBlock({ x, y, height, title, note }: { x: number; y: number; height: number; title: string; note: string }) {
  return <g fontFamily="system-ui, sans-serif" fill={INK}>
    <rect x={x} y={y} width="322" height={height} fill="none" stroke={INK} />
    <text x={x + 13} y={y + 21} fontFamily={FONT_MONO} fontSize="11" fontWeight="700" fill={DRAFT_BLUE}>WYRESTORM / WINGMAN</text>
    <text x={x + 13} y={y + 45} fontSize="15" fontWeight="750">{title}</text>
    <path d={`M${x} ${y + 56}h322`} stroke={RULE} />
    <text x={x + 13} y={y + 70} fontFamily={FONT_MONO} fontSize="10" fill={MUTED}>{note}</text>
  </g>;
}
