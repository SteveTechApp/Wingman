import { wallFeedNetworkFits, wallLedProcessorInputCount, wallWindowsPerDisplay } from "./wallFeedCapabilities";
import {
  wallDisplayFeeds, wallPanelCount, wallPanelRangeText, wallUsesNetworkHdDisplayGroups,
  type WallOption, type WallRequirements,
} from "./videowallOptions";
import { wallPhysicalSize } from "./wallPhysicalSize";
import type { WallTransportLink, WallTransportPlan } from "./videowallTransport";

type BuildStage = {
  title: string;
  detail: string;
  via?: string;
  kind?: "network" | "processor" | "wall";
};

type InstallationStep = { title: string; detail: string };

type WallBuild = {
  variant: string;
  title: string;
  description: string;
  stages: BuildStage[];
  installation: InstallationStep[];
  reference: { title: string; url: string };
};

const lcdReference = { title: "Samsung LCD wall and daisy-chain example", url: "https://www.samsung.com/za/business/smart-signage/video-wall/vhr-r-lh55vhrrbgbxen/" };
const ledReference = { title: "NovaStar processor and cabinet signal paths", url: "https://oss.novastar.tech/uploads/2025/06/VX1000-All-in-One-Controller-User-Manual-V1.5.0.pdf#page=12" };

const lcdMounting: InstallationStep = {
  title: "Mount and power the panels",
  detail: "Set out the rows, columns and orientation. Confirm the display mounts, substrate and service clearance. Align the bezels and allow a power connection and cable relief at every panel.",
};

function stageEquipment(option: WallOption | null | undefined, pattern: RegExp): string | undefined {
  const item = option?.equipment.find(unit => pattern.test(unit.sku));
  return item?.sku;
}

function upstream(r: WallRequirements, option: WallOption | null | undefined) {
  const path = r.feedPath;
  const id = option?.id;
  const direct = id === "lcd-tile-input" || id === "led-processor-inputs" ||
    (!id && (path === "lcd-tile-input" || path === "led-processor-inputs"));
  const network = id ? id.startsWith("nhd") : path !== undefined && !wallFeedNetworkFits(path, "none");
  const externalMultiview = id === "nhd500-multiview" || (!id && path === "nhd500-multiview");
  const dedicatedLcd = id === "sw-0204-vw" || id === "sw-0206-vw";
  const stages: BuildStage[] = [{ title: r.sources === 1 ? "Source" : "Sources", detail: `${r.sources} available` }];
  if (network) {
    const receiver = stageEquipment(option, /-(RX|TRXF?)$/);
    const windows = r.layout === "independent" ? wallWindowsPerDisplay(r) : r.windows;
    const receiverComposes = windows > 1 && !externalMultiview && wallLedProcessorInputCount(r) <= 1 &&
      (id === "nhd150" || id === "nhd600" || path === "nhd150" || path === "nhd600" || path === "multiview-per-panel");
    stages.push(
      { title: "AVoIP encoders", detail: stageEquipment(option, /-(TX|TRXF?)$/) ?? "Encode the source video", via: "Source leads" },
      { title: "Managed AV switch", detail: r.network === "10g" || id === "nhd600" ? "10GbE AV network" : "1GbE AV network", via: "AV network", kind: "network" },
      { title: "AVoIP receivers", detail: [receiver, receiverComposes ? "Compose each HDMI picture" : "Decode the selected feeds"].filter(Boolean).join(" · "), via: "AV network" },
    );
    if (externalMultiview) stages.push({ title: "HDMI multiviewer", detail: "NHD-0401-MV", via: "Decoded HDMI", kind: "processor" });
  } else if (!direct) {
    const matrix = id?.startsWith("mx-") || (!id && (path === "scaling-switch" || path === "matrix-per-panel" || path === "scl-multiview"));
    const multiview = id === "hdmi-multiview" || (!id && path === "nhd0401");
    stages.push({
      title: dedicatedLcd ? "LCD wall processor" : matrix ? "Matrix switch" : multiview ? "HDMI multiviewer" : "Upstream connection",
      detail: option?.equipment[0]?.sku ?? "Confirm the sending device",
      via: "Source leads",
      kind: "processor",
    });
  }
  return { stages, direct, network, dedicatedLcd };
}

function lcdBuild(r: WallRequirements, feed: ReturnType<typeof upstream>): WallBuild {
  const panels = wallPanelCount(r);
  const array = `${r.columns} × ${r.rows} array · ${panels} panels`;
  const stages = [...feed.stages];
  if (r.application === "lcd-loop" || r.application === "lcd-grouped") {
    const groups = r.application === "lcd-grouped" ? wallDisplayFeeds(r) : [];
    const grouped = groups.length > 0;
    const heads = grouped ? groups.length : 1;
    const loopHops = panels - heads;
    stages.push({ title: grouped ? `${heads} group ${heads === 1 ? "feed" : "feeds"}` : "First LCD panel", detail: grouped
      ? groups.slice(0, 3).map(group => wallPanelRangeText(group.panels)).join(" · ") + (groups.length > 3 ? " · more in the cable schedule" : "")
      : loopHops ? "Start of the display chain" : array,
      via: "Video feed", kind: grouped || loopHops ? undefined : "wall" });
    if (loopHops > 0) stages.push({
      title: "LCD panels",
      detail: `${array} · ${loopHops} panel-to-panel ${loopHops === 1 ? "link" : "links"}`,
      via: "Display loop-out",
      kind: "wall",
    });
    else if (grouped) stages.push({ title: "LCD panels", detail: array, via: "HDMI lead per group", kind: "wall" });
    return {
      variant: grouped ? "lcd-physical-groups" : feed.direct ? "lcd-tiled-direct" : "lcd-tiled-prepared",
      title: grouped ? "LCD wall with separate group feeds" : feed.direct ? "LCD wall tiled from a direct source" : "LCD wall tiled from one prepared picture",
      description: grouped
        ? "Each group starts with a separate output. Panels within a looped group tile that group’s feed."
        : loopHops > 0
          ? "One video feed enters the first LCD. Each panel takes its assigned part of the picture in tile mode."
          : "One video feed enters the LCD. The same connection supplies the first panel when the design expands to an array.",
      stages,
      installation: [
        lcdMounting,
        { title: "Cable the display chain", detail: grouped
          ? "Label each head feed and the panel order in its own group. Keep the loop links within that group and survey the head runs separately."
          : "Measure the feed to the first display and each panel hop separately. Match the loop input and output connectors to the display model." },
        { title: "Commission tile mode", detail: "Confirm the model’s loop interface, chain depth and timing against the cable schedule’s planning basis. Set the tile positions and bezel compensation, then check the seams and last panel in each chain." },
      ],
      reference: lcdReference,
    };
  }

  const groups = wallUsesNetworkHdDisplayGroups(r);
  const multi = wallWindowsPerDisplay(r) > 1;
  stages.push({ title: "LCD panels", detail: array, via: feed.network ? "HDMI lead per receiver" : "Separate runs to panels", kind: "wall" });
  return {
    variant: feed.dedicatedLcd ? "lcd-processor-outputs" : groups ? "lcd-network-presets" : multi ? "lcd-panel-multiview"
      : feed.network ? "lcd-independent-network" : "lcd-independent-local",
    title: feed.dedicatedLcd ? "LCD wall with a dedicated wall processor" : groups ? "LCD wall with NetworkHD display presets"
      : multi ? "LCD wall with multiview on each panel" : feed.network ? "LCD wall with a network receiver per panel" : "LCD wall with a separate feed per panel",
    description: feed.dedicatedLcd
      ? "The wall processor crops the selected picture into separate outputs. Each LCD receives its assigned slice."
      : groups ? "Each LCD has its own receiver and HDMI lead. Group presets can route to individual panels or show a tiled picture where the endpoints support it."
      : multi ? `Each LCD receives a separately composed picture with ${wallWindowsPerDisplay(r)} windows from its own receiver.`
      : `The design uses ${panels} individually fed panels. Each output can carry the source assigned to that panel with compatible routing equipment.`,
    stages,
    installation: [
      lcdMounting,
      { title: "Label each panel’s feed", detail: feed.network
        ? "Record the switch port, receiver and panel together. Survey the receiver’s network channel and its short HDMI lead as separate runs. Check switch capacity, uplinks and receiver power."
        : "Record which output lands at each panel. Check cable reach and any extender requirements for each run, and record the connector at both ends." },
      { title: "Verify the picture at each panel", detail: feed.dedicatedLcd
        ? "Check the selected processor’s output count and supported array. Assign the crops to their correct panels and align content across the bezels."
        : groups ? "Recall the individual and grouped presets. Confirm model and firmware support for the required crops, orientation and bezel behaviour."
        : multi ? "Verify source assignments and layout recall at every receiver. Check concurrent stream bandwidth with all required windows active."
        : "Switch each required source to its intended panel. Confirm output timing, EDID and control at the display." },
    ],
    reference: feed.dedicatedLcd
      ? { title: "WyreStorm dedicated LCD wall processors", url: "https://www.wyrestorm.com/blog/sw-0204-vw-sw-0206-vw/" }
      : feed.network ? { title: "WyreStorm NetworkHD system design", url: "https://www.wyrestorm.com/networkhd-technical-reference-guide/" }
        : lcdReference,
  };
}

function ledBuild(r: WallRequirements, option: WallOption | null | undefined, feed: ReturnType<typeof upstream>): WallBuild {
  const inputs = wallLedProcessorInputCount(r, option?.id === "led-processor-inputs" ? "led-processor-inputs" : r.feedPath);
  const multi = inputs > 1;
  const compose = multi && r.windows > 1;
  return {
    variant: compose ? "led-processor-multiview" : multi ? "led-processor-switching" : feed.direct ? "led-direct" : "led-prepared-canvas",
    title: compose ? "LED wall with composition at the processor" : multi ? "LED wall with source switching at the processor"
      : feed.direct ? "LED wall fed directly from one source" : "LED wall fed with one prepared picture",
    description: compose
      ? `The processor receives ${inputs} separate HDMI feeds and places them on one cabinet canvas. Verify simultaneous input and layer support for the required layout.`
      : multi ? `The processor receives ${inputs} separate HDMI feeds and shows one selected picture across the wall.`
      : feed.direct ? "One source sends a picture to the LED processor. The processor maps it onto the cabinets."
        : "The upstream system sends one picture to the LED processor. Any required source composition happens upstream of that input.",
    stages: [
      ...feed.stages,
      { title: "LED processor", detail: `${inputs} HDMI ${inputs === 1 ? "input" : "inputs"} in use`, via: inputs === 1 ? "HDMI feed" : "Separate HDMI feeds", kind: "processor" },
      { title: "LED cabinets", detail: `${r.ledCanvasWidth} × ${r.ledCanvasHeight} canvas`, via: "Supplier cabinet data links", kind: "wall" },
    ],
    installation: [
      { title: "Set out the cabinet structure", detail: "Use the supplier’s cabinet and mounting drawings. Confirm the cabinet grid, load, fixings, alignment, ventilation, and front or rear service access." },
      { title: "Plan power and cabinet data", detail: "Record circuits and power distribution separately from video. Use the supplier’s processor output map to wire receiving cards and cabinet links. Check port pixel capacity, cable medium and any redundancy runs." },
      { title: "Commission the processor and canvas", detail: multi
        ? "Test timing and switching on every used HDMI input. Verify the simultaneous windows required by the brief, then test the receiving-card map, cabinet calibration and any failover."
        : "Verify the accepted HDMI timing and scaling on the exact processor. Test the receiving-card map and calibration across the full cabinet canvas." },
    ],
    reference: ledReference,
  };
}

/** Derive the build reading from the same wall and selected equipment as the cable schedule. */
export function wallConstruction(r: WallRequirements, option?: WallOption | null) {
  if (r.application === "projection") return null;
  const feed = upstream(r, option);
  const build = r.application === "led" ? ledBuild(r, option, feed) : lcdBuild(r, feed);
  return { ...build, size: wallPhysicalSize(r).text };
}

/** Keep the example runs tied to the actual plan, including changed cable choices. */
export function wallConstructionExampleRuns(plan: WallTransportPlan): WallTransportLink[] {
  const runs = plan.allLinks.filter(run => run.signalPath);
  const loop = runs.find(run => run.cable.includes("loop-through"));
  const examples = [runs.find(run => run.group === "source"), runs.find(run => run.id.startsWith("multiview-input-")),
    runs.find(run => run.group === "display" && run !== loop), loop];
  return [...new Set(examples.flatMap(run => run ? [run] : []))];
}
