import crypto from "node:crypto";

export const GOVERNANCE_PROFILES_SOURCE = "data/governance/wyrestorm-technical-profiles.json";

/** Stable JSON string with sorted object keys, matching resultRevisionLock's payload digest. */
function stable(value) {
  if (Array.isArray(value)) return `[${value.map((item) => stable(item === undefined ? null : item)).join(",")}]`;
  if (value && typeof value === "object") {
    const entries = Object.entries(value)
      .filter(([, item]) => item !== undefined && typeof item !== "function")
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, item]) => `${JSON.stringify(key)}:${stable(item)}`);
    return `{${entries.join(",")}}`;
  }
  return JSON.stringify(value ?? null);
}

/** The governed-profile fields a product-data manifest records for revision locks. */
export function governanceProfileMetadata(source) {
  const profiles = Array.isArray(source?.profiles) ? source.profiles : [];
  const sorted = [...profiles].sort((a, b) => {
    const left = String(a?.sku ?? "");
    const right = String(b?.sku ?? "");
    return left.localeCompare(right);
  });
  const contentDigest = crypto.createHash("sha256")
    .update(stable({ version: source?.version ?? null, profiles: sorted }), "utf8")
    .digest("hex");
  return {
    version: source?.version ?? null,
    profileCount: profiles.length,
    contentDigest,
  };
}

export function governanceManifestDriftErrors(committed, source) {
  if (!committed || typeof committed !== "object") {
    return ["committed manifest has no governance metadata - run: npm run data:sources:build"];
  }
  const expected = governanceProfileMetadata(source);
  const errors = [];
  if (committed.contentDigest !== expected.contentDigest || committed.profileCount !== expected.profileCount || (committed.version ?? null) !== expected.version) {
    errors.push(`governance profiles changed since the manifest was generated - run: npm run data:sources:build (${GOVERNANCE_PROFILES_SOURCE})`);
  }
  return errors;
}
