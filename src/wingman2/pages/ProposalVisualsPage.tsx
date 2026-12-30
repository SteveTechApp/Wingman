import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Camera, Network, Sparkles, Workflow } from "lucide-react";
import { routeCatalogByKey } from "../app/routeCatalog";
import { WorkflowPages, useWorkflowPage } from "../components/WorkflowPages";
import VisualStudioCanvas from "../components/visualStudioCanvasEntry";
import RoomConceptVisual from "../components/RoomConceptVisual";
import { saveProposalVisualAsset, useProjectStore } from "../features/projects";
import { buildWholeProjectVisualDiagram } from "../lib/schematic/wholeProjectVisualDiagram";
import { buildSingleProductVisualDiagram } from "../lib/schematic/singleProductVisualDiagram";
import { loadProductIntelligenceSummary } from "../lib/productIntelligenceIndexCache";
import { isRetiredProductSku } from "../lib/wyrestormProductLifecycle";

const modes = [
  { kind: "block-diagram", label: "Block diagram", copy: "Show how the main devices work together.", icon: Network },
  { kind: "technical-schematic", label: "Technical schematic", copy: "Trace the connections and see which details need checking.", icon: Workflow },
  { kind: "room-concept", label: "Room concept", copy: "Illustrate the room using the details saved on the project.", icon: Camera },
] as const;
const steps = [
  { id: "type", label: "Visual type" },
  { id: "brief", label: "Source & purpose" },
  { id: "preview", label: "Preview & save" },
] as const;
const purposes = [
  { id: "proposal", label: "Proposal" },
  { id: "customer-explanation", label: "Customer explanation" },
  { id: "technical-review", label: "Technical review" },
  { id: "handover", label: "Internal handover" },
] as const;

function legacySeedSku() {
  try {
    const saved = JSON.parse(window.sessionStorage.getItem("wingman.visualStudio.productSeed") ?? "null") as { sku?: unknown } | null;
    return typeof saved?.sku === "string" ? saved.sku.trim() : "";
  } catch {
    return "";
  }
}

export function ProposalVisualsPage() {
  const [query, setQuery] = useSearchParams();
  const { current } = useWorkflowPage(steps, "visual-step");
  const { activeProject, projects } = useProjectStore();
  const requestedProjectId = query.get("projectId");
  const seedSku = query.get("seedSku")?.trim() || (query.get("source") === "product-discussion" ? legacySeedSku() : "");
  const project = requestedProjectId ? projects.find((entry) => entry.id === requestedProjectId) : seedSku ? undefined : activeProject;
  const productSku = requestedProjectId ? "" : seedSku;
  const [productResult, setProductResult] = useState<{ sku: string; product?: Record<string, unknown>; error?: string }>();
  const [message, setMessage] = useState<{ source: string; text: string }>();
  const source = project?.id ?? productSku;
  const mode = modes.find((entry) => entry.kind === query.get("mode")) ?? modes[1];
  const purpose = purposes.find((entry) => entry.id === query.get("purpose"))?.id ?? "proposal";
  const assets = project?.visualAssets ?? [];
  const assetId = query.get("assetId");
  const savedVisual = assets.find((asset) => asset.id === assetId);
  const kind = savedVisual?.kind ?? mode.kind;
  const projectPath = project ? `${routeCatalogByKey.projects.path}/${encodeURIComponent(project.id)}` : routeCatalogByKey.projects.path;
  const responsePath = project ? `${routeCatalogByKey.responsePack.path}?${new URLSearchParams({ projectId: project.id })}` : "";
  const productPath = `${routeCatalogByKey.productPitch.path}?${new URLSearchParams({ sku: productSku })}`;
  const result = productResult?.sku === productSku ? productResult : undefined;
  const productLoading = Boolean(productSku && !result);

  useEffect(() => {
    if (!productSku) return;
    let current = true;
    loadProductIntelligenceSummary()
      .then((payload) => {
        const products = Array.isArray(payload) ? payload : payload.products ?? [];
        const normalize = (sku: string) => sku.toUpperCase().replace(/[^A-Z0-9]+/g, "");
        const product = products.find((entry) => normalize(String(entry.sku ?? "")) === normalize(productSku));
        if (!current) return;
        if (product && isRetiredProductSku(String(product.sku ?? productSku))) {
          setProductResult({ sku: productSku, error: `${productSku} is retired or blocked and cannot open a product visual.` });
          return;
        }
        setProductResult({ sku: productSku, product, error: product ? undefined : `The catalogue does not contain ${productSku}.` });
      })
      .catch(() => {
        if (current) setProductResult({ sku: productSku, error: "The product catalogue could not be loaded." });
      });
    return () => { current = false; };
  }, [productSku]);

  const productModel = useMemo(() => {
    const product = result?.product;
    if (!product) return null;
    return buildSingleProductVisualDiagram({
      sku: String(product.sku ?? productSku),
      name: typeof product.name === "string" ? product.name : undefined,
      family: typeof product.family === "string" ? product.family : undefined,
      category: typeof product.category === "string" ? product.category : undefined,
      description: typeof product.description === "string" ? product.description : undefined,
      connectors: Array.isArray(product.connectors) ? product.connectors.filter((item): item is string => typeof item === "string") : [],
    });
  }, [result, productSku]);
  const model = useMemo(() => {
    if (current !== "preview" || savedVisual) return null;
    return project ? buildWholeProjectVisualDiagram(project) : productModel;
  }, [current, savedVisual, project, productModel]);
  const canGenerate = Boolean(project || (productModel && kind !== "room-concept"));
  const savedRender = savedVisual?.render.svg || savedVisual?.render.pngDataUrl || savedVisual?.render.thumbnailDataUrl;
  const imageAvailable = Boolean(savedRender && /^data:image\/(svg\+xml|png|jpeg)[;,]/i.test(savedRender));
  const sourceName = project?.name ?? (productSku || "Choose a project");

  function nextQuery(values: Record<string, string | null>) {
    const next = new URLSearchParams(query);
    for (const [key, value] of Object.entries(values)) {
      if (value === null) next.delete(key);
      else next.set(key, value);
    }
    return next;
  }

  function update(values: Record<string, string | null>) {
    setMessage(undefined);
    setQuery(nextQuery(values));
  }

  function changeProject(projectId: string) {
    update({
      projectId: projectId || null,
      seedSku: null,
      source: null,
      assetId: null,
      "visual-step": "brief",
    });
  }

  function saveRender(render: { svg: string; width: number; height: number }) {
    if (!project || !model) return;
    const warnings = [...model.missingInformation, ...model.quoteRisks];
    const saved = saveProposalVisualAsset(project.id, {
      kind,
      title: model.title,
      purpose,
      status: warnings.length ? "review-required" : "draft",
      source: { productSkus: project.productSelections?.map((product) => product.sku) ?? [] },
      model: model as unknown as Record<string, unknown>,
      render,
      caption: kind === "room-concept" ? `${model.customerSummary} Concept only. Confirm dimensions, finishes and installation positions.` : model.customerSummary,
      assumptions: model.assumptions,
      warnings,
    });
    setMessage({ source, text: saved ? `Saved to ${project.name}. You can reopen this visual here or continue to the response.` : "The visual could not be saved. Try saving it again." });
  }

  return (
    <main className="wm-vs-page wm-proposal-visuals-page" data-wingman-proposal-visuals="true">
      <header className="wm-vs-header grid gap-4 rounded-3xl border p-6">
        <div className="wm-vs-header-copy">
          <h1>Diagrams & schematics</h1>
          <p className="wm-ui-copy">Source: <strong>{sourceName}</strong>{productSku ? " · Product catalogue" : ""}</p>
        </div>
        <nav className="flex flex-wrap gap-2" aria-label="Visual workspace links">
          {productSku ? <Link className="wm-vs-button" to={productPath}>Back to product</Link> : null}
          <Link className="wm-vs-button" to={projectPath}>{project ? "Back to project" : "Browse projects"}</Link>
          {responsePath ? <Link className="wm-vs-button" to={responsePath}>Continue to response</Link> : null}
          {!project && !productSku ? <Link className="wm-vs-button" to={routeCatalogByKey.productCallCards.path}>Browse product discussions</Link> : null}
        </nav>
      </header>

      {requestedProjectId && !project ? <p role="status" className="wm-ui-copy">That project is unavailable. Choose a project in Source &amp; purpose.</p> : null}
      {productLoading ? <p role="status" className="wm-ui-copy">Loading {productSku}…</p> : null}
      {result?.error ? <p role="alert" className="wm-ui-copy">{result.error} Return to the product catalogue or choose a project.</p> : null}

      <WorkflowPages label="Visual pages" parameter="visual-step" pages={[
        { ...steps[0], content: (
          <section className="wm-pv-step grid gap-4 rounded-3xl border p-5 wm-ui-card">
            <h2>What should this visual explain?</h2>
            <div className="wm-pv-mode-grid grid gap-3 md:grid-cols-3" role="group" aria-label="Visual type">
              {modes.map((item) => {
                const Icon = item.icon;
                return (
                  <button key={item.kind} type="button" aria-pressed={kind === item.kind}
                    className={`wm-pv-mode flex min-h-28 items-center gap-3 rounded-xl border p-4 text-left ${kind === item.kind ? "is-active border-cyan-300 bg-cyan-300/10" : "wm-ui-card"}`}
                    onClick={() => update({ mode: item.kind, assetId: null, "visual-step": "brief" })}>
                    <Icon className="h-8 w-8 shrink-0 text-cyan-300" aria-hidden="true" />
                    <span className="grid min-w-0 gap-1"><strong>{item.label}</strong><small className="text-sm wm-ui-copy">{item.copy}</small></span>
                  </button>
                );
              })}
            </div>
          </section>
        ) },
        { ...steps[1], content: (
          <section className="wm-pv-step grid gap-4 rounded-3xl border p-5 wm-ui-card">
            <h2>{mode.label} source</h2>
            <div className="wm-pv-brief-grid grid gap-3 md:grid-cols-2">
              <label className="wm-pv-source-card grid gap-2 rounded-xl border p-4 wm-ui-card">
                <span>Project</span>
                <select className="wm-ui-input" name="projectId" value={project?.id ?? ""} onChange={(event) => changeProject(event.target.value)}>
                  <option value="" disabled>{productSku ? `${productSku} · product only` : "Select a project"}</option>
                  {projects.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
                </select>
              </label>
              <label className="wm-pv-purpose grid gap-2 rounded-xl border p-4 wm-ui-card">
                <span>Used for</span>
                <select className="wm-ui-input" name="purpose" value={purpose} onChange={(event) => update({ purpose: event.target.value })}>
                  {purposes.map((entry) => <option key={entry.id} value={entry.id}>{entry.label}</option>)}
                </select>
              </label>
            </div>
            {canGenerate ? (
              <button type="button" aria-label={`Generate visual: ${mode.label.toLowerCase()}`} className="wm-vs-button wm-vs-button-primary justify-self-start"
                onClick={() => update({ mode: mode.kind, assetId: null, "visual-step": "preview" })}>
                <Sparkles aria-hidden="true" />Generate {mode.label.toLowerCase()}
              </button>
            ) : (
              <p className="wm-ui-copy">{productLoading ? "The selected product is loading." : kind === "room-concept" ? "Choose a project with room details to create a concept." : "Choose a project to generate this visual."}</p>
            )}
          </section>
        ) },
        { ...steps[2], content: (
          <>
            {message && message.source === source ? <p role="status">{message.text}</p> : null}
            {savedVisual ? (
              <section className="wm-pv-step grid gap-4 rounded-3xl border p-5 wm-ui-card">
                <h2>{savedVisual.title}</h2>
                <p className="wm-ui-copy">{modes.find((entry) => entry.kind === savedVisual.kind)?.label} · Revision {savedVisual.revision}</p>
                {imageAvailable
                  ? <img className="h-auto max-w-full rounded-xl bg-white" src={savedRender} alt={savedVisual.title} width={savedVisual.render.width} height={savedVisual.render.height} />
                  : <p className="wm-ui-copy">The saved image is unavailable.</p>}
                <p className="wm-ui-copy">{savedVisual.caption}</p>
                {savedVisual.warnings.length ? <ul className="wm-ui-copy list-disc pl-5">{savedVisual.warnings.map((warning, index) => <li key={index}>{warning}</li>)}</ul> : null}
                <div className="flex flex-wrap gap-2">
                  {imageAvailable ? <a className="wm-vs-button" href={savedRender} download={savedVisual.title + (savedRender?.startsWith("data:image/svg+xml") ? ".svg" : savedRender?.startsWith("data:image/jpeg") ? ".jpg" : ".png")}>Download saved visual</a> : null}
                  <button type="button" className="wm-vs-button" onClick={() => update({ assetId: null, mode: kind, "visual-step": "brief" })}>Create another visual</button>
                </div>
              </section>
            ) : canGenerate && model ? (
              <>
                {assetId ? <p role="status" className="wm-ui-copy">That saved visual is unavailable. This preview uses the current source.</p> : null}
                {kind === "room-concept" && project ? <RoomConceptVisual key={source} project={project} onSave={saveRender} /> : (
                  <>
                    {!project ? <p className="wm-ui-copy">This is a product-only view. You can export it here, or choose a project to build and save a system diagram.</p> : null}
                    <VisualStudioCanvas key={`${source}:${kind}`} model={model} mode={kind === "technical-schematic" ? "technical" : "customer"} onSaveAsset={project ? saveRender : undefined} />
                    {kind === "block-diagram" && Boolean(model.openEquipment?.length) && (
                      <details className="wm-ui-card mt-4 p-4">
                        <summary>Equipment outside the signal path ({model.openEquipment?.length})</summary>
                        <ul className="mt-2 list-disc pl-5">{model.openEquipment?.map(label => <li key={label}>{label}</li>)}</ul>
                      </details>
                    )}
                  </>
                )}
              </>
            ) : (
              <section className="wm-pv-empty grid gap-3 rounded-3xl border border-dashed p-6 wm-ui-card">
                <h2>{mode.label}</h2>
                <p className="wm-ui-copy">{productLoading ? "Loading the selected product…" : "Choose a source to open this preview."}</p>
                <button type="button" className="wm-vs-button justify-self-start" onClick={() => update({ assetId: null, "visual-step": "brief" })}>Choose source</button>
              </section>
            )}
          </>
        ) },
      ]} />

      {assets.length ? (
        <section className="wm-pv-step mt-4 grid gap-3 rounded-xl border p-5 wm-ui-card" aria-label="Saved project visuals">
          <h2>Saved project visuals</h2>
          <ul className="flex flex-wrap gap-2">
            {assets.map((asset) => (
              <li key={asset.id} className="min-w-0">
                <Link className="wm-vs-button inline-block max-w-full break-words" aria-current={asset.id === assetId ? "page" : undefined}
                  to={`?${nextQuery({ projectId: asset.projectId, assetId: asset.id, mode: asset.kind, "visual-step": "preview" })}`}>
                  {modes.find((entry) => entry.kind === asset.kind)?.label} · {asset.title} · Rev {asset.revision}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </main>
  );
}

export default ProposalVisualsPage;
