import { expect, test } from "@playwright/test";

test("mutating API requests need a CSRF token and the installed fetch wrapper supplies it", async ({ page, request, baseURL }) => {
  const raw = await request.post("/api/wingman/auth/logout");
  expect(raw.status()).toBe(403);
  expect((await raw.json()).error).toMatch(/CSRF token/);

  await page.goto(`${baseURL}/wingman`, { waitUntil: "networkidle" });
  const throughAppFetch = await page.evaluate(async () => {
    const response = await fetch("/api/wingman/auth/logout", { method: "POST" });
    return response.status;
  });
  expect(throughAppFetch).toBe(200);
});
