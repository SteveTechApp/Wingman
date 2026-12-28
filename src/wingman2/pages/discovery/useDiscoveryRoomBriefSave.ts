import { useRef, useState } from "react";
import {
  readProjectStore,
  saveDiscoveryBriefToProject,
  type StoredDiscoveryBrief,
} from "../../features/projects";
import { discoveryDrawingsUrl, roomRouteReviewProposalUrl } from "../../lib/discoveryResume";
import { templateRouteReviewReturnUrl, writeTemplateRouteReviewTopology } from "../../lib/templateRouteReview";
import { clearTemplateRouteReviewRoomBuilderSession } from "./discoveryTemplateDraft";

type DiscoveryOwnership = { projectId?: string; projectName?: string } | null;

/**
 * Owns the room-brief save state shared by every Discovery save button.
 *
 * The pending guard is a ref so a double click cannot start two synchronous
 * store writes before React re-renders, while the exposed pending state drives
 * the disabled buttons. Each completed save gets a new numbered message so the
 * live region announces a repeat save too.
 */
export function useDiscoveryRoomBriefSave({
  isTemplateAuthoring,
  saveAsCustomTemplate,
  buildBrief,
  ownershipRef,
  navigate,
}: {
  isTemplateAuthoring: boolean;
  saveAsCustomTemplate: () => void;
  buildBrief: () => StoredDiscoveryBrief;
  ownershipRef: { current: DiscoveryOwnership };
  navigate: (path: string) => void;
}) {
  const [savedMessage, setSavedMessage] = useState("");
  const saveCountRef = useRef(0);
  const savePendingRef = useRef(false);
  const [savePending, setSavePending] = useState(false);

  function saveDiscoveryToOwningProject({ preserveWorkflow = false } = {}) {
    const ownership = ownershipRef.current;
    const savedProject = saveDiscoveryBriefToProject(
      buildBrief(),
      ownership ? ownership.projectId ?? null : undefined,
      { preserveWorkflow },
    );
    ownershipRef.current = {
      projectId: savedProject.id,
      projectName: savedProject.name,
    };
    return savedProject;
  }

  async function saveDiscoveryToProject(): Promise<void> {
    if (isTemplateAuthoring) { saveAsCustomTemplate(); return; }
    if (savePendingRef.current) return;
    savePendingRef.current = true;
    setSavePending(true);
    setSavedMessage("Saving room brief…");
    try {
      // Yield a frame so the in-flight line paints before the synchronous store write.
      await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
      saveDiscoveryToOwningProject();
      saveCountRef.current += 1;
      // The ordinal guarantees a repeat save produces a new string, which is
      // what lets the live region announce it again.
      setSavedMessage(`Room brief saved to your project (save ${saveCountRef.current}).`);
    } catch {
      setSavedMessage("Discovery could not be saved. Retry before leaving this page.");
    } finally {
      savePendingRef.current = false;
      setSavePending(false);
    }
  }

  function reviewDrawings() {
    const saved = saveDiscoveryToOwningProject();
    const stored = readProjectStore().projects.find((item) => item.id === saved.id);
    if (stored?.discoveryBrief?.savedAt && stored.discoveryBrief.savedAt === saved.discoveryBrief?.savedAt) {
      navigate(discoveryDrawingsUrl(saved.id));
    } else {
      setSavedMessage("Discovery could not be saved. Retry before opening drawings.");
    }
  }

  function saveRouteReviewToProposal(roomFlow: string | null) {
    try {
      const project = saveDiscoveryToOwningProject({ preserveWorkflow: true });
      navigate(roomRouteReviewProposalUrl(project.id, roomFlow));
    } catch {
      setSavedMessage("Discovery could not be saved. Retry before returning to the proposal.");
    }
  }

  function saveRouteReviewToTemplate(templateId: string) {
    try {
      writeTemplateRouteReviewTopology(templateId, buildBrief().topology);
      clearTemplateRouteReviewRoomBuilderSession();
      navigate(templateRouteReviewReturnUrl(templateId));
    } catch {
      setSavedMessage("Discovery could not be saved. Retry before returning to the proposal.");
    }
  }

  return {
    savedMessage,
    setSavedMessage,
    savePending,
    saveDiscoveryToProject,
    saveDiscoveryToOwningProject,
    saveRouteReviewToProposal,
    saveRouteReviewToTemplate,
    reviewDrawings,
  };
}
