import type { GovernedProfileAudit, ProfileAuditRow } from "../../lib/governedProfileAudit";

export function GuidedProfileAudit({ audit, pending, onApply, onResolve }: {
  audit: GovernedProfileAudit;
  pending: boolean;
  onApply: () => void;
  onResolve: (field: ProfileAuditRow["key"]) => void;
}) {
  const applicable = audit.rows.filter((row) => row.state !== "N/A");
  const notApplicable = audit.rows.filter((row) => row.state === "N/A");
  const suggested = applicable.filter((row) => row.state === "Suggestion" && row.change);

  return <section className="wm-profile-audit" aria-labelledby="profile-audit-title">
    <header>
      <div>
        <h3 id="profile-audit-title">Product audit</h3>
        <p role="status">{pending ? "Checking the saved manufacturer capture…" : audit.sourceUrl
          ? <a href={audit.sourceUrl} target="_blank" rel="noreferrer">Open manufacturer specification</a>
          : "No exact manufacturer capture is available. Open the source evidence in the detailed editor to review this SKU."}</p>
      </div>
      {suggested.length > 0 ? <button className="wm-button wm-button-primary" type="button" onClick={onApply}>
        Fill {suggested.length} missing {suggested.length === 1 ? "field" : "fields"}
      </button> : null}
    </header>
    <dl className="wm-profile-audit-list">
      {applicable.map(({ key, label, current, supported, state, change }) => <div key={key} data-audit-state={state}>
        <dt>{label}<small>{state}</small></dt>
        <dd>
          {current.length ? <ul>{current.map((value, index) => <li key={index}>{value}</li>)}</ul> : null}
          {state === "Conflict" || state === "Suggestion" ? <p>{state === "Conflict" ? <strong>Saved manufacturer capture: </strong> : null}{supported.join(" · ")}</p> : null}
          {state === "Check source" ? <p>Check this field against the manufacturer specification.</p> : null}
          {state === "Conflict" && change ? <button type="button" className="wm-button wm-button-secondary" onClick={() => onResolve(key)}>
            Use captured specification
          </button> : null}
        </dd>
      </div>)}
    </dl>
    {notApplicable.length ? <p className="wm-profile-audit-na"><strong>N/A</strong> {notApplicable.map(({ label }) => label).join(" · ")}</p> : null}
  </section>;
}
