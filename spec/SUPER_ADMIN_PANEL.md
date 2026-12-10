# Spec: RESQ Super Admin Panel — V1

## Objective

Build a production-quality **Super Admin Dashboard** for the RESQ multi-tenant SaaS platform. The Super Admin Panel is the centralized platform administration interface — the only frontend in scope. It gives platform operators complete control over tenant lifecycle, user management, grants, compliance, operations, audit, and platform settings through the existing backend APIs.

**Scope restriction:** Do NOT build Hospital Admin, Doctor, Staff, or Patient dashboards. The Super Admin Panel is the sole frontend scope.

**Existing template preservation:** The `resqAdminPanel/` standalone application already exists with a working design system, layout, sidebar navigation, API client, authentication, and multiple feature modules. Extend and improve it — do not replace working architecture.

## Tech Stack

- **Framework:** Next.js 16.4.6 (Turbopack), App Router
- **Language:** TypeScript (strict)
- **Data fetching:** TanStack Query v5
- **Styling:** CSS modules + Tailwind-like utility conventions (existing design system)
- **Forms:** Native HTML forms with Zod validation schemas
- **Testing:** Vitest (unit), Playwright (E2E/browser)
- **API contract:** OpenAPI snapshot at `contracts/openapi/baseline.json`, types generated to `src/lib/api/generated.d.ts`
- **Backend:** NestJS API on `http://api.resq.localhost:8080` (local dev)

## Commands

```
cd resqAdminPanel
npm run dev              # Start dev server (port 5175)
npm run build            # Production build
npm run typecheck        # Strict typecheck + API drift check
npm run lint             # Biome lint + format check
npm test                 # Unit + standalone packaging tests
npm run test:e2e         # Playwright browser tests
npm run api:generate     # Regenerate API types from OpenAPI snapshot
```

## Project Structure

```
resqAdminPanel/
├── src/
│   ├── app/                    # Next.js App Router pages
│   │   ├── platform/
│   │   │   ├── login/          # Auth (password + TOTP)
│   │   │   ├── (authenticated)/# Workspace guard + grant selection
│   │   │   ├── overview/       # Dashboard overview
│   │   │   ├── tenants/        # Tenant management
│   │   │   ├── grants/         # Authority grants
│   │   │   ├── people/         # User/directory management
│   │   │   ├── compliance/     # Document & compliance
│   │   │   ├── operations/     # Bookings/trips/incidents
│   │   │   ├── audit/          # Audit log
│   │   │   ├── profile/        # Profile & security
│   │   │   ├── registry/       # Provider/facility registry
│   │   │   ├── support/        # Support queue
│   │   │   └── diagnostics/    # Dev diagnostics
│   ├── components/
│   │   ├── auth/               # Login, TOTP, workspace guard, choices
│   │   ├── console/            # Console-specific components
│   │   ├── ui/                 # Base UI primitives (Button, Panel, etc.)
│   │   └── permissions/        # Permission checks
│   ├── features/platform/      # Platform feature modules
│   ├── lib/api/                # API client, contracts, query keys
│   ├── lib/session/            # Session, refresh, cross-tab lifecycle
│   ├── lib/host/               # Host isolation, security headers
│   └── styles/                 # Global styles, CSS modules
├── contracts/
│   └── openapi/baseline.json   # OpenAPI snapshot
├── tests/                      # Unit + E2E tests
├── docs/                       # Documentation (compliance matrix, runbooks)
├── package.json
└── tsconfig.json
```

## Code Style

- Strict TypeScript, no `any`, no unnecessary type assertions
- Colocate component files (component + test + types together)
- Separate data fetching (API services/hooks) from presentation
- Use existing UI primitives (Button, Panel, Loading, Problem, etc.)
- Server-side pagination with cursor-based keys
- Idempotency keys and quoted If-Match for mutations
- Permission-gated UI backed by server-side authorization
- Loading/empty/error/denied states on every data-dependent component

## Testing Strategy

- **Vitest:** Unit tests for utilities, API clients, access policy, components
- **Playwright:** E2E browser tests for auth flows, feature screens, host isolation, accessibility
- **Standalone:** Packaging tests (manifest, lockfile, routes, port, demo mode)
- **Coverage target:** All new logic tested; no skipped tests

## Boundaries

- **Always:** Strict typecheck, lint, build pass; API contract drift check; loading/empty/error states; host isolation; permission-gated UI
- **Ask first:** Adding new dependencies, changing CORS, adding authentication flows, modifying database-related code
- **Never:** Fake/mock backend data in UI; simulate provisioning; show false subdomain success; build hospital dashboard; invent unsupported endpoints

## Success Criteria

1. All Phase 1-12 features implemented against real backend contracts
2. `npm run typecheck`, `npm run lint`, `npm test`, `npm run test:e2e`, `npm run build` all pass
3. Super Admin login/logout/session works end-to-end
4. Tenant CRUD, grant management, user management, audit, compliance, operations all functional
5. No fake statistics or simulated provisioning
6. Accessibility (WCAG 2.1 AA) on all pages
7. Responsive at 320px, 768px, 1024px, 1440px

## Out of Scope (Deferred — V2)

- Billing/payments/payments UI (no backend support)
- Custom domains
- Audit/report export (explicitly unavailable)
- Public registration / forgot password
- Assignment renewal
- Offline demo mode (synthetic fixtures are test-only)
- Hospital/tenant-facing dashboards

## Open Questions

1. Does the backend support tenant creation (POST /authority/tenants or equivalent)? Need subagent result.
2. Does the backend support subscription/plan management? Need subagent result.
3. Does the backend support billing/payments? Need subagent result.
4. What is the exact provisioning workflow (DNS, TLS, app status)? Need subagent result.
5. Are there audit log endpoints for Super Admin actions? Need subagent result.
