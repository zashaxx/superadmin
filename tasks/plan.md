# Implementation Plan: RESQ Super Admin Panel — V1

Based on spec at `spec/SUPER_ADMIN_PANEL.md` and existing `resqAdminPanel/` codebase.

## Current State (Already Complete)

The `resqAdminPanel/` standalone application already has:

- ✅ Authentication (password + TOTP, session refresh, sign-out)
- ✅ Workspace guard, grant selection, authority context
- ✅ Overview, Tenants, Grants, People, Profile & security
- ✅ Compliance (document detail, application documents)
- ✅ Operations (bookings, trips, incidents detail)
- ✅ Audit (read-only, immutable, filterable)
- ✅ Registry (provider/facility, read-only)
- ✅ Support (ticket detail, messages, transitions)
- ✅ Diagnostics (host, surface, API, selected grant)
- ✅ Host isolation, trusted headers, session security
- ✅ Typecheck, lint, build, unit tests, E2E tests all passing
- ✅ Documentation: PROMPT-COMPLIANCE.md, hosts-and-environments.md, tenant-control-plane.md, runbooks

## Remaining Work (Phases 5-12)

The main gaps vs. the master prompt are:

1. **Tenant creation workflow** — Create tenant form with slug generation
2. **Subscription/plan management** — If backend supports it
3. **Billing/payments** — Only if backend supports it
4. **Platform analytics** — Charts, growth metrics
5. **Enhanced audit logs** — Super Admin action tracking
6. **Platform settings** — Global configuration

## Implementation Plan

### Module 1: Tenant Creation & Slug Generation (Phase 5)

**Files:**

- `src/features/platform/tenants-create.tsx` — Create tenant page
- `src/features/platform/tenant-slug.ts` — Slug generation/validation (exists, extend)
- `src/components/platform/TenantCreateForm.tsx` — Form component

**Tasks:**

1. Create tenant creation form with hospital name, email, contact, slug
2. Auto-generate slug from name (lowercase, URL-friendly)
3. Validate slug uniqueness via backend
4. Submit to backend create endpoint
5. Display provisioning status (pending/processing/active/failed)
6. Show tenant URL once available

**Dependencies:** Backend tenant creation endpoint (need subagent confirmation)

### Module 2: Subscription & Plan Management (Phase 8)

**Files:**

- `src/features/platform/subscriptions.tsx` — Subscription list
- `src/features/platform/plans.tsx` — Plan management

**Tasks:**

1. List subscription plans from backend
2. View tenant subscriptions
3. Assign/change plans for tenants
4. View expiry dates and status

**Dependencies:** Backend subscription endpoints (need subagent confirmation)

### Module 3: Platform Analytics (Phase 10)

**Files:**

- `src/features/platform/analytics.tsx` — Analytics page
- `src/components/platform/charts/` — Chart components

**Tasks:**

1. Tenant growth chart
2. Status distribution
3. Subscription distribution
4. Recent activities

**Dependencies:** Backend analytics endpoints (need subagent confirmation)

### Module 4: Enhanced Audit Logs (Phase 10)

**Files:**

- `src/features/platform/audit.tsx` — Already exists, enhance

**Tasks:**

1. Add Super Admin action filtering
2. Export capability check (backend says unavailable — document clearly)

### Module 5: Platform Settings (Phase 11)

**Files:**

- `src/features/platform/settings.tsx` — Platform settings

**Tasks:**

1. Global configuration view
2. Feature flags (read-only from backend)

## Execution Order

1. Tenant creation (depends on backend endpoint confirmation)
2. Subscription management (depends on backend)
3. Platform analytics (depends on backend)
4. Audit enhancement
5. Platform settings

## Verification Checkpoints

After each module:

- `npm run typecheck` passes
- `npm run lint` passes
- `npm test` passes
- `npm run test:e2e` passes
- `npm run build` passes
- New feature has loading/empty/error/denied states
- Accessibility (axe) checks pass
- Responsive at 320px, 768px, 1024px, 1440px

## Open Questions (from subagents)

1. Does backend support POST tenant creation?
2. Does backend support subscription plans?
3. Does backend support billing?
4. Exact provisioning workflow (DNS/TLS/app status)?
5. Audit log endpoints for Super Admin actions?
