import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";

const userId = "10000000-0000-4000-8000-000000000001";
const sessionId = "10000000-0000-4000-8000-000000000002";
const grantId = "10000000-0000-4000-8000-000000000003";
const tenantId = "10000000-0000-4000-8000-000000000004";
const applicationId = "10000000-0000-4000-8000-000000000005";
const future = () => new Date(Date.now() + 600_000).toISOString();
const permissions = [
  "tenant.read",
  "tenant.manage",
  "tenant.provision",
  "tenant.branding.manage",
  "provider.read",
  "provider.review",
  "facility.read",
  "document.metadata.read",
  "document.content.read",
  "document.review",
  "ambulance.read",
  "driver.read",
  "booking.read",
  "trip.read",
  "tracking.read",
  "safety.incident.read",
  "support.ticket.read",
  "support.ticket.manage",
  "audit.read",
  "access.assignment.read",
];
const grant = (
  codes: string[],
  level: "PLATFORM" | "PROVINCE" = "PLATFORM",
) => ({
  grantId,
  level,
  purpose: "Synthetic UI state coverage",
  expiresAt: future(),
  permissionCodes: codes,
  nationalScope: level === "PLATFORM",
  geographicUnitIds: [],
  resourceClasses: ["tenant", "provider", "document"],
  allowsPii: false,
  allowsDocumentContent: false,
  allowsExport: false,
  allowsIntervention: false,
});
const summary = () => ({
  id: tenantId,
  legalName: "Synthetic Hospital Legal",
  displayName: "Synthetic Hospital",
  operatingStatus: "ACTIVE",
  slug: "synthetic-care",
  url: "http://synthetic-care.localhost:5175",
  provisioningStatus: "ACTIVE",
  version: 1,
});
const tenant = () => ({
  ...summary(),
  branding: { displayName: "Synthetic Hospital" },
  settings: {},
  provisioning: {
    dns: "PASSED",
    tls: "PASSED",
    app: "PASSED",
    lastCheckedAt: new Date().toISOString(),
    lastError: null,
  },
  facilitiesCount: 1,
  initialAdmin: null,
  pendingChange: null,
  provisionedAt: new Date().toISOString(),
  suspendedAt: null,
});
const application = () => ({
  id: applicationId,
  applicantUserId: tenantId,
  legalName: "Synthetic Provider Legal",
  displayName: "Synthetic Provider",
  registrationNumber: "SYNTHETIC",
  geographicUnitId: tenantId,
  facilityName: "Synthetic Hospital",
  facilityType: "HOSPITAL",
  publicPhone: null,
  status: "SUBMITTED",
  version: 1,
  submittedAt: new Date().toISOString(),
  decidedAt: null,
  tenantId: null,
  facilityId: null,
  recommendationReviewerUserId: null,
  decisionHistory: [],
});

async function apiFixture(
  page: Page,
  selectedGrant = grant(permissions),
  failure?: { code: string; status: number; path?: string },
  records: Record<string, unknown> = {},
) {
  const calls: {
    path: string;
    tenant: string | undefined;
    authority: string | undefined;
  }[] = [];
  await page.route("**/api/v1/**", async (route) => {
    const request = route.request();
    const headers = {
      "Access-Control-Allow-Origin": "http://admin.localhost:5175",
      "Access-Control-Allow-Credentials": "true",
      "Access-Control-Allow-Headers":
        "Authorization, Content-Type, X-Authority-Grant-Id, Idempotency-Key, If-Match",
      "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
    };
    if (request.method() === "OPTIONS")
      return route.fulfill({ status: 204, headers });
    const path = new URL(request.url()).pathname.slice("/api/v1".length);
    calls.push({
      path,
      tenant: request.headers()["x-tenant-id"],
      authority: request.headers()["x-authority-grant-id"],
    });
    const meta = { requestId: "synthetic-platform-state" };
    if (failure && path === (failure.path ?? "/authority/tenants"))
      return route.fulfill({
        status: failure.status,
        headers,
        json: {
          error: {
            code: failure.code,
            message: "The selected grant cannot load these records.",
            retryable: false,
          },
          meta,
        },
      });
    let data: unknown = { items: [], nextCursor: null };
    if (path === "/auth/tokens/refresh")
      data = {
        userId,
        sessionId,
        accessToken: "synthetic-in-memory",
        accessTokenExpiresAt: future(),
        assurance: "AAL2",
      };
    if (path === "/me")
      data = {
        id: userId,
        status: "ACTIVE",
        assurance: "AAL2",
        assuranceExpiresAt: future(),
      };
    if (path === "/me/access-contexts")
      data = { tenantAssignments: [], authorityGrants: [selectedGrant] };
    if (path === "/authority/tenants")
      data = { items: [summary()], nextCursor: null };
    if (path === `/authority/tenants/${tenantId}`) data = tenant();
    if (path === "/authority/provider-applications")
      data = { items: [application()], nextCursor: null };
    if (path === `/authority/provider-applications/${applicationId}`)
      data = application();
    if (Object.hasOwn(records, path)) data = records[path];
    return route.fulfill({ headers, json: { data, meta } });
  });
  return calls;
}

for (const kind of ["bookings", "trips", "safety-incidents"] as const) {
  test(`authority ${kind} detail is server-backed and read-only`, async ({
    page,
  }) => {
    const now = new Date().toISOString();
    const row = {
      id: applicationId,
      version: 1,
      createdAt: now,
      updatedAt: now,
      ...(kind === "bookings"
        ? {
            bookingReference: "SYNTHETIC-BOOKING",
            serviceCategory: "AMBULANCE",
            urgency: "URGENT",
            status: "SEARCHING",
            pickupGeographicUnitId: tenantId,
          }
        : kind === "trips"
          ? {
              bookingId: tenantId,
              tenantId,
              facilityId: tenantId,
              status: "COMPLETED",
            }
          : {
              incidentType: "SOS",
              severity: "HIGH",
              status: "OPEN",
              escalationTier: 1,
            }),
    };
    const calls = await apiFixture(page, grant(permissions), undefined, {
      [`/authority/${kind}`]: { items: [row], nextCursor: null },
      [`/authority/${kind}/${applicationId}`]: { ...row, version: 7 },
    });
    await page.goto(
      `/platform/operations?tab=${kind === "safety-incidents" ? "incidents" : kind}`,
    );
    await page
      .getByRole("button", { name: `View ${kind} ${applicationId}` })
      .click();
    const panel = page
      .getByRole("heading", { name: "Record detail", exact: true })
      .locator("..")
      .locator("..")
      .locator("..");
    await expect(panel).toContainText("7");
    const accessibility = await new AxeBuilder({ page }).analyze();
    expect(accessibility.violations).toEqual([]);
    await page.screenshot({
      path: test.info().outputPath(`${kind}-detail.png`),
      fullPage: true,
    });
    await expect(
      panel.getByRole("button", {
        name: /complete|cancel|acknowledge|resolve/i,
      }),
    ).toHaveCount(0);
    expect(calls).toContainEqual({
      path: `/authority/${kind}/${applicationId}`,
      authority: grantId,
      tenant: undefined,
    });
    await page.getByRole("button", { name: "Close record detail" }).click();
    await expect(
      page.getByRole("heading", { name: "Record detail", exact: true }),
    ).toHaveCount(0);
  });
}

test("document metadata detail uses the authority endpoint without exposing content", async ({
  page,
}) => {
  const row = {
    id: applicationId,
    subject: { type: "PROVIDER_APPLICATION", applicationId },
    documentType: "REGISTRATION",
    sizeBytes: 1024,
    declaredMimeType: "application/pdf",
    detectedMimeType: "application/pdf",
    uploadStatus: "READY",
    reviewStatus: "PENDING",
    expiresOn: null,
    version: 1,
  };
  const calls = await apiFixture(page, grant(permissions), undefined, {
    "/authority/documents": { items: [row], nextCursor: null },
    [`/authority/documents/${applicationId}`]: { ...row, version: 7 },
  });
  await page.goto("/platform/compliance");
  await page
    .getByRole("button", { name: `View document ${applicationId}` })
    .click();
  await expect(
    page.getByRole("heading", { name: "Document detail", exact: true }),
  ).toBeVisible();
  await expect(page.getByText("version 7", { exact: false })).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Open short-lived content" }),
  ).toHaveCount(0);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  expect(calls).toContainEqual({
    path: `/authority/documents/${applicationId}`,
    authority: grantId,
    tenant: undefined,
  });
});

for (const status of [403, 404]) {
  test(`record detail ${status} does not fall back to list data`, async ({
    page,
  }) => {
    const now = new Date().toISOString();
    await apiFixture(
      page,
      grant(permissions),
      {
        status,
        code: status === 403 ? "ACCESS.DENIED" : "RESOURCE.NOT_FOUND",
        path: `/authority/bookings/${applicationId}`,
      },
      {
        "/authority/bookings": {
          items: [
            {
              id: applicationId,
              version: 1,
              createdAt: now,
              updatedAt: now,
              bookingReference: "SYNTHETIC-BOOKING",
              serviceCategory: "AMBULANCE",
              urgency: "URGENT",
              status: "SEARCHING",
            },
          ],
          nextCursor: null,
        },
      },
    );
    await page.goto("/platform/operations");
    await page
      .getByRole("button", { name: `View bookings ${applicationId}` })
      .click();
    const panel = page
      .getByRole("heading", { name: "Record detail", exact: true })
      .locator("../../..");
    await expect(panel).toContainText("synthetic-platform-state");
    await expect(panel.locator("dl")).toHaveCount(0);
  });
}

test("platform feature screens preserve authority context and expose meaningful empty states", async ({
  page,
}) => {
  const calls = await apiFixture(page);
  for (const [path, heading, state] of [
    [
      "/platform/registry",
      "Providers and facilities",
      "No providers are visible to this grant.",
    ],
    [
      "/platform/compliance",
      "Compliance review",
      "No documents are visible to this grant.",
    ],
    [
      "/platform/support",
      "Support tickets",
      "No support tickets match this filter.",
    ],
    ["/platform/people", "People", "No people match this filter."],
    [
      "/platform/audit",
      "Authority audit trail",
      "No audit events match these filters.",
    ],
    [
      "/platform/operations",
      "Operations",
      "No bookings are visible to this grant.",
    ],
  ] as const) {
    await page.goto(path ?? "/platform");
    await expect(
      page.getByRole("heading", { name: heading, exact: true }),
    ).toBeVisible();
    await expect(page.getByText(state ?? "", { exact: true })).toBeVisible();
  }
  expect(
    calls
      .filter((call) => call.path.startsWith("/authority/"))
      .every((call) => call.authority === grantId && call.tenant === undefined),
  ).toBe(true);
  expect(calls.some((call) => call.path.startsWith("/tenant/"))).toBe(false);
});

test("development diagnostics show the selected grant and expiry without tokens", async ({
  page,
}) => {
  await apiFixture(page);
  await page.goto("/platform");
  await page.getByText("Workspace diagnostics", { exact: true }).click();
  const diagnostics = page
    .locator("details")
    .filter({ hasText: "Workspace diagnostics" });
  await expect(diagnostics).toContainText("admin.localhost:5175");
  await expect(diagnostics).toContainText("PLATFORM");
  await expect(diagnostics).toContainText("Access expiry");
  await expect(diagnostics).not.toContainText("synthetic-in-memory");
});

test("tenant list errors and server denials remain recoverable and show their request ID", async ({
  page,
}) => {
  await apiFixture(page, grant(permissions), {
    status: 403,
    code: "ACCESS.PERMISSION_DENIED",
  });
  await page.goto("/platform/tenants");
  const denied = page.getByRole("alert").filter({ hasText: "Access denied" });
  await expect(denied).toBeVisible();
  await expect(denied).toContainText("synthetic-platform-state");
  await expect(
    page.getByRole("button", { name: "Try again", exact: true }),
  ).toBeEnabled();
  await expect(
    page.getByRole("table", { name: "Tenants", exact: true }),
  ).toHaveCount(0);
});

test("province and onboarding grants never expose security-owner actions", async ({
  page,
}) => {
  await apiFixture(
    page,
    grant(["provider.review", "document.metadata.read"], "PROVINCE"),
  );
  await page.goto("/platform/applications");
  await expect(
    page.getByRole("link", { name: "Tenants", exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("link", { name: "Authority grants", exact: true }),
  ).toHaveCount(0);
  await page
    .getByRole("button", { name: "Synthetic Provider", exact: true })
    .click();
  await expect(
    page
      .getByLabel("Action", { exact: true })
      .locator('option[value="recommend"]'),
  ).toHaveCount(1);
  await expect(
    page
      .getByLabel("Action", { exact: true })
      .locator('option[value="approve"]'),
  ).toHaveCount(0);
  await page.goto("/platform/tenants");
  await expect(
    page.getByRole("heading", { name: "Screen access denied", exact: true }),
  ).toBeVisible();
});

test("tenant filters survive reload and cursor navigation renders one bounded page", async ({
  page,
}) => {
  await apiFixture(page);
  const requests: URL[] = [];
  await page.route("**/api/v1/authority/tenants?*", async (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    const url = new URL(route.request().url());
    requests.push(url);
    const cursor = url.searchParams.get("cursor");
    const pageNumber = cursor === "page-3" ? 3 : cursor === "page-2" ? 2 : 1;
    return route.fulfill({
      headers: {
        "Access-Control-Allow-Origin": "http://admin.localhost:5175",
        "Access-Control-Allow-Credentials": "true",
      },
      json: {
        data: {
          items: Array.from({ length: 25 }, (_, index) => ({
            ...summary(),
            id: `20000000-0000-4000-8000-${String(pageNumber * 25 + index).padStart(12, "0")}`,
            displayName: `Page ${pageNumber} Hospital ${index + 1}`,
          })),
          nextCursor: pageNumber < 3 ? `page-${pageNumber + 1}` : null,
        },
        meta: { requestId: "synthetic-cursor-page" },
      },
    });
  });
  await page.goto("/platform/tenants?unrelated=retained");
  const status = page.getByRole("combobox", { name: "Provisioning status" });
  await status.selectOption("ACTIVE");
  await expect(page).toHaveURL(/unrelated=retained&status=ACTIVE$/);
  await page.reload();
  await expect(status).toHaveValue("ACTIVE");
  const table = page.getByRole("table", { name: "Tenants", exact: true });
  await expect(table.getByRole("row")).toHaveCount(26);
  await expect(
    table.getByRole("button", { name: "Page 1 Hospital 1", exact: true }),
  ).toBeVisible();
  for (const pageNumber of [2, 3]) {
    await page.getByRole("button", { name: "Load more", exact: true }).click();
    await expect(
      table.getByRole("button", {
        name: `Page ${pageNumber} Hospital 1`,
        exact: true,
      }),
    ).toBeVisible();
    await expect(table.getByRole("row")).toHaveCount(26);
  }
  await expect(
    table.getByRole("button", { name: "Page 1 Hospital 1", exact: true }),
  ).toHaveCount(0);
  await page.getByRole("button", { name: "Previous", exact: true }).click();
  await expect(
    table.getByRole("button", { name: "Page 2 Hospital 1", exact: true }),
  ).toBeVisible();
  await expect(table.getByRole("row")).toHaveCount(26);
  await expect(
    page.getByRole("button", { name: "Next", exact: true }),
  ).toBeVisible();
  expect(
    requests.some((url) => url.searchParams.get("status") === "ACTIVE"),
  ).toBe(true);
  expect(
    requests.some((url) => url.searchParams.get("cursor") === "page-3"),
  ).toBe(true);
  await status.selectOption("");
  await expect(page).toHaveURL(/\?unrelated=retained$/);
  await expect(
    table.getByRole("button", { name: "Page 1 Hospital 1", exact: true }),
  ).toBeVisible();
});

test("a denied tenant detail refresh removes cached actions", async ({
  page,
}) => {
  await apiFixture(page);
  let loads = 0;
  await page.route(`**/api/v1/authority/tenants/${tenantId}`, (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    loads++;
    if (loads === 1) return route.fallback();
    return route.fulfill({
      status: 403,
      headers: {
        "Access-Control-Allow-Origin": "http://admin.localhost:5175",
        "Access-Control-Allow-Credentials": "true",
      },
      json: {
        error: {
          code: "ACCESS.PERMISSION_DENIED",
          message: "The tenant is outside the selected grant.",
          retryable: false,
        },
        meta: { requestId: "synthetic-detail-denied" },
      },
    });
  });
  await page.goto("/platform/tenants");
  const open = page.getByRole("button", {
    name: "Synthetic Hospital",
    exact: true,
  });
  await open.click();
  await expect(
    page.getByRole("heading", { name: "Synthetic Hospital · tenant detail" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Close detail", exact: true }).click();
  await open.click();
  await expect(
    page.getByRole("alert").filter({ hasText: "synthetic-detail-denied" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Synthetic Hospital · tenant detail" }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Save names", exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Check DNS, TLS and app", exact: true }),
  ).toHaveCount(0);
});

for (const width of [320, 375, 768, 1024, 1440]) {
  test(`platform tenant and application detail fit ${width}px and meet axe gates @a11y`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width, height: 1000 });
    await apiFixture(page);
    for (const [path, name, heading] of [
      [
        "/platform/tenants",
        "Synthetic Hospital",
        "Synthetic Hospital · tenant detail",
      ],
      [
        "/platform/applications",
        "Synthetic Provider",
        "Synthetic Provider · application detail",
      ],
    ] as const) {
      await page.goto(path ?? "/platform");
      await page.getByRole("button", { name, exact: true }).click();
      await expect(
        page.getByRole("heading", { name: heading, exact: true }),
      ).toBeVisible();
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      const result = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
        .analyze();
      expect(
        result.violations
          .filter(
            (issue) =>
              issue.impact === "serious" || issue.impact === "critical",
          )
          .map((issue) => issue.id),
      ).toEqual([]);
      await page.screenshot({
        path: testInfo.outputPath(`${path.split("/").at(-1)}-${width}.png`),
        fullPage: true,
      });
    }
  });
}
