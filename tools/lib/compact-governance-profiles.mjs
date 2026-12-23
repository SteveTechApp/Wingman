/**
 * Production build encoding for large governed JSON data modules.
 *
 * Repeated string values become entries in one dictionary, so a spec sentence
 * is stored once instead of once per SKU or record. The source JSON, the dev
 * server, tools and tests keep the plain shape; this module only builds the
 * JavaScript modules the production bundle imports.
 *
 * `compactAvProductSemanticsRegistryModule` projects the AV product semantics
 * registry to the archetype fields `avProductSemanticProfiler.ts` reads before
 * encoding it. The rest of the registry is reference policy kept in the source
 * JSON; the app profiler never accesses those top-level fields.
 */

function jsString(value) {
  return JSON.stringify(value)
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

function jsKey(key) {
  return /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(key) ? key : jsString(key);
}

export function compactDataModule(value) {
  const counts = new Map();
  const countStrings = (entry) => {
    if (typeof entry === "string") counts.set(entry, (counts.get(entry) ?? 0) + 1);
    else if (entry && typeof entry === "object") Object.values(entry).forEach(countStrings);
  };
  countStrings(value);

  const dictionary = [];
  const indexByString = new Map();
  for (const [text, occurrences] of counts) {
    if (occurrences > 1 && text.length >= 8) {
      indexByString.set(text, dictionary.length);
      dictionary.push(text);
    }
  }

  const encode = (entry) => {
    if (typeof entry === "string") {
      const index = indexByString.get(entry);
      return index === undefined ? jsString(entry) : `__S[${index}]`;
    }
    if (entry === null || typeof entry !== "object") return JSON.stringify(entry);
    if (Array.isArray(entry)) return `[${entry.map(encode).join(",")}]`;
    return `{${Object.entries(entry).map(([key, child]) => `${jsKey(key)}:${encode(child)}`).join(",")}}`;
  };

  return `const __S=[${dictionary.map(jsString).join(",")}];\nexport default ${encode(value)};\n`;
}

export const compactGovernanceProfileModule = compactDataModule;

export function projectAvProductSemanticsRegistry(registry) {
  const archetypes = Array.isArray(registry?.productArchetypes) ? registry.productArchetypes : [];
  return {
    productArchetypes: archetypes.map((entry) => ({
      id: entry.id,
      name: entry.name,
      purpose: entry.purpose,
      topologyModel: entry.topologyModel,
      ...(entry.typicalDependencies !== undefined ? { typicalDependencies: entry.typicalDependencies } : {}),
    })),
  };
}

export function compactAvProductSemanticsRegistryModule(registry) {
  return compactDataModule(projectAvProductSemanticsRegistry(registry));
}
