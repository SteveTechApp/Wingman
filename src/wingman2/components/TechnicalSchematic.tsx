import { useId, useRef, useState } from "react";
import { DiagramViewport } from "./DiagramViewport";
import type { SchematicModel } from "../lib/schematic/schematicTypes";
import {
  buildTechnicalDrawingLayout, DRAWING_COLUMN_GAP, DRAWING_NODE_WIDTH,
  DRAWING_PORT_FONT, DRAWING_PORT_FONT_SIZE, DRAWING_PORT_LINE_HEIGHT,
} from "../lib/schematic/technicalDrawingLayout";
import { downloadBlob } from "../lib/downloadBlob";


export function TechnicalSchematic({ model, onSaveAsset, onExportConceptVisio, onEditEquipment, onReviewConnections }: { model: SchematicModel; onSaveAsset?: (render: { svg: string; width: number; height: number }) => void; onExportConceptVisio?: () => void; onEditEquipment?: () => void; onReviewConnections?: () => void }) {
  const svgRef = useRef<SVGSVGElement>(null);
  const reviewId = useId();
  const [reviewOpen, setReviewOpen] = useState(false);
  const arrowId = useId().replace(/:/g,"");
  const { devices, connections } = buildTechnicalDrawingLayout(model);
  const scope = model.nodes.filter(node => node.metadata?.unresolvedScope);
  const notes = [...new Set([...model.assumptions, ...model.warnings.map(w => `${w.title}: ${w.message}`)])];
  const width = Math.max(1550, ...devices.map(device => device.x + DRAWING_NODE_WIDTH + 50));
  const graphBottom = Math.max(360, ...devices.map(device => device.y + device.height + 40));
  const nodesById = new Map(model.nodes.map(node => [node.id, node]));
  const scheduleY = graphBottom + 45;
  const documented = connections.filter(({ connection }) => connection.evidence === "manufacturer" && connection.fromPort && connection.toPort);
  const documentedIds = new Set(documented.map(({ connection }) => connection.id));
  const openRoutes = connections.filter(({ connection }) => !documentedIds.has(connection.id));
  const openCount = scope.length + openRoutes.length + notes.length;
  const scopeY = documented.length ? scheduleY + 90 + documented.length * 30 : scheduleY;
  const height = scope.length ? scopeY + 130 + scope.length * 23
    : documented.length ? scheduleY + 135 + documented.length * 30 : graphBottom + 105;
  const filename = model.id.replace(/[^a-z0-9-]/gi,"-");
  const svgBlob = () => new Blob([new XMLSerializer().serializeToString(svgRef.current!)], {type:"image/svg+xml"});
  const saveAsset = () => {
    const reader = new FileReader();
    reader.onload = () => onSaveAsset?.({ svg: String(reader.result), width, height });
    reader.readAsDataURL(svgBlob());
  };
  const exportPng = async () => {
    const url = URL.createObjectURL(svgBlob()); const image = new Image();
    try { image.src=url; await image.decode(); const canvas=document.createElement("canvas");canvas.width=width*2;canvas.height=height*2;const ctx=canvas.getContext("2d")!;ctx.fillStyle="#fff";ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(image,0,0,canvas.width,canvas.height);canvas.toBlob(blob=>{if(blob)downloadBlob(blob,`${filename}.png`);},"image/png"); }
    finally { URL.revokeObjectURL(url); }
  };
  const printDrawing = () => {
    const popup=window.open("","_blank");if(!popup)return;
    popup.document.write('<!doctype html><title>AV schematic</title><style>@page{size:A3 landscape;margin:10mm}body{margin:0}svg{width:100%;height:auto}</style>');
    popup.document.body.appendChild(svgRef.current!.cloneNode(true));popup.document.close();popup.focus();popup.print();
  };
  const reviewActions = <>
    {openCount > 0 && <div className="wm-technical-actions">
      <button type="button" aria-expanded={reviewOpen} aria-controls={reviewId} onClick={() => setReviewOpen(!reviewOpen)}>Review open items ({openCount})</button>
    </div>}
    {openCount > 0 && <section id={reviewId} className="wm-technical-review wm-ui-card" aria-label="Schematic open items" hidden={!reviewOpen}>
      {scope.length > 0 && <section>
        <h3>Equipment and delivery scope</h3>
        {onEditEquipment && <button type="button" className="wm-button" onClick={onEditEquipment}>Edit equipment and services</button>}
        <ul>{scope.map(node => <li key={node.id}>
          <strong>{String(node.metadata?.quantity ?? 1)} × {node.label}</strong>
          <span>{node.sku || "Confirm supplier, model or delivery owner"}</span>
        </li>)}</ul>
      </section>}
      {openRoutes.length > 0 && <section>
        <h3>Connections to verify</h3>
        {onReviewConnections && <button type="button" className="wm-button" onClick={onReviewConnections}>Review room connections</button>}
        <ul>{openRoutes.map(({ connection, cableId }) => <li key={connection.id}>
          <strong>{cableId} · {connection.label}</strong>
          <span>{nodesById.get(connection.from)?.label} [{connection.fromPort || "Confirm port"}] → {nodesById.get(connection.to)?.label} [{connection.toPort || "Confirm port"}]</span>
        </li>)}</ul>
      </section>}
      {notes.length > 0 && <section><h3>Design checks</h3><ul>{notes.map(note => <li key={note}>{note}</li>)}</ul></section>}
    </section>}
  </>;
  return <div className="wm-technical-schematic">
    <DiagramViewport title="Technical AV schematic" width={width} height={height} light actions={<>{reviewActions}<div className="wm-technical-actions"><p>Design development · interface and installation checks remain open</p><button type="button" onClick={()=>downloadBlob(svgBlob(),`${filename}.svg`)}>Export SVG</button><button type="button" onClick={exportPng}>Export PNG</button><button type="button" onClick={printDrawing}>Print drawing</button>{onSaveAsset && <button type="button" onClick={saveAsset}>Save to project</button>}{onExportConceptVisio && <button type="button" onClick={onExportConceptVisio} title="Exports the equipment concept as editable Visio shapes; use SVG for this port-level technical drawing.">Export equipment concept (Visio)</button>}</div></>}>

      <svg ref={svgRef} viewBox={`0 0 ${width} ${height}`} width={width} height={height} role="img" aria-label={`Technical AV schematic for ${model.title}`} style={{fontFamily:"Arial, sans-serif",background:"white",color:"#152b3c"}}>
        <rect width={width} height={height} fill="white"/>
        <defs><marker id={arrowId} markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto"><path d="M0 0L6 3L0 6" fill="#152b3c"/></marker></defs>
        <rect x="20" y="20" width={width-40} height={height-40} fill="none" stroke="#152b3c" strokeWidth="1.5"/>
        <text x="40" y="49" fontSize="13" fontWeight="700" fill="#152b3c">WYRESTORM WINGMAN · AV SYSTEM DESIGN</text><text x="40" y="77" fontSize="22" fontWeight="700" fill="#152b3c">{model.title}</text>
        <text x={width-40} y="48" textAnchor="end" fontSize="12" fill="#152b3c">AV-201 · Rev A · Design development</text>
        <text x={width-40} y="70" textAnchor="end" fontSize="12" fill="#152b3c">NOT FOR INSTALLATION · NTS</text>
        <g aria-label="Drawing legend">
          <rect x="40" y="91" width={width - 80} height="34" rx="4" fill="#edf4f7"/>
          <path d="M58 108h34" stroke="#152b3c" strokeWidth="1.6"/>
          <text x="101" y="112" fontSize="13" fill="#152b3c">Proposed connection with documented interfaces</text>
          <path d="M418 108h34" stroke="#152b3c" strokeWidth="1.6" strokeDasharray="5 4"/>
          <text x="461" y="112" fontSize="13" fill="#152b3c">Route to verify</text>
          <text x="584" y="112" fontSize="13" fill="#152b3c">Cable IDs identify routes</text>
          {devices.some(device => device.mediumUnconfirmed) && <text x="825" y="112" fontSize="13" fill="#152b3c">* Confirm copper or fibre</text>}
        </g>
        {[...new Set(devices.map(({ node }) => node.column))].map(column => {
          const { node } = devices.find(device => device.node.column === column)!;
          const x = 35 + column * DRAWING_COLUMN_GAP;
          const label = node.metadata?.location ?? (column === 0 ? "SOURCE POSITIONS · confirm" : column === 3 ? "DISPLAY POSITION · confirm" : "EQUIPMENT POSITION · confirm");
          return <g key={column}>
            <rect x={x} y="136" width={DRAWING_NODE_WIDTH + 30} height={graphBottom - 136} fill="none" stroke="#889ba9" strokeDasharray="8 5"/>
            <text x={x + 10} y="155" fontSize="13" fontWeight="700" fill="#334c60">{String(label)}</text>
          </g>;
        })}
        {connections.map(({ connection, points }) => <polyline key={connection.id}
          points={points.map(point => `${point.x},${point.y}`).join(" ")}
          fill="none" stroke="#152b3c" strokeWidth="1.6"
          strokeDasharray={connection.evidence !== "manufacturer" ? "5 4" : undefined}
          markerEnd={connection.bidirectional ? undefined : `url(#${arrowId})`}
        />)}
        {connections.map(({ connection, cableId, points: [start], tagWidth }) => <g key={connection.id}>
          <rect x={start.x + 6} y={start.y - 21} width={tagWidth} height="17" rx="3" fill="#edf4f7"/>
          <text x={start.x + 11} y={start.y - 8} fontFamily={DRAWING_PORT_FONT} fontSize={DRAWING_PORT_FONT_SIZE} fill="#152b3c">{cableId}</text>
        </g>)}
        {devices.map(({ node, x, y, height: deviceHeight, nameLines, roleLines, roleY, mediumKey, mediumKeyY, twoSided, portStart, portRows }, index) => <g key={node.id} data-device-id={node.id}>
          <title>{node.proposalSafeNote ? `${node.label}: ${node.proposalSafeNote}` : node.label}</title>
          <rect x={x} y={y} width={DRAWING_NODE_WIDTH} height={deviceHeight} rx="3" fill="white" stroke="#152b3c" strokeWidth="1.5"/>
          <text x={x + 10} y={y + 19} fontSize="11" fill="#334c60">{`DEV-${String(index + 1).padStart(2, "0")}`}</text>
          <text x={x + 10} y={y + 40} fontSize="15" fontWeight="700" fill="#152b3c">
            {nameLines.map((line, i) => <tspan key={i} x={x + 10} dy={i ? 16 : 0}>{line}</tspan>)}
          </text>
          <text x={x + 10} y={y + roleY} fontSize="11" fill="#334c60">
            {roleLines.map((line, i) => <tspan key={i} x={x + 10} dy={i ? DRAWING_PORT_LINE_HEIGHT : 0}>{line}</tspan>)}
          </text>
          {mediumKey && <text x={x + 10} y={y + mediumKeyY} fontSize="12" fontWeight="700" fill="#334c60">* Confirm copper or fibre</text>}
          {twoSided && <line x1={x + DRAWING_NODE_WIDTH / 2} x2={x + DRAWING_NODE_WIDTH / 2} y1={y + portStart - 13} y2={y + deviceHeight - 10} stroke="#d4dee5"/>}
          {portRows.map((row, i) => <g key={i}>
            {row.input && <DrawingPort port={row.input} x={x} y={y + row.y} side="left"/>}
            {row.output && <DrawingPort port={row.output} x={x + DRAWING_NODE_WIDTH} y={y + row.y} side="right"/>}
          </g>)}
        </g>)}
        {documented.length > 0 && <><text x="40" y={scheduleY} fontSize="14" fontWeight="700" fill="#152b3c">CABLE / CONNECTION SCHEDULE</text>
        <text x="40" y={scheduleY+23} fontSize="12" fill="#334c60">Confirm installed lengths and terminations on site.</text>
        {documented.map(({ connection: c, cableId }, index) => {
          const from = nodesById.get(c.from);
          const to = nodesById.get(c.to);
          const y = scheduleY + 57 + index * 30;
          return <g key={c.id}>
            <line x1="40" x2={width - 40} y1={y - 20} y2={y - 20} stroke="#c5d0d8"/>
            <text x="40" y={y} fontSize="12" fill="#152b3c">{cableId} · {c.label}</text>
            <text x="570" y={y} fontSize="12" fill="#152b3c">{from?.sku ?? from?.label} [{c.fromPort ?? "PORT TBD"}] → {to?.sku ?? to?.label} [{c.toPort ?? "PORT TBD"}]</text>
          </g>;
        })}
        </>}
        {scope.length > 0 && <g aria-label="Equipment and delivery allowances">
          <text x="40" y={scopeY} fontSize="14" fontWeight="700" fill="#152b3c">EQUIPMENT AND DELIVERY ALLOWANCES</text>
          <text x="40" y={scopeY + 22} fontSize="12" fill="#334c60">Confirm model, owner and installation scope. Optional items are alternatives outside the signal paths.</text>
          {scope.map((node, index) => <text key={node.id} x="40" y={scopeY + 50 + index * 23} fontSize="12" fill="#152b3c">
            {String(node.metadata?.quantity ?? 1)} × {node.label}{node.sku && !node.label.includes(node.sku) ? ` · ${node.sku}` : ""}
          </text>)}
        </g>}
        <line x1="20" x2={width-20} y1={height-70} y2={height-70} stroke="#152b3c"/><text x="40" y={height-47} fontSize="12" fill="#152b3c">PREPARED BY: WyreStorm Wingman     CLIENT / PROJECT: to confirm     DRAWING: AV-201     ISSUE: Rev A</text><text x="40" y={height-30} fontSize="11" fill="#334c60">A complete installation drawing requires approved third-party models, port allocations, cable lengths, power and control design.</text>
      </svg>
    </DiagramViewport>
  </div>;
}

function DrawingPort({ port, x, y, side }: { port: { name: string; lines: string[] }; x: number; y: number; side: "left" | "right" }) {
  const textX = side === "left" ? x + 10 : x - 10;
  return <g data-port-side={side}>
    <title>{port.name}</title>
    <circle cx={x} cy={y} r="3" fill="white" stroke="#152b3c"/>
    <text x={textX} y={y + 4} textAnchor={side === "right" ? "end" : "start"}
      fontFamily={DRAWING_PORT_FONT} fontSize={DRAWING_PORT_FONT_SIZE} fill="#152b3c">
      {port.lines.map((line, index) => <tspan key={index} x={textX} dy={index ? DRAWING_PORT_LINE_HEIGHT : 0}>{line}</tspan>)}
    </text>
  </g>;
}
