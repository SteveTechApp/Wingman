import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { DISCOVERY_MARKETS, photoForDiscoveryEnvironment, photoForDiscoveryMarket } from "../pages/discovery/discoveryMarketContext";
import { roomTemplates } from "./roomTemplates";
import { templateImageFor } from "./templateImages";

describe("market and template photos", () => {
  it("assigns a distinct existing image to every market, environment and published template", () => {
    const photos = [
      ...DISCOVERY_MARKETS.flatMap((market) => [
        [market.id, photoForDiscoveryMarket(market.id)],
        ...market.environments.map((environment) => [
          `${market.id}/${environment.id}`,
          photoForDiscoveryEnvironment(market.id, environment.id),
        ]),
      ]),
      ...roomTemplates.map((template) => [template.id, templateImageFor(template)]),
    ];
    const ownersByHash = new Map<string, string>();
    for (const [owner, path] of photos) {
      expect(path, owner).toMatch(/^\/template-photos\//);
      const hash = createHash("sha256").update(readFileSync(join("public", path))).digest("hex");
      expect(ownersByHash.get(hash), `${owner} reuses the same image as ${ownersByHash.get(hash)}`).toBeUndefined();
      ownersByHash.set(hash, owner);
    }
  });
});
