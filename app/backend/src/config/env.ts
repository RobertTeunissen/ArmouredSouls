/**
 * Environment configuration — Zod-validated, fail-fast in production.
 *
 * Why this exists:
 * - Bare `process.env.X` returns `string | undefined`. Code that asserts
 *   non-null with `!` crashes at runtime in some random service when an env
 *   var is missing on deploy, instead of failing clearly at startup.
 * - Manual `parseInt(... || 'default')` boilerplate scattered across files
 *   gets inconsistent. One schema = one source of truth.
 * - Zod gives us type-narrowed access: `config.bcryptSaltRounds` is
 *   `number`, not `number | undefined`.
 *
 * Behavior:
 * - In **production**: invariants are strict. Missing required vars
 *   (DATABASE_URL, non-default JWT_SECRET) cause `process.exit(1)`.
 * - In **development / test / acceptance**: lenient. Invalid numeric values
 *   silently fall back to defaults so a fat-fingered `.env` doesn't block
 *   local work. Acceptance behaves like dev intentionally — historical test
 *   contracts depend on this.
 *
 * Add new env vars by extending `EnvSchema` below. Update `.env.example` and
 * `.env.production.example` in the same commit so deploys don't drift.
 */

import { z } from 'zod';
import { config as loadDotenv } from 'dotenv';
import cron from 'node-cron';

// ---------------------------------------------------------------------------
// dotenv side-effect
// ---------------------------------------------------------------------------

/**
 * Load `.env` once at module-load time, before any `process.env` read.
 *
 * Why this lives here and not in `index.ts`:
 * ESM evaluates imports before the module body runs. Anything imported by
 * `index.ts` that calls `getConfig()` at module load (e.g. `logger.ts`) would
 * cache `process.env` *before* `index.ts` got a chance to run `dotenv.config()`,
 * silently producing a config from raw OS env only. Folding the dotenv load
 * into the env module guarantees `.env` is in `process.env` by the time the
 * first read happens, regardless of import order.
 *
 * `dotenv.config()` is idempotent — multiple calls are harmless. It also
 * doesn't override variables that were already set in the OS environment, so
 * CI/production-style runs (where vars are injected by the runtime) are
 * unaffected.
 */
loadDotenv();

// ---------------------------------------------------------------------------
// Schema — pre-coercion (raw string env)
// ---------------------------------------------------------------------------

/**
 * Coerce a numeric env var with bounds. Out-of-range or non-numeric values
 * fall back to `fallback` rather than throwing — preserves the original
 * lenient behavior for optional numeric knobs (rate limits, salt rounds).
 */
const numericString = (
  fallback: number,
  opts: { min?: number; max?: number } = {},
) =>
  z.preprocess((val) => {
    if (val === undefined || val === '') return fallback;
    const n = Number(val);
    if (Number.isNaN(n)) return fallback;
    if (opts.min !== undefined && n < opts.min) return fallback;
    if (opts.max !== undefined && n > opts.max) return fallback;
    return n;
  }, z.number());

/** Comma-separated string list, trimmed and empty-filtered. */
const csvList = z
  .string()
  .optional()
  .transform((val) =>
    (val ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
  );

/** "true" / "false" string → boolean. Anything else (or unset) → false. */
const boolFlag = z
  .string()
  .optional()
  .transform((val) => val === 'true');

const EnvSchema = z
  .object({
    // ── Runtime ────────────────────────────────────────────────────────
    NODE_ENV: z
      .enum(['development', 'test', 'acceptance', 'production'])
      .default('development'),
    PORT: numericString(3001),
    LOG_LEVEL: z
      .enum(['debug', 'info', 'warn', 'error'])
      .default('info'),

    // ── Database ───────────────────────────────────────────────────────
    // Optional at schema level; production-only requirement is enforced in
    // `superRefine` below to keep dev/test ergonomics (no DATABASE_URL needed
    // for unit tests that don't touch Prisma).
    DATABASE_URL: z.string().optional().default(''),

    // ── Authentication ─────────────────────────────────────────────────
    JWT_SECRET: z.string().default('default-dev-secret'),
    FINANCE_REPORT_REFERENCE_SECRET: z.string().optional(),
    // Unset or empty → per-environment default (see `defaultJwtExpiration`).
    JWT_EXPIRATION: z.string().optional(),
    BCRYPT_SALT_ROUNDS: numericString(10, { min: 4, max: 31 }),

    // ── Rate limiting ─────────────────────────────────────────────────
    RATE_LIMIT_WINDOW_MS: numericString(60_000, { min: 1 }),
    RATE_LIMIT_MAX_REQUESTS: numericString(30, { min: 1 }),
    USER_ECONOMIC_RATE_LIMIT_MAX: numericString(100, { min: 1 }),
    LOGIN_RATE_LIMIT_WINDOW_MS: numericString(900_000, { min: 1 }),
    LOGIN_RATE_LIMIT_MAX: numericString(10, { min: 1 }),

    // ── CORS ──────────────────────────────────────────────────────────
    CORS_ORIGIN: csvList,

    // ── Scheduler ─────────────────────────────────────────────────────
    SCHEDULER_ENABLED: boolFlag,
    LEAGUE_SCHEDULE: z.string().default('0 8 * * *'),
    TOURNAMENT_SCHEDULE: z.string().default('0 10 * * *'),
    TAGTEAM_SCHEDULE: z.string().default('0 11 * * *'),
    SETTLEMENT_SCHEDULE: z.string().default('0 0 * * *'),
    KOTH_SCHEDULE: z.string().default('0 13 * * *'),
    TEAM_2V2_LEAGUE_SCHEDULE: z.string().default('0 9 * * *'),
    TEAM_3V3_LEAGUE_SCHEDULE: z.string().default('0 14 * * *'),
    TEAM_2V2_TOURNAMENT_SCHEDULE: z.string().default('0 15 * * *'),
    TEAM_3V3_TOURNAMENT_SCHEDULE: z.string().default('0 18 * * *'),
    GRAND_MELEE_SCHEDULE: z.string().default('0 17 * * *'),

    // ── Automaton Turn_Step (supersedes spec 55 R7.10) ────────────────
    AUTOMATON_TURN_CONCURRENCY: numericString(3, { min: 1, max: 8 }),
    AUTOMATON_TURN_STEP_MAX_MS: numericString(21_600_000, { min: 300_000, max: 82_800_000 }),
    AUTOMATON_TURN_STEP_SCHEDULE_MARGIN_MS: numericString(900_000, { min: 0, max: 7_200_000 }),

    // ── Season System (Spec #45) ──────────────────────────────────────
    SEASON_LENGTH_CYCLES: numericString(100, { min: 1 }),
    PREPARATION_LENGTH_CYCLES: numericString(2, { min: 0 }),
    COUNTDOWN_CYCLES: numericString(7, { min: 0 }),
    ACCOLADE_DEPTH: numericString(10, { min: 1 }),
    RETAINED_IMAGES_PER_STABLE: numericString(20, { min: 1 }),

    // ── Monitoring & alerts ──────────────────────────────────────────
    MONITORING_DISCORD_WEBHOOK: z.string().optional(),
    DISCORD_WEBHOOK_URL: z.string().optional(),
    DAILY_REPORT_SCHEDULE: z.string().default('30 0 * * *'),

    // ── Optional integrations ────────────────────────────────────────
    APP_BASE_URL: z.string().optional(),
    ENABLE_MODERATION: boolFlag,
    /** Release label shown on Cycle Controls' "Backend restarted" markers. */
    DEPLOY_TAG: z.string().max(80).optional(),

    // ── Testing & diagnostics ──────────────────────────────────────────
    /** Target size of the generated-stable population (default 150). */
    GENERATED_STABLE_TARGET: numericString(150, { min: 0 }),
    /** Statement timeout for Prisma queries (ms, default 30000). */
    DB_STATEMENT_TIMEOUT_MS: numericString(30_000),
    /** Database pool max connections (default derived from NODE_ENV). */
    DB_POOL_MAX: numericString(20, { min: 1, max: 100 }),

  })
  .superRefine((env, ctx) => {
    // CORS runs with `credentials: true`, so a wildcard would let any site make
    // credentialed requests. The `cors` package matches entries exactly, so a
    // pattern such as `https://*.example.com` would never match either.
    // Development ignores CORS_ORIGIN (fixed localhost list), so this applies to
    // every other environment, including acceptance and test.
    if (env.NODE_ENV !== 'development' && env.CORS_ORIGIN.some((origin) => origin.includes('*'))) {
      ctx.addIssue({
        code: 'custom',
        path: ['CORS_ORIGIN'],
        message: 'CORS_ORIGIN must list explicit origins; wildcards are not allowed because credentials are enabled',
      });
    }

    // Production-only invariants. Acceptance / staging deploys SHOULD also
    // set real values, but enforcing here would break tests that rely on
    // the lenient pre-Zod behavior. Keep the strict check production-only.
    if (env.NODE_ENV !== 'production') return;

    if (!env.DATABASE_URL) {
      ctx.addIssue({
        code: 'custom',
        path: ['DATABASE_URL'],
        message: 'DATABASE_URL must be set in production',
      });
    }

    if (!env.FINANCE_REPORT_REFERENCE_SECRET) {
      ctx.addIssue({
        code: 'custom',
        path: ['FINANCE_REPORT_REFERENCE_SECRET'],
        message: 'FINANCE_REPORT_REFERENCE_SECRET must be set in production. Generate with: openssl rand -hex 32',
      });
    }

    if (
      env.JWT_SECRET === 'default-dev-secret' ||
      env.JWT_SECRET === 'dev-secret-change-in-production'
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['JWT_SECRET'],
        message: 'JWT_SECRET must be a non-default value in production. Generate with: openssl rand -hex 32',
      });
    }
  });

// ---------------------------------------------------------------------------
// Public types & accessors
// ---------------------------------------------------------------------------

/**
 * Parsed, validated, type-safe environment configuration.
 *
 * Field names mirror the surrounding code — kept camelCase intentionally
 * so existing call sites (`config.databaseUrl`, `config.jwtSecret`) keep
 * working without a churn-heavy rename.
 */
export interface EnvConfig {
  nodeEnv: 'development' | 'test' | 'acceptance' | 'production';
  port: number;
  logLevel: 'debug' | 'info' | 'warn' | 'error';
  databaseUrl: string;
  jwtSecret: string;
  financeReportReferenceSecret: string | undefined;
  jwtExpiration: string;
  bcryptSaltRounds: number;
  corsOrigins: string[];
  schedulerEnabled: boolean;
  rateLimitWindowMs: number;
  rateLimitMaxRequests: number;
  userEconomicRateLimitMax: number;
  loginRateLimitWindowMs: number;
  loginRateLimitMax: number;
  leagueSchedule: string;
  tournamentSchedule: string;
  tagTeamSchedule: string;
  settlementSchedule: string;
  kothSchedule: string;
  team2v2LeagueSchedule: string;
  team3v3LeagueSchedule: string;
  team2v2TournamentSchedule: string;
  team3v3TournamentSchedule: string;
  grandMeleeSchedule: string;
  // ── Automaton Turn_Step (supersedes spec 55 R7.10) ────────────────
  /**
   * Automaton_Turns run in parallel within one Turn_Step (1–8, default 3).
   * The runner clamps it to ⌊(DB_POOL_MAX − 5) / 2⌋ so 5 pool connections
   * always stay free for players; 1 restores sequential turns.
   */
  automatonTurnConcurrency: number;
  /**
   * Longest a Turn_Step keeps starting turns, from its start (ms, default
   * 6 h). The only bound when no scheduler job is known (scheduler off).
   */
  automatonTurnStepMaxMs: number;
  /**
   * A Turn_Step stops starting turns this long before the next scheduled
   * cycle-scheduler job (ms, default 15 min).
   */
  automatonTurnStepScheduleMarginMs: number;
  // ── Season System (Spec #45) ──────────────────────────────────────
  /** Competitive cycles per season. */
  seasonLengthCycles: number;
  /** Preparation cycles before each Competitive_Phase. */
  preparationLengthCycles: number;
  /** Trailing competitive cycles during which the countdown banner appears. */
  countdownCycles: number;
  /** Top placements captured per Hall of Records category at rollover. */
  accoladeDepth: number;
  /** Maximum retained custom robot images per stable. */
  retainedImagesPerStable: number;
  /** Discord webhook URL for ops alerts. No fallback: DISCORD_WEBHOOK_URL is the player channel. */
  monitoringDiscordWebhook: string | undefined;
  /** Generic Discord webhook for player notifications. */
  discordWebhookUrl: string | undefined;
  dailyReportSchedule: string;
  /** Base URL of the deployed app, used in notification links. */
  appBaseUrl: string | undefined;
  deployTag: string | undefined;
  /** Force-enable image moderation in development and test environments. */
  enableModeration: boolean;
  /** Target size of the generated-stable population. */
  generatedStableTarget: number;
  /** Statement timeout for Prisma queries (ms). */
  dbStatementTimeoutMs: number;
  /** Database pool max connections. */
  dbPoolMax: number;
}

/** Token lifetime everywhere except acceptance. */
const DEFAULT_JWT_EXPIRATION = '24h';
/**
 * Token lifetime on acceptance (ACC, #615). ACC is the running game: players
 * stay logged in for 30 days instead of re-entering every stable's password
 * daily. Other environments keep the 24h default.
 */
const ACCEPTANCE_JWT_EXPIRATION = '30d';

/** Default token lifetime for an environment when `JWT_EXPIRATION` is unset. */
const defaultJwtExpiration = (nodeEnv: EnvConfig['nodeEnv']): string =>
  nodeEnv === 'acceptance' ? ACCEPTANCE_JWT_EXPIRATION : DEFAULT_JWT_EXPIRATION;

const toEnvConfig = (parsed: z.infer<typeof EnvSchema>): EnvConfig => ({
  nodeEnv: parsed.NODE_ENV,
  port: parsed.PORT,
  logLevel: parsed.LOG_LEVEL,
  databaseUrl: parsed.DATABASE_URL,
  jwtSecret: parsed.JWT_SECRET,
  financeReportReferenceSecret: parsed.FINANCE_REPORT_REFERENCE_SECRET || undefined,
  jwtExpiration: parsed.JWT_EXPIRATION || defaultJwtExpiration(parsed.NODE_ENV),
  bcryptSaltRounds: parsed.BCRYPT_SALT_ROUNDS,
  corsOrigins:
    parsed.NODE_ENV === 'development'
      ? [
          'http://localhost:5173',
          'http://localhost:3000',
          'http://127.0.0.1:5173',
          'http://127.0.0.1:3000',
        ]
      : parsed.CORS_ORIGIN,
  schedulerEnabled: parsed.SCHEDULER_ENABLED,
  rateLimitWindowMs: parsed.RATE_LIMIT_WINDOW_MS,
  rateLimitMaxRequests: parsed.RATE_LIMIT_MAX_REQUESTS,
  userEconomicRateLimitMax: parsed.USER_ECONOMIC_RATE_LIMIT_MAX,
  loginRateLimitWindowMs: parsed.LOGIN_RATE_LIMIT_WINDOW_MS,
  loginRateLimitMax: parsed.LOGIN_RATE_LIMIT_MAX,
  leagueSchedule: parsed.LEAGUE_SCHEDULE,
  tournamentSchedule: parsed.TOURNAMENT_SCHEDULE,
  tagTeamSchedule: parsed.TAGTEAM_SCHEDULE,
  settlementSchedule: parsed.SETTLEMENT_SCHEDULE,
  kothSchedule: parsed.KOTH_SCHEDULE,
  team2v2LeagueSchedule: parsed.TEAM_2V2_LEAGUE_SCHEDULE,
  team3v3LeagueSchedule: parsed.TEAM_3V3_LEAGUE_SCHEDULE,
  team2v2TournamentSchedule: parsed.TEAM_2V2_TOURNAMENT_SCHEDULE,
  team3v3TournamentSchedule: parsed.TEAM_3V3_TOURNAMENT_SCHEDULE,
  grandMeleeSchedule: parsed.GRAND_MELEE_SCHEDULE,
  automatonTurnConcurrency: parsed.AUTOMATON_TURN_CONCURRENCY,
  automatonTurnStepMaxMs: parsed.AUTOMATON_TURN_STEP_MAX_MS,
  automatonTurnStepScheduleMarginMs: parsed.AUTOMATON_TURN_STEP_SCHEDULE_MARGIN_MS,
  seasonLengthCycles: parsed.SEASON_LENGTH_CYCLES,
  preparationLengthCycles: parsed.PREPARATION_LENGTH_CYCLES,
  countdownCycles: parsed.COUNTDOWN_CYCLES,
  accoladeDepth: parsed.ACCOLADE_DEPTH,
  retainedImagesPerStable: parsed.RETAINED_IMAGES_PER_STABLE,
  monitoringDiscordWebhook: parsed.MONITORING_DISCORD_WEBHOOK || undefined,
  discordWebhookUrl: parsed.DISCORD_WEBHOOK_URL || undefined,
  dailyReportSchedule: parsed.DAILY_REPORT_SCHEDULE,
  appBaseUrl: parsed.APP_BASE_URL || undefined,
  deployTag: parsed.DEPLOY_TAG || undefined,
  enableModeration: parsed.ENABLE_MODERATION,
  generatedStableTarget: parsed.GENERATED_STABLE_TARGET,
  dbStatementTimeoutMs: parsed.DB_STATEMENT_TIMEOUT_MS,
  dbPoolMax: parsed.DB_POOL_MAX,
});

/**
 * Format a Zod issue list into a human-readable error block. We can't use
 * the project logger here because env validation runs before the logger is
 * configured — `process.stderr.write` is the lowest-friction option.
 */
const formatIssues = (issues: z.ZodIssue[]): string =>
  issues
    .map((issue) => {
      const path = issue.path.length > 0 ? issue.path.join('.') : '(root)';
      return `  - ${path}: ${issue.message}`;
    })
    .join('\n');

/**
 * Validate all cron schedule expressions using node-cron. Called after Zod
 * parse succeeds to catch syntactically invalid cron strings that Zod (a
 * plain string check) cannot detect.
 *
 * On failure: writes to stderr identifying the offending env var and exits
 * with code 1 — the application must not start with an invalid schedule.
 */
function validateCronExpressions(config: EnvConfig): void {
  const cronFields: Array<[string, string]> = [
    ['LEAGUE_SCHEDULE', config.leagueSchedule],
    ['TOURNAMENT_SCHEDULE', config.tournamentSchedule],
    ['TAGTEAM_SCHEDULE', config.tagTeamSchedule],
    ['KOTH_SCHEDULE', config.kothSchedule],
    ['SETTLEMENT_SCHEDULE', config.settlementSchedule],
    ['TEAM_2V2_LEAGUE_SCHEDULE', config.team2v2LeagueSchedule],
    ['TEAM_3V3_LEAGUE_SCHEDULE', config.team3v3LeagueSchedule],
    ['TEAM_2V2_TOURNAMENT_SCHEDULE', config.team2v2TournamentSchedule],
    ['TEAM_3V3_TOURNAMENT_SCHEDULE', config.team3v3TournamentSchedule],
    ['GRAND_MELEE_SCHEDULE', config.grandMeleeSchedule],
    ['DAILY_REPORT_SCHEDULE', config.dailyReportSchedule],
  ];

  for (const [envVar, expression] of cronFields) {
    if (!cron.validate(expression)) {
      process.stderr.write(
        `\nFATAL: Invalid cron expression for ${envVar}: "${expression}"\n`,
      );
      process.exit(1);
    }
  }
}

/**
 * Validate `process.env` against `EnvSchema`. On failure, write all issues
 * to stderr and exit with code 1. On success, return the typed config.
 *
 * Exported for testing — application code should use {@link getConfig}.
 */
export function loadEnvConfig(): EnvConfig {
  const result = EnvSchema.safeParse(process.env);

  if (!result.success) {
    process.stderr.write(
      `\nFATAL: Invalid environment configuration.\n${formatIssues(result.error.issues)}\n\n` +
        `Check .env, .env.example, and .env.production.example.\n\n`,
    );
    process.exit(1);
  }

  const config = toEnvConfig(result.data);
  validateCronExpressions(config);
  return config;
}

// ---------------------------------------------------------------------------
// Singleton
// ---------------------------------------------------------------------------

let _config: EnvConfig | null = null;

/**
 * Get the validated config singleton. Initializes on first call. Safe to
 * call from anywhere — the underlying validation runs at most once per
 * process.
 */
export function getConfig(): EnvConfig {
  if (!_config) {
    _config = loadEnvConfig();
  }
  return _config;
}

/**
 * Reset the cached config. Tests use this to re-read mutated env vars
 * between cases. Production code must not call this.
 */
export function _resetConfigForTesting(): void {
  _config = null;
}
