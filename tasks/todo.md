# Task List: RESQ Super Admin Panel — V1

## Module 1: Tenant Creation & Slug Generation (Phase 5)

- [x] Task: Tenant creation via application approval flow (existing)
  - Acceptance: Applications detail page supports approve with slug; creates tenant/facility atomically
  - Verify: Existing E2E tests pass; typecheck/lint/build pass
  - Files: `src/features/platform/Applications.tsx` (existing)

- [x] Task: Slug generation and validation
  - Acceptance: `tenantSlugSchema` validates lowercase, URL-friendly, non-reserved slugs
  - Verify: Unit tests pass
  - Files: `src/features/platform/tenant-slug.ts` (existing)

## Module 2: Platform Analytics (Phase 10)

- [x] Task: Analytics dashboard page
  - Acceptance: Page at `/platform/analytics` with counts, status distribution, grants by level, tenants by provisioning status
  - Verify: typecheck, lint, unit tests, E2E tests, build all pass
  - Files: `src/features/platform/analytics.tsx`, `src/app/platform/(authenticated)/analytics/page.tsx`

## Module 3: Platform Settings (Phase 11)

- [x] Task: Platform settings page
  - Acceptance: Page at `/platform/settings` showing read-only env config and grant scope
  - Verify: typecheck, lint, unit tests, E2E tests, build all pass
  - Files: `src/features/platform/settings.tsx`, `src/app/platform/(authenticated)/settings/page.tsx`

## Module 4: Navigation Integration

- [x] Task: Add Analytics and Platform settings to sidebar
  - Acceptance: Both pages visible in PlatformShell nav for PLATFORM grants
  - Verify: Build passes; routes included in production build
  - Files: `src/features/platform/PlatformShell.tsx`

## Verification (All Modules)

- [x] `npm run typecheck` passes
- [x] `npm run lint` passes (1 pre-existing info in platform-host.spec.ts)
- [x] `npm test` passes (38 files, 356 tests)
- [x] `npm run test:e2e` passes (22 tests)
- [x] `npm run build` passes (18 routes including analytics + settings)
- [ ] Accessibility checks on new pages (via existing E2E axe tests)
- [ ] Responsive at 320px, 768px, 1024px, 1440px (via existing E2E responsive tests)

## Out of Scope (Confirmed by backend audit)

- Billing/payments — no backend endpoints
- Subscription plans — no backend endpoints
- Custom domains — no backend endpoints
- Audit export — explicitly unavailable per backend
- Public registration / forgot password — not supported
- Direct tenant POST — tenant creation flows through application approval only
