import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test("platform root opens only the operator entry @a11y", async ({ page }) => {
  await page.route("**/api/v1/auth/tokens/refresh", (route) =>
    route.fulfill({
      status: 401,
      headers: {
        "Access-Control-Allow-Origin": "http://admin.localhost:5175",
        "Access-Control-Allow-Credentials": "true",
      },
      json: {
        error: {
          code: "AUTH.SESSION_REQUIRED",
          message: "Sign in to continue.",
          retryable: false,
        },
        meta: { requestId: "synthetic-signed-out" },
      },
    }),
  );
  await page.goto("/");
  await expect(page).toHaveURL("http://admin.localhost:5175/platform/login");
  await expect(page).toHaveTitle("Platform console · RESQ Nepal");
  await expect(
    page.getByRole("heading", { name: "Platform console" }),
  ).toBeVisible();
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(
    violations.filter(
      ({ impact }) => impact === "serious" || impact === "critical",
    ),
  ).toEqual([]);
});

test("hospital paths and one-time links on the admin host never redirect", async ({
  page,
}) => {
  for (const path of ["/dashboard", "/offers", "/onboarding", "/onboarding/"]) {
    const response = await page.goto(path);
    expect(response?.status()).toBe(404);
    expect(await response?.headerValue("location")).toBeNull();
    expect(response?.headers()["referrer-policy"]).toBe("no-referrer");
  }
});

test("hospital and forged forwarded hosts cannot enter the standalone platform", async ({
  request,
}) => {
  for (const host of ["city-care.localhost:5175", "untrusted.example:5175"]) {
    for (const path of ["/platform", "/.well-known/resq-console"]) {
      const response = await request.get(`http://127.0.0.1:5175${path}`, {
        headers: {
          Host: host,
          "X-Forwarded-Host": "admin.localhost:5175",
          "X-Resq-Surface": "platform",
        },
        maxRedirects: 0,
      });
      expect(response.status()).toBe(404);
      // biome-ignore lint/complexity/useLiteralKeys: Headers exposes an index signature.
      expect(response.headers()["location"]).toBeUndefined();
      expect(response.headers()["cache-control"]).toBe("private, no-store");
    }
  }
});
