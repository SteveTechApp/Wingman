import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { TechnicalSchematic } from "./TechnicalSchematic";
import { buildHdbasetPresentationSchematic } from "../lib/schematic/hdbasetPresentationSchematic";
import { buildWingmanSchematic } from "../lib/schematic/wingmanSchematicEngine";
import { templateBomToSchematicBrief } from "../lib/schematic/templateBomToSchematicBrief";
import { roomTemplates } from "../lib/roomTemplates";
import { downloadBlob } from "../lib/downloadBlob";
vi.mock("../lib/downloadBlob",()=>({downloadBlob:vi.fn()}));
vi.mock("./DiagramViewport",()=>({DiagramViewport:({children,actions}:{children:React.ReactNode;actions:React.ReactNode})=><div>{actions}{children}</div>}));
const model=buildHdbasetPresentationSchematic({title:"School hall",products:[{sku:"SW-130-TX-UK"},{sku:"RX-700"}],sources:[{label:"PC HDMI"}],displays:[{label:"Projector"}]})!;
describe("technical drawing output",()=>{
  it("exports a self-contained SVG with named ports and the receiver in the path",async()=>{
    render(<TechnicalSchematic model={model}/>);
    fireEvent.click(screen.getByRole("button",{name:"Export SVG"}));
    const blob=vi.mocked(downloadBlob).mock.calls.at(-1)![0];
    const xml=await new Promise<string>(resolve=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result));reader.readAsText(blob);});
    expect(blob.type).toBe("image/svg+xml");
    expect(xml).toContain("RX-700");
    expect(xml).toContain("HDBT IN");
    expect(xml).toContain("CABLE / CONNECTION SCHEDULE");
    expect(xml).not.toContain("foreignObject");
    expect(new DOMParser().parseFromString(xml,"image/svg+xml").querySelector("parsererror")).toBeNull();
  });
  it("saves the same technical sheet to a project as a portable SVG data URL",async()=>{
    const save=vi.fn(); render(<TechnicalSchematic model={model} onSaveAsset={save}/>);
    fireEvent.click(screen.getByRole("button",{name:"Save to project"}));
    await waitFor(()=>expect(save).toHaveBeenCalledOnce());
    expect(save.mock.calls[0][0].svg).toMatch(/^data:image\/svg\+xml;base64,/);
    expect(save.mock.calls[0][0].width).toBeGreaterThan(1000);
  });
  it("keys the stadium switch ports once and retains their full names in the exported schedule", async () => {
    const template = roomTemplates.find(item => item.id === "hospitality-stadium-concourse-vip-nhd500")!;
    const stadium = buildWingmanSchematic(templateBomToSchematicBrief(template, template.bom));
    const sw = stadium.nodes.find(node => node.kind === "network-switch")!;
    const { container } = render(<TechnicalSchematic model={stadium}/>);
    const switchBlock = container.querySelector(`[data-device-id="${sw.id}"]`)!;
    const ports = [...switchBlock.querySelectorAll("[data-port-side]")];
    expect(ports.length).toBeGreaterThan(70);
    expect(switchBlock.querySelectorAll('[data-port-side="left"]').length).toBeGreaterThan(1);
    expect(switchBlock.querySelectorAll('[data-port-side="right"]').length).toBeGreaterThan(1);
    const unconfirmed = ports.filter(port => port.querySelector("title")?.textContent?.endsWith("(confirm copper or fibre)"));
    expect(unconfirmed.length).toBeGreaterThan(0);
    for (const port of unconfirmed) {
      expect(port.querySelector("text")?.textContent).toMatch(/^Port \d+ \*$/);
    }
    expect([...switchBlock.querySelectorAll("text")].filter(node => node.textContent === "* Confirm copper or fibre")).toHaveLength(1);
    expect(screen.getAllByText("* Confirm copper or fibre", { exact: true })).toHaveLength(2);
    expect(screen.getAllByText("AV LAN *", { exact: true }).length).toBeGreaterThan(1);
    fireEvent.click(screen.getByRole("button", { name: "Export SVG" }));
    const blob = vi.mocked(downloadBlob).mock.calls.at(-1)![0];
    const xml = await new Promise<string>(resolve => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.readAsText(blob);
    });
    const svg = new DOMParser().parseFromString(xml, "image/svg+xml");
    const fullPort = unconfirmed[0].querySelector("title")!.textContent!;
    expect([...svg.querySelectorAll("text")].some(node => node.textContent?.includes(`[${fullPort}]`))).toBe(true);
    expect(svg.querySelector('[aria-label="Drawing legend"]')).not.toBeNull();
  });
});
