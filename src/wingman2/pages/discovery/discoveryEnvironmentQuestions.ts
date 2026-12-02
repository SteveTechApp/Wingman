import type { DiscoveryAnswers, DiscoveryQuestion } from "./discoveryTypes";

type QuestionCopy = {
  question: string;
  prompt: string;
  capturePlaceholder?: string;
};

const copyByEnvironment: Record<string, Record<string, QuestionCopy>> = {
  "hospitality/sports": {
    scale: {
      question: "Which areas of the bar or venue need AV?",
      prompt: "Choose the coverage across the venue. We’ll capture the number of screens and the cable routes separately.",
      capturePlaceholder: "Example: Main bar, dining area and outdoor terrace. The kitchen is outside the AV scope.",
    },
    "primary-display": {
      question: "What is the main viewing arrangement?",
      prompt: "Choose the main screen, projector or video wall if there is one. For several TVs with equal priority, choose another arrangement and describe it.",
    },
    displays: {
      question: "How many screen feeds does the venue need?",
      prompt: "Count TVs and projector feeds across all areas. Count a video wall as one feed if a single processor receives its picture.",
      capturePlaceholder: "Example: Six bar TVs, two dining-area TVs and one terrace TV.",
    },
    "display-behaviour": {
      question: "Which screens need to show different matches or channels?",
      prompt: "Decide whether every screen shows the same picture or staff need to change the programme by screen or area.",
    },
    "audio-zones": {
      question: "Which areas need separate sound or volume?",
      prompt: "For example, the bar might play match commentary while the dining area plays background music.",
    },
    control: {
      question: "How should staff control the screens and sound?",
      prompt: "Think about changing channels, adjusting each area’s volume and recalling match-day settings.",
    },
    "network-path": {
      question: "How should video reach screens across the venue?",
      prompt: "Choose whether the video stays on direct AV cable routes or uses an AV network. Confirm any network provision with whoever manages it.",
    },
  },
  "education/lecture": {
    "source-device-workflows": {
      question: "What must connect at the lectern or elsewhere in the theatre?",
      prompt: "Add items such as the teaching PC, guest laptop sockets and visualiser separately. Cameras have their own question.",
    },
    "repeater-displays": {
      question: "Which extra screens help people follow the lecture?",
      prompt: "Count screens for the lecturer, the back rows and any overflow rooms if they need to repeat the main picture.",
    },
  },
  "venues/auditorium": {
    "repeater-displays": {
      question: "Which extra screens support the audience or presenters?",
      prompt: "Count stage confidence screens, extra audience screens and any screens in overflow areas that repeat the main picture.",
    },
  },
  "residential/living": {
    control: {
      question: "How should people at home choose what to watch or listen to?",
      prompt: "Consider an existing remote, automatic switching or one control for the TV and sound system.",
    },
  },
};

export function isSportsVenue(answers: DiscoveryAnswers): boolean {
  return answers.market === "hospitality" && answers.environment === "sports";
}

export function discoveryEnvironmentQuestion(step: DiscoveryQuestion, answers: DiscoveryAnswers): DiscoveryQuestion {
  const copy = copyByEnvironment[`${answers.market}/${answers.environment}`]?.[step.id];
  if (step.id === "scale") {
    const sports = isSportsVenue(answers) || (!answers.environment || answers.environment === "custom-room") && answers.opportunity === "hospitality";
    const scaleCopy = sports ? copyByEnvironment["hospitality/sports"].scale : copy;
    const genericSingleRoom = ["single-small-room", "single-large-room"];
    const hasSavedRoomScale = genericSingleRoom.includes(String(answers.scale));
    const options = step.options.filter(option => option.value !== "single-room" || option.value === answers.scale).filter(option => sports
      ? genericSingleRoom.includes(option.value) ? option.value === answers.scale : option.value !== "single-venue-area" || !hasSavedRoomScale
      : option.value !== "single-venue-area" || option.value === answers.scale);
    return {
      ...step,
      ...(scaleCopy && { ...scaleCopy, shortLabel: "Venue coverage", contextualCopy: true as const }),
      options: sports ? options.map(option => {
        if (option.value === "multi-room") return { ...option, label: "Several viewing areas", help: "For example, bar, dining and terrace areas." };
        if (option.value === "building-wide") return { ...option, label: "Across the venue or several floors", help: "Screens spread across much of the venue." };
        if (option.value === "unknown-scale") return { ...option, label: "Coverage to confirm", help: "Record the areas you know about and continue." };
        if (genericSingleRoom.includes(option.value)) return { ...option, label: "One viewing area", help: undefined };
        return option;
      }) : options,
    };
  }
  return copy ? { ...step, ...copy, contextualCopy: true } : step;
}
