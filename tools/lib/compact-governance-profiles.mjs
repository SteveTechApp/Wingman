/**
 * Production build encoding for the governed technical-profile JSON.
 *
 * Repeated string values become entries in one dictionary, so a spec sentence
 * is stored once instead of once per SKU. The source JSON, the dev server and
 * tests keep the plain shape; this module only builds the JavaScript module
 * the production bundle imports.
 */

function jsString(value) {
  return JSON.stringify(value)
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

function jsKey(key) {
  return /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(key) ? key : jsString(key);
}

export function compactGovernanceProfileModule(value) {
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
