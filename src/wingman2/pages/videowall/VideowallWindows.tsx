import { useId, useRef, type PointerEvent, type RefObject } from "react";
import {
  wallEditableWindowPosition, wallFloatingWindowFill, wallVisualWindowBox, wallWindowsInPaintOrder, type WallVisualWindow,
} from "../../lib/videowallVisual";
import { wallDragWindow, type WallWindowPosition } from "../../lib/wallWindowPlan";
import sourceSamples from "./assets/wall-source-samples.jpg";

const SAMPLE_COLUMNS = 3;
const SAMPLE_ROWS = 3;
const SAMPLE_WIDTH = 320;
const SAMPLE_HEIGHT = 180;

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

export function VideowallWindows({ windows, wall, frameRef, showSamples, editor }: {
  windows: WallVisualWindow[];
  wall: { width: number; height: number };
  frameRef: RefObject<SVGRectElement | null>;
  showSamples?: boolean;
  editor?: WallWindowEditor;
}) {
  const drag = useRef<WindowDrag | null>(null);
  const sampleId = `vw-samples-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const selected = editor?.onPositionChange ? windows.find(window => window.key === editor.selectedKey) : undefined;
  const handle = selected ? wallVisualWindowBox(selected, wall) : undefined;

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

  return <g onPointerMove={moveDrag} onPointerUp={event => { moveDrag(event); finishDrag(event); }}
    onPointerCancel={finishDrag} onLostPointerCapture={finishDrag}>
    {showSamples && <defs>
      <image id={sampleId} href={sourceSamples} width={SAMPLE_WIDTH * SAMPLE_COLUMNS} height={SAMPLE_HEIGHT * SAMPLE_ROWS} />
      <clipPath id={`${sampleId}-tile`}><rect width={SAMPLE_WIDTH} height={SAMPLE_HEIGHT} /></clipPath>
    </defs>}
    {wallWindowsInPaintOrder(windows).map(window => {
      const box = wallVisualWindowBox(window, wall);
      const sample = (Number(window.label) - 1) % (SAMPLE_COLUMNS * SAMPLE_ROWS);
      const inset = Math.min(3, box.radius / 2);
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
        {showSamples && sample >= 0 && <svg data-window-sample={sample + 1} aria-hidden="true" pointerEvents="none"
          x={box.x + inset} y={box.y + inset} width={box.width - 2 * inset} height={box.height - 2 * inset}
          viewBox={`0 0 ${SAMPLE_WIDTH} ${SAMPLE_HEIGHT}`} preserveAspectRatio="xMidYMid meet">
          <g clipPath={`url(#${sampleId}-tile)`}>
            <use href={`#${sampleId}`} x={-(sample % SAMPLE_COLUMNS) * SAMPLE_WIDTH}
              y={-Math.floor(sample / SAMPLE_COLUMNS) * SAMPLE_HEIGHT} />
          </g>
        </svg>}
        <text className="vw-wall-window-label" x={box.x + box.width / 2} y={box.y + box.height / 2}
          fontSize={box.labelSize} textAnchor="middle" dominantBaseline="central">{window.label}</text>
      </g>;
    })}
    {selected && handle && <g className="vw-wall-window-resize" data-window-resize={selected.key}
      transform={`translate(${handle.x + handle.width} ${handle.y + handle.height})`}
      onPointerDown={event => startDrag(event, selected, true)}>
      <circle r={9} fill="transparent" stroke="transparent" strokeWidth={28} vectorEffect="non-scaling-stroke" pointerEvents="all" />
      <circle className="vw-wall-window-grip" r={8} vectorEffect="non-scaling-stroke" />
    </g>}
  </g>;
}
