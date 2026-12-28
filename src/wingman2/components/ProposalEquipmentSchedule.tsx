import type { StoredNetworkSchedule } from "../features/projects";
import { networkDrawings, networkSections, networkRole } from "../lib/networkProposal";
import type { SalesBomRow } from "../lib/salesReadiness";
import { productEvidenceStatus } from "../lib/productEvidenceFreshness";

export function ProposalEquipmentSchedule({
  bomRows,
  network,
  onQuantityChange,
}: {
  bomRows: SalesBomRow[];
  network?: StoredNetworkSchedule;
  onQuantityChange: (sku: string, quantity: number) => void;
}) {
  return (
    <div>
      <table>
        <thead><tr><th>Item</th><th>SKU</th><th>Description</th><th>Role</th><th>Qty</th><th>Status</th><th>Evidence</th></tr></thead>
        <tbody>{bomRows.map((row) => {
          const evidence = productEvidenceStatus(row.sku);
          return <tr key={`${row.item}-${row.sku}`}>
          <td>{row.item}</td><td>{row.sku}</td><td>{row.description}</td><td>{row.role}</td>
          <td>{row.role === networkRole || row.networkBaseQty !== undefined ? <span title="Calculated from the network design">{row.qty}</span> : <input aria-label={`Quantity for ${row.sku}`} type="number" min={1} step={1} value={row.qty} onChange={(event) => onQuantityChange(row.sku, Math.max(1, Math.floor(Number(event.target.value) || 1)))} />}</td>
          <td>{row.status}</td>
          <td data-evidence-status={evidence.state} title={evidence.detail}>{evidence.label}{evidence.sourceUrl ? <> · <a href={evidence.sourceUrl} target="_blank" rel="noreferrer">Source</a></> : null}</td>
        </tr>;
        })}</tbody>
      </table>
      {network && <details className="my-3 rounded-lg border p-3">
        <summary className="font-semibold">Network drawings</summary>
        {networkDrawings(network).map((image, index) =>
          <img key={index} className="w-full" src={image.url} alt={image.title} />)}
      </details>}
      {networkSections(network).map(section => (
        <details key={section.title} className="my-3 rounded-lg border p-3">
          <summary className="font-semibold">{section.title}</summary>
          <div className="overflow-x-auto"><table className="w-full text-sm">
            <thead><tr>{section.columns.map(label => <th key={label}>{label}</th>)}</tr></thead>
            <tbody>{section.rows.map((row, i) => <tr key={i}>{row.map((value, j) =>
              <td key={j} className="border p-2">{value}</td>)}</tr>)}</tbody>
          </table></div>
        </details>
      ))}
    </div>
  );
}
