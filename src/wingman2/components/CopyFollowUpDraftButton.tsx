import { useEffect, useRef, useState } from "react";
import { Check, Copy } from "lucide-react";
import type { StoredProject } from "../data/projectStore";
import { buildFollowUpDraft } from "../lib/followUpDraft";

type CopyState = "idle" | "copied" | "failed";

/**
 * Copy a follow-up draft built from the saved room decision, selected products,
 * open checks and proposal next action. The draft is generated only on click.
 */
export function CopyFollowUpDraftButton({
  project,
  className = "",
  testId = "copy-follow-up-draft",
}: {
  project: StoredProject;
  className?: string;
  testId?: string;
}) {
  const [state, setState] = useState<CopyState>("idle");
  const resetTimer = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (resetTimer.current !== null) window.clearTimeout(resetTimer.current);
    },
    [],
  );

  async function handleCopy() {
    if (resetTimer.current !== null) window.clearTimeout(resetTimer.current);
    try {
      if (!navigator.clipboard?.writeText) throw new Error("Clipboard unavailable");
      await navigator.clipboard.writeText(buildFollowUpDraft(project));
      setState("copied");
    } catch {
      setState("failed");
    }
    resetTimer.current = window.setTimeout(() => setState("idle"), 2500);
  }

  return (
    <button
      type="button"
      className={className || undefined}
      onClick={handleCopy}
      data-testid={testId}
      title="Copy a follow-up message built from the saved room, selected products, open checks and next step"
    >
      {state === "copied" ? (
        <Check size={14} aria-hidden="true" />
      ) : (
        <Copy size={14} aria-hidden="true" />
      )}
      {state === "copied"
        ? "Follow-up draft copied"
        : state === "failed"
          ? "Could not copy follow-up draft"
          : "Copy follow-up draft"}
    </button>
  );
}
