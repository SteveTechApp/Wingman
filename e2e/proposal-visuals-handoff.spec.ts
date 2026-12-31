import { expect, test } from "@playwright/test";

test("opens and reloads the emergency briefing room block diagram", async ({ page }) => {
  const pageErrors: string[] = [];
  page.on("pageerror", error => pageErrors.push(error.message));

  await page.goto("/wingman/templates/government-emergency-briefing-room-networkhd500");
  await page.getByRole("tab", { name: "Drawings", exact: true }).click();
  await page.getByRole("button", { name: "Save & open Proposal Visuals" }).click();
  await expect(page).toHaveURL(/\/proposal-visuals\?.*mode=block-diagram.*visual-step=preview/);
  await expect(page.locator(".react-flow")).toBeVisible();
  await expect(page.locator(".react-flow__node").filter({ hasText: "BY-OTHERS-SOURCE-1" })).toHaveCount(0);
  const equipment = page.locator(".react-flow__node").filter({ hasText: "MX-0808-KIT-V2" });
  await expect(equipment).toBeVisible();
  // Fit-to-view scales the entire diagram down on phones. Check that a rep
  // can zoom back in to read equipment without losing the diagram.
  if ((page.viewportSize()?.width ?? 0) < 600) {
    const zoom = page.getByRole("button", { name: "Zoom In", exact: true });
    for (let step = 0; step < 3; step++) {
      const width = (await equipment.boundingBox())!.width;
      await zoom.click();
      await expect.poll(async () => (await equipment.boundingBox())?.width ?? 0).toBeGreaterThan(width);
    }
  }
  await expect.poll(async () => (await equipment.boundingBox())?.width ?? 0).toBeGreaterThan(100);
  await expect(page.getByText(/Equipment outside the signal path/)).toBeVisible();

  await page.reload();
  await expect(page.locator(".react-flow")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Something went wrong" })).toHaveCount(0);
  expect(pageErrors).toEqual([]);
});
