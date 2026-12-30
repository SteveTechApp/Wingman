import { expect, test, type APIRequestContext, type BrowserContext } from "@playwright/test";

async function csrfToken(request: APIRequestContext) {
  const response = await request.get("/api/csrf");
  expect(response.status()).toBe(200);
  return (await response.json()).token as string;
}

async function authCookies(context: BrowserContext) {
  const cookies = await context.cookies();
  return {
    session: cookies.find((cookie) => cookie.name === "wingman_session")?.value ?? "",
    csrf: cookies.find((cookie) => cookie.name === "wingman_csrf")?.value ?? "",
  };
}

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
  const cookiesAfterLogout = await page.evaluate(() => document.cookie);
  expect(cookiesAfterLogout).not.toContain("wingman_csrf=");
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

test("signup and login rotate auth cookies, reject the old session, and allow the next wrapped write", async ({ page, context, baseURL }) => {
  await context.addCookies([{ name: "wingman_csrf", value: "stale-csrf-token", url: baseURL }]);
  await page.goto(`${baseURL}/wingman`, { waitUntil: "networkidle" });

  const password = "correct horse battery staple";
  const email = `csrf-rotate-${Date.now()}-${Math.random().toString(16).slice(2)}@example.com`;
  const signup = await page.evaluate(async ({ accountEmail, accountPassword }) => {
    const response = await fetch("/api/wingman/auth/signup", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "CSRF Rotation",
        company: "Test Lab",
        email: accountEmail,
        password: accountPassword,
      }),
    });
    const cookie = document.cookie.match(/(?:^|;\s*)wingman_csrf=([^;]+)/)?.[1] ?? "";
    return { status: response.status, csrf: decodeURIComponent(cookie) };
  }, { accountEmail: email, accountPassword: password });

  expect(signup.status).toBe(200);
  expect(signup.csrf).toMatch(/^[a-f0-9]{64}$/);
  expect(signup.csrf).not.toBe("stale-csrf-token");
  const signupCookies = await context.cookies();
  const oldSession = signupCookies.find((cookie) => cookie.name === "wingman_session")?.value ?? "";
  expect(oldSession).toBeTruthy();

  const login = await page.evaluate(async ({ accountEmail, accountPassword }) => {
    const response = await fetch("/api/wingman/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: accountEmail, password: accountPassword }),
    });
    const cookie = document.cookie.match(/(?:^|;\s*)wingman_csrf=([^;]+)/)?.[1] ?? "";
    return { status: response.status, csrf: decodeURIComponent(cookie) };
  }, { accountEmail: email, accountPassword: password });

  expect(login.status).toBe(200);
  expect(login.csrf).toMatch(/^[a-f0-9]{64}$/);
  expect(login.csrf).not.toBe(signup.csrf);
  const loginSession = (await context.cookies()).find((cookie) => cookie.name === "wingman_session")?.value ?? "";
  expect(loginSession).toBeTruthy();
  expect(loginSession).not.toBe(oldSession);

  const oldSessionStatus = await page.evaluate(async (token) => {
    const response = await fetch("/api/wingman/auth/session", {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    });
    return response.status;
  }, oldSession);
  expect(oldSessionStatus).toBe(401);

  const writeStatus = await page.evaluate(async () => {
    const response = await fetch("/api/wingman/auth/logout", { method: "POST" });
    return response.status;
  });
  expect(writeStatus).toBe(200);
});

test("dev sign-in rotates both auth cookies, rejects the old session, and logout clears both cookies", async ({ context }) => {
  const signedOutToken = await csrfToken(context.request);
  expect(signedOutToken).toBeTruthy();

  const first = await context.request.post("/api/wingman/auth/dev-session", {
    headers: { "X-CSRF-Token": signedOutToken },
  });
  expect(first.status()).toBe(200);
  const firstCookies = await authCookies(context);
  expect(firstCookies.session).toBeTruthy();
  expect(firstCookies.csrf).toMatch(/^[a-f0-9]{64}$/);

  const second = await context.request.post("/api/wingman/auth/dev-session", {
    headers: { "X-CSRF-Token": firstCookies.csrf },
  });
  expect(second.status()).toBe(200);
  const secondCookies = await authCookies(context);
  expect(secondCookies.session).toBeTruthy();
  expect(secondCookies.session).not.toBe(firstCookies.session);
  expect(secondCookies.csrf).toMatch(/^[a-f0-9]{64}$/);
  expect(secondCookies.csrf).not.toBe(firstCookies.csrf);

  const oldSessionResponse = await context.request.get("/api/wingman/auth/session", {
    headers: { Authorization: `Bearer ${firstCookies.session}` },
  });
  expect(oldSessionResponse.status()).toBe(401);

  const logout = await context.request.post("/api/wingman/auth/logout", {
    headers: { "X-CSRF-Token": secondCookies.csrf },
  });
  expect(logout.status()).toBe(200);
  const afterLogout = await authCookies(context);
  expect(afterLogout.session).toBe("");
  expect(afterLogout.csrf).toBe("");
});

test("accepting an invitation rotates both auth cookies and rejects the old invited session", async ({ context, request, baseURL }) => {
  const suffix = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const password = "correct horse battery staple";
  const ownerEmail = `csrf-owner-${suffix}@example.com`;
  const invitedEmail = `csrf-invited-${suffix}@example.com`;

  const ownerInitialCsrf = await csrfToken(request);
  const ownerSignup = await request.post("/api/wingman/auth/signup", {
    headers: { "X-CSRF-Token": ownerInitialCsrf },
    data: { name: "CSRF Owner", company: "Test Lab", email: ownerEmail, password },
  });
  expect(ownerSignup.status()).toBe(200);
  const ownerCsrf = await csrfToken(request);
  expect(ownerCsrf).toMatch(/^[a-f0-9]{64}$/);

  const invitationResponse = await request.post("/api/wingman/workspace/invitations", {
    headers: { "X-CSRF-Token": ownerCsrf },
    data: { email: invitedEmail, role: "customer" },
  });
  expect(invitationResponse.status()).toBe(200);
  const invitation = await invitationResponse.json();
  const inviteToken = new URL(invitation.invitation.acceptUrl, baseURL).searchParams.get("token") ?? "";
  expect(inviteToken).toBeTruthy();

  const invitedInitialCsrf = await csrfToken(context.request);
  const invitedSignup = await context.request.post("/api/wingman/auth/signup", {
    headers: { "X-CSRF-Token": invitedInitialCsrf },
    data: { name: "CSRF Invited", company: "Invited Lab", email: invitedEmail, password },
  });
  expect(invitedSignup.status()).toBe(200);
  const beforeAccept = await authCookies(context);
  expect(beforeAccept.session).toBeTruthy();
  expect(beforeAccept.csrf).toMatch(/^[a-f0-9]{64}$/);

  const accept = await context.request.post("/api/wingman/invitations/accept", {
    headers: { "X-CSRF-Token": beforeAccept.csrf },
    data: { token: inviteToken, password },
  });
  expect(accept.status()).toBe(200);
  const afterAccept = await authCookies(context);
  expect(afterAccept.session).toBeTruthy();
  expect(afterAccept.session).not.toBe(beforeAccept.session);
  expect(afterAccept.csrf).toMatch(/^[a-f0-9]{64}$/);
  expect(afterAccept.csrf).not.toBe(beforeAccept.csrf);

  const oldSessionResponse = await context.request.get("/api/wingman/auth/session", {
    headers: { Authorization: `Bearer ${beforeAccept.session}` },
  });
  expect(oldSessionResponse.status()).toBe(401);
});
