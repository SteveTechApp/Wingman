import { Fragment, type ReactNode } from "react";
import type { DiscoveryOptionPresentation } from "./discoveryOptionPresentation";
import type { DiscoveryOption } from "./discoveryTypes";

type Props = {
  idPrefix: string;
  questionId: string;
  presentation: DiscoveryOptionPresentation;
  selected: readonly string[];
  onSelect: (value: string) => void;
  labelledBy?: string;
  formatOption?: (option: DiscoveryOption) => DiscoveryOption;
  wrapOption?: (option: DiscoveryOption, button: ReactNode) => ReactNode;
  isOptionDisabled?: (option: DiscoveryOption) => boolean;
  showHelp?: boolean;
  /** Preserve the Guided walk's DOM hook for its browser tests. */
  guidedAnswerValue?: boolean;
};

/**
 * One option layout for Simplified, Guided, Expert and the full room builder.
 * The callers supply the shared resolver question and its option presentation,
 * so typical markers, disclosures and selected-answer opening rules stay the
 * same in every view.
 */
export function DiscoveryOptionList({
  idPrefix, questionId, presentation, selected, onSelect, labelledBy,
  formatOption = option => option, wrapOption, isOptionDisabled, showHelp = true, guidedAnswerValue = false,
}: Props) {
  const renderOption = (option: DiscoveryOption) => {
    const shown = formatOption(option);
    const typicalId = `${idPrefix}-typical-${questionId}-${option.value}`;
    const isTypical = presentation.typicalValues.includes(option.value);
    const disabled = isOptionDisabled?.(option) ?? false;
    const button = (
      <button type="button" className="wm-room-wizard-option" aria-pressed={selected.includes(option.value)}
        aria-describedby={isTypical ? typicalId : undefined} data-answer-value={option.value}
        {...(guidedAnswerValue ? { "data-guided-answer-value": option.value } : {})}
        disabled={disabled} title={disabled ? "Add a space, dimension or site detail first." : undefined}
        onClick={() => onSelect(option.value)}>
        <strong>{shown.label}</strong>
        {isTypical && <small id={typicalId} className="wm-ui-copy block" aria-hidden="true">Typical for this room</small>}
        {showHelp && shown.help && <small className="wm-ui-copy block">{shown.help}</small>}
      </button>
    );
    return <Fragment key={option.value}>{wrapOption ? wrapOption(shown, button) : button}</Fragment>;
  };

  return <>
    <div className="wm-room-wizard-options" role="group" aria-labelledby={labelledBy}>
      {presentation.primary.map(renderOption)}
    </div>
    {presentation.disclosures.map(group => {
      const selectedCount = group.options.filter(option => selected.includes(option.value)).length;
      return <details key={group.id} className="wm-essential-site-details" open={selectedCount > 0}>
        <summary>{group.label}{selectedCount ? ` (${selectedCount} selected)` : ""}</summary>
        <div className="wm-room-wizard-options" role="group" aria-label={group.label}>
          {group.options.map(renderOption)}
        </div>
      </details>;
    })}
  </>;
}
