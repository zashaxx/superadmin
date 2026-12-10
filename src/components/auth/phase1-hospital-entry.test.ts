import { createElement, Fragment } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { TenantEntry } from "../../lib/host/public-branding";
import { HospitalEntry } from "./HospitalEntry";

const { resolve } = vi.hoisted(() => ({
  resolve: vi.fn<() => Promise<TenantEntry>>(),
}));
vi.mock("@/lib/host/tenant-entry", () => ({ resolveHospitalEntry: resolve }));
vi.mock(
  "@/lib/host/public-branding",
  () => import("../../lib/host/public-branding"),
);
vi.mock("./WorkspaceGuard", () => ({
  WorkspaceGuard: () => {
    throw new Error("Workspace guard mounted before host verification");
  },
}));
vi.mock("./WorkspaceSummary", () => ({
  WorkspaceSummary: () => {
    throw new Error("Workspace mounted before host verification");
  },
}));
vi.mock("./LoginForm", () => ({
  LoginForm: () => {
    throw new Error("Login mounted before host verification");
  },
}));
vi.mock("./Onboarding", () => ({
  DiscardInvitation: () => null,
  Onboarding: () => {
    throw new Error("Setup mounted before host verification");
  },
}));
vi.mock("./RetryEntry", () => ({
  RetryEntry: () => createElement("button", { type: "button" }, "Check again"),
}));

describe("Phase 1 server-rendered hospital entry", () => {
  for (const view of ["login", "onboarding", "workspace"] as const) {
    it(`renders only public support for suspended ${view}`, async () => {
      resolve.mockResolvedValue({
        kind: "suspended",
        slug: "city-care",
        branding: {
          displayName: "City Care",
          supportEmail: "desk@example.test",
        },
      });
      const result = await HospitalEntry({
        view,
        children: createElement("p", null, "protected record"),
      });
      const html = renderToStaticMarkup(createElement(Fragment, null, result));
      expect(html).toContain("Hospital workspace suspended");
      expect(html).toContain("desk@example.test");
      expect(html).not.toMatch(/protected record|<form|authenticator code/i);
    });
    it(`fails closed on an unavailable ${view}`, async () => {
      resolve.mockResolvedValue({
        kind: "unavailable",
        requestId: "synthetic-entry-request",
      });
      const result = await HospitalEntry({
        view,
        children: createElement("p", null, "protected record"),
      });
      const html = renderToStaticMarkup(createElement(Fragment, null, result));
      expect(html).toContain("Hospital workspace unavailable");
      expect(html).toContain("synthetic-entry-request");
      expect(html).not.toMatch(/protected record|<form|authenticator code/i);
    });
  }
  it("returns Next’s generic not-found signal for a missing live tenant", async () => {
    resolve.mockResolvedValue({ kind: "missing" });
    await expect(HospitalEntry({ view: "workspace" })).rejects.toMatchObject({
      digest: "NEXT_HTTP_ERROR_FALLBACK;404",
    });
  });
});
