import rawCatalog from "../../../data/catalog/competitor-products.generated.json";
import catalogUrl from "../../../data/catalog/competitor-products.generated.json?url";

export type CompetitorCatalogRow = Record<string, unknown>;

let catalogRows: CompetitorCatalogRow[] | null = null;
let catalogPromise: Promise<CompetitorCatalogRow[]> | null = null;

// Development and tests keep the synchronous source catalogue so every helper
// that builds indexes at module load works without a network round trip. The
// production build strips this branch and loads the emitted JSON asset once
// before a route that reads competitor data is imported.
if (!import.meta.env.PROD) {
  catalogRows = rawCatalog as CompetitorCatalogRow[];
}

export function getCompetitorCatalog(): CompetitorCatalogRow[] {
  if (!catalogRows) {
    throw new Error("[wingman] Competitor catalogue is not loaded.");
  }
  return catalogRows;
}

export async function loadCompetitorCatalog(): Promise<CompetitorCatalogRow[]> {
  if (catalogRows) return catalogRows;

  if (!catalogPromise) {
    catalogPromise = fetch(catalogUrl)
      .then((response) => {
        if (!response.ok) {
          throw new Error(`[wingman] Competitor catalogue unavailable: ${response.status}`);
        }
        return response.json() as Promise<unknown>;
      })
      .then((payload) => {
        if (!Array.isArray(payload)) {
          throw new Error("[wingman] Competitor catalogue payload is invalid.");
        }
        catalogRows = payload as CompetitorCatalogRow[];
        return catalogRows;
      })
      .catch((error) => {
        catalogPromise = null;
        throw error;
      });
  }

  return catalogPromise;
}
