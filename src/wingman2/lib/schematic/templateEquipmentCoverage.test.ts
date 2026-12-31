import { describe, expect, it } from "vitest";
import { roomTemplates } from "../roomTemplates";
import { buildTemplateVisualDiagram } from "./templateVisualDiagram";
import { buildTechnicalDrawingLayout } from "./technicalDrawingLayout";

describe("reference room equipment on the technical sheet", () => {
  for (const template of roomTemplates) {
    it(template.id, () => {
      const visual = buildTemplateVisualDiagram(template, template.bom);
      const model = visual.technicalSchematic;
      const drawing = buildTechnicalDrawingLayout(model);
      const devices = drawing.devices.map(device => device.node);
      const rows = template.bom.filter(row => row.status !== "excluded" && row.qty > 0);
      const units = new Map<string, number>();
      for (const row of rows) {
        if (row.status === "optional" || row.sku.startsWith("BY-OTHERS")) {
          if (/^BY-OTHERS-(SOURCE|DISPLAY)-\d+$/.test(row.sku)) continue;
          const item = model.nodes.find(node => node.id.endsWith(`scope-${row.id}`));
          expect(item, row.id).toBeDefined();
          expect(item?.metadata?.quantity ?? 1, row.id).toBe(row.qty);
          if (row.status === "optional") {
            expect(item?.required).toBe(false);
            expect(devices).not.toContain(item);
            expect(visual.nodes.find(node => node.id === item?.id)?.status).toBe("optional");
          }
        } else {
          units.set(row.sku, (units.get(row.sku) ?? 0) + row.qty);
        }
      }
      for (const [sku, count] of units) {
        const parts = sku === "EX-70-H2" ? [`${sku} TX`, `${sku} RX`] : [sku];
        for (const part of parts) expect(devices.filter(node => node.sku === part), part).toHaveLength(count);
      }
      for (const kind of ["source", "display"] as const) {
        const count = rows.filter(row => row.sku.startsWith(`BY-OTHERS-${kind.toUpperCase()}-`))
          .reduce((total, row) => total + row.qty, 0);
        const endpoints = devices.filter(node => node.kind === kind);
        expect(endpoints).toHaveLength(count);
        for (const node of endpoints) {
          expect(model.connections.some(c => c.from === node.id || c.to === node.id), node.label).toBe(true);
        }
      }
      expect(drawing.connections).toHaveLength(model.connections.length);
      expect(devices.some(node => node.id === "transport-core")).toBe(false);
      expect(model.warnings.filter(w => w.severity === "blocker" || w.title === "HDBaseT connection between non-standard endpoints")).toEqual([]);
    });
  }

  it("keeps independent preview off the bridge's single programme output", () => {
    const template = roomTemplates.find(t => t.id === "broadcast-interview-production-studio")!;
    const { technicalSchematic: model } = buildTemplateVisualDiagram(template, template.bom);
    const bridge = model.nodes.find(n => n.sku === "CAM-0402-NDI-BRG")!;
    expect(model.connections.filter(c => c.from === bridge.id && c.signal === "video")).toHaveLength(1);
    expect(model.connections.find(c => c.fromPort === "PREVIEW HDMI OUT")?.from).toMatch(/production-switcher$/);
    const edited = template.bom.filter(row => row.sku !== "BY-OTHERS-PRODUCTION-SWITCHER");
    const missing = buildTemplateVisualDiagram(template, edited).technicalSchematic;
    expect(missing.warnings.some(w => w.severity === "blocker" && /preview/.test(w.message))).toBe(true);
  });
});
