import { expect, test } from "@playwright/test";

test("reviews open schematic items and opens their editors", async ({ page }) => {
  await page.goto("/wingman/templates/corporate-boardroom-networkhd500");
  const drawings = page.getByRole("tab", { name: "Drawings", exact: true });
  await drawings.click();

  const schematic = page.getByRole("img", { name: /^Technical AV schematic for/ });
  const review = page.getByRole("button", { name: /^Review open items/ });
  const panel = page.getByRole("region", { name: "Schematic open items" });
  const unresolvedEquipment = "Display/projector mounts and structural fixings";

  await expect(schematic).toBeVisible();
  const allowances = schematic.locator('g[aria-label="Equipment and delivery allowances"]');
  await expect(allowances).toContainText(unresolvedEquipment);
  await expect(allowances).toContainText("Optional · SYN-KEY10");
  await expect(schematic.locator("[data-device-id]").filter({ hasText: /SYN-KEY10|structural fixings/ })).toHaveCount(0);
  await expect(schematic).not.toContainText(/UNRESOLVED EQUIPMENT|DESIGN NOTES \/ OPEN ITEMS|PORT TBD/);
  await expect(review).toHaveAttribute("aria-expanded", "false");
  await expect(panel).toBeHidden();

  await review.click();
  await expect(review).toHaveAttribute("aria-expanded", "true");
  await expect(panel).toBeVisible();
  await expect(panel.getByRole("heading", { name: "Equipment and delivery scope" })).toBeVisible();
  await expect(panel.getByText(unresolvedEquipment, { exact: false })).toBeVisible();
  await expect(panel.getByRole("heading", { name: "Connections to verify" })).toBeVisible();
  await expect(panel.getByRole("heading", { name: "Design checks" })).toBeVisible();

  await panel.getByRole("button", { name: "Edit equipment and services" }).click();
  await expect(page.getByRole("tab", { name: "Room design", exact: true })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByLabel("Room design step")).toHaveValue("schedule");

  await drawings.click();
  await review.click();
  await panel.getByRole("button", { name: "Review room connections" }).click();
  await expect(page).toHaveURL(/\/wingman\/discovery\?routeReview=1$/);
  await expect(page.getByTestId("discovery-room-wizard")).toHaveAttribute("data-room-wizard-stage", "equipment");
});
