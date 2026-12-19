export function text(value: unknown): string {
  return String(value ?? "").trim();
}

export function lower(value: unknown): string {
  return text(value).toLowerCase();
}

export function list(value: unknown): string[] {
  return Array.isArray(value) ? value.map(text).filter(Boolean) : [];
}

export function unique(values: string[]): string[] {
  return Array.from(new Set(values.filter(Boolean)));
}
