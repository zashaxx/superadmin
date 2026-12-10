# Standalone control-plane contract boundary

The generated types come from this application's own
`contracts/openapi/baseline.json`; regenerate with `npm run api:generate` and
verify drift with `npm run api:check`. No sibling checkout is needed at runtime.

The snapshot includes authority tenant list/detail/PATCH, slug PUT,
provisioning read/check, branding/settings PUT, suspension/reactivation,
bootstrap credentials, user list/detail/status/session revocation and audit
read. The historical gaps in the build prompt were delivered in the local
backend source, not implemented as frontend-only state. Live deployment of that
version remains an external gate.

Use `X-Authority-Grant-Id`, never tenant/facility selectors, for these operations.
Commands use idempotency, AAL2 and current quoted If-Match where required.
Approval is the sole tenant-creation path; it reserves the slug atomically.
Suspension/reactivation confirmations refer to the server's pending request and
require an independent operator. UI permission checks do not replace server checks.

The backend alone verifies slug uniqueness, DNS/TLS/app readiness, delegation,
independent approvals, credential replay, expiry and document scan readiness.
The frontend displays its evidence and handles refusal; it cannot manufacture it.

There is no audit export, billing, custom-domain or administrator-assignment
renewal endpoint. Do not add controls implying these exist. See
`../PROMPT-COMPLIANCE.md` for feature mapping and unverified acceptance gates,
and `../runbooks/console-operations.md` for operator recovery.
