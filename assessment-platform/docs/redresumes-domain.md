# RedResumes assessment URLs

The student application can run at `https://redresumes.com/assesment`, with the
administration application at `https://assessment-admin.redresumes.com`.
The `/assesment` spelling follows the requested public URL.

The existing Vercel projects and Railway APIs continue to serve the applications.
Student and administrator cookies remain host-only and therefore independent.
Connecting these URLs does not share the main website's authentication system.

## Student build and API routing

Set `NEXT_PUBLIC_BASE_PATH=/assesment` on the **student Vercel project's production
environment**, then redeploy. Leave it unset for the existing local development URLs.
The value is embedded at build time by Next.js.

The browser calls `/assesment/api/v1/*`; the student Next.js rewrite forwards these
requests to the existing `BACKEND_API_URL` at `/api/v1/*`. Keep
`NEXT_PUBLIC_API_BASE_URL=/api/v1`: the browser API adapter adds the configured path.
Absolute backend URLs used by server-side session checks retain their existing URLs.

Add `https://redresumes.com` to Railway **api** `APP_ORIGINS`, retaining its existing
allowed origins. Origin values contain no path or trailing slash. Redeploy the API
with the updated environment and preserve its execution settings.

The student app prefixes its API requests, favicon, plain dashboard links and Monaco
loader. Fonts are bundled with the Next.js assets. Existing Vercel root/login/dashboard
and attempt/result entry points redirect to the equivalent prefixed paths.

## Main website routing

In the main `redresumes.com` repository, insert these rules before the existing SPA
fallback in `vercel.json`; retain the other project settings, functions and routes:

```json
{
  "source": "/assesment",
  "destination": "https://dsa-assessment-student.vercel.app/assesment"
},
{
  "source": "/assesment/:path*",
  "destination": "https://dsa-assessment-student.vercel.app/assesment/:path*"
}
```

These are external rewrites, so the browser keeps the RedResumes URL. A link from
the main website into the assessment app should use a normal anchor with
`href="/assesment"` to perform a full document navigation between the applications.

## Administrator hostname

Attach `assessment-admin.redresumes.com` to the existing administration Vercel
project's production environment. Add only the DNS records Vercel requests for this
hostname and its ownership verification; retain the existing apex, `www`, nameserver
and email records. The administrator app retains its root `/api/v1` proxy.

Append `https://assessment-admin.redresumes.com` to Railway **admin-api**
`ADMIN_ORIGINS`, retaining `https://dsa-assessment-admin.vercel.app`, and redeploy.
No administrator base path or cookie-name migration is required.

## Release checks

Before publishing the main website's routing change, verify the student deployment
directly at `/assesment/login`, its static assets, editor loader and API proxy. Then
verify the public main-site path, login/session/logout for both roles, authenticated
dashboard refreshes, and the existing main homepage and API routing.

The deployment computer keeps the isolated main-site checkout and private release
evidence under ignored `.local/`; no account credentials belong in this guide.
