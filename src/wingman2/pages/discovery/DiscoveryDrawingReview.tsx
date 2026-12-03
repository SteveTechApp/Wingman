import { useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { routeCatalogByKey } from "../../app/routeCatalog";
import { useProjectStore, type StoredProject } from "../../features/projects";
import { discoveryQuestionUrl, discoveryResumeUrl } from "../../lib/discoveryResume";
import { differentRoomDimensions, discoverySurveyDimensions } from "../../lib/discoverySurveyDimensions";
import { downloadBlob } from "../../lib/downloadBlob";
import { clamp, hasDrawnCablePath } from "../../lib/visualDesign";
import DesignScene, { type DesignSelection } from "./drawings/DesignScene";
import { SchematicSheet } from "./drawings/SchematicSheet";
import { discoveryDrawingDesign } from "./drawings/discoveryDrawingDesign";
import { drawingSvg, DRAWINGS, saveDiscoveryDrawing, type DrawingMode } from "./drawings/discoveryDrawingAsset";
import { cableTag, transportLabel } from "./drawings/schematicLayout";

const button = "wm-ui-button wm-ui-button-secondary";
const primary = "wm-ui-button wm-ui-button-primary";
const INITIAL_ORBIT = { azimuth: -0.62, pitch: 0.56 };

function ProjectDrawings({ project }: { project: StoredProject }) {
  const design = useMemo(() => discoveryDrawingDesign(project), [project]);
  const [mode, setMode] = useState<DrawingMode>("schematic");
  const [selection, setSelection] = useState<DesignSelection | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [orbit, setOrbit] = useState(INITIAL_ORBIT);
  const [status, setStatus] = useState("");
  const svgRef = useRef<SVGSVGElement>(null);
  const hasDimensions = design.zones.some((zone) => zone.surveyDimensions);
  const brief = project.discoveryBrief;
  const recordedSize = discoverySurveyDimensions(brief?.discoveryAnswers, brief?.roomModel?.roomDimensions);
  const sizeConflict = differentRoomDimensions(recordedSize, brief?.topology?.roomPlan?.dimensions);
  const placed = design.devices.filter((device) => !device.positionOpen).length;
  const mapped = design.runs.filter((run) => run.fromPort && run.toPort && run.transport !== "unknown" && run.services.length).length;
  const plotted = design.runs.filter(hasDrawnCablePath).length;
  const drawable = mode === "schematic" ? design.devices.length > 0 : hasDimensions;
  const selectedDevice = selection?.kind === "device" ? design.devices.find((item) => item.id === selection.id) : undefined;
  const selectedCable = selection?.kind === "run" ? design.runs.find((item) => item.id === selection.id) : undefined;
  const connections = discoveryQuestionUrl("locations-connections", project.id);
  const site = discoveryQuestionUrl("site-survey", project.id);

  function fit() {
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setOrbit(INITIAL_ORBIT);
  }

  function switchView(next: DrawingMode) {
    if (next === mode) return;
    setMode(next);
    setSelection(null);
    setStatus("");
    fit();
  }

  function download() {
    if (!svgRef.current) return;
    const drawing = drawingSvg(svgRef.current, mode);
    if (drawing) downloadBlob(new Blob([drawing.markup], { type: "image/svg+xml" }), `${project.name} - ${DRAWINGS[mode].title}.svg`);
    else setStatus("The drawing could not be downloaded.");
  }

  function save() {
    if (!svgRef.current) return;
    const asset = saveDiscoveryDrawing(project, design, svgRef.current, mode);
    setStatus(asset ? `${DRAWINGS[mode].label} revision ${asset.revision} saved to proposal visuals for review.` : "The drawing could not be saved.");
  }

  const view = { design, selection, onSelect: setSelection, zoom, pan, onPan: setPan, svgRef };
  return <main className="wm-ui-page grid min-w-0 gap-3" data-wingman-page="discovery-drawings">
    <header className="wm-ui-card flex flex-wrap items-center justify-between gap-3 p-4">
      <div className="min-w-0"><h1 className="m-0! text-xl!">Discovery drawings</h1><p className="wm-ui-copy m-0! break-words">{project.name}</p></div>
      <Link className={button} to={discoveryResumeUrl(project.id)}>Return to Discovery</Link>
    </header>

    <section className="wm-ui-card grid gap-3 p-4" aria-label="Drawing capture checks">
      <dl className="m-0! grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div><dt className="font-semibold">Room dimensions</dt><dd className="wm-ui-copy">{sizeConflict ? "Review survey and planner dimensions" : hasDimensions ? "Captured" : "Open"}</dd></div>
        <div><dt className="font-semibold">Equipment positions</dt><dd className="wm-ui-copy">{design.devices.length ? `${placed} of ${design.devices.length} placed` : "Open"}</dd></div>
        <div><dt className="font-semibold">Connection details</dt><dd className="wm-ui-copy">{design.runs.length ? `${mapped} of ${design.runs.length} have ports, transport and services` : "Open"}</dd></div>
        <div><dt className="font-semibold">Physical cable paths</dt><dd className="wm-ui-copy">{design.runs.length ? `${plotted} of ${design.runs.length} plotted` : "Open"}</dd></div>
      </dl>
      <div className="flex flex-wrap gap-2">
        <Link className={button} to={site}>Edit room and site survey</Link>
        <Link className={button} to={connections}>Edit equipment and cabling</Link>
      </div>
    </section>

    <section className="wm-ui-card grid min-w-0 gap-3 p-3" aria-label="Drawing preview">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-2" role="group" aria-label="Drawing type">
          {(Object.keys(DRAWINGS) as DrawingMode[]).map((key) => <button type="button" key={key} className={mode === key ? primary : button}
            aria-pressed={mode === key} onClick={() => switchView(key)}>{DRAWINGS[key].label}</button>)}
        </div>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Drawing actions">
          <button type="button" className={button} disabled={!drawable} onClick={download}>Download SVG</button>
          <button type="button" className={button} disabled={!drawable} onClick={save}>Save to proposal visuals</button>
        </div>
      </div>
      {drawable ? <>
        <div className="flex flex-wrap gap-2" role="group" aria-label="View controls">
          <button type="button" className={button} aria-label="Zoom out" disabled={zoom <= 0.4} onClick={() => setZoom((value) => clamp(value / 1.25, 0.4, 12))}>−</button>
          <button type="button" className={button} aria-label="Zoom in" disabled={zoom >= 12} onClick={() => setZoom((value) => clamp(value * 1.25, 0.4, 12))}>+</button>
          <button type="button" className={button} onClick={fit}>Fit view</button>
          {mode === "3d" && <>
            <button type="button" className={button} onClick={() => setOrbit((value) => ({ ...value, azimuth: value.azimuth - Math.PI / 8 }))}>Rotate left</button>
            <button type="button" className={button} onClick={() => setOrbit((value) => ({ ...value, azimuth: value.azimuth + Math.PI / 8 }))}>Rotate right</button>
          </>}
        </div>
        <div className="flex min-w-0 flex-col overflow-hidden rounded-lg [@media(min-width:1100px)_and_(min-height:620px)]:h-[min(66dvh,52rem)]">
          {mode === "schematic" ? <SchematicSheet {...view} projectName={project.name} />
            : <DesignScene {...view} showLabels orbit={orbit} focus={null} onOrbit={(azimuth, pitch) => setOrbit({ azimuth, pitch })} />}
        </div>
        {mode === "3d" && <p className="wm-ui-copy m-0! text-sm">Drag to orbit. The model uses recorded positions and cable paths with indicative furniture and equipment shapes.</p>}
        {selectedDevice && <p className="wm-ui-copy m-0! text-sm">{[selectedDevice.name, selectedDevice.sku, selectedDevice.schematicLocation, selectedDevice.positionOpen ? "Position open" : undefined].filter(Boolean).join(" · ")}</p>}
        {selectedCable && <p className="wm-ui-copy m-0! text-sm">{cableTag(selectedCable, design.runs.indexOf(selectedCable))} · {transportLabel(selectedCable.transport)} · {selectedCable.fromPort || "Output port open"} → {selectedCable.toPort || "Input port open"} · {selectedCable.length ? `${selectedCable.length} m · ${selectedCable.measured ? "Measured" : "Estimated"}` : "Length open"}{selectedCable.lengthBasis && ` · ${selectedCable.lengthBasis}`}</p>}
      </> : <p className="wm-ui-copy py-6">{mode === "schematic"
        ? "Capture equipment in Discovery to generate a schematic."
        : "Capture the room width, length and height in Discovery to generate the 3D room model."}</p>}
      {status && <p className="wm-ui-copy m-0! text-sm" role="status">{status}</p>}
    </section>
  </main>;
}

export default function DiscoveryDrawingReview() {
  const [params] = useSearchParams();
  const { projects, activeProject } = useProjectStore();
  const id = params.get("projectId");
  const project = id === null ? activeProject : projects.find((item) => item.id === id);
  return project?.discoveryBrief ? <ProjectDrawings key={project.id} project={project} /> : <main className="wm-ui-page wm-ui-card grid gap-3 p-4">
    <h1 className="m-0!">Discovery drawings</h1>
    <p className="wm-ui-copy">Save a Discovery brief for this project to generate its schematic and 3D room model.</p>
    <div><Link className={primary} to={project ? discoveryResumeUrl(project.id) : routeCatalogByKey.discovery.path}>Open Discovery</Link></div>
  </main>;
}
