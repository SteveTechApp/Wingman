import { useMemo } from "react";
import type { VisualDesign } from "../../../lib/visualDesign";
import { clip, DRAFT_BLUE, DrawingCanvas, drawingAction, DrawingHeader, DrawingTitleBlock, FONT_MONO, INK, MUTED, PAPER, RULE, type DrawingViewProps } from "./DrawingSheet";
import { equipmentGraphic, layoutSchematic, transportLabel, ZONE_WIDTH } from "./schematicLayout";

function EquipmentDrawing({ kind }: { kind: ReturnType<typeof equipmentGraphic> }) {
  const face = "#20364a";
  const screen = "#d7ebf4";
  const lens = "#6ba7bf";
  switch (kind) {
    case "display":
      return <><rect x="-54" y="-25" width="108" height="50" rx="2" fill={face} />
        <rect x="-49" y="-20" width="98" height="40" fill={screen} /><path d="M-49 18-21-4-4 8 18-13 49 16V20H-49Z" fill="#9cc6d9" />
        <path d="M0 25v5m-18 0h36" stroke={face} strokeWidth="2.5" /></>;
    case "source":
      return <><rect x="-35" y="-24" width="70" height="44" rx="3" fill={face} /><rect x="-30" y="-19" width="60" height="32" fill={screen} />
        <path d="M-35 19h70l12 7v3h-94v-3Z" fill={face} /><path d="M-9 23H9" stroke={lens} /></>;
    case "camera":
      return <><path d="M-30 25v-7h36c8 0 12-8 12-15v-8h13V8c0 10-7 21-17 21h-44Z" fill={face} />
        <rect x="-26" y="-24" width="49" height="33" rx="6" fill={face} />
        <circle cx="-8" cy="-7.5" r="11" fill={lens} /><circle cx="-8" cy="-7.5" r="6" fill="#112536" /></>;
    case "microphone":
      return <><rect x="-8" y="-25" width="16" height="25" rx="8" fill={face} />
        <path d="M-1-20v12m-4-9v8m8-8v8M0 0v22" stroke={lens} strokeWidth="2" />
        <path d="M-11 4q11 13 22 0M-17 24h34" fill="none" stroke={face} strokeWidth="4" /></>;
    case "speaker":
      return <><circle r="25" fill={face} /><circle r="20" fill={screen} stroke={lens} />
        <circle r="11" fill="none" stroke={face} strokeWidth="1.5" /><circle r="4" fill={face} /></>;
    case "projector":
      return <><rect x="-44" y="-17" width="88" height="34" rx="5" fill={face} />
        <circle cx="25" r="11" fill={lens} /><circle cx="25" r="6.5" fill="#112536" />
        <path d="M-33-7h35m-35 7h35m-35 7h35M-32 17v4m57-4v4" stroke={lens} strokeWidth="2" /></>;
    case "panel":
      return <><rect x="-29" y="-24" width="58" height="48" rx="4" fill={face} />
        <rect x="-23" y="-18" width="46" height="31" rx="1" fill={screen} />
        <path d="M-12-8h24m-24 8h24" stroke={lens} strokeWidth="3" /><circle cy="19" r="2" fill={lens} /></>;
    case "chassis":
      return <><rect x="-56" y="-13" width="112" height="26" rx="2.5" fill={face} />
        <rect x="-60" y="-10" width="6" height="20" fill={face} /><rect x="54" y="-10" width="6" height="20" fill={face} />
        <path d="M-51-8h102M-24-4h23m-23 4h23m-23 4h23" stroke={lens} />
        {[-42, -36].map((cx) => <circle key={cx} cx={cx} cy="3" r="1.7" fill="#83d9bb" />)}
        {[10, 20, 30, 40].map((x) => <rect key={x} x={x} y="-3" width="7" height="7" rx="1" fill="#122333" stroke={lens} />)}</>;
  }
}

export function SchematicSheet({ design, projectName, selection, onSelect, ...view }: DrawingViewProps & { design: VisualDesign }) {
  const sheet = useMemo(() => layoutSchematic(design), [design]);
  const { width, height, footerY, legend } = sheet;
  const titleX = width - 354;
  const selected = (kind: "zone" | "device" | "run", id: string) => selection?.kind === kind && selection.id === id;

  return <DrawingCanvas {...view} width={width} height={height} label="Connectivity schematic">
    <DrawingHeader width={width} title="AV SCHEMATIC DIAGRAM" projectName={projectName} number="AV-01" />
    <g fontFamily="system-ui, sans-serif" fill={INK}>
      {sheet.bands.map(({ label, x, blocks }) => <g key={label}>
        <text x={x} y="103" fontFamily={FONT_MONO} fontSize="12" fontWeight="700" letterSpacing="1.4" fill={DRAFT_BLUE}>{label.toUpperCase()}</text>
        {blocks.map((block) => <g key={`${block.zoneId}:${block.name}`} data-zone-id={block.zoneId}>
          <rect x={block.x} y={block.y} width={ZONE_WIDTH} height={block.height} fill="#f7fafc" stroke={RULE} strokeWidth="1.4" strokeDasharray="6 4" />
          <g {...drawingAction({ kind: "zone", id: block.zoneId }, selection, onSelect)} aria-label={`Location ${block.name}`}>
            <title>{block.detail ? `${block.name} · ${block.detail}` : block.name}</title>
            <rect x={block.x + 1} y={block.y + 1} width={ZONE_WIDTH - 2} height="38" fill="#edf2f6" />
            {selected("zone", block.zoneId) && <rect data-editor-only="true" x={block.x + 2} y={block.y + 2} width={ZONE_WIDTH - 4} height="36" fill="none" stroke={DRAFT_BLUE} strokeWidth="2" />}
            <text x={block.x + 12} y={block.y + (block.detail ? 16 : 24)} fontSize="11" fontWeight="750" letterSpacing=".5">{clip(`LOCATED AT ${block.name.toUpperCase()}`, 38)}</text>
            {block.detail && <text x={block.x + 12} y={block.y + 30} fontSize="10" fill={MUTED}>{clip(block.detail, 43)}</text>}
          </g>
          {!block.nodes.length && <text data-editor-only="true" x={block.x + ZONE_WIDTH / 2} y={block.y + 77}
            textAnchor="middle" fontSize="12" fill={MUTED}>Capture equipment for this zone in Discovery.</text>}
        </g>)}
      </g>)}
      {sheet.routes.map(({ run, tag, color, points, from, to, targetSide }) => {
        const path = points.map(({ x, y }) => `${x},${y}`).join(" ");
        const label = `${tag} · ${from.name}${run.fromPort ? ` (${run.fromPort})` : ""} → ${to.name}${run.toPort ? ` (${run.toPort})` : ""} · ${transportLabel(run.transport)}`;
        const end = points[points.length - 1];
        const arrowTail = end.x + (targetSide === "left" ? -8 : 8);
        return <g key={run.id} data-run-id={run.id} {...drawingAction({ kind: "run", id: run.id }, selection, onSelect)} aria-label={label}>
          <title>{label}</title>
          <polyline data-editor-only="true" points={path} fill="none" stroke="transparent" strokeWidth="12" />
          {selected("run", run.id) && <polyline data-editor-only="true" points={path} fill="none" stroke={color} strokeOpacity=".24" strokeWidth="8" />}
          <polyline points={path} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" strokeDasharray={run.transport === "unknown" ? "6 4" : undefined} />
          <path d={`M${end.x} ${end.y}L${arrowTail} ${end.y - 4}V${end.y + 4}Z`} fill={color} />
        </g>;
      })}
      {sheet.bands.flatMap(({ blocks }) => blocks.flatMap(({ nodes }) => nodes)).map(({ device, x, top, height: rowHeight, pins }) => {
        const center = x + ZONE_WIDTH / 2;
        return <g key={device.id} data-device-id={device.id} {...drawingAction({ kind: "device", id: device.id }, selection, onSelect)} aria-label={`Equipment ${device.name}`}>
          <title>{[device.name, device.sku, device.schematicLocation].filter(Boolean).join(" · ")}</title>
          <rect x={center - 63} y={top + 25} width="126" height="65" fill="transparent" />
          {selected("device", device.id) && <rect data-editor-only="true" x={center - 72} y={top + 26}
            width="144" height="62" rx="4" fill="#e5f1fa" stroke={DRAFT_BLUE} strokeWidth="1.5" />}
          <text x={center} y={top + 12} textAnchor="middle" fontSize="13" fontWeight="720">{clip(device.name, 37)}</text>
          {device.sku && <text x={center} y={top + 27} textAnchor="middle" fontFamily={FONT_MONO} fontSize="11" fill={DRAFT_BLUE}>{clip(device.sku, 32)}</text>}
          <g transform={`translate(${center} ${top + 57})`} pointerEvents="none"><EquipmentDrawing kind={equipmentGraphic(device)} /></g>
          {pins.map(({ x: pinX, y, color, tag, port, side }) => <g key={tag}>
            <title>{port ? `${tag} · ${port}` : `${tag} · Port open`}</title>
            <circle cx={pinX} cy={y} r="3.1" fill={PAPER} stroke={color} strokeWidth="1.5" />
            <text x={pinX + (side === "left" ? 7 : -7)} y={y + 3} textAnchor={side === "left" ? "start" : "end"}
              fontFamily={FONT_MONO} fontSize="9.2" fill={color}>{tag}{port ? ` · ${clip(port, 9)}` : ""}</text>
          </g>)}
          <path d={`M${x + 10} ${top + rowHeight - 6}h${ZONE_WIDTH - 20}`} stroke="#dce4eb" />
        </g>;
      })}
      <path d={`M32 ${footerY}H${width - 32}`} stroke={INK} />
      <text x="35" y={footerY + 23} fontFamily={FONT_MONO} fontSize="12" fontWeight="700" letterSpacing="1">CABLE LEGEND</text>
      {legend.length ? legend.map(({ transport, color, label }, index) => {
        const rows = Math.ceil(legend.length / sheet.legendColumns);
        const x = 35 + Math.floor(index / rows) * ((titleX - 47) / sheet.legendColumns);
        const y = footerY + 43 + index % rows * 21;
        return <g key={transport}><path d={`M${x} ${y - 4}h26`} stroke={color} strokeWidth="2" strokeDasharray={transport === "unknown" ? "6 4" : undefined} />
          <text x={x + 32} y={y} fontSize="11" fill={color}>{label}</text></g>;
      }) : <text x="35" y={footerY + 43} fontSize="12" fill={MUTED}>No cable runs recorded</text>}
      <DrawingTitleBlock x={titleX} y={footerY} height={height - footerY - 32}
        title="Connectivity schematic" note="DESIGN DRAFT · NOT TO SCALE" />
    </g>
  </DrawingCanvas>;
}
