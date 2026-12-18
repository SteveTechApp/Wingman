import { describe, expect, it } from "vitest";
import { roomTemplates } from "./roomTemplates";
import { createDeploymentTemplate, type ScheduleItem } from "./roomTemplateDeployment";
import { compileTemplateApplicationProposal } from "./proposalCompiler";
import { templateBomToSchematicBrief } from "./schematic/templateBomToSchematicBrief";
import { getCustomRoomTemplates, saveRoomTemplateCopy } from "./customRoomTemplates";

describe("complete deployment concepts", () => {
  // The whole-room completion layers (docs/AV_COMPLETE_ROOM_DESIGN_REFERENCE.md):
  // an authored completion block must emit labelled design notes plus the
  // corresponding BY-OTHERS allowance rows, and absence must change nothing.
  it("emits whole-room guidance rows and notes only for populated completion blocks", () => {
    const base = {
      id: "completion-test", name: "Completion Test", vertical: "Corporate",
      space: "A 9m × 6m test room with two displays and a controlled ceiling.",
      construction: "Assume reinforced display walls, an accessible suspended ceiling and controlled daylight.",
      occupancy: "12–16 people",
      activity: "Presenters share content and join calls using the room system.",
      transport: "matrix4" as const,
      sources: [["Room PC HDMI output", 1, "credenza"]] as ScheduleItem[],
      outputs: [["75-inch front display", 2, "front wall"]] as ScheduleItem[],
      speakers: 0,
      microphones: 0,
      audio: {
        approach: "silent" as const,
        experience: "No audio system is included.",
        zones: [],
        microphones: "No room reinforcement microphones are included.",
        processing: "No audio processing is included.",
        connectivity: "No audio connectivity is included.",
        dante: false,
        aec: false,
        programmeFeeds: 0,
        routing: "No audio routing is included.",
      },
      rationale: "One source and two mirrored outputs need a fixed matrix and nothing more.",
      alternative: "A switcher and splitter could replace the matrix for a single shared picture.",
      constraints: ["Confirm display cable lengths by survey."],
    };

    const plain = createDeploymentTemplate(base);
    expect(plain.designNotes.some((note) => note.label === "Image size and reading distance")).toBe(false);
    expect(plain.bom.some((r) => r.sku === "BY-OTHERS-ASSISTIVE-LISTENING")).toBe(false);

    const complete = createDeploymentTemplate({
      ...base,
      completion: {
        humanFactors: { farthestViewerMetres: 9, contentClass: "adm", speechPrivacy: true },
        controlExperience: { operator: "facilitator", scheduling: true, monitoring: "24-7-noc" },
        environment: { rt60Target: "≤0.6 s", illuminationControls: true, rackThermal: "forced" },
        assurance: { warrantyTier: "on-site-nbd", sparesHeld: "one spare endpoint and PSU per 10", trainingAudience: "the facilitator team" },
        compliance: { assistiveListening: "required", lifeSafetyAudioPriority: true, informationClassification: "Internal — approved feeds only" },
      },
    });

    const noteLabels = complete.designNotes.map((note) => note.label);
    for (const label of [
      "Image size and reading distance",
      "Speech privacy",
      "Who operates this room",
      "Room scheduling",
      "Monitoring and response",
      "Reverberation target",
      "Rack thermal design",
      "Warranty and support tier",
      "Training",
      "Assistive listening",
      "Life-safety audio priority",
      "Information classification",
    ]) {
      expect(noteLabels, label).toContain(label);
    }
    const completionSkus = [
      "BY-OTHERS-SOUND-MASKING",
      "BY-OTHERS-SCHEDULING-PANEL",
      "BY-OTHERS-MONITORING-NOC",
      "BY-OTHERS-LIGHTING-INTERFACE",
      "BY-OTHERS-SPARES",
      "BY-OTHERS-ASSISTIVE-LISTENING",
      "BY-OTHERS-VA-PAGING-INTERFACE",
    ];
    for (const sku of completionSkus) {
      const scope = complete.bom.find((r) => r.sku === sku);
      expect(scope, sku).toMatchObject({ type: "Validate", status: "validate", owner: "integrator" });
      expect(scope!.qty).toBeGreaterThan(0);
    }
    // Completion rows must not collide with the base manifest ids.
    expect(new Set(complete.bom.map((r) => r.id)).size).toBe(complete.bom.length);
    // The DISCAS note carries the measured distance and content class.
    const discas = complete.designNotes.find((note) => note.label === "Image size and reading distance")!;
    expect(discas.description).toContain("9 m");
    expect(discas.description).toContain("analytical decision-making");
  });

  it("gives every design a physical environment, explicit I/O and a complete editable system scope", () => {
    expect(roomTemplates.length).toBeGreaterThanOrEqual(59);
    expect(new Set(roomTemplates.map((t) => t.id)).size).toBe(roomTemplates.length);
    for (const template of roomTemplates) {
      const c = template.concept!;
      expect(c.statement, template.id).toContain("Assumed setting:");
      expect(c.environment.length).toBeGreaterThan(50);
      expect(c.construction.length).toBeGreaterThan(50);
      expect(c.rationale.length).toBeGreaterThan(60);
      expect(c.sourceCount).toBe(c.sources.reduce((n, row) => n + row[1], 0));
      expect(c.outputCount).toBe(c.outputs.reduce((n, row) => n + row[1], 0));
      expect(new Set(template.bom.map((row) => row.id)).size).toBe(template.bom.length);
      for (const sku of ["MOUNTS", "ROOM-CONTROL", "POWER-RACK", "SIGNAL-CABLING", "SERVICE-FIRST-FIX", "SERVICE-SECOND-FIX", "SERVICE-RACK-BUILD", "SERVICE-COMMISSIONING", "SERVICE-DRAWINGS"]) {
        const scope = template.bom.find((r) => r.sku === `BY-OTHERS-${sku}`);
        expect(scope, `${template.id}: ${sku}`).toMatchObject({ type: "Validate", status: "validate", owner: "integrator" });
      }
      expect(template.bom.every((row) => Number.isInteger(row.qty) && row.qty > 0)).toBe(true);
    }
  });
  it("sizes bounded matrices and retains NHD only with an authored distribution case", () => {
    for (const template of roomTemplates) {
      const c = template.concept!;
      const limit = c.transport === "matrix4" ? 4 : c.transport === "matrix8" ? 8 : c.transport === "hybrid" ? 6 : 0;
      if (limit) {
        expect(c.outputCount, template.id).toBeLessThanOrEqual(limit);
        expect(c.sourceCount, template.id).toBeLessThanOrEqual(c.transport === "hybrid" ? 8 : limit);
        expect(template.bom.some((r) => r.sku.startsWith("NHD-")), template.id).toBe(false);
      }
      if (c.transport.startsWith("nhd")) {
        const sources = template.bom.filter((r) => r.role === "Source encoder").reduce((n, r) => n + r.qty, 0);
        const outputs = template.bom.filter((r) => r.role === "Display decoder").reduce((n, r) => n + r.qty, 0);
        expect(sources).toBe(c.sourceCount); expect(outputs).toBe(c.outputCount);
        const switches = template.bom.find((r) => r.sku === "BY-OTHERS-AV-SWITCH")!;
        const usbEndpoints = c.transport === "nhd500" && c.capabilities.includes("uc") ? 2 : 0;
        expect(switches.qty * 24).toBeGreaterThanOrEqual(Math.ceil((sources + outputs + 3 + usbEndpoints) * 1.2));
        expect(template.bom.some((r) => r.sku === "BY-OTHERS-ROOM-CONTROL")).toBe(true);
      }
    }
    const boardroom = roomTemplates.find((t) => t.id === "corporate-boardroom-networkhd500")!;
    expect(boardroom.concept).toMatchObject({ transport: "matrix8", sourceCount: 8, outputCount: 2 });
    expect(boardroom.bom.filter((row) => row.sku.startsWith("BY-OTHERS-SOURCE-")).map(row => row.qty)).toEqual([2, 2, 2, 2]);
    expect(boardroom.bom.find((row) => row.sku === "MX-0808-KIT-V2")?.qty).toBe(1);
    expect(boardroom.bom.find((row) => row.role === "Remote source input extension")?.qty).toBe(2);
    expect(boardroom.bom.find((row) => row.sku === "BY-OTHERS-UC-HOST")?.qty).toBe(2);
    expect(boardroom.bom.find((row) => row.sku === "BY-OTHERS-USB-PATH")?.qty).toBe(2);
  });
  it("attributes compatible WyreStorm options to the room jobs that can use them", () => {
    const boardroom = roomTemplates.find((template) => template.id === "corporate-boardroom-networkhd500")!;
    expect(boardroom.bom.find((row) => row.sku === "CAM-210-PTZ")).toMatchObject({ type: "Optional", status: "optional", owner: "wyrestorm" });
    expect(boardroom.bom.find((row) => row.sku === "SW-640L-TX-W")).toMatchObject({ type: "Optional", owner: "wyrestorm" });
    expect(boardroom.bom.find((row) => row.sku === "APO-DG2")).toMatchObject({ type: "Optional", owner: "wyrestorm" });
    expect(boardroom.bom.find((row) => row.sku === "SYN-CTL-HUB")).toMatchObject({ type: "Optional", owner: "wyrestorm" });
    const networkHd = roomTemplates.find((template) => template.id === "hospitality-sports-bar-networkhd")!;
    expect(networkHd.bom.find((row) => row.sku === "BY-OTHERS-ROOM-CONTROL")?.notes)
      .toContain("free NetworkHD Touch App");
    expect(networkHd.bom.find((row) => row.sku === "BY-OTHERS-ROOM-CONTROL")?.notes)
      .toContain("third-party control system");
    expect(networkHd.bom.find((row) => row.sku === "SYN-TP10-B")?.notes).toContain("SYN-CTL-FL10");

    const worship = roomTemplates.find((template) => template.id === "hospitality-large-sportsbar-nhd500")!;
    expect(worship.bom.find((row) => row.sku === "NHD-500-DNT-TX")).toMatchObject({ qty: worship.concept!.sourceCount, owner: "wyrestorm" });
    expect(worship.bom.find((row) => row.sku === "NHD-500-E-RX")).toMatchObject({ qty: worship.concept!.outputCount });
    expect(worship.bom.find((row) => row.sku === "AMP-2120-DNT")).toMatchObject({ qty: 1, owner: "wyrestorm" });
    expect(worship.bom.some((row) => /speaker/i.test(row.sku) && row.owner === "wyrestorm")).toBe(false);

    const apollo = roomTemplates.find((template) => template.id === "corporate-huddle-apollo")!;
    expect(apollo.bom.find((row) => row.sku === "APO-DG2")).toMatchObject({ type: "Optional", owner: "wyrestorm" });
    expect(apollo.bom.find((row) => row.sku === "APO-SKY-MIC")).toMatchObject({ type: "Optional", owner: "wyrestorm" });
    expect(apollo.bom.some((row) => row.sku === "BY-OTHERS-USB-PATH")).toBe(false);
  });
  it("uses a presentation switcher core for the laptop-first boardroom", () => {
    const boardroom = roomTemplates.find((template) => template.id === "corporate-boardroom-laptop-first-matrix")!;
    expect(boardroom.bom.filter((row) => row.type === "Required" && !row.sku.startsWith("BY-OTHERS")).map((row) => row.sku))
      .toEqual(["MX-0402-MST-V2"]);
    for (const sku of ["MX-0404-HDMI", "EX-70-H2", "SW-220-TX-W", "SW-640L-TX-W"]) {
      expect(boardroom.bom.some((row) => row.sku === sku), sku).toBe(false);
    }
    expect(boardroom.architecture).toContain("MX-0402-MST-V2");
    expect(boardroom.concept?.architectureFamily).toBe("Presentation");
    expect(boardroom.architecture).toContain("two HDMI and two USB-C inputs");
    expect(boardroom.architecture).toContain("USB-C MST is display routing, not USB device switching");
    expect(boardroom.architecture).not.toContain("MX-0404-HDMI");
    const usbPath = boardroom.bom.find((row) => row.sku === "BY-OTHERS-USB-PATH");
    expect(usbPath?.notes).toMatch(/switches USB host data independently from video/i);
    expect(usbPath?.notes).toMatch(/USB-C MST is display routing, not USB device switching/i);
    expect(boardroom.bom.find((row) => row.sku === "SYN-TOUCH10-V3")?.notes).toContain("SYN-CTL-HUB");
    expect(boardroom.bom.find((row) => row.sku === "SYN-CTL-FL10")?.notes).toContain("SYN-TP10-B");
    const ppanel = boardroom.bom.find((row) => row.sku === "SYN-TP10-B");
    expect(ppanel).toMatchObject({ type: "Optional", owner: "wyrestorm" });
    expect(ppanel?.notes).toContain("SYN-CTL-FL10");
    for (const sku of ["SYN-KEY10", "SYN-TOUCH10-V3", "SYN-CTL-FL10", "SYN-CTL-HUB"]) {
      expect(boardroom.bom.find((row) => row.sku === sku), sku).toMatchObject({ type: "Optional", owner: "wyrestorm" });
    }
    expect(boardroom.bom.some((row) => row.sku === "APO-DG2")).toBe(false);
    const controlNote = boardroom.bom.find((row) => row.sku === "BY-OTHERS-ROOM-CONTROL")?.notes ?? "";
    expect(controlNote).toMatch(/SYN-KEY10/);
    expect(controlNote).toMatch(/SYN-TOUCH10-V3/);
    expect(controlNote).toMatch(/SYN-CTL-FL10/);
    expect(controlNote).toMatch(/SYN-TP10-B/);
    expect(controlNote).toMatch(/third-party control system/);
  });
  it("adds the NetworkHD 500 USB pair and microphone hub only to a matching UC room", () => {
    const design = createDeploymentTemplate({
      id: "nhd500-uc-audio-test", name: "NHD500 UC audio test", vertical: "Corporate",
      space: "A 10m × 8m conference room", construction: "Accessible ceiling, rack and containment.", occupancy: "12 people",
      activity: "Join a call and share room sources.", transport: "nhd500",
      sources: [["Room conferencing PC HDMI", 1, "rack"], ["Guest laptop HDMI", 1, "table"]],
      outputs: [["Front display", 1, "front wall"]], speakers: 0, microphones: 2, uc: "room",
      audio: { approach: "distributed", experience: "Two-way conferencing audio.", zones: [], microphones: "Two compatible ceiling microphones.", processing: "AEC and mixing.", connectivity: "USB to conferencing host; Dante source feed.", dante: true, aec: true, programmeFeeds: 1, routing: "Route the selected source." },
      rationale: "A distributed UC room needs routed AV and USB peripherals.", alternative: "Use a local matrix for fewer routes.", constraints: ["Confirm host placement."],
    });
    expect(design.bom.find((row) => row.sku === "NHD-USB-TRX")).toMatchObject({ qty: 2, owner: "wyrestorm", type: "Optional" });
    expect(design.bom.find((row) => row.sku === "COM-MIC-HUB")).toMatchObject({ owner: "wyrestorm", type: "Optional" });
    expect(design.bom.find((row) => row.sku === "CAM-210-PTZ")).toMatchObject({ owner: "wyrestorm", type: "Optional" });
    expect(design.bom.filter((row) => row.sku === "BY-OTHERS-AV-SWITCH")[0].notes).toContain("USB-over-IP endpoints");
  });
  it("describes an HDBaseT room from its own schedule instead of one generic display", () => {
    const hall = roomTemplates.find((t) => t.id === "education-school-hall-hdbaset-projector")!;
    expect(hall.architecture).toContain("then HDMI to the projector");
    expect(hall.architecture).not.toContain("USB touch return");

    const teaching = roomTemplates.find((t) => t.id === "education-classroom-hdbaset")!;
    expect(teaching.architecture).toContain("then HDMI to the display");
    expect(teaching.architecture).not.toContain("USB touch return");

    // The panel that annotates on its own touch surface keeps the return path.
    const interactive = roomTemplates.find((t) => t.id === "education-primary-classroom-interactive-panel")!;
    expect(interactive.architecture).toContain("then HDMI to the display. USB touch return uses the matched USB host/device path");

    // Without USB data the transmitter needs no particular receiver, so the
    // sentence and the receiver row both leave the choice to the cable run;
    // where USB travels with the picture the matched part is stated.
    const ALLOWED = "Any HDBaseT receiver suited to the cable run will do";
    expect(hall.architecture).toContain(ALLOWED);
    expect(teaching.architecture).toContain(ALLOWED);
    expect(interactive.architecture).not.toContain(ALLOWED);
    const receiverOf = (template: (typeof roomTemplates)[number]) => template.bom.find((row) => row.role === "Display receiver")?.description;
    expect(receiverOf(hall)).toBe("HDBaseT display receiver with power supply");
    expect(receiverOf(interactive)).toBe("Matched display receiver with power supply");

    // A video-only pod room is the same rule: laptops and displays, no USB data.
    const pods = roomTemplates.find((t) => t.id === "corporate-agile-collaboration-zone-networkhd500")!;
    expect(pods.architecture).toContain(ALLOWED);
    expect(receiverOf(pods)).toBe("HDBaseT display receiver with power supply");

    // The site assumption has to describe the audio the room schedules: front
    // column arrays, not a distributed ceiling system the design does not buy.
    expect(hall.concept!.construction).toContain("steerable front columns");
    expect(hall.concept!.construction).not.toContain("distributed ceiling system");
  });
  it("does not invent extra schematic screens from spare matrix ports", () => {
    const template = roomTemplates.find((t) => t.id === "corporate-boardroom-networkhd500")!;
    const brief = templateBomToSchematicBrief(template, template.bom);
    expect(brief.displays?.reduce((n, row) => n + (row.quantity ?? 1), 0)).toBe(2);
    expect(brief.sources?.map(row => row.quantity)).toEqual([2, 2, 2, 2]);
  });
  it("carries the concept and selected third-party supplier into the sales proposal", () => {
    const template = roomTemplates[0];
    const rows = template.bom.map((row) => row.sku === "BY-OTHERS-DISPLAY-1" ? { ...row, manufacturer: "Example Displays", model: "Panel 65", owner: "customer" } : row);
    const proposal = compileTemplateApplicationProposal(template, rows);
    expect(proposal.executiveSummary).toContain(template.concept!.statement);
    expect(proposal.solutionOverview).toContain(template.concept!.rationale);
    expect(proposal.verifiedDesignParameters).toEqual([]);
    expect(proposal.thirdPartyScope?.some((r) => r.description.includes("Example Displays · Panel 65") && r.responsibility === "customer")).toBe(true);
  });
  it("provides loaded audio circuits and a two-way AEC path wherever calls are included", () => {
    for (const template of roomTemplates) {
      const audio = template.concept!.audio!;
      expect(audio.experience.length, template.id).toBeGreaterThan(60);
      if (template.concept!.capabilities.includes("uc")) expect(audio.aec, template.id).toBe(true);
      for (const zone of audio.zones) {
        if (zone.topology === "100V") expect(zone.speakers * zone.tapWatts!, template.id).toBeLessThanOrEqual(zone.amplifierWatts * 0.8);
        if (zone.amplifierSku === "AMP-2120-DNT") expect(zone).toMatchObject({ topology: "100V", amplifierWatts: 240 });
      }
      expect(template.bom.some((r) => r.sku === "BY-OTHERS-AUDIO-DANTE-NETWORK")).toBe(audio.dante);
      if (audio.approach === "integrated" || audio.approach === "silent") expect(template.bom.some((r) => r.sku.startsWith("BY-OTHERS-AUDIO-AMPLIFIER"))).toBe(false);
      const proposal = compileTemplateApplicationProposal(template, template.bom);
      expect(proposal.solutionOverview).toContain(audio.experience);
      expect(proposal.technicalFacts.join(" ")).toContain(audio.connectivity);
      for (const specialist of audio.specialistSystems ?? []) {
        expect(template.bom.some((row) => row.description === specialist.name && row.qty === specialist.qty && row.sku.startsWith("BY-OTHERS") && row.type === "Validate" && row.status === "validate" && row.owner === "integrator"), template.id).toBe(true);
        expect(proposal.technicalFacts.join(" ")).toContain(specialist.reason);
      }
      if (audio.acousticTreatment) {
        expect(template.bom.find((row) => row.sku === "BY-OTHERS-AUDIO-ACOUSTIC-TREATMENT")).toMatchObject({ qty: 1, type: "Validate", status: "validate", owner: "integrator" });
        expect(proposal.technicalFacts.join(" ")).toContain(audio.acousticTreatment.reason);
      }
    }
  });
  it("retains authored concepts and completed supplier details when a custom copy is reloaded", () => {
    window.localStorage.clear();
    const template = roomTemplates[0];
    const rows = template.bom.map((row) => row.sku === "BY-OTHERS-DISPLAY-1" ? { ...row, manufacturer: "Example Displays", model: "Panel 65", owner: "customer" } : row);
    const saved = saveRoomTemplateCopy(template, rows);
    const reloaded = getCustomRoomTemplates().find((t) => t.id === saved.id)!;
    expect(reloaded.concept).toEqual(template.concept);
    expect(reloaded.bom.find((r) => r.sku === "BY-OTHERS-DISPLAY-1")).toMatchObject({ manufacturer: "Example Displays", model: "Panel 65", owner: "customer" });
    window.localStorage.clear();
  });
});
