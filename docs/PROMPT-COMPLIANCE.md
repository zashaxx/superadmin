# Admin-panel prompt audit · 2026-12-10

Scope: the Platform Console in `../../super-admin-and-hospital-admin-build-prompt.md`,
§6.1, applicable shared requirements (§5, §8–9), Phase 3/4 platform features,
and the platform portions of Appendix C. Hospital UI is deliberately excluded.
The user's separate-app requirement supersedes A1's shared-deployment topology.

**Implemented means frontend code uses a real, documented API contract. It does
not mean the feature has passed against an authorized live deployment.**
The local OpenAPI snapshot includes the delivered control-plane extensions;
the prompt's historical “contract gap” labels are not simulated frontend data.

## Screen and feature inventory

Paths below are relative to `src/`; all feature rows are implemented.

| Prompt feature                                                              | Implementation                                                                                                 | Important boundaries                                                                                                                                                   |
| --------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Platform password/TOTP login, refresh, sign-out                             | `components/auth/LoginForm.tsx`, `lib/session/browser-session.ts`                                              | In-memory access token; refresh cookie; no public registration/password recovery invented                                                                              |
| Authority selection                                                         | `components/auth/WorkspaceGuard.tsx`, `WorkspaceChoices.tsx`, `features/platform/PlatformShell.tsx`            | Active grant, level, purpose, geography, expiry and flags; switching clears protected cache; no tenant fallback                                                        |
| Overview                                                                    | `features/platform/Overview.tsx`                                                                               | Permission-filtered server lists; loaded-page counts, not global totals                                                                                                |
| Onboarding queue                                                            | `features/platform/Applications.tsx`                                                                           | Status/geography URL filters, opaque cursor pagination                                                                                                                 |
| Application detail/history and information request/recommend/reject/approve | `features/platform/Applications.tsx`                                                                           | PROVINCE recommends; PLATFORM approves; applicant/recommender blocks; reason, version, idempotency and step-up; created tenant/facility receipt                        |
| Application and compliance document metadata/detail/content/review          | `features/platform/Compliance.tsx`                                                                             | Authority metadata detail endpoint, short-lived content, no content cache, document flag, PII warning, scan readiness, versioned reviews                               |
| Tenant registry and detail                                                  | `features/platform/Tenants.tsx`                                                                                | Server list/detail, slug/URL/status/checks, admin credential/onboarding and assignment expiry                                                                          |
| Tenant provisioning and retry                                               | `features/platform/Tenants.tsx`                                                                                | Embedded provisioning read; backend `provisioning-checks` command; DNS/TLS/app status, checked time/error, manual instructions; URL is not proof of liveness           |
| Slug validation and pre-activation change                                   | `features/platform/tenant-slug.ts`, `Tenants.tsx`, `Applications.tsx`                                          | Reserved single DNS label, server uniqueness/reservation, active slug immutable; no second tenant-creation path                                                        |
| Branding and settings                                                       | `features/platform/tenant-branding.ts`, `Tenants.tsx`                                                          | Versioned PUT, reason, safe colors/logo origins, accessible preview, allowlisted settings/features/limits; no billing                                                  |
| Two-person suspension/reactivation                                          | `features/platform/Tenants.tsx`                                                                                | Pending server request, distinct confirmer, `tenant.suspend`, AAL2/version/reason; fresh provisioning required for reactivation                                        |
| Bootstrap first administrator                                               | `features/platform/Tenants.tsx`                                                                                | One-time credential/link, expiry and secret dismissal; recipient uses the separate hospital deployment; no invented assignment renewal                                 |
| Authority grant list/propose/approve/revoke                                 | `features/platform/Grants.tsx`                                                                                 | Scope, validity, purpose, resource classes, permissions, PII/document/export/intervention flags; self-proposal blocked; independent approval; server delegation policy |
| Platform people/directory/detail/status/session revoke                      | `features/platform/People.tsx`                                                                                 | Masked identifiers, URL filters/cursors, `access.assignment.read`; commands require `session.revoke` and AAL2                                                          |
| Provider/facility registry                                                  | `features/platform/Registry.tsx`                                                                               | Read-only, paginated; no unsupported detail/edit controls                                                                                                              |
| Compliance drivers/ambulances                                               | `features/platform/Compliance.tsx`                                                                             | Server queues; permission-gated, versioned ambulance compliance reviews                                                                                                |
| Operations bookings/trips/incidents and detail                              | `features/platform/Operations.tsx`, `OperationsDetail.tsx`                                                     | Read-only authority projections; detail fetched from server; no patient payload or tenant mutations; visible-tab list polling                                          |
| Trip tracking                                                               | `features/platform/TripTracking.tsx`                                                                           | Separate tracking permission, 10s polling paused when hidden, freshness/quality, coordinate alternative, dynamically loaded map                                        |
| Support ticket detail/messages/reply/transitions                            | `features/support/SupportQueue.tsx`                                                                            | Server redaction, AAL2 handling, message pagination, idempotency and versioned transitions; no attachment/download capability invented                                 |
| Immutable filterable audit                                                  | `features/platform/Audit.tsx`                                                                                  | Actor/action/resource/time/outcome filters, metadata only; export explicitly unavailable                                                                               |
| Profile/security/session control/TOTP/notifications/preferences             | `features/platform/Profile.tsx`, `components/auth/WorkspaceSummary.tsx`, `features/account/SecurityPanels.tsx` | SELF requests, paginated sessions and notifications, TOTP secret expiry/cleanup; no tenant settings from profile                                                       |
| Platform analytics                                                          | `features/platform/analytics.tsx`                                                                              | Aggregated counts from applications, tenants, grants within grant scope; no platform-wide totals; no dedicated analytics API                                           |
| Platform settings                                                           | `features/platform/settings.tsx`                                                                               | Read-only environment config and grant scope; no billing/subscription/custom-domain settings (unsupported by backend)                                                  |

## Shared controls and evidence

Development-only `features/diagnostics/WorkspaceDiagnostics.tsx` additionally
shows the current host, platform surface, API origin, access/grant expiry and
selected grant without tokens or tenant IDs. Browser coverage verifies this.

| Requirement                                                       | Implementation / verification                                                                                                                                           |
| ----------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Standalone dependencies/source/contracts and platform-only routes | `package.json`, `contracts/openapi/baseline.json`, `tests/standalone.test.mjs`; portable install/build recorded in `VERIFICATION.md`                                    |
| Host isolation and trusted headers                                | `proxy.ts`, `lib/host/`; host/security-header unit tests and `tests/platform-host.spec.ts`; tenant/untrusted hosts fail closed                                          |
| Session refresh-once/step-up-once/cross-tab invalidation          | `lib/session/`, `lib/api/console-client.ts`; session/client unit tests; same key retained during auth retry                                                             |
| Scoped authority/SELF requests and query keys                     | `lib/api/request-plan.ts`, `query.ts`; client/query unit tests and browser request-header assertions                                                                    |
| Idempotency/quoted If-Match/error recovery                        | `components/console/useConsoleCommand.ts`, `lib/api/submission.ts`, `RequestProblem.tsx`; client/submission/command tests; server remains authoritative                 |
| No role-name guessing / provincial route denial                   | `components/auth/access-policy.ts`, `navigation/routes.ts`; permission/access tests and browser grant-separation tests                                                  |
| Loading/empty/error/denied/success components                     | `features/platform/shared.tsx`; browser empty/error/denial tests, including cached-action removal after denial                                                          |
| Strict TS, generated API drift gate, Biome, build                 | `package.json`, `tsconfig.json`, `tsconfig.control-plane.json`; use the commands in `VERIFICATION.md`                                                                   |
| Keyboard/responsive/axe, tokens/fonts and motion                  | Existing UI primitives, `styles.css`, platform CSS modules; browser axe/responsive checks on login/application/tenant detail; new detail checks use the same primitives |
| Registry freshness / visible operational polling / dynamic maps   | `features/platform/query-policy.ts`, `shared.tsx`, `TripTracking.tsx`; policy regression tests                                                                          |
| Token/PII-safe errors and security policies                       | `app/error.tsx`, `lib/host/security-headers.ts`, `lib/api/http.ts`; no analytics/SaaS or runtime dependency added                                                       |
| Operator instructions and deployment environment                  | `runbooks/console-operations.md`, `hosts-and-environments.md`, `contracts/tenant-control-plane.md`                                                                      |

## Deliberately not implemented

- Hospital dispatch/fleet/staff/reports/onboarding routes (§6.2, Appendix C 6–11):
  owned by the separate hospital app, not this host.
- Billing/payments/plans UI, custom domains, audit/report export, provider/facility
  editing without an endpoint, public registration, forgot password, assignment
  renewal: explicitly excluded or unsupported by the prompt/backend.
- A platform offline demo: this standalone surface always uses live contracts;
  synthetic fixtures are test-only, not a production/demo substitute.

## Release gates not claimed complete

| Gate                                                                                 | Needed to close / responsible role                                                  |
| ------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------- |
| Real password/TOTP and credentialed CORS/refresh                                     | Authorized API environment and seeded accounts / backend + QA                       |
| Recommendation by one user, approval by another; duplicate replay and server refusal | Live seeded PROVINCE/PLATFORM users / backend + QA                                  |
| Unique slug/atomic tenant+facility+membership+assignment; working tenant URL         | Fresh-provider staging scenario / backend + infrastructure + QA                     |
| Branding propagation/isolation and first-admin onboarding                            | Separate hospital app + staging / QA                                                |
| Two-person suspension/reactivation blocks/restores existing tenant sessions          | Two independent active `tenant.suspend` holders / security operations + QA          |
| Real document scanning and expired content denial                                    | Configured storage/scanner / backend + security                                     |
| Wildcard DNS-01 issuance/renewal, alerts and rollback rehearsal                      | Named infrastructure owners and hosted ingress / infrastructure                     |
| CI, Lighthouse budgets, keyboard/screen reader/200% zoom and signed launch review    | Authorized CI/staging and agreed budgets / frontend + accessibility + release owner |

No live credentials, infrastructure changes, release sign-offs, or owner delivery
dates are invented. These gates prevent claiming full production prompt acceptance.
