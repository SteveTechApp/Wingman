import { governedVideoRate, streamCodecs, streamTimings } from "../../lib/networkStreamRates";
import { isAvVideo, isNetworkAudio, isNetworkRoute, supportsAvUnicast } from "../../lib/networkBandwidth";
import {
  PROJECT_CONNECTION_SERVICE_OPTIONS, PROJECT_TRANSPORT_OPTIONS,
  type ProjectConnection, type ProjectDevice, type ProjectTransport,
} from "../../lib/projectTopology";

export function RoomCableInspector({ route, from, to, onChange, onRemove }: {
  route: ProjectConnection;
  from?: ProjectDevice;
  to?: ProjectDevice;
  onChange: (patch: Partial<ProjectConnection>) => void;
  onRemove: () => void;
}) {
  const rate = governedVideoRate(route, from?.sku);
  const networkAudio = isNetworkAudio(route);
  const delivery = route.bandwidth?.delivery ?? (networkAudio && route.bandwidth?.audioProtocol === "dante" ? "unicast" : "multicast");
  return <fieldset className="wm-cable-inspector">
    <legend>{from?.name ?? "Source"} → {to?.name ?? "Destination"}</legend>
    <div className="wm-room-wizard-fields">
      <label>Cable type<select value={route.transport} onChange={(event) => {
        const transport = event.target.value as ProjectTransport;
        onChange({ transport, scope: undefined, status: transport === "unknown" ? "unknown" : "assumed" });
      }}>
        {PROJECT_TRANSPORT_OPTIONS.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
      </select></label>
      <label>Length (m)<input type="number" min="0" step="any" value={route.lengthMetres ?? ""} onChange={(event) => {
        const value = event.target.value;
        const metres = Number(value);
        if (value === "") onChange({ lengthMetres: undefined, lengthMode: "unknown", status: "unknown" });
        else if (Number.isFinite(metres) && metres >= 0 && metres !== route.lengthMetres) onChange({
          lengthMetres: metres, lengthMode: "estimated", status: "assumed",
          estimateReason: route.generatedByDiscovery ? undefined : route.estimateReason,
        });
      }} /></label>
      <label>Length basis<select value={route.lengthMode} onChange={(event) => {
        const lengthMode = event.target.value as ProjectConnection["lengthMode"];
        onChange({ lengthMode, lengthMetres: lengthMode === "unknown" ? undefined : route.lengthMetres });
      }}>
        <option value="unknown">To survey</option>
        <option value="estimated" disabled={route.lengthMetres === undefined}>Estimated</option>
        <option value="confirmed" disabled={route.lengthMetres === undefined}>Measured / confirmed</option>
      </select></label>
      <label>Route notes<input value={route.estimateReason ?? ""} placeholder="e.g. via the floor box"
        onChange={(event) => onChange({ estimateReason: event.target.value || undefined })} /></label>
      {([
        { device: from, direction: "output", unitKey: "fromUnit", portKey: "fromPort", side: "Source" },
        { device: to, direction: "input", unitKey: "toUnit", portKey: "toPort", side: "Receiving" },
      ] as const).map(({ device, direction, unitKey, portKey, side }) => {
        const quantity = device?.quantity ?? 1;
        return <div key={side} className="wm-cable-port-fields">
          {quantity > 1 && <label>{side} unit<select value={route[unitKey] ?? 1}
            onChange={(event) => onChange({ [unitKey]: Number(event.target.value), scope: undefined })}>
            {Array.from({ length: quantity }, (_, index) => <option key={index + 1}>{index + 1}</option>)}
          </select></label>}
          <label>{side} {direction}<select value={route[portKey] ?? ""}
            onChange={(event) => onChange({ [portKey]: event.target.value || undefined })}>
            <option value="">Port to confirm</option>
            {device?.ports?.filter((port) => port.direction === direction).map((port) => <option key={port.id} value={port.id}>
              {port.name}{port.connector ? ` · ${port.connector}` : ""}
            </option>)}
          </select></label>
        </div>;
      })}
    </div>
    <details>
      <summary>Services carried{route.services.length ? ` · ${route.services.length}` : ""}</summary>
      <div className="wm-cable-services">
        {PROJECT_CONNECTION_SERVICE_OPTIONS.map(({ value, label }) => <label key={value}>
          <input type="checkbox" checked={route.services.includes(value)} onChange={(event) => onChange({
            services: event.target.checked ? [...route.services, value] : route.services.filter((service) => service !== value),
            scope: undefined,
          })} />{label}
        </label>)}
      </div>
    </details>
    {isNetworkRoute(route) && <details>
      <summary>Network bandwidth</summary>
      <p>Use a unique uplink ID per direction across all rooms. Include overhead in peak rates and reserve capacity for other traffic. {isAvVideo(route) && "AV-over-IP video defaults to multicast. Video unicast requires H.264 or H.265."}</p>
      {networkAudio && <p>Native Dante normally uses unicast. Use multicast for AES67 interoperability with Dante. Verify flow limits and clocking.</p>}
      {rate.conflict && <p role="alert">{rate.conflict}</p>}
      {rate.mbps && <p>{rate.basis} · {rate.mbps} Mbps video{route.bandwidth?.streamMbps ? " (manual peak entered)" : ""}.
        {" "}{rate.source && <a href={rate.source} target="_blank" rel="noreferrer">Manufacturer specifications</a>}</p>}
      {isAvVideo(route) && !rate.mbps && !rate.conflict && <p>Select the encoder and video mode or enter a confirmed peak rate.</p>}
      <div className="wm-room-wizard-fields">
        {isAvVideo(route) && <>
          <label>Encoded video timing<select value={route.bandwidth?.streamTiming ?? ""} onChange={event =>
            onChange({ bandwidth: { ...route.bandwidth, streamTiming: streamTimings().find(item => item.value === event.target.value)?.value }, status: "assumed" })}>
            <option value="">Use route timing ({route.videoTiming ?? "unconfirmed"})</option>
            {streamTimings().map(item => <option key={item.value} value={item.value}>{item.label}</option>)}
          </select></label>
          <label>Video codec<select value={route.bandwidth?.codec ?? "other"} onChange={event => {
            const codec = event.target.value as keyof typeof streamCodecs;
            onChange({ bandwidth: { ...route.bandwidth, codec, delivery: codec !== "h264" && codec !== "h265" ? "multicast" : route.bandwidth?.delivery }, status: "assumed" });
          }}>
            {Object.entries(streamCodecs).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select></label>
        </>}
        {networkAudio && <label>Audio protocol<select value={route.bandwidth?.audioProtocol ?? ""} onChange={event => {
          const audioProtocol = event.target.value === "dante" ? "dante" : event.target.value === "aes67" ? "aes67" : undefined;
          onChange({ bandwidth: { ...route.bandwidth, audioProtocol, delivery: audioProtocol === "dante" ? "unicast" : "multicast", multicastGroup: undefined }, status: "assumed" });
        }}>
          <option value="">Confirm protocol</option>
          <option value="dante">Native Dante</option>
          <option value="aes67">AES67</option>
        </select></label>}
        {(isAvVideo(route) || networkAudio) &&
          <label>Stream delivery<select value={delivery} onChange={event =>
            onChange({ bandwidth: { ...route.bandwidth, delivery: event.target.value as "multicast" | "unicast", multicastGroup: undefined }, status: "assumed" })}>
            <option value="multicast">Multicast</option>
            <option value="unicast" disabled={!networkAudio && (!(route.bandwidth?.codec === "h264" || route.bandwidth?.codec === "h265")
              || !supportsAvUnicast(from?.sku) || !supportsAvUnicast(to?.sku))}>Unicast</option>
          </select></label>
        }
        {([
          ["uplink", "Uplink ID"], ["switchId", "Switch ID"], ["capacityMbps", "Usable Mbps"],
          ["streamMbps", "Manual peak Mbps (optional)"], ["multicastGroup", "Multicast group"],
          ["backupUplink", "Backup uplink ID"], ["backupSwitchId", "Backup switch ID"],
          ["backupCapacityMbps", "Backup usable Mbps"],
        ] as const).map(([key, label]) => {
          if (key === "multicastGroup" && delivery === "unicast") return null;
          const numeric = key.endsWith("Mbps");
          return <label key={key}>{label}<input type={numeric ? "number" : "text"} min={numeric ? 0 : undefined}
            placeholder={key === "streamMbps" && rate.mbps ? String(rate.mbps) : undefined}
            step={numeric ? "any" : undefined} value={route.bandwidth?.[key] ?? ""}
            onChange={event => {
              const raw = event.target.value;
              const value = numeric ? Number(raw) > 0 ? Number(raw) : undefined : raw || undefined;
              onChange({ bandwidth: { ...route.bandwidth, [key]: value }, status: "assumed" });
            }} /></label>;
        })}
      </div>
    </details>}
    <button type="button" className="wm-ui-button wm-ui-button-secondary" onClick={onRemove}>Remove cable</button>
  </fieldset>;
}
