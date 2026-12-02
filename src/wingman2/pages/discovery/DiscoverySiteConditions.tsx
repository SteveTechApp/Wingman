import { useState } from "react";
import type { DiscoveryAnswers } from "./discoveryTypes";

const UNKNOWN = "To confirm during the site survey.";
const BY_OTHERS = "By others.";
const BY_OTHERS_DETAILS = "By others: ";

const fields = [
  { id: "site-owner-contacts", section: "coordination", label: "Site, facilities and AV/IT contacts", placeholder: "e.g. site address and floor; customer contact, facilities or maintenance lead, AV technician and network/IT contact" },
  { id: "site-design-coordination", section: "coordination", label: "Design coordination and responsibilities", placeholder: "e.g. architect/interior designer, structural engineer, electrical/mechanical contractors, IT/security, acoustician, life-safety lead, content or specialist system owner; record who will confirm each dependency" },
  { id: "site-room-use-layout", section: "room", label: "Room use, shape and seating layout", placeholder: "e.g. training room, rectangular with moveable tables; presenter at front; audience faces the main display; confirm the room suits the audience size and proposed equipment" },
  { id: "site-overall-construction", section: "construction", label: "Overall building construction", placeholder: "e.g. reinforced concrete frame, steel frame, timber frame, masonry or heritage construction" },
  { id: "site-room-structure", section: "construction", label: "Room structure and fixing support", placeholder: "e.g. structural walls, columns, beams or roof structure; load capacity to confirm" },
  { id: "site-floor-type", section: "construction", label: "Floor type", placeholder: "e.g. raised access floor, solid concrete slab, timber floor or suspended floor" },
  { id: "site-ceiling-type", section: "construction", label: "Ceiling type", placeholder: "e.g. suspended tile, plasterboard, exposed soffit or open structure" },
  { id: "site-wall-construction", section: "construction", label: "Walls and fixing surfaces", placeholder: "e.g. masonry front wall; confirm a safe display fixing point" },
  { id: "site-ceiling-construction", section: "construction", label: "Ceiling construction and overhead access", placeholder: "e.g. accessible tiles below concrete slab; access and fixing points to confirm" },
  { id: "site-containment-type", section: "infrastructure", label: "Containment types", placeholder: "e.g. cable tray, conduit, trunking or floor boxes; note what can be reused" },
  { id: "site-cable-route", section: "infrastructure", label: "Cable routes and route constraints", placeholder: "e.g. table to front wall via the floor void; add an estimated route length if known" },
  { id: "site-power-rack", section: "infrastructure", label: "Power and equipment space", placeholder: "e.g. power at display and a ventilated cupboard for the rack" },
  { id: "site-electrical-capacity", section: "infrastructure", label: "Electrical capacity and interference", placeholder: "e.g. available circuits, voltage/load to confirm, grounding requirements, nearby electrical or RF equipment that may interfere" },
  { id: "site-existing-av-audio", section: "infrastructure", label: "Existing AV and sound system", placeholder: "e.g. existing displays, speakers, microphones, DSP, cabling, racks or equipment the customer wants to keep" },
  { id: "site-lighting-daylight", section: "room", label: "Daylight and existing lighting", placeholder: "e.g. windows and blinds, whether daylight can be blocked, dimming or lighting zones, security lights and lighting controls" },
  { id: "site-acoustic-noise", section: "room", label: "Room acoustics and noise", placeholder: "e.g. echo, HVAC/mechanical noise, sound from adjacent spaces and any existing acoustic treatment" },
  { id: "site-view-obstructions", section: "room", label: "Sightline obstructions", placeholder: "e.g. columns, chandeliers, speakers, movable partitions or other equipment that could block a screen or camera view" },
  { id: "site-installation-logistics", section: "access", label: "Delivery and installation access", placeholder: "e.g. loading/parking rules, route from delivery point to room, lift dimensions, access hours, storage and security/key arrangements" },
  { id: "site-access-constraints", section: "access", label: "Other site and installation restrictions", placeholder: "e.g. no floor penetrations, restricted work periods, protected finishes, fire rules or permit requirements" },
] as const;
export const DISCOVERY_SITE_CONDITION_COUNT = fields.length;

const sections = [
  { id: "coordination", label: "Contacts and responsibilities" },
  { id: "room", label: "Room layout, lighting and acoustics" },
  { id: "construction", label: "Building structure and fixings" },
  { id: "infrastructure", label: "Cabling, power and existing AV" },
  { id: "access", label: "Installation access and restrictions" },
] as const;

type SiteField = (typeof fields)[number];

export function DiscoverySiteConditions({
  answers,
  onChange,
  compact = false,
  fieldIds,
  excludeFieldIds,
  singleField = false,
}: {
  answers: DiscoveryAnswers;
  onChange: (updater: (previous: DiscoveryAnswers) => DiscoveryAnswers) => void;
  compact?: boolean;
  fieldIds?: readonly (typeof fields)[number]["id"][];
  excludeFieldIds?: readonly SiteField["id"][];
  singleField?: boolean;
}) {
  const [activeFieldIndex, setActiveFieldIndex] = useState(0);
  const selectedFields = fieldIds ? fieldIds.map(id => fields.find(field => field.id === id)!) : fields.filter(field => !excludeFieldIds?.includes(field.id));
  const update = (id: string, value: string) => onChange(previous => ({ ...previous, [id]: value }));
  const visibleFields = singleField ? [selectedFields[activeFieldIndex]] : selectedFields;
  function renderField(field: SiteField | undefined) {
    if (!field) return null;
    const value = String(answers[field.id] || "");
    const unknown = value === UNKNOWN;
    const byOthers = value === BY_OTHERS || value.startsWith(BY_OTHERS_DETAILS);
    const detail = value.startsWith(BY_OTHERS_DETAILS) ? value.slice(BY_OTHERS_DETAILS.length) : byOthers ? "" : value;
    return <div className="wm-site-condition" key={field.id}>
      <label htmlFor={field.id}>{field.label}
        <textarea id={field.id} value={unknown ? "" : detail} placeholder={field.placeholder}
          onChange={event => {
            const nextDetail = event.target.value;
            update(field.id, byOthers ? nextDetail.trim() ? `${BY_OTHERS_DETAILS}${nextDetail}` : BY_OTHERS : nextDetail);
          }} disabled={unknown} />
      </label>
      <div className="wm-site-condition-status" role="group" aria-label={`${field.label} status`}>
        <button type="button" className="wm-site-condition-unknown" aria-pressed={unknown}
          onClick={() => update(field.id, unknown ? "" : UNKNOWN)}>
          {unknown ? "Marked for site survey" : "Not known yet"}
        </button>
        <button type="button" aria-pressed={byOthers}
          onClick={() => update(field.id, byOthers ? "" : BY_OTHERS)}>
          By others
        </button>
      </div>
    </div>;
  }

  return <section className={`wm-site-conditions ${compact ? "is-compact" : ""}`} aria-label="Room and site conditions">
    <header><h3>Room and site conditions</h3><p>Capture what is known about the building. Anything not surveyed can stay open.</p></header>
    {singleField || fieldIds ? (
      <div className="wm-site-conditions-grid">{visibleFields.map(renderField)}</div>
    ) : sections.map(section => {
      const sectionFields = selectedFields.filter(field => field.section === section.id);
      const recorded = sectionFields.filter(field => String(answers[field.id] || "").trim()).length;
      return <details key={section.id} className="wm-site-conditions-section">
        <summary>{section.label}{recorded > 0 && <span>{recorded} of {sectionFields.length} noted</span>}</summary>
        <div className="wm-site-conditions-grid">{sectionFields.map(renderField)}</div>
      </details>;
    })}
    {singleField && <nav className="wm-expert-question-navigation" aria-label="Site survey field navigation">
      <button type="button" className="wm-ui-button wm-ui-button-secondary" disabled={activeFieldIndex === 0}
        onClick={() => setActiveFieldIndex(index => Math.max(0, index - 1))}>Previous field</button>
      <span>Field {activeFieldIndex + 1} of {selectedFields.length}</span>
      <button type="button" className="wm-ui-button wm-ui-button-secondary" disabled={activeFieldIndex >= selectedFields.length - 1}
        onClick={() => setActiveFieldIndex(index => Math.min(selectedFields.length - 1, index + 1))}>Next field</button>
    </nav>}
  </section>;
}

export const DISCOVERY_SITE_UNKNOWN = UNKNOWN;
export const DISCOVERY_SITE_BY_OTHERS = BY_OTHERS;
