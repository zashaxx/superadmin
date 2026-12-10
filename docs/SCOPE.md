# Standalone platform console

The current user request supersedes the older shared-deployment decision: this
folder is an independent Next.js application, not a link to the hospital app.
The existing platform implementation and its shared UI, domain, authentication
and HTTP modules are reused without redesigning the product or inventing APIs.
Shared hospital-domain modules remain local dependencies of common components;
hospital route trees are not shipped.

## Acceptance criteria

- Own manifest, lockfile, installed dependencies, assets, environment template,
  generated API types and local OpenAPI snapshot; no sibling-folder imports.
- Platform routes cover overview, onboarding, tenants, grants, registry,
  compliance, operations/tracking, people, support, audit, profile and security.
- Password/TOTP, refresh, sign-out, permission-driven authority selection,
  step-up, idempotency and versioned commands retain existing backend contracts.
- Hospital hosts and paths fail closed. Local port 5175 avoids conflicting with
  the hospital app on 5174. Live mode is the default; tests use explicit fixtures.
- Packaging tests, unit tests, API drift check, strict type checks, lint,
  production build and platform browser tests pass from this folder.

## External release gates

This is a frontend application, not a replacement backend. Live functionality
requires the RESQ API and its migrated control-plane contracts, credentials and
authority grants. Hosted CORS, DNS/TLS and document scanning require separately
configured infrastructure. Do not treat synthetic browser fixtures as live
backend or hosted release evidence. Billing, audit export and facility editing
are not invented when their backend contracts are unavailable.

## Dependency decision

Reuse the template's existing dependencies and locked versions for its shared
components, maps and authentication. No new application dependency is added.
The local OpenAPI snapshot makes type generation independent of a sibling
checkout. Replace that snapshot with a reviewed backend export when contracts
change; the API drift check detects divergence from generated types.
The backend-generated OpenAPI snapshot is kept byte-for-byte and excluded from
UI formatting, like the lockfile and generated types; `api:check` remains its
required compatibility gate.
