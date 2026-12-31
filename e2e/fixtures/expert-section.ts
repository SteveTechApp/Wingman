import { expect, type Page } from "@playwright/test";

export async function openExpertSection(page: Page, name: RegExp) {
  const survey = page.getByTestId("discovery-expert-builder");
  const menu = survey.getByRole("combobox", { name: "Survey section", exact: true });
  const button = survey.getByTestId("discovery-room-sections").getByRole("button", { name });
  await expect(menu.or(button)).toBeVisible();
  if (await menu.isVisible()) {
    const option = menu.getByRole("option", { name });
    await menu.selectOption({ label: await option.innerText() });
  } else {
    await button.click();
  }
}
