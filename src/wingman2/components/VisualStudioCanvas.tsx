import { TechnicalSchematic } from "./TechnicalSchematic";
import { createPortal } from "react-dom";
import "./diagramPresentation.css";
import "@xyflow/react/dist/style.css";
import { memo, useMemo, useRef, useState } from "react";
import {
  Controls,
  Handle,
  Position,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  type NodeProps
} from "@xyflow/react";
import { useEffect } from "react";
import { toPng, toSvg } from "html-to-image";
import {
  Cable,
  Camera,
  CircleUserRound,
  Cloud,
  Cpu,
  Laptop,
  Monitor,
  RadioTower,
  Route,
  SlidersHorizontal,
  Speaker,
  SquareTerminal,
  TriangleAlert,
  Usb,
  type LucideIcon,
} from "lucide-react";
import { buildReactFlowModel, type WingmanFlowNodeData } from "../lib/visualStudioDiagramFactory";
import { buildVsdxBlob } from "../lib/visioExport";
import { chooseSchematicPrintLayout } from "../lib/visualStudioPrintLayout";
import { downloadBlob } from "../lib/downloadBlob";
import type { VisualDiagramMode, VisualDiagramModel } from "../lib/visualStudioTypes";

interface VisualStudioCanvasProps {
  model: VisualDiagramModel;
  mode: VisualDiagramMode;
  onSaveAsset?: (render: { svg: string; width: number; height: number }) => void;
}

function downloadDataUrl(dataUrl: string, filename: string): void {
  const link = document.createElement("a");
  link.download = filename;
  link.href = dataUrl;
  link.click();
}

function safeFileName(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+/, "")
    .replace(/-+$/, "");
}

const nodeKindIcon: Record<string, LucideIcon> = {
  customer: CircleUserRound,
  source: Laptop,
  switching: Route,
  transport: RadioTower,
  network: Cloud,
  controller: SlidersHorizontal,
  display: Monitor,
  audio: Speaker,
  usb: Usb,
  camera: Camera,
  processor: Cpu,
  warning: TriangleAlert,
  output: SquareTerminal,
};

const kindLabel: Record<string, string> = {
  customer: "User / requirement",
  source: "Source device",
  switching: "Switching / routing",
  transport: "Signal transport",
  network: "Network infrastructure",
  controller: "Control",
  display: "Display / destination",
  audio: "Audio",
  usb: "USB / peripheral",
  camera: "Camera",
  processor: "Processing",
  warning: "Design check",
  output: "System output",
};

const statusLabel: Record<string, string> = {
  normal: "System device",
  recommended: "Specified direction",
  optional: "Optional path",
  missing: "To be confirmed",
  risk: "Design attention",
};

const signalLegendItems = [
  { id: "video", label: "Video", pattern: /video|hdmi|hdbaset|displayport/ },
  { id: "usb", label: "USB", pattern: /usb|peripheral/ },
  { id: "network", label: "Network", pattern: /network|lan|ethernet|ip/ },
  { id: "audio", label: "Audio", pattern: /audio|dante|speaker|microphone/ },
  { id: "control", label: "Control", pattern: /control|rs-232|ir|cec/ },
];

const WingmanVisualNode = memo(function WingmanVisualNode({ data }: NodeProps) {
  const nodeData = data as WingmanFlowNodeData;
  const className = typeof nodeData.className === "string" ? nodeData.className : "wm-vs-node-normal";
  const kind = String(nodeData.kind);
  const status = String(nodeData.status);
  const connectionLabels = Array.isArray(nodeData.connectionLabels)
    ? nodeData.connectionLabels.map(String)
    : [];
  const Icon = nodeKindIcon[kind] ?? Cable;

  return (
    <div className={`wm-vs-flow-node ${className}`}>
      <Handle type="target" id="target-left" position={Position.Left} className="wm-vs-node-handle" />
      <Handle type="source" id="source-left" position={Position.Left} className="wm-vs-node-handle" />
      <Handle type="target" id="target-right" position={Position.Right} className="wm-vs-node-handle" />
      <Handle type="source" id="source-right" position={Position.Right} className="wm-vs-node-handle" />
      <Handle type="target" id="target-top" position={Position.Top} className="wm-vs-node-handle" />
      <Handle type="source" id="source-top" position={Position.Top} className="wm-vs-node-handle" />
      <Handle type="target" id="target-bottom" position={Position.Bottom} className="wm-vs-node-handle" />
      <Handle type="source" id="source-bottom" position={Position.Bottom} className="wm-vs-node-handle" />
      {/* === WINGMAN PRODUCT PORT FANOUT HANDLES START === */}
      <Handle
        type="source"
        id="source-bottom-1"
        position={Position.Bottom}
        className="wm-vs-node-handle wm-vs-node-handle-fanout--first"
      />
      <Handle
        type="source"
        id="source-bottom-2"
        position={Position.Bottom}
        className="wm-vs-node-handle"
        style={{ left: "32%" }}
      />
      <Handle
        type="source"
        id="source-bottom-3"
        position={Position.Bottom}
        className="wm-vs-node-handle"
        style={{ left: "50%" }}
      />
      <Handle
        type="source"
        id="source-bottom-4"
        position={Position.Bottom}
        className="wm-vs-node-handle"
        style={{ left: "68%" }}
      />
      <Handle
        type="source"
        id="source-bottom-5"
        position={Position.Bottom}
        className="wm-vs-node-handle"
        style={{ left: "86%" }}
      />
      {/* === WINGMAN PRODUCT PORT FANOUT HANDLES END === */}

      <div className="wm-vs-node-header">
        <span className="wm-vs-node-symbol" aria-hidden="true">
          <Icon size={21} strokeWidth={1.8} />
        </span>
        <span className="wm-vs-node-reference">{String(nodeData.reference)}</span>
      </div>
      <div className="wm-vs-node-kicker">{kindLabel[kind] ?? kind}</div>
      <div className="wm-vs-node-title">{nodeData.label}</div>
      {nodeData.subtitle ? <div className="wm-vs-node-subtitle">{nodeData.subtitle}</div> : null}
      {nodeData.mode === "technical" && connectionLabels.length > 0 ? (
        <div className="wm-vs-node-connections" aria-label="Connections">
          {connectionLabels.map((label) => (
            <span key={label}>{label}</span>
          ))}
        </div>
      ) : null}
      <div className="wm-vs-node-status">
        <span aria-hidden="true" />
        {nodeData.statusLabel ?? statusLabel[status] ?? "System device"}
      </div>
    </div>
  );
});

const nodeTypes = {
  wingmanVisualNode: WingmanVisualNode
};

function VisualStudioCanvasInner({ model, mode, onSaveAsset }: VisualStudioCanvasProps) {
  const exportRef = useRef<HTMLDivElement | null>(null);
  const [expanded, setExpanded] = useState(false);
  const shellRef = useRef<HTMLElement>(null);
  const expandButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!expanded) return;
    const expandButtonElement = expandButton.current;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    expandButtonElement?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setExpanded(false);
      if (event.key === "Tab") {
        const controls = Array.from(shellRef.current?.querySelectorAll<HTMLElement>('button, a[href], [tabindex="0"]') ?? []);
        const first = controls[0], last = controls[controls.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => { window.removeEventListener("keydown", onKey); document.body.style.overflow = previousOverflow; expandButtonElement?.focus(); };
  }, [expanded]);
  const { fitView } = useReactFlow();
  const drawingNumber = `WM-${safeFileName(model.id).toUpperCase().slice(0, 18)}`;
  const usedSignalLegend = signalLegendItems.filter((item) => model.edges.some((edge) => item.pattern.test(edge.label ?? "")));
  const isProductContext = model.id === "single-product-context";
  const issueDate = new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(new Date());

  const flowModel = useMemo(() => {
    const flow = buildReactFlowModel(model, mode);
    if (model.id !== "product-port-view") flow.nodes = flow.nodes.map(node => ({
      ...node,
      position: { x: node.position.x * 1.5, y: node.position.y * 2.1 },
      className: model.id === "single-product-context" ? "wm-vs-node-no-ports" : node.className,
    }));
    return flow;
  }, [model, mode]);

  const printLayout = useMemo(() => chooseSchematicPrintLayout(flowModel.nodes), [flowModel]);

  useEffect(() => {
    let secondFrame = 0;
    const firstFrame = requestAnimationFrame(() => {
      secondFrame = requestAnimationFrame(() => {
        void fitView({ padding: 0.12, minZoom: 0.05, maxZoom: 0.95, duration: 0 });
      });
    });

    return () => {
      cancelAnimationFrame(firstFrame);
      if (secondFrame) cancelAnimationFrame(secondFrame);
    };
  }, [fitView, flowModel.nodes.length, mode, model.id, expanded]);
const exportPng = async () => {
    if (!exportRef.current) {
      return;
    }

    await fitView({ padding: 0.12, minZoom: 0.05, maxZoom: 0.95, duration: 0 });
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

    const dataUrl = await toPng(exportRef.current, {
      cacheBust: true,
      pixelRatio: 2.5,
      backgroundColor: "#f6f7fb"
    });

    downloadDataUrl(dataUrl, `${safeFileName(model.title)}-${mode}.png`);
  };

  const exportSvg = async () => {
    if (!exportRef.current) {
      return;
    }

    await fitView({ padding: 0.12, minZoom: 0.05, maxZoom: 0.95, duration: 0 });
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

    const dataUrl = await toSvg(exportRef.current, {
      cacheBust: true,
      backgroundColor: "#f6f7fb"
    });

    downloadDataUrl(dataUrl, `${safeFileName(model.title)}-${mode}.svg`);
  };

  const exportVsdx = async () => {
    const blob = await buildVsdxBlob(model);
    downloadBlob(blob, `${safeFileName(model.title)}.vsdx`);
  };

  const saveToProject = async () => {
    if (!exportRef.current || !onSaveAsset) return;
    await fitView({ padding: 0.12, minZoom: 0.05, maxZoom: 0.95, duration: 0 });
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    const svg = await toSvg(exportRef.current, { cacheBust: true, backgroundColor: "#f6f7fb" });
    onSaveAsset({
      svg,
      width: exportRef.current.offsetWidth || 1600,
      height: exportRef.current.offsetHeight || 900,
    });
  };

  const sheet = (
    <section ref={shellRef} role={expanded ? "dialog" : undefined} aria-modal={expanded || undefined} aria-label={model.title} className={`wm-vs-canvas-shell wm-vs-canvas-shell-${mode} ${expanded ? "wm-vs-expanded" : ""}`}>
      <div className="wm-vs-canvas-toolbar">
        <div>
          <p className="wm-vs-eyebrow">Native diagram canvas</p>
          <h2>{model.title}</h2>
        </div>
        <div className="wm-vs-toolbar-actions">
          <button ref={expandButton} type="button" className="wm-vs-button" onClick={() => setExpanded(!expanded)}>{expanded ? "Close full screen" : "Full screen"}</button>
          <button type="button" className="wm-vs-button" onClick={() => fitView({ padding: .15, minZoom: .05, maxZoom: 1 })}>Fit drawing</button>
          {onSaveAsset ? (
            <button type="button" className="wm-vs-button wm-vs-button-primary" onClick={saveToProject}>
              Save to project
            </button>
          ) : null}
          <button type="button" className="wm-vs-button wm-vs-button-secondary" onClick={exportSvg}>
            Export SVG
          </button>
          <button type="button" className="wm-vs-button wm-vs-button-primary" onClick={exportPng}>
            Export PNG
          </button>
          <button
            type="button"
            className="wm-vs-button wm-vs-button-secondary"
            onClick={() => window.print()}
            title={`Prints on ${printLayout.page} landscape, scaled to fit every device on the page.`}
          >
            Print ({printLayout.page})
          </button>
          <button
            type="button"
            className="wm-vs-button wm-vs-button-secondary"
            onClick={exportVsdx}
            title="Downloads a .vsdx file with generic rectangle shapes (not official WyreStorm stencils) that opens in Microsoft Visio."
          >
            Export Visio (.vsdx)
          </button>
        </div>
      </div>

      <div
        className={`wm-vs-canvas wm-vs-canvas-${mode}`}
        ref={exportRef}
        data-diagram-id={model.id}
        data-print-page={printLayout.page}
        style={{ ["--wm-vs-print-scale" as string]: printLayout.scale }}
      >
        <div className={`wm-vs-canvas-stage ${usedSignalLegend.length ? "" : "wm-vs-canvas-stage-no-legend"}`}>
          <div className="wm-vs-sheet-header" aria-hidden="true">
          <div className="wm-vs-sheet-brand">
              <span>W</span>
              <div>
                <strong>WYRESTORM</strong>
                <small>{isProductContext ? "WINGMAN PRODUCT CONTEXT" : "WINGMAN SYSTEM SCHEMATIC"}</small>
              </div>
            </div>
            <div className="wm-vs-sheet-title">
              <strong>{model.title}</strong>
              <span>{model.subtitle}</span>
            </div>
            <div className="wm-vs-sheet-number">
              <span>Drawing</span>
              <strong>{drawingNumber}</strong>
            </div>
          </div>

          {usedSignalLegend.length ? <div className="wm-vs-signal-legend" aria-hidden="true">
            {usedSignalLegend.map((item) => <span key={item.id}><i data-signal={item.id} />{item.label}</span>)}
          </div> : null}

          <ReactFlow
            key={`${model.id}-${mode}`}
            nodes={flowModel.nodes}
            edges={flowModel.edges}
            defaultEdgeOptions={{ zIndex: 6 }}
            nodeTypes={nodeTypes}
            fitView
            fitViewOptions={{ padding: 0.12, minZoom: 0.05, maxZoom: 0.95 }}
            minZoom={0.05}
            maxZoom={3}
            nodesDraggable={false}
            nodesConnectable={false}
            elementsSelectable
            panOnScroll
          >
<Controls showInteractive={false} />
          </ReactFlow>
        </div>

        <div className="wm-vs-schematic-footer" aria-hidden="true">
          <div>
            <span>Prepared by</span>
            <strong>WyreStorm Wingman</strong>
          </div>
          <div>
            <span>{isProductContext ? "Application" : "Client"}</span>
            <strong>To be confirmed</strong>
          </div>
          <div>
            <span>{isProductContext ? "Source product" : "Project"}</span>
            <strong>{isProductContext ? model.title.replace(/ product context$/i, "") : model.title}</strong>
          </div>
          <div>
            <span>Drawing number</span>
            <strong>{drawingNumber}</strong>
          </div>
          <div>
            <span>Issue</span>
            <strong>Rev A · {issueDate}</strong>
          </div>
          <div>
            <span>Status</span>
            <strong>{isProductContext ? "Product context · connections unconfirmed" : mode === "technical" ? "Technical · Review before quote" : "Customer concept · Draft"}</strong>
          </div>
        </div>
      </div>
    </section>
  );
  return expanded ? createPortal(sheet, document.body) : sheet;
}

export default function VisualStudioCanvas(props: VisualStudioCanvasProps) {
  if (props.mode === "technical" && props.model.technicalSchematic) return <TechnicalSchematic model={props.model.technicalSchematic} onSaveAsset={props.onSaveAsset} onExportConceptVisio={async () => downloadBlob(await buildVsdxBlob(props.model), `${safeFileName(props.model.title)}-equipment-concept.vsdx`)} />;
  return (
    <ReactFlowProvider>
      <VisualStudioCanvasInner {...props} />
    </ReactFlowProvider>
  );
}
