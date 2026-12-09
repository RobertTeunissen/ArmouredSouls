# Product Requirements Document: Security

**Project**: Armoured Souls  
**Document Type**: Product Requirements Document (PRD)  
**Version**: v2.3  
**Last Updated**: November 24, 2026  
**Status**: ✅ Implemented  
**Owner**: Robert Teunissen

**Revision History**:

v1.0 (Jan 24, 2026): Initial security strategy (aspirational)  
v2.0 (Apr 10, 2026): Complete rewrite — documents actual implemented security controls, removes aspirational content (GDPR, mobile security, WAF, VPC), adds Security Playbook from Specs 11/12  
v2.1 (Nov 8, 2026): "What needs a login" — closed the last anonymous player endpoints (league standings, leaderboards, Hall of Records, ELO chart, log summary)
v2.2 (Nov 19, 2026): Ownership and input-validation sections describe the protections that run (`robotImagePath` + `assertSelectable`, enum sort keys, facility rows by `(userId, facilityType)`). Removed the never-used `safeImageUrl`, `orderByColumn`, `verifyFacilityOwnership`, `requestLogger.redactSensitive`, `verifyToken` and `verifyPassword` (#614).  
v2.3 (Nov 24, 2026): a `401 INVALID_CREDENTIALS` from a form (Profile password change) no longer ends the session in the client; before, a mistyped current password signed the player out.  

---

**Related Documents**:
- [ARCHITECTURE.md](ARCHITECTURE.md) — System architecture and risk register
- [ERROR_CODES.md](../guides/ERROR_CODES.md) — Error code reference
- [PRD_SERVICE_DIRECTORY.md](PRD_SERVICE_DIRECTORY.md) — Security service domain

---

## Table of Contents

1. [Overview](#1-overview)
2. [Authentication](#2-authentication)
3. [Authorization](#3-authorization)
4. [Input Validation](#4-input-validation)
5. [Rate Limiting](#5-rate-limiting)
6. [HTTP Security Headers](#6-http-security-headers)
7. [Transaction Integrity](#7-transaction-integrity)
8. [Security Monitoring](#8-security-monitoring)
9. [ESLint Security Rules](#9-eslint-security-rules)
10. [Dependency Scanning](#10-dependency-scanning)
11. [Security Playbook](#11-security-playbook)

---

## 1. Overview

Security is enforced at multiple layers: input validation at the API boundary (Zod), authentication via JWT, authorization via role checks and ownership verification, transaction integrity via row-level locking, and monitoring via the SecurityMonitor singleton.

**Key source files**:
- Middleware: `src/middleware/auth.ts`, `schemaValidator.ts`, `rateLimiter.ts`, `userRateLimiter.ts`, `ownership.ts`
- Services: `src/services/auth/` (JWT, password, user), `src/services/security/` (monitor, logger)
- Utilities: `src/utils/securityValidation.ts` (Zod primitives), `src/lib/creditGuard.ts` (spending lock)

---

## 2. Authentication

### JWT Tokens
- **Library**: `jsonwebtoken`
- **Expiration**: Configurable via `JWT_EXPIRATION` env var (default: `24h`; `30d` on acceptance, the running game, #615)
- **Secret**: `JWT_SECRET` env var (required in production, falls back to dev default locally)
- **Payload**: `{ userId, username, role, tokenVersion }`
- **Token version**: Incremented on password change to invalidate all existing tokens

### Password Hashing
- **Library**: `bcrypt`
- **Salt rounds**: Configurable via `BCRYPT_SALT_ROUNDS` (default: 10, valid: 4–31)
- **Registration**: Lenient rules (8–128 chars, any characters)
- **Password change**: Stricter rules (requires uppercase, lowercase, number)

### What needs a login
Every API endpoint requires a valid token, except:
- `POST /api/auth/register` and `/login` (signing in; logging out only clears the token in the browser, so other devices stay signed in by design — the unused `POST /logout`, which bumped `tokenVersion`, was removed in Nov 2026),
- `GET /api/health` (deploy checks and uptime monitoring),
- the uploaded image files, which `<img>` tags fetch without a token.

Until November 2026 the league standings and instances (`/api/leagues/:tier/*`), the leaderboards (`/api/leaderboards/*`), the Hall of Records (`/api/records`), the robot ELO chart and the event-log summary answered anonymous requests. They now use `authenticateToken` (the ELO chart reads `/api/analytics/robot/:id/metric/elo`; the old `/robot/:id/elo`, the log summary, `/performance` and `/integrity` were removed as unused in Nov 2026). Their responses are `Cache-Control: private`. `tests/unit/signedInOnlyRoutes.route.test.ts` pins this. A new endpoint without `authenticateToken` needs a stated reason in this list.

### Middleware
- `authenticateToken` — Validates JWT on every protected route, attaches `user` to request
- Token version check — Rejects tokens issued before the user's last password change
- Automaton check (Spec #55) — Rejects any token whose user has `stableType = automaton` through the same 401 path

### 401 vs 403 (client session handling)
A missing, invalid, expired or revoked token is always `401`. `403` means "signed in, but not allowed": not your resource (`Access denied`), a prestige gate, a Refinement Lab tier lock, or an admin-only route. The frontend client (`app/frontend/src/utils/apiClient.ts`) ends the session and redirects to `/login` only on a backend-shaped `401` from a non-auth route; a `403` is passed to the screen that made the request. A `401` with code `INVALID_CREDENTIALS` is a wrong password in a form (Profile's "current password"), not a bad token, so it also stays with the screen.

### Automaton accounts (Spec #55)
Automaton_Stables are `users` rows nobody can sign in to:
- **Login:** `POST /login` returns the generic `401 Invalid credentials` for an `automaton` user before `bcrypt.compare`, so the response and timing do not reveal that the account exists.
- **Tokens:** `authenticateToken` rejects an `automaton` user (401), so even a forged or leaked token for one is useless.
- **Password and account reset:** `resetPassword` and `performAccountReset` throw `AUTOMATON_ACCOUNT_LOCKED` (409) before hashing or deleting anything.
- **Password hash:** Activation stores `hashPassword(randomBytes(32).toString('hex'))`; the plain value is never stored or logged.
- **Public exposure:** player endpoints select only `stableType` for the Automaton_Badge. Franchise, backstory, strategy, Goal_Targets, Team_Names, Event_Order and blueprint data are admin-only; `SENSITIVE_ROBOT_FIELDS` strips the robot's blueprint link. Draft_Automatons have no `users` row and cannot appear in any public listing.

---

## 3. Authorization

### Role-Based Access Control
Two roles: `user` and `admin`.

- `requireAdmin` middleware — Returns generic "Admin access required" (never reveals which admin endpoints exist)
- All unauthorized admin access attempts logged via `securityMonitor.logAuthorizationFailure()`

### Ownership Verification
Every mutation on a user-owned resource verifies ownership before proceeding:

- `verifyRobotOwnership(tx, robotId, userId)` — 403 on mismatch
- `verifyWeaponOwnership(tx, inventoryId, userId)` — 403 on mismatch
- Facilities are never addressed by id from the client: purchases and upgrades look up the row by `(userId, facilityType)` for the authenticated user (`facilityUpgradeService`), so another stable's facility cannot be reached.

Ownership checks run inside transaction boundaries to prevent TOCTOU races. Failures return generic "Access denied" — never reveal whether the resource exists.

---

## 4. Input Validation

### Zod Schema Validation
Every route handler uses `validateRequest` middleware with Zod schemas. The `custom-routes/require-validate-request` ESLint rule enforces 100% coverage — any route without `validateRequest` fails lint.

`...validated(schemas, handler)` (same module) is `validateRequest(schemas)` plus a handler that receives the parsed values typed by their schemas (`{ params, query, body }`), so a route reads `params.id` as a number instead of re-parsing `req.params.id`. The lint rule treats it like `validateRequest`, including the `params` and `body` key checks. New routes should prefer it; `routes/robots.ts`, `routes/tournaments.ts` and `routes/analytics.ts` use it.

Zod's default `.strip()` mode removes unknown fields, preventing mass-assignment.

### Centralized Primitives (`securityValidation.ts`)

| Primitive | Pattern | Used For |
|-----------|---------|----------|
| `safeName` | `/^[a-zA-Z0-9 _\-'.!]+$/`, 1–50 chars | Robot names, stable names |
| `safeSlug` | `/^[a-zA-Z0-9_-]+$/`, 1–100 chars | URL slugs (no `..`, `/`, `%2e`) |
| `positiveInt` | Coerced positive integer | ID parameters |
| `positiveIntParam` | String → validated → number | Route params (`:id`) |
| `robotImagePath` | `.webp` preset under `/assets/robots…` or own upload under `/uploads/user-robots/<userId>/`, no `..`, max 200 chars | Robot portrait paths |
| `safeEnum(values)` | Strict enum | Loadout types, stances, etc. |
| `paginationQuery` | `{ page, limit }` with max 100 | Paginated endpoints |

---

## 5. Rate Limiting

### IP-Based Limiters

| Limiter | Window | Max Requests | Scope |
|---------|--------|-------------|-------|
| General API | 60s | 300 | All `/api/*` routes |
| Auth (register) | 60s | 30 | `/api/auth/register` |
| Login | 15 min | 10 | `/api/auth/login` |

### User-Based Limiters

| Limiter | Window | Max Requests | Key | Scope |
|---------|--------|-------------|-----|-------|
| Economic | 1 min | 60 | `userId` | Weapon purchase, facility upgrade, robot creation, attribute upgrade |
| Account reset | 1 hour | 3 | `userId` | `/api/onboarding/reset-account` and `/api/onboarding/reset-eligibility` |
| Practice Arena | 15 min | 30 battles | `userId` | `/api/practice-arena/battle` |
| Admin password reset | 15 min | 10 | `userId` | `POST /api/admin/users/:id/reset-password` |

All rate limit violations tracked by `SecurityMonitor`. Repeated violations (>5 in 1 hour on economic endpoints) trigger a `rate_limit_escalation` security event visible in the admin Security Dashboard.

---

## 6. HTTP Security Headers

Helmet.js configured with explicit directives:

```typescript
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      imgSrc: ["'self'", "data:", "https:"],
    },
  },
  hsts: { maxAge: 31536000, includeSubDomains: true },
  referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
}));
```

Mitigates: XSS, clickjacking, MIME sniffing, protocol downgrade.

---

## 7. Transaction Integrity

### lockUserForSpending Pattern

All credit-spending endpoints use `lockUserForSpending` inside a Prisma interactive transaction:

```typescript
const result = await prisma.$transaction(async (tx) => {
  const user = await lockUserForSpending(tx, userId);
  // Re-read all mutable state INSIDE the transaction
  // Validate against re-read values
  // Perform mutation
});
```

This prevents race conditions where concurrent requests read stale balances.

### Multi-Row Serialization

For operations that span multiple rows (team creation), use `pg_advisory_xact_lock`:

```typescript
await tx.$executeRaw`SELECT pg_advisory_xact_lock(${lockKey})`;
```

---

## 8. Security Monitoring

### SecurityMonitor Singleton

Tracks and logs security events in real-time:

- Rate limit violations (per user, per endpoint)
- Authorization failures (admin endpoint probing)
- Spending anomalies
- Validation failures (rejected input)

### Admin Security Dashboard (Spec 12)

Accessible at `/admin/security` (redesigned November 2026; details in `docs/guides/ADMIN_PANEL_GUIDE.md` §Security). Per window (24 hours / 7 days / 30 days): which signal types fired, the stables behind them, and failed logins and malformed requests by source IP with failed-login bursts (5+ from one IP within 15 minutes).

### Logging

Security signals are stored in `security_events` (90-day retention, survives deploys) by `securityEventStore.persistSecuritySignal()` and also written to the dedicated security log (`logs/security.log`). Writes are fire-and-forget and never affect the request.

- `securityMonitor.logFailedLogin()` — wrong password, unknown name or Automaton name at login (`failed_login`; the matched account and IP, never the submitted values)
- `securityMonitor.trackRateLimitViolation()` / `trackAnonymousRateLimit()` — any limiter refusal, per player or by IP (`rate_limit`)
- `securityMonitor.logAuthorizationFailure()` — another stable's resource or a non-admin on an admin endpoint (`ownership_violation`)
- `securityMonitor.trackConflict()` — one `race_condition_burst` when a player's 409s reach 11 within a minute
- `securityMonitor.trackRobotCreation()` — one `robot_creation_burst` at the 4th robot within 10 minutes
- `securityMonitor.logValidationFailure()` — `malformed_request` only without a logged-in user; a player's own malformed request goes to the security log only

Not recorded: admin page views and spending. Rapid spending (₡3M in 5 minutes) was removed: it equals the starting balance and flagged normal shopping.

---

## 9. ESLint Security Rules

`eslint-plugin-security` in the backend ESLint config:

| Rule | Level | Catches |
|------|-------|---------|
| `detect-eval-with-expression` | error | `eval()` with dynamic input |
| `detect-no-csrf-before-method-override` | error | CSRF middleware ordering |
| `detect-buffer-noassert` | error | Buffer reads without bounds checking |
| `detect-new-buffer` | error | Deprecated `new Buffer()` |
| `detect-non-literal-require` | warn | Dynamic `require()` calls |
| `detect-possible-timing-attacks` | warn | Non-constant-time comparisons |
| `detect-non-literal-regexp` | warn | User input in RegExp |
| `detect-unsafe-regex` | warn | ReDoS-vulnerable patterns |
| `detect-child-process` | warn | Child process execution |
| `detect-pseudoRandomBytes` | warn | Non-cryptographic random |

`error`-level rules block CI. Run `pnpm run lint` to check.

---

## 10. Dependency Scanning

### CI/CD Integration

The `security-audit` job in `.github/workflows/ci.yml` runs on every push and PR. Both apps use one shared gate, `.github/scripts/audit-gate.mjs`, which is unit tested by `audit-gate.test.mjs` in the same job:

- It runs `pnpm audit --json --prod` in the app directory and fails on any **high or critical** production advisory whose GHSA ID is not in the allowlist. Moderate and low advisories are listed but do not block. Dev dependencies are reported (`audit-report-*-full.json`) but not gated, because they are not deployed.
- It parses the npm v6 envelope that pnpm emits (`advisories`, keyed by `github_advisory_id`). It also accepts the npm v7+ `vulnerabilities` envelope, so a change in tooling cannot quietly bypass the gate.
- It **fails closed** in three cases:
  - The audit output is empty, unparseable, an error envelope or an unrecognised shape.
  - The parser finds fewer high/critical entries than the report's own `metadata.vulnerabilities` tally.
  - The allowlist is malformed.
- Allowlist entries whose `nextReviewDate` has passed raise a workflow warning. They do not fail the build.
- The production and full JSON reports are uploaded as the `security-audit-reports` artifact.
- A failing gate triggers the Discord failure alert.

Run it locally from the repository root with `node .github/scripts/audit-gate.mjs --cwd app/backend --label backend`.

### Vulnerability Allowlist

When a vulnerability can't be immediately fixed, document it in `.security-audit-allowlist.json`:

```json
{
  "allowlist": [{
    "id": "GHSA-xxxx-xxxx-xxxx",
    "package": "affected-package",
    "justification": "Only used in development",
    "reviewDate": "2026-03-01",
    "nextReviewDate": "2026-06-01"
  }]
}
```

The gate ignores advisories whose GHSA ID is listed. Every entry needs all five fields, a valid GHSA ID and ISO dates; a malformed entry fails the gate. Review each entry by its `nextReviewDate`.

### Resolved: the audit gate parsed the wrong envelope

Until October 2026 both inline audit steps read `audit.vulnerabilities`, which is the npm v7+ shape. `pnpm audit --json` emits the npm v6 `advisories` envelope, so the gate could never fail. As a result, exact-version `pnpm.overrides` pins (`fast-uri`, `ip-address`, `sharp`, `brace-expansion`) became vulnerable again without CI noticing. The shared `audit-gate.mjs` replaced both steps. It implements the four requirements recorded for this defect: it reads `advisories` keyed on `github_advisory_id`, cross-checks against the metadata tally, fails closed on bad output, and keeps the logic in one tested file. Its tests include a real pre-fix backend report, which the gate rejects with six high/critical advisories.

**Overrides:** a `pnpm.overrides` entry pinned to an exact version stops both Dependabot and normal updates from moving past it. When you add a security override, record why. Re-check the override whenever the gate reports that package.

---

## 11. Security Playbook — Known Exploit Patterns

Every new endpoint must be reviewed against this list.

### Race Condition on Balance Checks
**Exploit**: Concurrent requests bypass balance validation.  
**Prevention**: `lockUserForSpending` in Prisma transaction. Re-read all mutable state inside transaction.

### Stored XSS via Name Fields
**Exploit**: `<script>` tags in robot/stable names.  
**Prevention**: `safeName` Zod primitive (character allowlist).

### Path Traversal via Slug Parameters
**Exploit**: `../` or `%2e` in URL slugs.  
**Prevention**: `safeSlug` Zod primitive (alphanumeric + underscore + hyphen only).

### Attribute Upgrade Race Condition
**Exploit**: Concurrent upgrades bypass academy caps.  
**Prevention**: Re-read robot attributes inside transaction after acquiring lock.

### Team Creation Race Condition
**Exploit**: Concurrent team creation for same robots.  
**Prevention**: `pg_advisory_xact_lock` for multi-row serialization.

### Duplicate Weapon Equip
**Exploit**: Concurrent equip assigns same weapon to multiple robots.  
**Prevention**: Atomic `updateMany` with WHERE clause including current state, inside transaction.

### Robot imageUrl Protocol Injection
**Exploit**: `javascript:`, `data:`, or `../` in image URLs.  
**Prevention**: `robotImagePath` Zod primitive (only bundled presets or `/uploads/user-robots/` WebP paths; no protocol, no `..`), and `assertSelectable` checks an upload belongs to the player's Image_Library.

### SQL ORDER BY Column Injection
**Exploit**: User-supplied column names in ORDER BY.  
**Prevention**: sort parameters are `z.enum` allowlists mapped to Prisma `orderBy` (e.g. `LOSSES_SORT_KEYS`); raw SQL takes values only as bound parameters.

### Account Reset DDoS
**Exploit**: Spamming reset endpoint (heavy DB operations).  
**Prevention**: Dedicated rate limiter (3/hour per user), tracked by SecurityMonitor.

### Unauthorized Admin API Access
**Exploit**: Non-admin users probing admin endpoints.  
**Prevention**: `requireAdmin` middleware, generic error message, all attempts logged.

### Admin Password Reset Abuse
**Exploit**: Compromised admin mass-resets passwords across many user accounts.  
**Prevention**: Per-admin rate limit (10 requests per 15 minutes), audit trail via `AuditLog` with `eventType: "admin_password_reset"`, `tokenVersion` invalidation on every reset, all attempts (success and failure) logged via `SecurityMonitor`.

### Image Upload Content Moderation
**Exploit**: Users upload NSFW, malicious, or non-image files disguised as images.  
**Prevention**:
- **Fail-closed moderation**: If the moderation model (nsfwjs MobileNetV2 on ONNX Runtime, see `app/backend/models/README.md`) is unavailable or returns invalid scores, all uploads are rejected (HTTP 503 `MODERATION_UNAVAILABLE`). No image is ever stored without passing moderation.
- **NSFW hard block**: Images exceeding NSFW thresholds (porn ≥ 0.3, hentai ≥ 0.3, sexy ≥ 0.5) are rejected with HTTP 422 `IMAGE_MODERATION_FAILED`. No override available.
- **Robot-likeness soft warning**: Images with low drawing + neutral scores (< 0.6) trigger a 422 `LOW_ROBOT_LIKENESS` warning. Users can override via `?acknowledgeRobotLikeness=true`. Both warnings and overrides are logged.
- **Two-step preview/confirm flow**: Preview step validates, moderates, and processes the image but stores nothing to disk. Only after explicit user confirmation is the image persisted. Pending uploads are held in an in-memory `PendingUploadCache` with 5-minute TTL and max 3 entries per user.
- **Magic byte validation**: File type is determined by magic bytes (JPEG `FF D8 FF`, PNG `89 50 4E 47`, WebP `RIFF....WEBP`), not declared MIME type. Prevents disguised executables.
- **Non-guessable UUID URLs**: Stored as `uploads/user-robots/{userId}/{uuid}.webp` using `crypto.randomUUID()`. Prevents URL enumeration.
- **Separate storage path**: User uploads stored under `uploads/user-robots/`, never co-located with bundled preset images in `app/frontend/src/assets/robots/`.
- **Dual audit logging**: NSFW rejections logged to both `AuditLog` DB (`image_moderation_rejection`) and `SecurityMonitor` (severity: medium). Robot-likeness warnings (`image_robot_likeness_warning`) and overrides (`image_robot_likeness_override`) logged at severity: low.
- **Confirmation token security**: Tokens are UUIDs validated via Zod. Expired/invalid tokens return 410 `PREVIEW_EXPIRED`.
- **Upload rate limiting**: Per-user limit of 5 uploads per 10-minute window via `express-rate-limit`, keyed by `userId` (runs after `authenticateToken`). Violations tracked by `SecurityMonitor`.
- **Client-side crop preview**: Frontend renders a 512×512 center-crop preview before upload, reducing unnecessary server round-trips.

### Automaton Admin Endpoints and Image Uploads (Spec #55)
**Exploit**: Abuse of the Automaton admin API (spending on behalf of stables, path traversal through image uploads, leaking admin-only stable data).  
**Prevention**:
- **Admin only**: every `/api/admin/automatons` route runs `authenticateToken` + `requireAdmin` (with the shared admin rate limit of 120 requests per minute) and validates params, query and body with `validateRequest` + Zod.
- **Audited**: every mutation is recorded with `recordAction` (`automaton.*` operations, Catalogue_Key, field names only, never submitted values), including rejected requests.
- **No direct game control**: there is no endpoint to run a turn, delete an active stable, change a balance, or edit live robots, teams, subscriptions or weapons. Automaton spending happens only in the Turn_Step through the domain services and `Credit_Mutation_Service`.
- **Upload path guards**: blueprint images go to `uploads/automatons/{catalogueKey}/{uuid}.webp`. The path is built from validated components only (`catalogueKey` matches `^[a-z0-9-]{3,40}$`, the file name is a generated UUID), and the resolved path must sit under the store directory with a trailing separator. Multer memory storage with a 2 MB limit; `fileValidationService` checks magic bytes and `imageProcessingService` re-encodes to 512×512 WebP. Content moderation is not applied, matching the admin changelog image precedent; the request is admin-only and audited.
- **Catalogue tooling**: Catalogue_Sync and Catalogue_Unpack validate every file with the strict catalogue schema (unknown keys such as `image` are rejected) and refuse to overwrite files without `--force`; sync never deletes anything.
