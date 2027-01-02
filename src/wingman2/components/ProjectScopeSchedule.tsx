import { useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import type { RoomTemplate, TemplateBomRow } from "../lib/roomTemplates";
import { groupProjectScope, projectScopeScheduleSections, type ProjectScopeSectionId } from "../lib/projectScope";
import { isWyreStormManufacturer } from "../lib/equipmentLibrary";


type Props = {
  template: RoomTemplate;
  rows: TemplateBomRow[];
  library: ReactNode;
  footer?: ReactNode;
  sectionId: ProjectScopeSectionId;
  onSection: (section: ProjectScopeSectionId) => void;
  onQuantity: (id: string, quantity: number) => void;
  onToggle: (id: string) => void;
  onEdit: (row: TemplateBomRow) => void;
  onAdd: (section: ProjectScopeSectionId) => void;
};
type ProjectScopeGroup = ReturnType<typeof groupProjectScope>[number];
const included = (row: TemplateBomRow) => row.status !== "excluded" && row.qty > 0;
const ownProduct = (row: TemplateBomRow) => row.manufacturer ? isWyreStormManufacturer(row.manufacturer) : !/^(BY-OTHERS|CUSTOM)/.test(row.sku);

function ProjectScopeSectionTabs({ sections, sectionId, onSection }: {
  sections: ProjectScopeGroup[];
  sectionId: ProjectScopeSectionId;
  onSection: (section: ProjectScopeSectionId) => void;
}) {
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    let next = index;
    if (event.key === "ArrowDown" || event.key === "ArrowRight") next = (index + 1) % sections.length;
    else if (event.key === "ArrowUp" || event.key === "ArrowLeft") next = (index - 1 + sections.length) % sections.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = sections.length - 1;
    else return;
    event.preventDefault();
    onSection(sections[next].id);
    tabRefs.current[next]?.focus();
  }
  return <div className="wm-template-section-tabs" role="tablist" aria-label="Design section" aria-orientation="vertical">
    {sections.map((section, index) => <button
      key={section.id}
      ref={(node) => { tabRefs.current[index] = node; }}
      type="button"
      role="tab"
      aria-selected={sectionId === section.id}
      aria-controls="template-scope-section"
      tabIndex={sectionId === section.id ? 0 : -1}
      title={section.description}
      onClick={() => onSection(section.id)}
      onKeyDown={(event) => onKeyDown(event, index)}
    >
      {section.title}<span className="wm-template-section-tab-count" aria-hidden="true">{section.rows.filter(included).length}</span>
    </button>)}
  </div>;
}

export function ProjectScopeSchedule({ template, rows, library, footer, sectionId, onSection, onQuantity, onToggle, onEdit, onAdd }: Props) {
  const [view, setView] = useState("all");
  const matchesView = (row: TemplateBomRow) => view === "all" || (view === "wyrestorm" ? ownProduct(row) : view === "others" ? !ownProduct(row) : view === "optional" ? row.type === "Optional" : row.type === "Validate");
  const sections = projectScopeScheduleSections(rows);
  const active = sections.find(section => section.id === sectionId) ?? sections[0];
  const activeRows = active.rows.filter(matchesView);
  const selected = activeRows.filter(included).length;
  const guidance = active.id === "audio" ? template.concept?.audio?.experience : active.id === "engineering" ? "Quantities are scoped allowances until the provider, engineer days, rates and deliverables are agreed." : active.id === "maintenance" ? "Maintenance is excluded by default. Include it only after the term, visits and response commitments are agreed." : undefined;
  return <div className="wm-design-schedule">
    <div className="wm-design-schedule__navigation">
      <div className="wm-design-schedule__rail">
        <p>Design sections</p>
        <ProjectScopeSectionTabs sections={sections} sectionId={active.id} onSection={onSection} />
      </div>
      <label className="wm-design-schedule__section-picker">Design section
        <select value={active.id} onChange={event => onSection(event.target.value as ProjectScopeSectionId)}>
          {sections.map(section => <option key={section.id} value={section.id}>{section.title} ({section.rows.filter(included).length})</option>)}
        </select>
      </label>
    </div>
    <div className="wm-design-schedule__work">
      <section className="wm-design-schedule__section" id="template-scope-section" role="tabpanel" aria-labelledby="template-scope-heading">
        <header className="wm-design-schedule__section-heading">
          <div>
            <h3 id="template-scope-heading">{active.title}</h3>
            <p>{active.description}</p>
          </div>
          <div className="wm-design-schedule__tools">
            <label>Show
              <select aria-label="Schedule items" value={view} onChange={event => setView(event.target.value)}>
                <option value="all">All items</option><option value="wyrestorm">WyreStorm products</option>
                <option value="others">Supplied by others</option><option value="confirm">Items to confirm</option>
                <option value="optional">Optional items</option>
              </select>
            </label>
            <button className="wm-design-schedule__add" type="button" onClick={() => { setView("all"); onAdd(active.id); }}>
              + Add {active.id === "engineering" || active.id === "maintenance" ? "service" : "item"}
            </button>
          </div>
        </header>
        {guidance && <p className="wm-design-schedule__guidance">{guidance}</p>}
        <div className="wm-design-schedule__columns" aria-hidden="true">
          <span>Include</span><span>Item</span><span>Quantity</span><span />
        </div>
        {activeRows.length ? activeRows.map(row => {
          const enabled = included(row);
          const isOwn = ownProduct(row);
          const supplier = row.owner === "customer" ? "Customer supply" : row.owner === "wyrestorm" || isOwn ? "WyreStorm supply" : row.manufacturer || "Supplier to confirm";
          const model = isOwn ? row.model || row.sku : row.model;
          return <article className={`wm-design-schedule__row${enabled ? "" : " is-excluded"}`} key={row.id}>
            <input type="checkbox" checked={enabled} onChange={() => onToggle(row.id)} aria-label={`Include ${row.description}`} />
            <div className="wm-design-schedule__identity">
              <strong>{row.description}</strong>
              {row.substitution && <small>Manual alternative · Check compatibility</small>}
              <small>{[model, supplier, !enabled ? "Excluded" : row.type === "Validate" ? "To confirm" : row.type].filter(Boolean).join(" · ")}</small>
            </div>
            <label className="wm-design-schedule__quantity">
              <span>{row.unit || "each"}</span>
              <span className="wm-design-schedule__quantity-label">Qty</span>
              <input type="number" step="any" min="0" max="99" value={row.qty} onChange={event => onQuantity(row.id, Number(event.target.value))} aria-label={`Quantity for ${row.sku}`} />
            </label>
            <button type="button" className="wm-design-schedule__edit" onClick={() => onEdit(row)} aria-label={`Edit ${row.description}`}>Edit</button>
          </article>;
        }) : <div className="wm-design-schedule__empty">
          <p>{view === "all" ? "This section has no scheduled items." : "No items in this section match the filter."}</p>
          {view !== "all" && <button className="wm-design-schedule__edit" type="button" onClick={() => setView("all")}>Show all items</button>}
        </div>}
        <div className="wm-design-schedule__status" aria-live="polite">
          {selected} of {activeRows.length} {view === "all" ? "items" : "shown items"} included
        </div>
        {library && <details className="wm-design-schedule__library"><summary>Add or replace equipment from your saved library</summary>{library}</details>}
      </section>
      {footer}
    </div>
  </div>;
}
