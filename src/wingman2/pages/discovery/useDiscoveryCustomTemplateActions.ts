import type { StoredDiscoveryBrief } from "../../features/projects";
import { routeCatalogByKey } from "../../app/routeCatalog";
import {
  createBlankCustomRoomTemplate,
  saveCustomRoomTemplate,
} from "../../lib/customRoomTemplates";
import { clearDiscoveryHandoff } from "../../lib/discoveryTemplateHandoff";
import { normaliseProjectTopology } from "../../lib/projectTopology";
import type { TemplateBomRow } from "../../lib/roomTemplates";
import type { DiscoveryAnswers, DiscoveryNotes } from "./discoveryTypes";
import { wmDiscoveryHasAnswer } from "./discoveryAnswerUtils";
import { clearTemplateBuilderDraft } from "./discoveryTemplateDraft";
import { mergeRoomTemplateEquipment, roomTemplateEquipment } from "./operationalDiscovery";

type DiscoveryCustomTemplateActionsOptions = {
  answers: DiscoveryAnswers;
  notes: DiscoveryNotes;
  selectedApplication: string;
  sourceTemplateBom: TemplateBomRow[];
  templateDraftName: string;
  templateDraftMarket: string;
  templateEditId?: string;
  sourceTemplateId?: string;
  handoffTemplateId?: string;
  buildBrief: () => StoredDiscoveryBrief;
  setTemplateSavedMessage: (message: string) => void;
  navigate: (path: string) => void;
};

/**
 * Owns the custom-template save and cancel actions for Discovery.
 *
 * The saved draft carries the captured brief, current topology and inherited
 * template equipment. Both actions clear the template handoff before returning
 * to the templates library.
 */
export function useDiscoveryCustomTemplateActions({
  answers,
  notes,
  selectedApplication,
  sourceTemplateBom,
  templateDraftName,
  templateDraftMarket,
  templateEditId,
  sourceTemplateId,
  handoffTemplateId,
  buildBrief,
  setTemplateSavedMessage,
  navigate,
}: DiscoveryCustomTemplateActionsOptions) {
  const canSaveCustomTemplate = templateDraftName.trim().length > 0 && wmDiscoveryHasAnswer(answers.opportunity);

  function exitTemplateMode(): void {
    clearDiscoveryHandoff();
    clearTemplateBuilderDraft(handoffTemplateId);
    navigate(routeCatalogByKey.templates.path);
  }

  function saveAsCustomTemplate(): void {
    if (!canSaveCustomTemplate) {
      setTemplateSavedMessage("Add a template name and answer the application/room type question before saving.");
      return;
    }

    const brief = buildBrief();
    const roomModel = (brief.roomModel ?? {}) as Record<string, unknown>;
    const templateTopology = normaliseProjectTopology(brief.topology ?? roomModel.topology);
    const summary = String(roomModel.summary || brief.inference?.summary || "Custom room template created in Discovery.");

    const draft = createBlankCustomRoomTemplate({
      name: templateDraftName.trim(),
      vertical: templateDraftMarket || "Custom",
      application: String(roomModel.application || selectedApplication || "Custom application"),
      scale: String(roomModel.scale || "Custom"),
      summary,
      customerNarrative: String(roomModel.outcome || summary),
      architecture: String(roomModel.designDirection || ""),
      assumptions: brief.missingInformation,
      validationItems: brief.missingInformation,
      discoveryAnswers: answers,
      discoveryNotes: notes,
      topology: templateTopology,
      bom: mergeRoomTemplateEquipment(sourceTemplateBom, roomTemplateEquipment(templateTopology)),
    });

    saveCustomRoomTemplate(draft, {
      id: templateEditId,
      sourceTemplateId,
    });

    exitTemplateMode();
  }

  function cancelTemplateMode(): void {
    exitTemplateMode();
  }

  return { canSaveCustomTemplate, saveAsCustomTemplate, cancelTemplateMode };
}
