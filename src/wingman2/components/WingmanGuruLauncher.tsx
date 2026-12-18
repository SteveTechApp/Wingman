import { forwardRef, type ButtonHTMLAttributes } from "react";
import { GURU_DOCKED_LAUNCHER_LABEL, GURU_ENTRY_NAME, GURU_LAUNCHER_LABEL } from "../app/appLabels";

type WingmanGuruLauncherVariant = "floating" | "docked";

type WingmanGuruLauncherProps = Omit<
  ButtonHTMLAttributes<HTMLButtonElement>,
  "type" | "aria-label" | "aria-expanded" | "aria-haspopup" | "children"
> & {
  open: boolean;
  variant: WingmanGuruLauncherVariant;
  hasContextualTransfer?: boolean;
};

const guruIconSrc = "/wingman-guru-icon.png";

function guruLauncherLabel(hasContextualTransfer: boolean, variant: WingmanGuruLauncherVariant) {
  const base = variant === "docked" ? GURU_DOCKED_LAUNCHER_LABEL : GURU_LAUNCHER_LABEL;

  return hasContextualTransfer ? `${base}. Context is available.` : base;
}

export const WingmanGuruLauncher = forwardRef<HTMLButtonElement, WingmanGuruLauncherProps>(
  function WingmanGuruLauncher(
    { open, variant, hasContextualTransfer = false, className, ...buttonProps },
    ref,
  ) {
    return (
      <button
        {...buttonProps}
        ref={ref}
        type="button"
        className={className}
        aria-label={guruLauncherLabel(hasContextualTransfer, variant)}
        aria-haspopup="dialog"
        aria-expanded={open}
      >
        {variant === "docked" ? (
          <>
            <img src={guruIconSrc} alt="" width={36} height={36} decoding="async" />
            <span>{GURU_ENTRY_NAME}</span>
          </>
        ) : (
          <span
            className="wingman-guru-fab-motion"
            aria-hidden="true"
            style={{ willChange: "left, top, transform" }}
          >
            <span className="wingman-guru-fab-sweep" />
            <span className="wingman-guru-fab-glow" />
            <img
              src={guruIconSrc}
              alt=""
              className="wingman-guru-fab-image"
              width={64}
              height={64}
              decoding="async"
              loading="eager"
              draggable={false}
            />
          </span>
        )}
      </button>
    );
  },
);
