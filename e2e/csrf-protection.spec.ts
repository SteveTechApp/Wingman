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

test("fetch wrapper refetches a rotated CSRF token and retries the write once", async ({ page, baseURL }) => {
  await page.goto(`${baseURL}/wingman`, { waitUntil: "networkidle" });

  const firstStatus = await page.evaluate(async () => {
    const response = await fetch("/api/wingman/auth/logout", { method: "POST" });
    return response.status;
  });
  expect(firstStatus).toBe(200);

  await page.evaluate(() => {
    document.cookie = "wingman_csrf=rotated-by-another-tab; path=/";
  });

  const csrfRequests: string[] = [];
  const logoutStatuses: number[] = [];
  page.on("request", (request) => {
    if (request.method() === "GET" && new URL(request.url()).pathname === "/api/csrf") {
      csrfRequests.push(request.url());
    }
  });
  page.on("response", (response) => {
    if (new URL(response.url()).pathname === "/api/wingman/auth/logout") {
      logoutStatuses.push(response.status());
    }
  });

  const retriedStatus = await page.evaluate(async () => {
    const response = await fetch("/api/wingman/auth/logout", { method: "POST" });
    return response.status;
  });

  expect(retriedStatus).toBe(200);
  expect(logoutStatuses).toEqual([403, 200]);
  expect(csrfRequests).toHaveLength(1);
});

test("login, signup, and mutating requests reject cross-origin or cross-site requests but allow same-origin sign-in", async ({ page, request, baseURL }) => {
  const login = await request.post("/api/wingman/auth/login", {
    headers: { Origin: "https://evil.example" },
    data: { email: "nobody@example.com", password: "wrong-password" },
  });
  expect(login.status()).toBe(403);
  expect((await login.json()).error).toMatch(/origin/i);

  const signup = await request.post("/api/wingman/auth/signup", {
    headers: { Origin: "https://evil.example" },
    data: { name: "Attacker", company: "Evil", email: "evil@example.com", password: "wrong-password" },
  });
  expect(signup.status()).toBe(403);
  expect((await signup.json()).error).toMatch(/origin/i);

  for (const [path, data] of [
    ["/api/wingman/auth/login", { email: "nobody@example.com", password: "wrong-password" }],
    ["/api/wingman/auth/signup", { name: "Attacker", company: "Evil", email: "evil@example.com", password: "wrong-password" }],
  ] as const) {
    const crossSiteAuth = await request.post(path, {
      headers: { "Sec-Fetch-Site": "cross-site" },
      data,
    });
    expect(crossSiteAuth.status(), path).toBe(403);
    expect((await crossSiteAuth.json()).error).toMatch(/cross-site/i);
  }

  const csrfResponse = await request.get("/api/csrf");
  expect(csrfResponse.status()).toBe(200);
  const { token } = await csrfResponse.json();
  const crossSiteWrite = await request.post("/api/wingman/auth/logout", {
    headers: { "Sec-Fetch-Site": "cross-site", "X-CSRF-Token": token },
  });
  expect(crossSiteWrite.status()).toBe(403);
  expect((await crossSiteWrite.json()).error).toMatch(/cross-site/i);

  await page.goto(`${baseURL}/wingman`, { waitUntil: "networkidle" });
  const sameOriginStatus = await page.evaluate(async () => {
    const response = await fetch("/api/wingman/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "nobody@example.com", password: "wrong-password" }),
    });
    return response.status;
  });
  expect(sameOriginStatus).toBe(401);
});
