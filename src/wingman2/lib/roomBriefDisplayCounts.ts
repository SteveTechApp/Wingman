import type { RoomArchetypeId } from "./roomBrief";

/**
 * The display count each room type states.
 *
 * Kept beside the room decision engine rather than inside it: project hydration
 * needs this small table on every load, while the decision engine is a large
 * read of the room's requirements and must stay out of the eager app-core
 * chunk. `roomBrief.ts` re-exports it so callers that already load the engine
 * keep one import.
 */
export const ARCHETYPE_DISPLAY_COUNTS: Record<RoomArchetypeId, number> = {
  "huddle-byod": 1,
  "meeting-single": 1,
  "meeting-dual": 2,
  "divisible-boardroom": 4,
  classroom: 1,
  "lecture-capture": 1,
  "all-hands": 4,
  "control-room": 6,
  venue: 4,
  "signage-wall": 1,
  "campus-distribution": 12,
};
