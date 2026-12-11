# Hosts and environments

This is an independent platform deployment. Preserve `Host` at ingress; do not
forward tenant hosts to it. Untrusted `X-Forwarded-Host` does not override Host.

| Environment                  | Platform                           | Hospital (separate application)     | API                                              |
| ---------------------------- | ---------------------------------- | ----------------------------------- | ------------------------------------------------ |
| Normal local `.env.example`  | `http://admin.resq.localhost:5175` | `http://<slug>.resq.localhost:5174` | `http://api.resq.localhost:8080`                 |
| Isolated Playwright fixtures | `http://admin.localhost:5175`      | Not served by this app              | Intercepted `http://api.localhost:5175/api/v1/*` |
| Intended production          | `https://admin.resqnepal.com`      | `https://<slug>.resqnepal.com`      | `https://api.resqnepal.com`                      |

The hospital app publishes `/session-coordination.html` on the platform origin.
The static broker carries Web Lock handshakes only; refresh-token requests and
HttpOnly cookies remain in the browser tab on the API origin. Hospital staff
sign-in resolves the hostname against the backend tenant registry, then filters
access assignments and facility permissions against that exact tenant.

The browser calls the API directly with credentials. Configure the backend's
suffix-validated CORS for the actual origins (including local ports 5174/5175),
echo the exact origin and allow credentials. Reject lookalike suffixes. Do not
strip `Origin` or replace the API's host-only HttpOnly refresh cookie.

## Hosted setup and manual provisioning

1. Route explicit `admin` ingress to this app (port 5175), `api` to the backend,
   and wildcard tenant ingress to the **hospital** app (port 5174).
2. Provision wildcard DNS and a `*.resqnepal.com` TLS certificate using DNS-01.
   Wildcard coverage is one label only; apex needs a separate SAN if served.
3. Configure production root/platform/API origins and exact logo/document
   storage origins. Never place credentials in `NEXT_PUBLIC_*` variables.
4. Inspect DNS resolution, TLS chain/hostname/expiry and actual hospital app
   reachability. Run **Check DNS, TLS and app** in the tenant detail. The backend
   determines status; a URL or manual DNS edit is not success evidence.
5. If `MANUAL_REQUIRED` persists, escalate sanitized error/request ID and verify
   backend provisioning configuration. Never mark checks passed in the browser.

| Infrastructure item                           | Current status                                                     |
| --------------------------------------------- | ------------------------------------------------------------------ |
| Authorized staging domain and ingress target  | Not supplied; release gate                                         |
| DNS provider and record owner                 | Not supplied; infrastructure must record before deployment         |
| DNS-01 credential/renewal owner               | Not supplied; infrastructure must record securely                  |
| Certificate expiry alert and on-call receiver | Not supplied; infrastructure must configure/test before deployment |

No hosted DNS/TLS or renewal proof is claimed. See `runbooks/console-operations.md`
for provisioning, suspension, credential delivery and recovery.
