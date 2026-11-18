# Room-First Custom AV Design Implementation Plan

> **For agentic workers:** Execute this plan inline because the user explicitly asked to implement the feature. Tasks use checkbox syntax for tracking.

**Goal:** Let Discovery build a custom AV design from user-defined spaces, endpoints, interfaces and signal routes without requiring a market or template.

**Architecture:** Keep `ProjectTopology` as the persisted system graph and extend its device records with optional, normalized interface data. Add a marketless entry path and room-endpoint editor; connect route endpoints to declared ports and surface missing route facts in the existing room review. Market templates remain optional references.

**Tech Stack:** React, TypeScript, existing Discovery components and `ProjectTopology` normalization.

**Spec:** `docs/room-first-custom-av-design.md`

## Global Constraints

- Preserve existing Discovery answers, saved topology records and template workflows.
- Never infer a market, product, interface, transport, dimension or measured cable length from absence of data.
- Keep unresolved design facts visible as open items.
- Use existing input and button conventions in the Discovery room wizard.

---

### Task 1: Add a room-first Discovery entry

**Files:**
- Modify: `src/wingman2/pages/discovery/DiscoveryMarketEntry.tsx`
- Modify: `src/wingman2/pages/DiscoveryPage.tsx`
- Modify: `docs/DISCOVERY.md`
- Modify: `AGENTS.md`

**Interfaces:**
- Consumes: existing `DiscoveryMarketEntry` callback contract and `environment` / `environment-detail` brief fields.
- Produces: a direct “Start with a blank AV design” action that records a custom room context with no market and no inferred application.

- [x] Add the room-first call to action above the optional market browser; explain that choosing a market or template is optional and does not set requirements.
- [x] Handle the custom-room action in `DiscoveryPage` without writing a market answer or applying environment inference.
- [x] Preserve the existing market-selected template browse path and customer-described environment path.
- [x] Update the Discovery narrative and repository invariants to state that market is optional context for custom design.

### Task 2: Capture standalone room endpoints and interfaces

**Files:**
- Modify: `src/wingman2/lib/projectTopology.ts`
- Modify: `src/wingman2/pages/discovery/DiscoveryRoomLocations.tsx`
- Modify: `src/wingman2/pages/discovery/DiscoveryRoomWizard.tsx`
- Add: `src/wingman2/pages/discovery/RoomEndpointEditor.tsx`
- Add: `src/wingman2/pages/discovery/RoomDevicePortsEditor.tsx`

**Interfaces:**
- Consumes: `ProjectTopology`, room locations and the existing equipment library.
- Produces: optional typed ports on `ProjectDevice`, normalized for old saved projects, and a manual endpoint form for sources, processing, destinations and infrastructure.

- [x] Add optional `ports` to `ProjectDevice`; each port has a stable id, direction, display name, connector text and applicable signal services.
- [x] Normalize valid ports while retaining older device records that have no `ports` field.
- [x] Add a manual endpoint form that does not require manufacturer, SKU or a saved library item; require a name and location, and retain unknowns as unknown.
- [x] Show endpoint role, quantity, interface list and location in the room schedule; preserve existing product-library additions.

### Task 3: Bind signal routes to explicit interfaces

**Files:**
- Modify: `src/wingman2/pages/discovery/RoomConnectionsEditor.tsx`
- Modify: `src/wingman2/lib/projectTopology.ts`
- Modify: `src/wingman2/pages/discovery/DiscoveryRoomWizard.tsx`

**Interfaces:**
- Consumes: endpoint port data from Task 2 and current `ProjectConnection` fields.
- Produces: source-output to destination-input selection, service/transport, cable length and confirmation basis on each route.

- [x] Offer output ports from the source device and input ports from the destination device, while retaining a clearly marked unspecified option for legacy or incomplete records.
- [x] Keep the existing service, transport, route length and length-basis controls; expose route confirmation status instead of silently treating a saved row as complete.
- [x] Extend topology missing-information output to flag endpoints with no interfaces and required routes without a selected source output, destination input, service or confirmed/estimated length.
- [x] Avoid claiming route compatibility when connector, service or transport evidence is absent.

### Task 4: Make design completeness visible in review

**Files:**
- Modify: `src/wingman2/pages/discovery/DiscoveryRoomWizard.tsx`
- Modify: `src/wingman2/lib/projectTopology.ts`
- Modify: `docs/room-first-custom-av-design.md`

**Interfaces:**
- Consumes: existing `projectTopologyMissingInformation`, room answers, topology devices and routes.
- Produces: a room review grouped into captured spaces/endpoints/routes and remaining design checks.

- [x] Show source/destination interface and service on each connection in the review.
- [x] Separate captured requirements, topology gaps and site/specialist checks in the review copy.
- [x] Use neutral AV-design language for the custom path; do not imply every design must include a WyreStorm path.
- [x] Record implementation scope and limits in the spec.

