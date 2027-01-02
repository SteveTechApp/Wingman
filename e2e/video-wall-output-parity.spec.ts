import { expect, test } from "@playwright/test";
import { defaultWallRequirements, type WallRequirements } from "../src/wingman2/lib/videowallOptions";
import { wallLinkToken } from "../src/wingman2/lib/wallLink";

const array: WallRequirements = {
  ...defaultWallRequirements,
  application: "lcd-direct",
  columns: 4,
  rows: 2,
  sources: 6,
  sourceResolution: "1080p",
  pictureGoal: "independent",
  layout: "independent",
};

const cases: {
  name: string;
  requirements: Partial<WallRequirements>;
  heading?: RegExp;
  eligible: string[];
  exclusive?: boolean;
}[] = [
  {
    name: "requires NetworkHD 600 for two sources per LCD output on 10GbE",
    requirements: { network: "10g", windowsPerDisplay: 2, feedPath: "multiview-per-panel", sourceLocation: "distributed" },
    heading: /NetworkHD 600/,
    eligible: ["nhd600"],
    exclusive: true,
  },
  {
    name: "rejects two sources per LCD output on 1GbE",
    requirements: { network: "1g", windowsPerDisplay: 2, feedPath: "multiview-per-panel", sourceLocation: "distributed" },
    eligible: [],
    exclusive: true,
  },
  {
    name: "allows compatible NetworkHD decoders for one source per LCD output",
    requirements: { network: "1g", windowsPerDisplay: 1, feedPath: "avoip-per-panel", sourceLocation: "distributed" },
    heading: /NetworkHD 500/,
    eligible: ["nhd120", "nhd500"],
  },
  {
    name: "allows a local scaling matrix for one source per LCD output",
    requirements: { network: "none", windowsPerDisplay: 1, feedPath: "matrix-per-panel", sourceLocation: "local" },
    heading: /MX-0812-SCL/,
    eligible: ["mx-0812-scl"],
  },
];

for (const { view, mode } of [
  { view: "Simplified", mode: "guided" },
  { view: "Expert", mode: "unguided" },
] as const) {
  for (const scenario of cases) {
    test(`${view} ${scenario.name}`, async ({ page }) => {
      await page.addInitScript(value => localStorage.setItem("wingman-ui-mode-v1", value), mode);
      const token = wallLinkToken({ ...array, ...scenario.requirements });
      await page.goto(`/wingman/videowall?${new URLSearchParams({ wall: token })}`);

      const simplified = mode === "guided";
      await expect(page.getByTestId(simplified ? "ui-mode-focused" : "ui-mode-expert"))
        .toHaveAttribute("aria-pressed", "true");
      await page.getByRole("button", {
        name: simplified ? "Continue to recommendation" : "Recommendation",
        exact: true,
      }).click();

      if (scenario.heading) {
        await expect(page.getByRole("heading", { name: scenario.heading }).first()).toBeVisible();
      } else {
        await expect(page.getByText(/No design fits your current requirements|No single WyreStorm design meets every answer/i).first())
          .toBeVisible();
        const study = page.getByRole("complementary", { name: "Provisional 1GbE multiview study" });
        await expect(study).toContainText("6 × NHD-120-TX encoders and 8 × NHD-150-RX receivers");
        await expect(study).toContainText("engineering review only");
      }

      if (simplified) {
        if (scenario.exclusive) await expect(page.getByRole("heading", { name: /NHD-150-RX/ })).toHaveCount(0);
        return;
      }

      await page.getByRole("button", { name: "Compare all options", exact: true }).click();
      const options = page.getByTestId("videowall-options");
      for (const id of scenario.eligible) {
        await expect(options.getByTestId(`videowall-option-${id}`)).toBeEnabled();
      }
      if (scenario.exclusive) {
        await expect(options.getByTestId("videowall-option-nhd150")).toBeDisabled();
        await expect(options.locator("button[data-testid^='videowall-option-']:enabled"))
          .toHaveCount(scenario.eligible.length);
      }
    });
  }
}
