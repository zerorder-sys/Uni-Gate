# UniGate

UniGate is a self-hosted, code-gated publishing platform for Markdown and HTML documents. One six-character access code opens one published document for one browser tab. A hidden administrator flow exposes a complete publishing workspace behind the same gateway. The public interface is built around a Liquid Glass visual system with a real, map-driven optical refraction path on Chromium and conservative CSS fallbacks elsewhere.

The production application is a single same-origin Node service: Express serves the compiled React application and the API from one process, so there is no separate frontend host or CORS configuration.

## Contents

- [Feature overview](#feature-overview)
- [Stack and architecture](#stack-and-architecture)
- [Local development](#local-development)
- [Production configuration](#production-configuration)
- [Environment reference](#environment-reference)
- [Access and security model](#access-and-security-model)
- [Publishing workflow](#publishing-workflow)
- [Markdown authoring](#markdown-authoring)
- [HTML authoring](#html-authoring)
- [Media](#media)
- [Appearance and Liquid Glass](#appearance-and-liquid-glass)
- [Backups and restore](#backups-and-restore)
- [Deploying to Render](#deploying-to-render)
- [Testing and validation](#testing-and-validation)
- [Known limitations](#known-limitations)
- [Project structure](#project-structure)
- [Scripts](#scripts)

## Feature overview

### Public gateway

- Six-character access code input, normalized to uppercase and restricted to `A-Z0-9`.
- `143UNI` is reserved for the administrator challenge and can never be issued as a content code.
- No public list of codes, no admin link, and no discoverable administrator route.
- Content grants live in `sessionStorage`, so a normal new tab or browser restart requires the code again.
- Optional light/dark/system theme, display-quality preference, mobile layout and reduced-motion support.
- `noindex, nofollow, noarchive` on every response.
- The gateway panel uses optical refraction on supported Chromium browsers; other engines use a balanced blur/tint fallback.

### Publishing workspace

- Overview dashboard with page, code, visit and storage summaries.
- Page list with search, filters, sorting, bulk actions and a recycle bin.
- Rich Markdown and HTML editor with autosave, conflict detection, split/preview/full modes, a format switch, file import, media insertion for Markdown and keyboard search.
- Immutable version history with diffs and restore-to-draft.
- Publish snapshots, scheduled publish and scheduled unpublish.
- Per-page maintenance mode.
- Access-code issuance, limits, expiry, labels, notes, bulk enable/disable/delete and revocation of existing grants.
- Media library with protected files, thumbnails, usage checks, public branding flags and storage budget.
- Redemption analytics by day, page and code, with CSV export.
- Activity-log review with success, denied and failure outcomes.
- Appearance Studio for glass presets, slots, background, typography, layout and scoped public CSS.
- Runtime settings for site content, feature toggles, limits, retention and maintenance.
- Streaming ZIP backup and staged restore with checksum validation, conflict policy and transactional apply.

### Reader

- Published snapshot rendering, not a live draft.
- Full HTML pages launched on demand into a full-screen isolated sandbox with their own styles and scripts.
- Session-bound protected media, range requests and short-lived signed media tickets.
- GFM, syntax highlighting, KaTeX math, Mermaid diagrams, callouts, resource embeds and heading table of contents.
- Reading progress, updated timestamp, access expiry polling and a newer-version prompt.
- Explicit `Lock & return` action that revokes the grant.

## Stack and architecture

| Layer | Technology |
| --- | --- |
| Frontend | React 19, Vite 7, TypeScript, Tailwind CSS 4, React Router 7 |
| Client data | TanStack Query, React Hook Form, Zod, Radix UI, Lucide, Motion |
| Editor | CodeMirror 6 with Markdown and HTML language support |
| Markdown | react-markdown, remark GFM/directives/math, rehype-katex, highlight.js, Mermaid |
| HTML delivery | Signed, device-bound tickets with a dedicated CSP and sandboxed opaque-origin frame |
| Server | Express 5, TypeScript, Node.js 24 |
| Database | MongoDB 7+ replica set, official MongoDB Node driver |
| Files | MongoDB GridFS (`assets` bucket) |
| Auth | Argon2id administrator password, HMAC-derived opaque tokens, MongoDB-backed sessions |
| ZIP | `yazl` / `yauzl` streaming archives |
| Images | `sharp`; uploads are validated, optimized and thumbnailed |
| Tests | Vitest, Supertest, MongoDB Memory Server replica set, Playwright |

### Database boundary

The database name is hard-coded to **`unigate`** and the application refuses a connection string whose optional database path is anything else. It creates and uses only collections inside `unigate`. It never reads or writes another application database such as `semtrack`.

The URI may omit the database path or include `/unigate`:

```text
mongodb+srv://USER:PASSWORD@cluster.example.mongodb.net/unigate?retryWrites=true&w=majority
```

A path such as `/semtrack` is rejected at startup. The recommended Atlas database user has `readWrite` on `unigate` only.

### Replica set requirement

Code redemption uses a transaction to enforce the redemption limit atomically, and restore uses transactions for all-or-nothing commits. The server checks the MongoDB `hello` response at startup and refuses a standalone `mongod`. Use MongoDB Atlas or another replica-set deployment.

### Single service

`dist/server/index.mjs` serves both the API and `dist/client`. The health endpoint is `/health`. In production the app trusts one reverse-proxy hop for Render.

## Local development

### Prerequisites

- Node.js **24.15.0** (`.node-version` and `engines` pin the 24.x line).
- npm 11 or newer.
- A MongoDB replica set, or no `MONGODB_URI` at all for the built-in local MongoDB Memory Server.
- Playwright browsers only if you intend to run browser tests.

### First run

```bash
npm ci
copy .env.example .env
npm run dev
```

On Windows PowerShell use `Copy-Item .env.example .env` instead of `copy` if preferred.

`npm run dev`:

- Starts Express and Vite middleware together at `http://localhost:3000` (or `PORT`).
- Starts an isolated MongoDB Memory Server replica set on port `27981` when `MONGODB_URI` is empty.
- Stores local database files under `.local/db`.
- Prompts for an administrator password on first use and stores the generated Argon2id hash and session secret in `.local/development.json` (mode `0600`).
- Uses `.env` when present but deliberately overrides `NODE_ENV` with `development` for this command.

To reset local state, stop the server and remove `.local/`. To use a real Atlas database during development, set `MONGODB_URI` in `.env` and provide `ADMIN_PASSWORD_HASH` and `SESSION_SECRET`.

### Administrator access

1. Open the portal.
2. Enter `143UNI`.
3. Enter the administrator password on the challenge screen.
4. The workspace opens at `/admin`.

The reserved code creates a five-minute login challenge; the password is verified with Argon2id. There is intentionally no visible `/admin` link or portal button.

### Production-mode local check

```bash
npm run build
npm start
```

`npm start` loads `.env` when it exists, serves the built client, and uses production security settings. Production requires an `https://` `APP_ORIGIN`; use a local HTTPS proxy or a temporary non-production environment if testing secure cookies locally.

## Production configuration

Generate the administrator hash interactively:

```bash
npm run admin:hash-password
```

Create a session secret with Node:

```bash
node -e "console.log(require('node:crypto').randomBytes(48).toString('base64url'))"
```

Required production values:

```dotenv
NODE_ENV=production
MONGODB_URI=mongodb+srv://USER:PASSWORD@cluster.example.mongodb.net/unigate?retryWrites=true&w=majority
MONGODB_DB=unigate
ADMIN_GATE_CODE=143UNI
ADMIN_PASSWORD_HASH=$argon2id$v=19$m=65536,t=3,p=1$...$...
SESSION_SECRET=<at least 32 random characters>
APP_ORIGIN=https://your-service.onrender.com
```

`APP_ORIGIN` must be the exact canonical origin: no trailing slash and no path. In production it must use HTTPS. Changing `SESSION_SECRET` invalidates all administrator sessions, visitor grants and media tickets, so treat it as a stable key and not a rotating per-deploy secret.

The first successful database connection seeds the settings document with defaults and creates required indexes. There is no separate migration command.

## Environment reference

| Variable | Required | Default | Notes |
| --- | --- | --- | --- |
| `NODE_ENV` | Production | `development` | One of `development`, `test`, `production`. |
| `PORT` | No | `3000` | Render supplies its own port automatically. |
| `MONGODB_URI` | Yes | — | Must select `unigate` or omit the database path. A replica set is mandatory. |
| `MONGODB_DB` | Yes in templates | `unigate` | Must be exactly `unigate`; the app still opens `unigate` directly. |
| `ADMIN_GATE_CODE` | Yes in templates | `143UNI` | Must be exactly `143UNI`; this is the hidden administrator flow. |
| `ADMIN_PASSWORD_HASH` | Yes | — | Argon2id hash in the exact `$argon2id$v=19$...` format. Never store the plaintext password. |
| `SESSION_SECRET` | Yes | — | At least 32 characters; used for HMAC token hashing and session credential binding. |
| `APP_ORIGIN` | Yes | — | Canonical origin. HTTPS is enforced in production. |
| `APP_DEFAULT_NAME` | No | `UniGate` | Used only when settings are first seeded. |
| `APP_DEFAULT_TIMEZONE` | No | `Asia/Kolkata` | Used only when settings are first seeded. |
| `VISITOR_SESSION_TTL_MINUTES` | No | `480` | Maximum visitor grant lifetime; per-code expiry can shorten it. |
| `ADMIN_SESSION_TTL_MINUTES` | No | `720` | Administrator session lifetime. |
| `MAX_MARKDOWN_BYTES` | No | `1048576` | Document content limit for Markdown and HTML pages. The name is retained for compatibility and it is also the upper bound for the runtime setting. |
| `MAX_IMAGE_BYTES` | No | `5242880` | Applies to original and optimized images. |
| `MAX_ATTACHMENT_BYTES` | No | `10485760` | Text/CSV/Markdown attachment limit. |
| `MAX_PDF_BYTES` | No | `15728640` | PDF limit. |
| `MAX_AUDIO_BYTES` | No | `15728640` | Audio limit. |
| `MAX_VIDEO_BYTES` | No | `26214400` | Video limit. |
| `STORAGE_BUDGET_MB` | No | `100` | GridFS media budget; runtime settings may only lower it below this cap. |
| `MONGODB_MAX_POOL_SIZE` | No | `10` | Driver connection pool size. |

Runtime settings can lower limits and retention, but cannot raise them above the environment maximum. Media storage is counted in MongoDB GridFS, so `STORAGE_BUDGET_MB` should fit the Atlas plan's disk allowance.

## Access and security model

### Visitor grants

- A code is exactly six characters from `A-Z0-9`.
- Redemption happens in a MongoDB transaction: code lookup, enabled/expiry/limit checks, published-page checks, usage increment, grant creation and analytics update commit together.
- A client-generated UUIDv4 request id makes retries idempotent. Retrying the same code with the same request id returns the existing grant instead of consuming another redemption.
- A grant is bound to the code revision and page access revision. Changing a code, disabling it, unpublishing, archiving, trashing, restoring, or changing page access invalidates existing grants.
- Grants are bearer tokens. The client keeps the token in `sessionStorage`; the server stores only an HMAC derivative.
- Media tickets are signed, expire after five minutes, and are bound to the visitor grant plus the HTTP-only `ug_device` cookie. Protected media is rechecked against the published version on every ticket use.
- HTML documents use the same ticket pattern. The five-minute ticket is bound to the visitor grant (or administrator session) and the `ug_device` cookie, and the published version format and access state are rechecked when the frame loads.
- `Lock & return` revokes the grant server-side and clears the tab token.

### Administrator sessions

- The administrator flow always begins with the reserved gate code and a short-lived challenge cookie.
- The password is verified with Argon2id using the configured hash.
- The session token is random; only its HMAC is stored in MongoDB.
- Cookies are `HttpOnly`, `SameSite=Strict`, scoped to `/api/v1`, and `Secure` in production.
- Mutating admin requests require a CSRF header derived from the session.
- Sessions are revoked on logout and expire through a MongoDB TTL index.

### Request protections

- Helmet with a restrictive CSP; raw HTML embedded in Markdown is not rendered.
- HTML page content is intentionally not sanitized. It is served with its own CSP and `sandbox` directive, then embedded in a sandboxed iframe without `allow-same-origin`, so it runs in an opaque origin with no access to the gateway's cookies, storage, DOM or administrator APIs.
- Strict same-origin verification for non-GET `/api` requests.
- `Origin` and `Sec-Fetch-Site` checks.
- Helmet HSTS in production and `noindex` headers globally.
- Rate limits: 30 redemptions per 10 minutes per IP; 8 administrator login attempts per 15 minutes per IP.
- Upload processing is limited to two concurrent operations per process.
- Restore previews are limited to two staged archives per database.
- Security-relevant failures are recorded in the activity log without storing private document text.

### Public branding assets

Logo, favicon and wallpaper media may be explicitly marked as `branding`. Those files are the only media served without either a visitor grant or an administrator session. All other uploads remain protected. Branding must be an image, and unassigning it from settings is required before changing it back to protected.

### Scoped public CSS

Custom CSS is intentionally not a full stylesheet. The allowlisted selectors are:

```text
.portal-title
.tagline
.welcome
.reader-body
.public-footer
```

The allowlisted properties are:

```text
color
background-color
font-style
font-weight
text-align
text-decoration
letter-spacing
line-height
border-color
```

Values may be hex colors, simple keywords, or bounded lengths/percentages. URLs, CSS functions, escapes, at-rules, arbitrary selectors and extra declarations are rejected. Rules are automatically scoped to `.public-presentation`.

## Publishing workflow

1. Create a draft or duplicate an existing page.
2. Edit the working draft in CodeMirror. Autosave updates the draft only; it does not publish.
3. Use `Save` for a manual checkpoint. Checkpoints and publish/schedule operations create immutable snapshots.
4. Publish to create a snapshot and set it as the published version. Visitor access always uses a snapshot, never the editable draft.
5. Schedule a future publish or unpublish. Scheduling snapshots the content at scheduling time, so later draft edits do not alter the scheduled release.
6. Unpublish, archive or trash to revoke current access; recycle-bin pages retain their content until purge or configured retention cleanup.
7. Restore a historical version to the working draft. The current draft is checkpointed first.

A scheduled publish is advanced by the reconciliation loop at startup, every 60 seconds while the service is awake, and before relevant API requests. It is not a durable external job queue.

## Markdown authoring

Supported syntax includes:

- GFM tables, task lists, strikethrough and autolinks.
- Heading IDs (`section-1`, `section-2`, …), table of contents and reading progress.
- Fenced code blocks with highlight.js.
- Inline math with `$...$` and display math with `$$...$$`.
- Mermaid diagrams in fenced `mermaid` code blocks. Mermaid is loaded lazily and restricts unsafe directives.
- External links only over HTTPS, without embedded credentials. Hash links are allowed.
- Raw HTML is skipped by the renderer.

### Callouts

```markdown
:::note
Useful context.
:::

:::info
Additional information.
:::

:::warning
Something needs attention.
:::

:::success
Confirmed result.
:::

:::details{title="More detail"}
Collapsed content.
:::
```

### Resource directives

```markdown
::youtube[dQw4w9WgXcQ]

::linkcard[https://example.com]{title="External resource"}

::pdf[media:00000000-0000-0000-0000-000000000000]{label="Specification"}

::video[media:00000000-0000-0000-0000-000000000000]{label="Walkthrough"}

::audio[media:00000000-0000-0000-0000-000000000000]{label="Interview"}

::file[media:00000000-0000-0000-0000-000000000000]{label="Download"}
```

Images use the normal Markdown form with a media id:

```markdown
![Alt text](media:00000000-0000-0000-0000-000000000000)
```

The editor's media picker inserts the correct reference. Referenced media is checked against the upload library when a draft is saved or published.

## HTML authoring

A page can publish either a Markdown document or a complete HTML document. Choose **HTML** in the editor's document-format switch, or use **Import HTML** to load a `.html`/`.htm` file as UTF-8. The source is autosaved, versioned, scheduled and published through the same workflow as Markdown; snapshots, restore, duplication and backups retain the format.

- The HTML source is published as authored. Inline and external CSS and JavaScript run, including scripts that modify the document at runtime.
- The delivered document has its own response CSP. The main application CSP does not apply to the sandboxed frame.
- HTML is not sanitized. Treat every HTML page as trusted administrator code, exactly like custom application code.
- Switching format does not convert content. Markdown switched to HTML is interpreted as HTML source, and HTML switched back to Markdown is interpreted as Markdown.
- The editor preview and version previews use the same ticket and sandbox path as the published reader.
- Raw HTML embedded inside a Markdown page is still skipped. Use the HTML format when a full document is required.

### HTML isolation and delivery

Published HTML is never returned as part of the JSON document payload. The reader shows the page title and description with a **Load page** button, then opens the document in a viewport-filling stage:

- The five-minute ticket is HMAC-signed and bound to the visitor grant (or administrator session) and the HTTP-only `ug_device` cookie. It is requested when the reader launches the page, and the published version format and access state are rechecked when the frame loads.
- The response is `text/html` with `Cache-Control: private, no-store`, its own restrictive CSP and a `sandbox` directive.
- The stage fills the viewport and keeps a small **Exit page** control visible over the document.
- The iframe also declares `sandbox="allow-scripts allow-forms allow-popups allow-modals allow-downloads"`. It does **not** include `allow-same-origin` or `allow-popups-to-escape-sandbox`, so the frame and any popups it opens run in an opaque origin.
- The HTML document cannot read the parent page, gateway cookies, `sessionStorage` grants, administrator sessions or administrator API responses. It cannot navigate the top-level page.
- External HTTPS resources are allowed so real pages can load fonts, scripts, images and APIs. Those requests originate from the visitor's browser and can expose the visitor's IP address to the external host.
- Forms, downloads, modals and popups are enabled for compatibility. Mutating administrator APIs still require the administrator session cookie, the CSRF header and same-origin verification.

Protected `media:` references are a Markdown rendering feature. They are not resolved inside HTML pages. Use self-contained data URIs, public branding URLs or external HTTPS assets in HTML documents.

## Media

- Accepted types: JPEG, PNG, WebP, GIF, PDF, MP3, OGG/Opus, WAV, M4A, MP4, WebM, plain text, CSV and Markdown.
- File signatures and extensions are checked; declared MIME types must match the detected type.
- Images are auto-rotated and re-encoded to WebP except GIFs; thumbnails are generated for the library.
- Decoded image pixel limits guard against decompression bombs.
- Files are stored in GridFS inside the `unigate` database, not on the Render filesystem.
- Protected files are served only through the ticket flow. Range requests are supported for audio and video.
- Storage accounting is transactional; uploads fail rather than exceed the configured budget.
- Unused media is blocked from deletion while referenced by a page, a historical version or branding.

## Appearance and Liquid Glass

The Appearance Studio controls:

- Built-in presets: Crystal Clear, Soft Frosted, Dark Liquid, Light Liquid, Deep Glass, Subtle Glass and Solid Minimal.
- Custom presets, duplicated or renamed.
- Slot assignments: global, homepage, navigation, card, control and dialog.
- Refractive index, refraction strength, thickness, bezel width, edge curvature, transparency, blur, saturation, radius, rim, highlights, light direction, shadow and animation intensity.
- Convex-circle, convex-squircle, concave and lip surface profiles.
- Background type, wallpaper, overlay, opacity, position, sizing and animation.
- Typography, reading width, panel width, alignment, spacing, header/footer toggles, code-cell style and branding.
- Runtime quality preference: Automatic, Ultra Liquid Glass, Balanced, Lightweight or Disabled.

### Rendering behavior

The optical implementation is map-driven, not a static image:

1. `optics.ts` computes a bounded Snell's-law approximation over the selected surface profile.
2. Canvas generates a displacement map and a specular/rim map.
3. Results are cached by surface size and optical parameters and regenerated through a `ResizeObserver`.
4. On Chromium, the gateway composites a viewport-aligned copy of the configured scene inside the panel, applies `feGaussianBlur`, `feImage`, `feDisplacementMap` and `feBlend` through a normal SVG filter, and clips the result to the panel.
5. A raster probe in `capabilities.ts` verifies that an SVG displacement filter actually changes pixels before enabling the optical path.

Chromium's `backdrop-filter` applies color and blur primitives but does not visibly displace backdrop pixels with `feDisplacementMap`. UniGate therefore does not claim backdrop displacement; it uses the scene-composited filter path on Chromium and disables optical displacement on other engines.

Firefox and WebKit use the balanced CSS blur/tint fallback by design. Playwright WebKit coverage is an approximation of Safari, not a claim of device-level Safari validation.

The scene copy is only used on the public gateway panel. Admin surfaces, navigation and dialogs use the regular CSS glass treatment. The optical layer assumes the portal scene is the background directly behind the gateway; third-party extension overlays or content placed behind the panel by custom code are not part of the refraction.

Animation pauses when the page is hidden. `prefers-reduced-motion` is respected by Motion components, and the quality preference can disable backdrop blur entirely.

## Backups and restore

### Export

`Backup and restore → Export backup` streams a ZIP containing:

- `manifest.json` and `settings.json`.
- Pages, immutable versions, access codes, media records, analytics and activity logs.
- Original media binaries under `files/`.
- Page source and format metadata for every Markdown and HTML draft and version.
- Optional exclusion of analytics and/or activity logs.

A single-page bundle exports the source as `document.md` or `document.html` and rewrites referenced media into a `media/` folder.

Excluded by design: administrator password hash, administrator sessions, login challenges, visitor grants, rate-limit records and staged restores.

Backups contain private documents, original files and **plaintext access codes**. They are not encrypted by UniGate. Store them in a private, access-controlled location. HTML page bundles are active content: open an exported `document.html` in an isolated profile or edit it as text rather than double-clicking an untrusted archive.

### Restore

`Validate a backup` uploads a ZIP and performs a dry run:

- ZIP structure, entry count and expansion limits.
- Manifest and schema versions.
- Settings and custom CSS validation.
- Media filename, size, checksum, MIME and pixel validation.
- Page/version/media reference consistency.
- Code uniqueness and reserved-code rejection.
- Analytics key consistency.

A valid archive is staged in GridFS for 30 minutes. Applying it uses a single transaction and either aborts on any conflict or replaces existing records. Affected visitor grants are revoked. Restored media is accounted against the storage budget. One archive operation runs at a time per process, and at most two restore previews may be staged.

Archive limits include a 48 MB metadata cap, 50,000 entries, per-entry expansion limits and the configured storage budget. This is a backup for this application, not a raw `mongodump`.

## Deploying to Render

The repository includes `render.yaml` for one free Render web service.

### 1. Prepare MongoDB Atlas

1. Create an Atlas cluster that is a replica set. Atlas shared and dedicated clusters provide this; a standalone `mongod` does not.
2. Create a database user with `readWrite` on `unigate` only. Do not grant access to unrelated databases.
3. Add a network-access rule for Render. Render's free service does not provide a fixed outbound IP, so you may need `0.0.0.0/0`; restrict this if your plan provides static egress.
4. Copy the SRV connection string, replace credentials, and ensure the path is `/unigate` or omitted.
5. Confirm the user can connect and the cluster has sufficient storage for the configured media budget.

### 2. Prepare secrets

```bash
npm run admin:hash-password
node -e "console.log(require('node:crypto').randomBytes(48).toString('base64url'))"
```

Keep the hash and secret out of Git.

### 3. Create the Render service

1. Push this repository to GitHub.
2. In Render, create a new Blueprint and select the repository.
3. Apply `render.yaml`.
4. Set these secret environment variables when prompted:
   - `MONGODB_URI`
   - `ADMIN_PASSWORD_HASH`
   - `APP_ORIGIN` — the final `https://...` origin with no trailing slash
5. `SESSION_SECRET` is generated by Render from the blueprint.
6. Wait for the build and health check. The build runs `npm ci --include=dev && npm run build`; the start command is `npm start`.

### 4. Verify

- `https://YOUR-ORIGIN/health` returns `{"status":"ready"}`.
- The portal loads and `System online` appears.
- A test content code opens a published page.
- `143UNI` followed by the administrator password opens the workspace.
- A small upload persists after a service restart.
- `APP_ORIGIN` exactly matches the browser origin, otherwise same-origin checks and cookies will fail.

### Render operational notes

- Use **one** service instance. Backup operation locks and upload concurrency are process-local. Sessions and rate limits are in MongoDB, but the service is designed as a single instance.
- The free plan sleeps after inactivity. Scheduled publishing and retention cleanup only advance while the service is awake; a scheduled post may publish late after the next wake-up. Use a paid always-on instance if exact scheduling matters.
- GridFS keeps media in MongoDB. There is no Render persistent disk requirement.
- `sharp` and `argon2` are native dependencies. The Render build needs a supported Linux runtime; the lockfile includes their platform packages. Check build logs if a native prebuild is unavailable.
- Configure alerting for `/health`, MongoDB connection failures and storage budget growth.

## Testing and validation

The repository was validated locally on Windows with Node 24.15.0:

```text
npm run lint        pass
npm run typecheck   pass
npm test            28 tests passed (2 files)
npm run test:e2e    15 tests passed (Chromium, Firefox, WebKit)
npm run build       pass
npm audit --omit=dev 0 vulnerabilities
```

Unit and integration tests use an isolated MongoDB Memory Server **replica set**. The test fixture always creates a database named `unigate`, generates random credentials, and never reads a developer database or `semtrack`. The first test run downloads a MongoDB 7.0.24 binary (roughly 600 MB) into the local MongoDB Memory Server cache.

Browser tests build the production bundle, start an isolated service on port `3198`, seed a rich Markdown page and a sandboxed HTML page, and cover:

- Public portal behavior, input normalization, mobile layout and theme/quality preferences.
- Tab-scoped grants, rich Markdown, Mermaid, locking, and a fresh tab losing access.
- HTML description entry, on-demand full-screen delivery through a signed ticket, and working inline styles and scripts inside the sandboxed frame.
- Chromium optical pixel displacement plus conservative fallback assertions for Firefox and WebKit.
- Administrator login, Markdown/HTML editor autosave and format switching, private HTML preview, appearance samples and workspace navigation.

Commands:

```bash
npm run lint
npm run typecheck
npm test
npx playwright install
npm run test:e2e
npm run build
```

`npm run test:e2e` runs the production build first. Running `npx playwright test` directly assumes `dist/client` is current.

### Build notes

The Vite build emits harmless warnings about Zod annotation comments and large Mermaid/editor chunks. Mermaid and the editor are lazy-loaded; the build succeeds despite the chunk-size advisory.

## Known limitations

- **Live Render smoke test only.** The production deployment has been checked for a healthy database connection, public settings, the protected portal and the sandboxed HTML ticket route, but it has not been load-tested or subjected to a long-running soak test.
- **Optical refraction is Chromium-only.** Firefox and WebKit use the balanced fallback. Chromium uses a scene-composited displacement filter rather than `backdrop-filter` displacement, because the latter does not move backdrop pixels reliably. Playwright WebKit is not a real Safari/iPhone test.
- **Render free-plan sleeps.** Scheduled publishing and cleanup are not continuous background jobs. Exact-time scheduling requires an always-on plan.
- **Single administrator.** There is no multi-user admin, roles, invitations, email delivery or password-reset flow.
- **Single-instance design.** Backup/upload concurrency is process-local; do not horizontally scale without redesigning those locks.
- **Backups are unencrypted.** They include content, media and plaintext access codes. Protect the archive outside the app.
- **No antivirus or content sanitization service.** Uploads are type/signature/pixel validated, and raw HTML embedded in Markdown is not rendered. HTML pages are intentionally not sanitized: they are trusted administrator code, isolated in a sandboxed opaque-origin frame. An administrator-supplied PDF, media file or HTML page should still be treated as untrusted outside the app.
- **HTML pages can contact external services.** Full HTML permits external HTTPS resources, so a page can load third-party assets or APIs and expose the visitor's IP address to those hosts. Isolation prevents access to the gateway, not to the wider internet.
- **HTML media references are not expanded.** Protected `media:` tickets are a Markdown feature. Use data URIs, public branding URLs or external HTTPS assets in HTML documents.
- **MongoDB is external state.** Backups cover the `unigate` application data, not Atlas users, network rules or cluster settings. Atlas snapshots and access control remain the operator's responsibility.
- **Custom CSS is deliberately narrow.** It is not a general-purpose theme engine.
- **Local development MongoDB is not production.** The bundled memory server is for convenience and tests; use Atlas or a managed replica set for durable hosting.
- **Browser codec support varies.** MP4/WebM and audio playback depend on the browser and platform build.

## Project structure

```text
client/src
  app/                 React entry, routing and site context
  design/
    liquid-glass/      optics, maps, capability probe and GlassSurface
    components/        shared UI primitives
    Scene.tsx          background scene renderer
  features/markdown/   Markdown, math, extensions and Mermaid
  features/html/       Sandboxed HTML frame
  pages/public/        portal, login and reader
  pages/admin/         CMS screens
  services/            API client and query helpers
  styles/              public, admin and reading CSS
server/src
  app.ts               Express application, CSP, health and error handling
  access.ts            redemption, grants, admin challenge/login
  admin.ts             dashboard, codes, analytics and settings
  pages.ts             page CRUD, versions, scheduling and operations
  media.ts             upload validation, GridFS, tickets and streaming
  html.ts              signed HTML tickets and sandboxed delivery
  backup.ts            streaming export, validation, staging and restore
  publishing.ts        snapshots, access revisions and reconciliation
  database.ts          MongoDB setup, indexes, sessions and transactions
  config.ts            environment validation and initial settings
shared
  schema.ts            Zod schemas and shared types
  glass.ts             glass presets, ranges and quality types
  custom-css.ts        scoped CSS allowlist
scripts
  dev.mjs              local Vite/Express/MongoMemoryServer launcher
  password.mjs         Argon2id password-hash generator
  wallpaper.mjs        procedural Viridian Field wallpaper generator
tests
  integration.test.ts  API/integration coverage
  optics.test.ts       glass/optics math coverage
  browser/portal.spec.ts
```

## Scripts

| Script | Purpose |
| --- | --- |
| `npm run dev` | Local Express + Vite + MongoDB Memory Server development server. |
| `npm run build` | Typecheck, build the client, bundle the server. |
| `npm start` | Run the production server; loads `.env` if present. |
| `npm run lint` | ESLint over client, server, shared, scripts and tests. |
| `npm run typecheck` | TypeScript without emitting. |
| `npm test` | Vitest unit/integration tests. |
| `npm run test:e2e` | Production build, then Playwright across three browser engines. |
| `npm run admin:hash-password` | Interactive Argon2id hash generator. |
