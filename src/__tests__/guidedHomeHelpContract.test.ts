import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import userGuide from "../../docs/USER_GUIDE.md?raw";
import {
  GURU_ENTRY_NAME,
  HELP_CONTROL_ARIA_LABEL,
  HELP_CONTROL_LABEL,
  HELP_CONTROL_TITLE,
  NAVIGATION_CLOSE_LABEL,
  NAVIGATION_MENU_LABEL,
  NAVIGATION_OPEN_LABEL,
  SEE_ALL_PROJECTS_LABEL,
  helpSectionNavLabel,
} from "../wingman2/app/appLabels";
import {
  GUIDED_ROUTE_LABELS,
  SIMPLIFIED_DISCOVERY_LABEL,
  routeCatalogByKey,
} from "../wingman2/app/routeCatalog";
import { UI_MODE_PRESENTATION } from "../wingman2/data/uiMode";
import { parseGuide, type GuideBlock, type GuideInline } from "../wingman2/lib/guideMarkdown";
import { WALL_ENTRY_NAME } from "../wingman2/lib/wallEntry";

/**
 * The guide is what the in-app Help page prints, so its names for the guided
 * Home cards and the controls that open Help are rep-facing UI copy, not a
 * separate document that can drift. The app and these checks import the same
 * label constants, so renaming a card or a Help control fails before the stale
 * wording ships inside Help without matching any component markup.
 */

type GuideTableBlock = Extract<GuideBlock, { kind: "table" }>;
type GuidedLabelKey = keyof typeof GUIDED_ROUTE_LABELS;

function source(path: string) {
  return readFileSync(join(process.cwd(), path), "utf8");
}

/** The text runs in a guide section, in reading order. */
function collectSpans(blocks: readonly GuideBlock[]): GuideInline[] {
  const spans: GuideInline[] = [];
  const add = (items: readonly GuideInline[]) => spans.push(...items);

  for (const block of blocks) {
    if (block.kind === "heading") {
      spans.push({ text: block.text });
    } else if (block.kind === "paragraph") {
      add(block.spans);
    } else if (block.kind === "list") {
      for (const item of block.items) add(item);
    } else {
      for (const cell of block.head) add(cell);
      for (const row of block.rows) {
        for (const cell of row) add(cell);
      }
    }
  }

  return spans;
}

function inlineText(spans: readonly GuideInline[]) {
  return spans.map((span) => span.text).join("");
}

/** Plain guide text, with a break between blocks so phrases cannot span them. */
function blocksText(blocks: readonly GuideBlock[]): string {
  return blocks
    .map((block) => {
      if (block.kind === "heading") return block.text;
      if (block.kind === "paragraph") return inlineText(block.spans);
      if (block.kind === "list") return block.items.map((item) => `- ${inlineText(item)}`).join("\n");
      return [
        ...block.head.map((cell) => inlineText(cell)),
        ...block.rows.map((row) => row.map((cell) => inlineText(cell)).join(" | ")),
      ].join("\n");
    })
    .join("\n");
}

function sectionByLabel(guide: ReturnType<typeof parseGuide>, text: string) {
  const section = guide.sections.find((entry) => entry.label.includes(text));
  if (!section) throw new Error(`USER_GUIDE.md is missing its ${text} section.`);
  return section;
}

function hasBoldSpan(blocks: readonly GuideBlock[], label: string) {
  return collectSpans(blocks).some((span) => span.bold && span.text === label);
}

/**
 * Reads a guided Home card title as the app owns it.
 *
 * The four routed cards print the shared `GUIDED_ROUTE_LABELS` constants, the
 * wall card prints `WALL_ENTRY_NAME`, and the discovery card uses the alias
 * `SIMPLIFIED_DISCOVERY_LABEL`. A literal title in the card list fails here
 * instead of becoming a second copy the guide check cannot see.
 */
function guidedCardLabel(token: string): string {
  if (token === "SIMPLIFIED_DISCOVERY_LABEL") return SIMPLIFIED_DISCOVERY_LABEL;
  if (token === "WALL_ENTRY_NAME") return WALL_ENTRY_NAME;

  const guidedKey = token.match(/^GUIDED_ROUTE_LABELS\.([A-Za-z]+)$/)?.[1];
  if (guidedKey && guidedKey in GUIDED_ROUTE_LABELS) {
    return GUIDED_ROUTE_LABELS[guidedKey as GuidedLabelKey];
  }

  throw new Error(`Guided Home card title must use an app label constant, got: ${token}`);
}

describe("guided Home and Help wording contract", () => {
  it("keeps the guided Home cards on app labels and the guide's Home table in step", () => {
    const guide = parseGuide(userGuide);
    const home = guide.sections.find((section) => section.label === "Home");
    expect(home, "the guide must have a Home section").toBeDefined();

    const dashboard = source("src/wingman2/components/GuidedDashboard.tsx");
    const journeyTokens = [...dashboard.matchAll(/^\s*title:\s*([^,\n]+),\s*$/gm)].map((match) =>
      match[1].trim(),
    );
    const journeyLabels = journeyTokens.map(guidedCardLabel);
    expect(journeyLabels).toEqual([
      GUIDED_ROUTE_LABELS.discovery,
      GUIDED_ROUTE_LABELS.compare,
      GUIDED_ROUTE_LABELS.ingest,
      GUIDED_ROUTE_LABELS.productFinder,
      WALL_ENTRY_NAME,
    ]);

    const cardTable = home!.blocks.find((block): block is GuideTableBlock => block.kind === "table");
    expect(cardTable, "the Home section should keep its card table").toBeDefined();
    const guideCards = cardTable!.rows.map((row) => inlineText(row[0]));
    expect(guideCards, "USER_GUIDE.md Home cards should match the guided Home cards").toEqual([
      ...journeyLabels,
      GURU_ENTRY_NAME,
    ]);

    const homeText = blocksText(home!.blocks);
    expect(homeText).toContain(UI_MODE_PRESENTATION.guided.label);
    expect(homeText).toContain(UI_MODE_PRESENTATION.unguided.label);
    expect(
      hasBoldSpan(home!.blocks, SEE_ALL_PROJECTS_LABEL),
      "the guide should name the guided Home projects link",
    ).toBe(true);

    const discoverySection = sectionByLabel(guide, "Start with the room");
    expect(
      hasBoldSpan(discoverySection.blocks, GUIDED_ROUTE_LABELS.discovery),
      "the discovery instructions should print the guided Home discovery label",
    ).toBe(true);
    const productsSection = sectionByLabel(guide, "Products and recommendations");
    expect(
      hasBoldSpan(productsSection.blocks, GUIDED_ROUTE_LABELS.productFinder),
      "the product instructions should print the guided Home product finder label",
    ).toBe(true);
    const guruSection = sectionByLabel(guide, "Learn, glossary and the Guru");
    expect(hasBoldSpan(guruSection.blocks, GURU_ENTRY_NAME), "the Guru section should print the guided Home Guru label").toBe(
      true,
    );
    expect(blocksText(guruSection.blocks)).toContain(`${GURU_ENTRY_NAME} row under the workspace`);
    expect(guide.sections.some((section) => section.label === GUIDED_ROUTE_LABELS.ingest)).toBe(true);
    expect(guide.sections.some((section) => section.label === WALL_ENTRY_NAME)).toBe(true);
  });

  it("ties the guide's Help wording to the shell's Help and navigation control names", () => {
    expect(HELP_CONTROL_LABEL).toBe(routeCatalogByKey.help.label);
    expect(HELP_CONTROL_LABEL).toBe(routeCatalogByKey.help.navLabel);
    const describedTitle = `${HELP_CONTROL_TITLE.charAt(0).toLowerCase()}${HELP_CONTROL_TITLE.slice(1)}`;
    expect(HELP_CONTROL_ARIA_LABEL, "the Help link's accessible name should include its visible name and title").toBe(
      `${HELP_CONTROL_LABEL}: ${describedTitle}`,
    );

    expect(NAVIGATION_CLOSE_LABEL).toBe(`Close ${NAVIGATION_MENU_LABEL}`);
    expect(NAVIGATION_OPEN_LABEL).toBe(`Open ${NAVIGATION_MENU_LABEL}`);

    const guide = parseGuide(userGuide);
    const leadText = blocksText(guide.lead);
    expect(hasBoldSpan(guide.lead, HELP_CONTROL_LABEL)).toBe(true);
    const navWord = NAVIGATION_MENU_LABEL.split(/\s+/).at(-1)!.toLowerCase();
    expect(
      leadText.toLowerCase(),
      "the guide should say Help opens from the app's navigation menu",
    ).toContain(`open ${HELP_CONTROL_LABEL.toLowerCase()} from the ${navWord} menu`);

    expect(helpSectionNavLabel("previous", "Home")).toBe("Previous: Home");
    expect(helpSectionNavLabel("next", "Home")).toBe("Next: Home");
  });
});
