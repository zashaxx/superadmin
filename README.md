# RESQ Admin Panel

Independent platform administration application. This folder contains its own
source, public assets, dependency manifest/lockfile, tests and API contract
snapshot. It can be copied outside this repository and installed without the
hospital dashboard. No symlinks or sibling application dependencies are needed.

## Run locally

Use Node **24.11+** and npm **11+**:

```sh
cd resqAdminPanel
npm ci
cp .env.example .env.local
npm run dev
```

Open **http://admin.resq.localhost:5175/platform**. The local RESQ API must be
available at **http://api.resq.localhost:8080** (or the same-site API origin
configured in `.env.local`). Its CORS configuration must allow
`http://admin.resq.localhost:5175` with credentials. If your browser does not
resolve these hosts, add loopback entries to your hosts file.

Sign in with a backend-issued password, TOTP factor and current authority grant.
There is no hardcoded super-admin account. Live mode is the default; browser
tests intercept API requests with explicitly synthetic fixtures, not production
data. Hospital hosts and hospital paths are rejected by this application.

## Included features

- Overview and permission-driven authority navigation.
- Provider onboarding review and governed approval.
- Tenant registry, provisioning/slug, branding/settings, first-admin credentials
  and server-enforced dual-control suspension/reactivation.
- Authority grants, provider/facility registry and compliance review.
- Read-only operations and trip tracking, masked people directory, scoped
  support, authority audit and profile/security.
- Password/TOTP login, in-memory access tokens, cookie refresh, step-up and logout.
- A credential-free static session-lock broker lets sibling hospital workspaces safely coordinate the shared API refresh cookie.
- Loading, empty, denied and recoverable error states; responsive RESQ styling.

## Verify

```sh
npm test
npm run typecheck
npm run lint
npm run build
npx playwright install chromium
npm run test:e2e
```

Playwright starts its own server on port 5175 with fixture-specific hosts. Stop
your normal development server before running it. Browser tests do not need a
live API. `npm run test:a11y` runs the tagged accessibility checks.

`npm run api:check` checks generated types against
`contracts/openapi/baseline.json`. To update a reviewed backend contract, replace
that local snapshot and run `npm run api:generate`; typechecking never reaches
outside this folder.

## Production

Set build-time environment variables to the deployed backend and platform hosts:

```dotenv
RESQ_ROOT_DOMAIN=resqnepal.com
RESQ_PLATFORM_HOST=admin.resqnepal.com
NEXT_PUBLIC_API_BASE_URL=https://api.resqnepal.com
NEXT_PUBLIC_DEMO_MODE=false
```

Then run `npm ci`, `npm run build` and `npm start`. Preserve the original `Host`
header at ingress and terminate HTTPS at your reverse proxy. Configure API CORS
for `https://admin.resqnepal.com`, plus document-storage origins where required.
This app deploys to the admin host only; hospital hosts belong to the separate
hospital dashboard deployment.

Frontend dependencies are included in `package.json` and installed locally by
`npm ci`; backend services, DNS/TLS, credentials and document scanning are
external prerequisites, not bundled infrastructure. Hosted release validation
remains separate from local frontend verification. See [scope](docs/SCOPE.md)
and the [operator runbook](docs/runbooks/console-operations.md).
Local completion evidence is recorded in [verification](docs/VERIFICATION.md).

## Prompt coverage

See [the admin-only feature audit](docs/PROMPT-COMPLIANCE.md) for the complete
screen/feature map and the live-integration/infrastructure release gates.
