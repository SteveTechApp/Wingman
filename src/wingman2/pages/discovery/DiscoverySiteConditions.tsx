import { useState } from "react";
import type { DiscoveryAnswers } from "./discoveryTypes";

const UNKNOWN = "To confirm during the site survey.";
const BY_OTHERS = "By others.";
const BY_OTHERS_DETAILS = "By others: ";

const fields = [
  { id: "site-owner-contacts", label: "Site, facilities and AV/IT contacts", placeholder: "e.g. site address and floor; customer contact, facilities or maintenance lead, AV technician and network/IT contact" },
  { id: "site-design-coordination", label: "Design coordination and responsibilities", placeholder: "e.g. architect/interior designer, structural engineer, electrical/mechanical contractors, IT/security, acoustician, life-safety lead, content or specialist system owner; record who will confirm each dependency" },
  { id: "site-room-use-layout", label: "Room use, shape and seating layout", placeholder: "e.g. training room, rectangular with moveable tables; presenter at front; audience faces the main display; confirm the room suits the audience size and proposed equipment" },
  { id: "site-overall-construction", label: "Overall building construction", placeholder: "e.g. reinforced concrete frame, steel frame, timber frame, masonry or heritage construction" },
  { id: "site-room-structure", label: "Room structure and fixing support", placeholder: "e.g. structural walls, columns, beams or roof structure; load capacity to confirm" },
  { id: "site-floor-type", label: "Floor type", placeholder: "e.g. raised access floor, solid concrete slab, timber floor or suspended floor" },
  { id: "site-ceiling-type", label: "Ceiling type", placeholder: "e.g. suspended tile, plasterboard, exposed soffit or open structure" },
  { id: "site-wall-construction", label: "Walls and fixing surfaces", placeholder: "e.g. masonry front wall; confirm a safe display fixing point" },
  { id: "site-ceiling-construction", label: "Ceiling construction and overhead access", placeholder: "e.g. accessible tiles below concrete slab; access and fixing points to confirm" },
  { id: "site-containment-type", label: "Containment types", placeholder: "e.g. cable tray, conduit, trunking, floor boxes, underfloor route or ceiling void" },
  { id: "site-cable-route", label: "Cable routes and route constraints", placeholder: "e.g. table to front wall through floor boxes; route length not surveyed" },
  { id: "site-power-rack", label: "Power and equipment space", placeholder: "e.g. power at display and a ventilated cupboard for the rack" },
  { id: "site-electrical-capacity", label: "Electrical capacity and interference", placeholder: "e.g. available circuits, voltage/load to confirm, grounding requirements, nearby electrical or RF equipment that may interfere" },
  { id: "site-existing-av-audio", label: "Existing AV and sound system", placeholder: "e.g. existing displays, speakers, microphones, DSP, cabling, racks or equipment the customer wants to keep" },
  { id: "site-lighting-daylight", label: "Daylight and existing lighting", placeholder: "e.g. windows and blinds, whether daylight can be blocked, dimming or lighting zones, security lights and lighting controls" },
  { id: "site-acoustic-noise", label: "Room acoustics and noise", placeholder: "e.g. echo, HVAC/mechanical noise, sound from adjacent spaces and any existing acoustic treatment" },
  { id: "site-view-obstructions", label: "Sightline obstructions", placeholder: "e.g. columns, chandeliers, speakers, movable partitions or other equipment that could block a screen or camera view" },
  { id: "site-installation-logistics", label: "Delivery and installation access", placeholder: "e.g. loading/parking rules, route from delivery point to room, lift dimensions, access hours, storage and security/key arrangements" },
  { id: "site-access-constraints", label: "Other site and installation restrictions", placeholder: "e.g. no floor penetrations, restricted work periods, protected finishes, fire rules or permit requirements" },
] as const;
export const DISCOVERY_SITE_CONDITION_COUNT = fields.length;

export function DiscoverySiteConditions({
  answers,
  onChange,
  compact = false,
  singleField = false,
}: {
  answers: DiscoveryAnswers;
  onChange: (updater: (previous: DiscoveryAnswers) => DiscoveryAnswers) => void;
  compact?: boolean;
  singleField?: boolean;
}) {
  const [activeFieldIndex, setActiveFieldIndex] = useState(0);
  const update = (id: string, value: string) => onChange(previous => ({ ...previous, [id]: value }));
  const visibleFields = singleField ? [fields[activeFieldIndex]] : fields;
  return <section className={`wm-site-conditions ${compact ? "is-compact" : ""}`} aria-label="Room and site conditions">
    <header><h3>Room and site conditions</h3><p>Capture what is known about the building. Anything not surveyed can stay open.</p></header>
    <div className="wm-site-conditions-grid">
      {visibleFields.map(field => {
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
      })}
    </div>
    {singleField && <nav className="wm-expert-question-navigation" aria-label="Site survey field navigation">
      <button type="button" className="wm-ui-button wm-ui-button-secondary" disabled={activeFieldIndex === 0}
        onClick={() => setActiveFieldIndex(index => Math.max(0, index - 1))}>Previous field</button>
      <span>Field {activeFieldIndex + 1} of {fields.length}</span>
      <button type="button" className="wm-ui-button wm-ui-button-secondary" disabled={activeFieldIndex >= fields.length - 1}
        onClick={() => setActiveFieldIndex(index => Math.min(fields.length - 1, index + 1))}>Next field</button>
    </nav>}
  </section>;
}

export const DISCOVERY_SITE_UNKNOWN = UNKNOWN;
export const DISCOVERY_SITE_BY_OTHERS = BY_OTHERS;
