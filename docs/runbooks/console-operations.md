# Platform operator runbook

## Access

Open `admin.<root>/platform` (local port 5175), sign in with password and TOTP,
and select a current authority grant. Check its purpose, expiry, geography,
resource classes and permission/content/PII flags. Hospital assignments do not
substitute for authority grants. Switching grants clears protected queries.

Provincial reviewers recommend applications; an independent Onboarding
Administrator approves them. Security Owners govern authority grants and
suspension, not provider approval. Support and auditors act only within their
scoped permissions. Never bypass separation of duties using a shared account.

## Onboard and provision

1. A provincial reviewer inspects **Onboarding**, application history and linked
   documents, then requests information or recommends with a concrete reason.
   Unscanned/quarantined content must remain unavailable.
2. A different eligible platform operator reviews the recommendation, enters a
   valid unique slug and reason, and approves through the server command.
3. In **Tenants**, inspect the returned tenant, then run the DNS/TLS/app check.
   The allocated URL is not proof of a live hospital. All checks must pass.
4. Verify the actual hospital entry before issuing the first-admin credential.
   Copy the one-time link once and send it through an approved private channel;
   never place tokens in tickets, screenshots, logs or audit notes.
5. The recipient completes password/TOTP enrollment on the **separately deployed
   hospital dashboard**, not this platform deployment. Check membership and
   assignment validity; credential consumption does not grant missing access.

Tenant slugs route to the hospital deployment. Wildcard DNS must point tenant
hosts there; the explicit `admin` record/ingress routes to this app, and `api` to
the backend. Preserve Host on each ingress. For provisioning failures, escalate
the tenant ID, request ID and sanitized error to infrastructure; never mark
checks passed manually or disable certificate verification.

## First-administrator assignment expiry

The bootstrap Facility Administrator assignment is time-bound and is not
self-renewing. Check the expiry displayed in tenant detail after approval.
Before it expires, the hospital administrator must appoint a second eligible
Facility Administrator through the separate hospital access-administration
flow and verify that person's active membership, valid assignment and login.
This platform has no renewal endpoint. If coverage has already expired,
escalate to the backend/security recovery owner; do not issue repeated
credentials expecting them to extend an assignment.

## Branding and lifecycle

Branding/settings updates require a current version and reason. Review the
preview, save and verify the actual hospital login and another tenant. Full
replacement payloads return omitted overrides to defaults. Settings never
grant permissions. Active slugs remain immutable.

Suspension/reactivation requires two independent eligible Security Owners.
Before launch, verify at least two active operators hold independent
`tenant.suspend` grants. Otherwise suspension is unavailable: escalate to
security operations and restore independent coverage before attempting it.
Initiation alone does not change status; another operator must confirm. Verify
the backend denies suspended hospital access. Reactivation also requires fresh
successful provisioning evidence. If independent coverage is unavailable,
escalate rather than borrowing a session.

## Recovery

- `401`: refresh once; sign in again if recovery fails.
- Step-up required: complete TOTP; preserve the original mutation intent/key.
- Other `403`: inspect grant/flags/expiry; report the request ID.
- `409`, `412`, `428`: reload current state/version, compare retained input and
  resubmit deliberately; never force a stale version.
- `429`: respect the server retry interval.
- Network/5xx after writes: outcome may be unknown. Re-read before retrying.
  A duplicate credential receipt intentionally does not return the secret again.
- Logout: revokes the server session and clears protected browser caches. An
  unconfirmed logout warning means revocation could not be verified.

## Release boundary

Use reviewed backend migrations/contracts, exact credentialed CORS, HTTPS,
working document storage/scanning and monitored certificate renewal. Configure
`RESQ_DOCUMENT_STORAGE_ORIGINS` with exact safe origins, not signed URLs.
Synthetic browser tests prove frontend behavior only. Hosted provisioning,
fresh-provider onboarding, successful scanning and cross-user governance still
need validation against the authorized deployment. No billing or audit export
is implied by this application.
