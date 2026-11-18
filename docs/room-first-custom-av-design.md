# Room-First Custom AV Design

## Goal

Let a user start a complete AV design from the actual room and its requirements, without choosing a vertical market or inheriting a template's equipment assumptions.

## Product behavior

- Market and room templates are optional reference context. They may offer examples, but they never pre-answer the custom room's requirements.
- A custom design begins with the user's own room description, dimensions and construction facts. Unknown facts remain open for confirmation.
- The room inventory records user-named sources, processing devices, destinations and infrastructure at their actual locations, with explicit ownership and input/output interfaces. Unclassified or ownerless devices remain open review items, including older records that predate these fields.
- Each signal route records its service, transport, source and destination interface, route length/basis and confirmation state.
- Discovery turns the captured facts into a design review that distinguishes known facts, assumptions and open work. It checks that declared sources reach destinations through directed route segments, and surfaces missing roles, ownership, ports, connector/protocol, services, route transport, length or confirmation. It does not claim a design is issue-ready merely because equipment is listed.
- Existing template, saved-product and project records remain readable; the additions are optional fields and optional entry paths.

## Scope for this implementation

Add a room-first start to Discovery, make endpoint and interface capture available without requiring a saved product, connect routes to named interfaces, and expose topology completeness/open route details in the room review. Keep existing market, template and product flows.

## Out of scope

This change does not automate acoustic prediction, RF coordination, structural approval, network admission, format/HDCP interoperability, bandwidth or product compatibility from incomplete evidence. Those remain named design checks or specialist/site actions. Graph reachability is a completeness aid; it does not prove electrical, protocol or performance compatibility.

