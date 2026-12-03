import type { WallRequirements } from "../../lib/videowallOptions";

const fullPairChoices = [
  { value: "lite", label: "Standard HDMI endpoints", detail: "Use 500-E for HDMI and standard endpoint connections." },
  { value: "full", label: "Additional connections at the endpoints", detail: "Use the full 500 pair for USB/KVM, encoder analogue audio input, decoder analogue audio output, HDMI loop-out or SFP." },
] as const;

const networkMediaChoices = [
  { value: "copper", label: "Copper RJ45 at the endpoints", detail: "Use NHD-600-TRX on the 10GbE AV links." },
  { value: "fibre", label: "Fibre SFP+ at the endpoints", detail: "Use NHD-600-TRXF and confirm compatible optics with the switch." },
  { value: "dante", label: "Copper RJ45 with Dante/AES67 audio", detail: "Use NHD-610-TX v2 for source audio integration and NHD-610-RX at each destination." },
] as const;

export function VideowallNetworkHdBuild({ optionId, answer, onChange }: {
  optionId: string | null | undefined;
  answer: WallRequirements["networkHdBuild"];
  onChange: (patch: Pick<WallRequirements, "networkHdBuild">) => void;
}) {
  const is500 = optionId === "nhd500" || optionId === "nhd500-multiview";
  if (!is500 && optionId !== "nhd600") return null;

  const choices = is500 ? fullPairChoices : networkMediaChoices;
  const question = is500 ? "What must the NetworkHD endpoints connect?" : "What connections do the 10GbE endpoints need?";
  return (
    <div className="vw-wizard-fieldset" role="group" aria-label={question}>
      <p className="vw-wizard-label">{question}</p>
      <div className="vw-wizard-options">
        {choices.map(({ value, label, detail }) => (
          <button key={value} type="button" aria-pressed={answer === value} onClick={() => onChange({ networkHdBuild: value })}>
            <strong>{label}</strong><span>{detail}</span>
          </button>
        ))}
        <button type="button" aria-pressed={answer === "unknown"} onClick={() => onChange({ networkHdBuild: "unknown" })}>
          <strong>Confirm later</strong><span>Keep the equipment provisional and add a check before ordering.</span>
        </button>
      </div>
    </div>
  );
}
