import { analyzeRequirementsText, type RequirementAnalysis } from "./requirementsParser";

type ConversationDirection = {
  readback: string;
  questions: string[];
  position: string;
};

const applicationDirections: Record<RequirementAnalysis["system"], ConversationDirection> = {
  presentation: {
    readback: "It sounds like the room needs an easy way for people to share their screens.",
    questions: ["Should guests connect wirelessly, by cable, or both?", "Do guests also need to use the room camera and microphones for calls?"],
    position: "Start with WyreStorm presentation switching or wireless sharing. Confirm the laptop connections, display feeds and USB needs to narrow the choice.",
  },
  meeting: {
    readback: "It sounds like the room needs a simpler way to share content or join calls.",
    questions: ["Do people join from a room system or their own laptop?", "Which camera, microphone and display should the call use?"],
    position: "Discuss WyreStorm room AV and USB connectivity around the device that hosts the call. Confirm the call platform, USB peripherals and laptop inputs before choosing equipment.",
  },
  capture: {
    readback: "It sounds like a camera feed needs to reach a call, recorder, stream or display.",
    questions: ["Where must the camera picture go?", "What output does each camera provide, and do you need to show several feeds together?"],
    position: "Look at WyreStorm cameras, bridging or distribution based on the feed destination and camera interface. Confirm the end-to-end format and any live delay limits.",
  },
  routing: {
    readback: "It sounds like several devices need to feed one or more screens.",
    questions: ["Should the screens show the same source, choose different sources, or show several sources together?", "Where are the sources and screens, and how far are the cable runs?"],
    position: "Ask how the screens need to behave. WyreStorm switching, distribution, NetworkHD and multiview solve different parts of that brief.",
  },
  wall: {
    readback: "It sounds like the customer wants to use several screens or cabinets as a video wall.",
    questions: ["Should it show one full-wall picture, several windows, or different content on each screen?", "What are the panel layout, combined picture size and existing processor inputs?"],
    position: "Use the WyreStorm wall workflow to qualify switching, composition or one decoder per display. Confirm how the wall is fed and how standard content should fit its shape.",
  },
  unknown: {
    readback: "I’d ask the customer to describe what they want to see or do in the room.",
    questions: ["What should be showing at the same time, and on which screens?", "What equipment is already installed, and what is difficult about using it today?"],
    position: "Once the outcome is clear, narrow the WyreStorm options by routing, distance and connections.",
  },
};

const mirroredDirection: ConversationDirection = {
  readback: "It sounds like all the screens should show the same picture.",
  questions: ["Will staff ever switch to another source?", "How far away is the furthest display?"],
  position: "Start with WyreStorm HDMI distribution for a shared picture. Add source switching if staff need to choose among several inputs, and qualify each display run.",
};

const independentDirection: ConversationDirection = {
  readback: "It sounds like each screen or zone should be able to choose its own source.",
  questions: ["How many sources and independently routed screens are needed?", "Are they in one rack or spread across rooms?"],
  position: "Compare a WyreStorm matrix for fixed routing with NetworkHD for a distributed or expandable system. Size inputs and display feeds independently.",
};

const multiviewDirection: ConversationDirection = {
  readback: "It sounds like several sources need to be visible together on one output.",
  questions: ["How many windows are needed at the same time?", "What device receives the combined picture, and what shape should the windows be?"],
  position: "Consider WyreStorm multiview. Confirm the number of windows, source format and layout controls before choosing a processor or decoder.",
};

const extensionDirection: ConversationDirection = {
  readback: "It sounds like an existing signal needs to reach equipment further away.",
  questions: ["What is the installed cable length and cable type?", "What video format, USB or control signals need to travel on that run?"],
  position: "Look for a WyreStorm extender that supports the actual timing, cable and services together. Confirm both ends of the link.",
};

export function coachCustomerRequest(notes: string) {
  const analysis = analyzeRequirementsText(notes);
  const routingNotes = notes.split(/[.!?;\n]+/).filter(part => !/\b(?:don't|do not|no need|without|never)\b/i.test(part)).join(". ");
  const shared = /\b(?:same (?:picture|source|content)|mirror (?:one|the|each))\b/i.test(routingNotes);
  const independent = /\b(?:different (?:picture|sources?|content)|independent(?:ly)? (?:routes?|routing|routed)|any source to any display)\b/i.test(routingNotes);
  const together = /\b(?:multiview|side.by.side|(?:see|show|watch) [^.?!]{0,36}(?:sources?|feeds?|cameras?|windows?) [^.?!]{0,30}(?:at once|together|at the same time))\b/i.test(routingNotes);
  const extension = /\b(?:extender|extend (?:the |an? )?(?:hdmi|usb|video)|run hdmi)\b/i.test(notes);
  const routing = analysis.system === "unknown" || analysis.system === "routing" || analysis.system === "wall";
  const cues = [shared ? mirroredDirection : undefined, independent ? independentDirection : undefined, together ? multiviewDirection : undefined].filter(Boolean);
  const direction = routing && cues.length === 1 ? cues[0]!
    : routing && cues.length > 1 ? applicationDirections.routing
    : analysis.system === "unknown" && extension ? extensionDirection
    : analysis.system === "unknown" && analysis.requirements.some(item => item.includes("position(s)")) ? applicationDirections.routing
    : applicationDirections[analysis.system];
  return { ...direction, facts: analysis.requirements.slice(0, 4) };
}
