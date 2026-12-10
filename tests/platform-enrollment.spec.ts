import { expect, type Page, test } from "@playwright/test";

const userId = "20000000-0000-4000-8000-000000000001";
const sessionId = "20000000-0000-4000-8000-000000000002";
const factorId = "20000000-0000-4000-8000-000000000003";
const syntheticKey = "synthetic-one-time-enrollment-key";
const future = () => new Date(Date.now() + 600_000).toISOString();

async function fixture(page: Page) {
  const calls: string[] = [];
  await page.route("**/api/v1/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace("/api/v1", "");
    const headers = {
      "Access-Control-Allow-Origin": "http://admin.localhost:5175",
      "Access-Control-Allow-Credentials": "true",
      "Access-Control-Allow-Headers":
        "Authorization, Content-Type, Idempotency-Key, If-Match",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    };
    if (request.method() === "OPTIONS")
      return route.fulfill({ status: 204, headers });
    calls.push(path);
    const tokens = {
      userId,
      sessionId,
      accessToken: "synthetic-in-memory",
      accessTokenExpiresAt: future(),
      assurance: "AAL2",
    };
    let data: unknown = { items: [], nextCursor: null };
    if (path === "/auth/tokens/refresh" || path.endsWith("/verification"))
      data = tokens;
    if (path === "/me")
      data = {
        id: userId,
        status: "ACTIVE",
        assurance: "AAL2",
        assuranceExpiresAt: future(),
      };
    if (path === "/me/access-contexts")
      data = {
        tenantAssignments: [],
        authorityGrants: [
          {
            grantId: factorId,
            level: "PLATFORM",
            purpose: "Synthetic enrollment verification",
            expiresAt: future(),
            permissionCodes: [],
            nationalScope: true,
            geographicUnitIds: [],
            resourceClasses: [],
            allowsPii: false,
            allowsDocumentContent: false,
            allowsExport: false,
            allowsIntervention: false,
          },
        ],
      };
    if (path === "/me/notification-preferences")
      data = {
        bookingUpdates: true,
        tripUpdates: true,
        supportUpdates: true,
        marketing: false,
        version: 1,
      };
    if (path === "/me/mfa/totp-enrollments")
      data = {
        factorId,
        sharedSecret: syntheticKey,
        provisioningUri: "otpauth://totp/RESQ?secret=synthetic",
        expiresAt: new Date(Date.now() + 2000).toISOString(),
      };
    return route.fulfill({
      headers,
      json: { data, meta: { requestId: "synthetic-enrollment" } },
    });
  });
  return calls;
}

test("expired enrollment removes its secret and provides a fresh start", async ({
  page,
}) => {
  await page.clock.install();
  const calls = await fixture(page);
  await page.goto("/platform/profile");
  await page
    .getByRole("button", { name: "Start authenticator enrollment" })
    .click();
  await expect(page.getByText(syntheticKey, { exact: true })).toBeVisible();
  await page.clock.fastForward(3000);
  await expect(page.getByText(syntheticKey, { exact: true })).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Copy setup key" }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Verify enrollment" }),
  ).toHaveCount(0);
  await expect(
    page.getByText(
      "Enrollment expired or was cleared. Start a new enrollment to continue.",
    ),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Start authenticator enrollment" }),
  ).toBeEnabled();
  expect(calls.filter((path) => path.endsWith("/verification"))).toHaveLength(
    0,
  );
});

test("successful enrollment clears its secret without replaying the ceremony", async ({
  page,
}) => {
  await page.clock.install();
  const calls = await fixture(page);
  await page.goto("/platform/profile");
  await page
    .getByRole("button", { name: "Start authenticator enrollment" })
    .click();
  await expect(page.getByText(syntheticKey, { exact: true })).toBeVisible();
  await page.getByLabel("Authenticator code", { exact: true }).fill("123456");
  await page.getByRole("button", { name: "Verify enrollment" }).click();
  await expect(
    page.getByText(
      "Authenticator enrolled. This session now has AAL2 assurance.",
    ),
  ).toBeVisible();
  await expect(page.getByText(syntheticKey, { exact: true })).toHaveCount(0);
  expect(calls.filter((path) => path.endsWith("/verification"))).toHaveLength(
    1,
  );
  expect(
    calls.filter((path) => path === "/me/mfa/totp-enrollments"),
  ).toHaveLength(1);
});
