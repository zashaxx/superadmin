# Standalone completion evidence

Verified locally on 2026-12-10 using Node 26.13.0 and npm 11.20.0.

| Gate                                      | Result                                                                        |
| ----------------------------------------- | ----------------------------------------------------------------------------- |
| Own dependency installation (`npm ci`)    | Pass; 239 packages installed locally                                          |
| Packaging/isolation checks                | 4 passed                                                                      |
| Unit tests                                | 38 files, 356 tests passed                                                    |
| API snapshot/generated-type compatibility | Pass                                                                          |
| Strict TypeScript / control-plane checks  | Pass                                                                          |
| Biome lint/format                         | Pass; no errors                                                               |
| Next.js production build                  | Pass; 18 platform routes including /platform/analytics and /platform/settings |
| Platform browser suite                    | 22 passed; no skipped tests                                                   |
| Browser responsive/axe checks             | Pass at 320, 375, 768, 1024 and 1440px                                        |
| Dependency audit during clean install     | Zero reported vulnerabilities                                                 |

## Independence proof

Copied the application, excluding dependencies, build output and private
environment files, to `/tmp/opencode/resq-admin-panel-portable-as6l7_sn`.
From that folder, `npm ci`, `npm test`, `npm run typecheck` and `npm run build`
all passed. It has no sibling backend or hospital checkout. This verifies that
the local contract snapshot, source/configuration and dependency setup are
self-contained, not merely resolvable through this repository's node_modules.

## Production runtime smoke checks

Started the portable production build on temporary port 5176:

- Platform host `/platform/login`: HTTP 200.
- Platform host `/.well-known/resq-console`: HTTP 200 with platform identity.
- Hospital host `/platform` and ingress identity: HTTP 404, no redirect.
- Untrusted host with forged `X-Forwarded-Host`: HTTP 404.
- Responses include the security policy and private/no-store cache control.

The temporary server was stopped after verification. The application's normal
development and production port is 5175.

## Browser evidence and review

The admin-only prompt audit added server-backed document and operational detail
views, visible-tab collection polling, selected-context diagnostics, and local
operator/contract/host documentation. See `PROMPT-COMPLIANCE.md` for the complete
feature inventory and the deliberately excluded hospital scope.

New browser coverage checks detail endpoint authority headers, fresh server
versions, read-only controls, 403/404 without cached-row fallback, token-free
diagnostics, and axe on document/booking/trip/incident views. Axe first caught
label-content mismatches in new row actions; accessible names were fixed without
relaxing the tests. Detail screenshots were inspected. No Chrome DevTools MCP
server was available; Playwright supplied the real-browser verification.

The seven polling-policy tests failed before implementation. Inverting the
operational/static branch afterward failed all seven tests; restoring it passed.
The new detail and diagnostics browser tests also failed before their features
were added. Final tests, strict typechecks, lint and production build passed.
Biome reports one existing informational literal-key suggestion in
`tests/platform-host.spec.ts`, with no lint errors.

The suite verifies enrollment secret cleanup, authority-only API context,
permission separation, error/denial recovery, bounded pagination/filter reload,
removal of cached privileged actions after denial, host isolation and axe gates.
Responsive tests save tenant/application screenshots in ignored `test-results/`.
Desktop and 320px screenshots were inspected. Fixtures are explicitly synthetic.

The hospital-host proxy test was first run against the shared-app behavior and
failed (HTTP 200 rather than 404); it passes after the standalone restriction.
The original packaging tests also failed before manifest/source isolation.

Existing backend/hospital-dashboard working changes were not modified. Shared
modules were copied to preserve existing platform dependencies; hospital App
Router trees and their browser suites are not part of this application.

## Non-claims

No live backend account was created, no production deployment or DNS/TLS change
was made, and no real document scan was performed. Live backend integration,
fresh-provider onboarding, real dual-user governance, certificate renewal and
hosted performance/release sign-off still require an authorized environment.
Local fixture and HTTP smoke checks are not evidence of those external gates.
