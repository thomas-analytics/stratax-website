# Stratax — Business Intelligence & Operational Systems

A custom-built corporate introduction and enquiry website for Stratax. The site leads with management reporting, uses an interactive synthetic-data demonstration, and routes genuine enquiries through a Cloudflare Worker into D1 before sending a notification email.

The site uses original HTML, CSS, SVG and JavaScript. It has no AI APIs, LLM dependencies, chatbot, generated copy service or third-party website theme. The interactive report uses a small, fixed synthetic dataset and is clearly labelled as an independent demonstration.

## Project layout

- `public/index.html` — complete homepage and conversion flow.
- `public/styles.css` — responsive editorial design system, typography, layouts and motion.
- `public/app.js` — navigation, scroll effects, interactive reporting demonstration, process tabs and secure form client.
- `public/privacy.html` — enquiry privacy notice.
- `src/worker.js` — Cloudflare Worker API, D1 writes, Turnstile verification, notification delivery and security headers.
- `src/validation.js` — server-side input validation and allowed enquiry categories.
- `migrations/0001_initial.sql` — non-destructive D1 table and index creation.
- `test/` — Node test suite for validation and Worker endpoints.
- `scripts/link-d1.mjs` — finds the existing `stratax-enquiries` database in the connected Cloudflare account and writes its real UUID into `wrangler.jsonc`.

## Local development on Windows

Requirements: Node.js 20 or later, npm and a Cloudflare account. Open PowerShell in this project folder.

```powershell
npm install
npm run check
npm test
```

The tests run locally and do not contact Cloudflare or email providers.

To run the website locally:

```powershell
npm run db:local
npm run dev
```

Wrangler prints a local URL. Local D1 storage is separate from the remote database. The secure enquiry form stays in direct-contact fallback mode until Turnstile and email settings are configured.

## Link the existing D1 database safely

The Cloudflare account already showed a D1 database named `stratax-enquiries` in the previous deployment log. The Wrangler file intentionally does not contain a guessed UUID.

Run:

```powershell
npx wrangler login
npm run link-db
```

The script reads the authenticated account's D1 database list, finds the exact existing database name and updates `wrangler.jsonc` with its real UUID. It does not create, delete, rename or modify a database. If it cannot find the database, it stops and prints the exact next command; it will not silently create a duplicate.

After the ID is linked, apply the migration:

```powershell
npm run db:remote
```

The migration uses `CREATE TABLE IF NOT EXISTS` and creates indexes. It does not delete existing tables or records.

## Configure the production form

The website only reveals the online form after `/api/config` returns a configured Turnstile site key. If the backend is not ready, it shows direct email and WhatsApp contact options instead of a dead form or false success message.

### Turnstile

1. In Cloudflare, create a Turnstile widget for `stratax.tech` and `www.stratax.tech`.
2. Put its **site key** into `TURNSTILE_SITE_KEY` in `wrangler.jsonc`.
3. Set its **secret key** as a Worker secret:

```powershell
npx wrangler secret put TURNSTILE_SECRET_KEY
```

The Worker verifies the token server-side, and checks the expected action and hostname. The browser widget alone is not treated as security.

### Email notification

1. Verify `stratax.tech` as a sending domain in Resend.
2. Confirm that `website@stratax.tech` is authorised to send from that domain. Change `EMAIL_FROM` in `wrangler.jsonc` only to an approved sender.
3. Set the Resend API key as a Worker secret:

```powershell
npx wrangler secret put RESEND_API_KEY
```

The notification destination defaults to `hello@stratax.tech`. API credentials are never placed in frontend JavaScript.

### Deploy

The Worker name in `wrangler.jsonc` is `stratax-websitenew`, matching the existing Cloudflare Workers project shown in the supplied deployment log. The configuration contains one top-level environment, so the previous warning about multiple Wrangler environments is removed.

After linking D1, applying the migration and configuring the two secrets and Turnstile site key:

```powershell
npm run check
npm test
npm run deploy
```

For Cloudflare Workers Builds connected to GitHub, keep the repository root at this project root and the deploy command as `npx wrangler deploy` or `npm run deploy`. The configured Worker name must match the Cloudflare project name.

**Do not push this build to the production `main` branch until the local test suite passes, the D1 ID has been linked, the migration has been applied and the form secrets are configured.** Use a separate Git branch/preview deployment first. Do not change Nameserver, DNS, Zoho MX, SSL or existing custom-domain settings as part of this code update.

## Enquiry backend behaviour

`GET /api/config` returns only the public Turnstile site key.

`GET /api/health` checks whether D1 is reachable and returns a minimal health response.

`POST /api/enquiries`:

1. Requires a same-origin JSON request from an allowed hostname.
2. Applies the Cloudflare Worker rate-limit binding.
3. Enforces a request-body size limit.
4. Validates name, reply method, contact address, selected service, message length and privacy acknowledgement on the server.
5. Silently acknowledges but does not store honeypot submissions.
6. Verifies Turnstile server-side, including action and hostname.
7. Stores the enquiry in D1 using a parameterised SQL statement.
8. Sends an email notification through Resend after the database write.

The record is saved before email notification. If Resend is temporarily unavailable, the enquiry remains in D1 with `notification_status = 'failed'` and the error is logged with its reference. The visitor's IP is used as the rate-limit key but is not stored in the enquiry table.

The endpoint does not expose a public route to list, read, edit or delete enquiries. Rate limiting is an abuse-control layer, not a guaranteed strict global quota.

## Business details used

- Stratax
- `hello@stratax.tech`
- `+92 371 6798008`
- WhatsApp: `https://wa.me/923716798008`
- Lahore, Pakistan; remote-first, in-person meetings by arrangement
- LinkedIn: `https://www.linkedin.com/company/strataxhq/`

The homepage intentionally does not publish a street address, map pin, office hours or dedicated-office claim. The supplied information named two different roads, and the strategy confirms that Stratax does not have a dedicated office. The website therefore uses the accurate city-level location only.

## Commercial content choices

- Primary offer: Management Reporting System Setup.
- Primary discipline: Business Intelligence & Management Reporting.
- Supporting offers: Reporting & Workflow Automation; Business Software & Integrations.
- Market segments are not presented as proven specialisations.
- No client logos, fabricated testimonials, inflated results, office claims or team departments are used.
- The reporting demonstration is synthetic data, not client work or a forecast.
- Contributor capacity is described as founder-led and project-supported.

## Privacy note before launch

The privacy page explains what the form collects and which service providers operate it. Stratax should confirm and document its actual enquiry-retention period and review the final provider configuration before production launch.
