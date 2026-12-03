/** An explicit choice about AV distribution, separate from control, LAN access and streaming uplinks. */
export function isNetworkDistributionExcluded(value: unknown): boolean {
  return (Array.isArray(value) ? value : [value]).some((answer) =>
    typeof answer === "string" && [
      "no-network-distribution",
      "no network distribution planned",
      "everything stays within local cable routes",
    ].includes(answer.trim().toLowerCase()),
  );
}

export function discoveryNetworkDistributionExcluded(room: Record<string, unknown>): boolean {
  return isNetworkDistributionExcluded(room.networkPathSelection ?? room.networkPath);
}

export function discoveryNetworkDistributionRequested(room: Record<string, unknown>): boolean {
  return room.networkPathSelection === "corporate-av-vlan" || room.networkPathSelection === "dedicated-av-lan";
}

/** NetworkHD branding also covers local HDMI composition and a streaming encoder. */
export function isNetworkDistributionProduct(sku: string, classification = ""): boolean {
  const key = sku.trim().toUpperCase();
  if (key === "NHD-0401-MV" || key === "NHD-300-TX") return false;
  return /^NHD-/.test(key) || /\b(?:avoip|av[ -]over[ -]ip|sdvoe)\b/i.test(classification);
}
