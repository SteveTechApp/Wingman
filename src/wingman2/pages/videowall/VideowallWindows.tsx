import { useId, useRef, type PointerEvent, type RefObject } from "react";
import {
  wallEditableWindowPosition, wallFloatingWindowFill, wallVisualWindowBox, wallWindowsInPaintOrder,
  type WallSourceSpan, type WallVisualWindow,
} from "../../lib/videowallVisual";
import { wallDragWindow, type WallWindowPosition } from "../../lib/wallWindowPlan";
import type { WallSourceSample } from "../../lib/wallSourceSamples";
import { sampleSheetHeight, sampleSheetWidth, sampleTileHeight, sampleTileWidth, wallSampleTile, wallSourceSampleSheets } from "./wallSourceSampleArtwork";

export type WallWindowEditor = {
  selectedKey: string;
  onSelect: (key: string) => void;
  onPositionChange?: (key: string, position: WallWindowPosition) => void;
};

type WindowDrag = {
  pointer: number;
  key: string;
  resize: boolean;
  x: number;
  y: number;
  pixelsPerPercentX: number;
  pixelsPerPercentY: number;
  initial: WallWindowPosition;
  last: WallWindowPosition;
};

export function VideowallWindows({ windows, wall, frameRef, sampleFor, editor, sourceSpan }: {
  windows: WallVisualWindow[];
  wall: { width: number; height: number };
  frameRef: RefObject<SVGRectElement | null>;
  sampleFor?: (source: number) => WallSourceSample;
  editor?: WallWindowEditor;
  sourceSpan?: {
    selection: WallSourceSpan;
    box: { x: number; y: number; width: number; height: number };
    pixels: { width: number; height: number };
  };
}) {
  const drag = useRef<WindowDrag | null>(null);
  const sampleId = `vw-samples-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const selected = editor?.onPositionChange ? windows.find(window => window.key === editor.selectedKey) : undefined;
  const handle = selected ? wallVisualWindowBox(selected, wall) : undefined;
  const spanSample = sourceSpan && sampleFor?.(sourceSpan.selection.source);

  function startDrag(event: PointerEvent<SVGGElement>, window: WallVisualWindow, resize = false) {
    if (!editor?.onPositionChange || window.layer === undefined || event.button !== 0 || drag.current) return;
    const frame = frameRef.current?.getBoundingClientRect();
    if (!frame || frame.width <= 0 || frame.height <= 0) return;
    const initial = wallEditableWindowPosition(window);
    drag.current = {
      pointer: event.pointerId, key: window.key, resize, x: event.clientX, y: event.clientY,
      pixelsPerPercentX: frame.width / (100 * (window.output?.columns ?? 1)),
      pixelsPerPercentY: frame.height / (100 * (window.output?.rows ?? 1)),
      initial, last: initial,
    };
    event.preventDefault();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    editor.onSelect(window.key);
  }

  function moveDrag(event: PointerEvent<SVGGElement>) {
    const active = drag.current;
    if (!active || active.pointer !== event.pointerId) return;
    const horizontal = Math.round((event.clientX - active.x) / active.pixelsPerPercentX);
    const vertical = Math.round((event.clientY - active.y) / active.pixelsPerPercentY);
    const position = wallDragWindow(active.initial, horizontal, vertical, active.resize);
    if (position.every((value, index) => value === active.last[index])) return;
    active.last = position;
    editor?.onPositionChange?.(active.key, position);
  }

  function finishDrag(event: PointerEvent<SVGGElement>) {
    if (drag.current?.pointer === event.pointerId) drag.current = null;
  }

  function sampleArtwork(sample: WallSourceSample) {
    const tile = wallSampleTile(sample);
    return <g clipPath={`url(#${sampleId}-tile)`}>
      <use href={`#${sampleId}-${tile.sheet}`} x={-tile.column * sampleTileWidth} y={-tile.row * sampleTileHeight} />
    </g>;
  }

  return <g onPointerMove={moveDrag} onPointerUp={event => { moveDrag(event); finishDrag(event); }}
    onPointerCancel={finishDrag} onLostPointerCapture={finishDrag}>
    {sampleFor && <defs>
      {wallSourceSampleSheets.map((sheet, index) => <image key={sheet} id={`${sampleId}-${index}`} href={sheet}
        width={sampleSheetWidth} height={sampleSheetHeight} />)}
      <clipPath id={`${sampleId}-tile`}><rect width={sampleTileWidth} height={sampleTileHeight} /></clipPath>
    </defs>}
    {wallWindowsInPaintOrder(windows).map(window => {
      const box = wallVisualWindowBox(window, wall);
      const sample = window.label ? sampleFor?.(Number(window.label)) : undefined;
      const inset = Math.min(3, box.radius / 2);
      const badgeSize = Math.min(32, box.labelSize);
      const badgeWidth = badgeSize * (window.label.length * 0.65 + 0.8);
      const badgeHeight = badgeSize * 1.25;
      const badgeX = box.x + badgeSize * 0.24;
      const badgeY = box.y + box.height - badgeHeight - badgeSize * 0.24;
      return <g key={window.key}
        data-window-key={window.key}
        data-window-layer={window.layer}
        data-window-selected={editor?.selectedKey === window.key || undefined}
        data-window-draggable={Boolean(editor?.onPositionChange) && window.layer !== undefined || undefined}
        className={editor ? "vw-wall-editable-window" : undefined}
        onPointerDown={event => startDrag(event, window)}
        onClick={editor ? () => editor.onSelect(window.key) : undefined}>
        <rect className="vw-wall-window" data-tone={window.tone}
          style={window.layer === undefined ? undefined : { fill: wallFloatingWindowFill(window.tone) }}
          x={box.x} y={box.y} width={box.width} height={box.height} rx={box.radius} />
        {sample && <svg data-window-sample={sample} aria-hidden="true" pointerEvents="none"
          x={box.x + inset} y={box.y + inset} width={box.width - 2 * inset} height={box.height - 2 * inset}
          viewBox={`0 0 ${sampleTileWidth} ${sampleTileHeight}`} preserveAspectRatio="xMidYMid meet">
          {sampleArtwork(sample)}
        </svg>}
        {sample && <rect className="vw-wall-source-badge" x={badgeX} y={badgeY} width={badgeWidth} height={badgeHeight}
          rx={badgeSize * 0.2} pointerEvents="none" />}
        <text className="vw-wall-window-label" x={sample ? badgeX + badgeWidth / 2 : box.x + box.width / 2}
          y={sample ? badgeY + badgeHeight / 2 : box.y + box.height / 2}
          fontSize={sample ? badgeSize : box.labelSize} textAnchor="middle" dominantBaseline="central">{window.label}</text>
      </g>;
    })}
    {sourceSpan && spanSample && <g aria-hidden="true">
      <rect className="vw-wall-span-background" {...sourceSpan.box} />
      {/* Compose the source at its captured aspect ratio before scaling to the display rectangle. */}
      <svg {...sourceSpan.box} overflow="hidden" data-wall-span={sourceSpan.selection.source} data-span-sample={spanSample}
        viewBox={`0 0 ${sourceSpan.pixels.width} ${sourceSpan.pixels.height}`}
        preserveAspectRatio={{ fit: "xMidYMid meet", crop: "xMidYMid slice", stretch: "none" }[sourceSpan.selection.mapping]}>
        <svg width={sourceSpan.pixels.width} height={sourceSpan.pixels.height} overflow="hidden"
          viewBox={`0 0 ${sampleTileWidth} ${sampleTileHeight}`} preserveAspectRatio="xMidYMid slice">
          {sampleArtwork(spanSample)}
        </svg>
      </svg>
    </g>}
    {selected && handle && <g className="vw-wall-window-resize" data-window-resize={selected.key}
      transform={`translate(${handle.x + handle.width} ${handle.y + handle.height})`}
      onPointerDown={event => startDrag(event, selected, true)}>
      <circle r={9} fill="transparent" stroke="transparent" strokeWidth={28} vectorEffect="non-scaling-stroke" pointerEvents="all" />
      <circle className="vw-wall-window-grip" r={8} vectorEffect="non-scaling-stroke" />
    </g>}
  </g>;
}
