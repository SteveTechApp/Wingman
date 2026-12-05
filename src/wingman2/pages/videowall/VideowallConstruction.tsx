import type { WallOption, WallRequirements } from "../../lib/videowallOptions";
import type { WallTransportPlan } from "../../lib/videowallTransport";
import { wallConstruction, wallConstructionExampleRuns } from "../../lib/wallConstruction";

export function VideowallConstruction({ requirements, option, transport, preview = false }: {
  requirements: WallRequirements;
  option?: WallOption | null;
  transport?: WallTransportPlan;
  preview?: boolean;
}) {
  const build = wallConstruction(requirements, option);
  if (!build) return null;
  const runs = transport ? wallConstructionExampleRuns(transport) : [];

  return <section className={preview ? "vw-construction vw-construction--preview" : "vw-construction"}
    data-wall-build={build.variant} aria-label="Wall construction and connectivity">
    <header>
      <h2>{build.title}</h2>
      <p>{build.description}</p>
      {!preview && !option && <p>Confirm the sending equipment before using this route for installation.</p>}
    </header>
    <ol className="vw-construction-flow" aria-label="Planned video path">
      {build.stages.map(stage => (
        <li key={stage.title} data-kind={stage.kind}>
          {stage.via && <span className="vw-construction-connection">{stage.via}</span>}
          <div className="vw-construction-stage">
            <strong>{stage.title}</strong>
            <span>{stage.detail}</span>
          </div>
        </li>
      ))}
    </ol>
    {!preview && <>
      <p className="vw-construction-size">{build.size}</p>
      <details className="vw-construction-details">
        <summary>Installation and commissioning</summary>
        <dl className="vw-construction-steps">
          {build.installation.map(step => <div key={step.title}>
            <dt>{step.title}</dt>
            <dd>{step.detail}</dd>
          </div>)}
        </dl>
        <a href={build.reference.url} target="_blank" rel="noreferrer">{build.reference.title}</a>
      </details>
      {runs.length > 0 && <details className="vw-construction-details">
        <summary>Example cable runs from this design</summary>
        <dl className="vw-construction-steps">
          {runs.map(run => <div key={run.id}>
            <dt>{run.label}</dt>
            <dd>{run.signalPath}</dd>
            <dd>{run.cable} · {run.length}</dd>
          </div>)}
        </dl>
      </details>}
    </>}
  </section>;
}
