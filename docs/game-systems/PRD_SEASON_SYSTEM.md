# Season System

**Spec:** #45 (Automaton additions: #55) · **Status:** Implemented · **Last updated:** October 2026

Authoritative description of the season structure. This supersedes backlog item #41, which had prestige and achievements persisting across seasons.

## Purpose

Before seasons, Armoured Souls ran one endless timeline. Credits accumulated past the point where anything was left to buy, facility levels only ever rose, and a player who joined months late was permanently behind. Seasons bound the timeline so that scarcity returns, the meta can shift, and a new player joining mid-season is in the same race as everyone else.

## Structure

A season has two phases:

| Phase | Length | Behaviour |
|---|---|---|
| Preparation | `PREPARATION_LENGTH_CYCLES`, default 2 | No battle events run. Settlement performs phase advancement only. Players build freely. |
| Competitive | `SEASON_LENGTH_CYCLES`, default 100 | Normal play. All events on their usual daily schedule. |

Competitive cycle 1 is a **scheduling cycle**. Every battle event executes previously scheduled matches before scheduling new ones 24 hours out; preparation created none, so cycle 1 finds nothing due and schedules for cycle 2. With the default 2-cycle preparation window this means three consecutive non-combat days. Set `PREPARATION_LENGTH_CYCLES=1` for two.

### Configuration

| Variable | Default | Constraint |
|---|---|---|
| `SEASON_LENGTH_CYCLES` | 100 | integer ≥ 1 |
| `PREPARATION_LENGTH_CYCLES` | 2 | integer ≥ 0 |
| `COUNTDOWN_CYCLES` | 7 | integer ≥ 0 |
| `ACCOLADE_DEPTH` | 10 | integer ≥ 1 |
| `RETAINED_IMAGES_PER_STABLE` | 20 | integer ≥ 1 |

All are Zod-validated at startup; an invalid value fails startup naming the key. `GET /api/seasons/current` carries `countdownCycles`, so the player countdown banner uses the configured window, not a frontend default.

## Reset scope

At a Season_Rollover everything below is archived, then deleted.

**Deleted:** `robots`, `battle_participants`, `tuning_allocations`, `subscriptions`, `weapon_inventory`, `weapon_refinement`, `facilities`, `team_battles`, `team_battle_members`, `standings`, `scheduled_matches_v2`, `scheduled_match_participants`, `tournaments`, `tournament_matches`, `user_achievements`.

**Purged history:** `battles`, `battle_summaries`, `battle_participant_builds`, `audit_logs`, `cycle_snapshots`, `financial_ledger`, `league_history`, `practice_arena_events` (Practice Arena usage), `search_analytics_events`, `search_analytics_failures`, `automaton_turns` (Spec #55 Turn_Records). The global cycle counter resets to 0.

**Reset on every Human_Stable:** `currency` to ₡3,000,000 regardless of prior balance, `prestige` to 0, all four championship counters to 0, `pinnedAchievements` emptied, `totalPracticeBattles` to 0.

**Preserved:** the `users` row itself (credentials, role, stable name, profile and notification settings, theme, token version, changelog marker, login and creation timestamps), all seven onboarding fields, `lastSeenSeasonNumber`, `weapons`, `changelog_entries`, `admin_audit_logs`, `reset_logs`, `seasons`, the four archive tables, and every uploaded robot image.

### Why prestige and achievements reset

Prestige gates facility levels — Workshop L4 at 1,000 prestige, L7 at 5,000, L9 at 10,000. If prestige carried forward, a veteran would open every season able to reach facility depths a newer player could not, and the advantage would compound indefinitely. Resetting makes facility depth a mid-season goal that is re-earned.

Achievements reset for a related reason: a permanent collection stops being interesting once the easy ones are gone. Per season it is a scorecard, and each season's count and unlocked list are recorded in the archive.

## Generated stables

`users.is_generated` marks system-created stables — auto-generated bots (`auto_wimpbot`, `auto_averagebot`, `auto_expertbot`) and seeded test stables (`test_user_*`). The seeded `admin` account is **not** generated.

Generated_Stables are **deleted** at rollover, not reset. An emptied bot stable would never rebuild, so the matchmaking pool would fill with dead accounts. They receive no per-stable or per-robot archive.

Their competitive results **do** survive, as denormalized text in `season_standing_snapshots` and `season_accolades` with `is_generated_subject = true` and a null `user_id`. Without this a tier won by a bot would show no champion, and a player who finished fourth in a records category would be recorded as third.

The classification column defaults to `false` deliberately: a misclassified bot survives a rollover as a dead account, which is recoverable, whereas a misclassified human would be deleted.

Since Spec #55 the classification is explicit in `users.stable_type` (`human`, `generated`, `automaton`) with the invariant `is_generated = true` ⇔ `stable_type = generated`. `deleteGeneratedStables` additionally excludes `stable_type = automaton`.

### Dormant human stables

A human stable with **no activity during the whole ending season** is deleted at rollover, after the archive is written and verified (so its season stays on record), with the same batched delete as generated stables. It is otherwise a returning player's account that would re-enter every season with ₡3,000,000 and count as a player in every overview.

- Rule (`season/dormantStables.ts`): `realUserFilter()`, `is_generated = false`, `stable_type = human`, `role <> 'admin'`, and the last activity before the ending season's `started_at`. Last activity is the latest of `last_login_at`, `last_purchase_at` (last purchase, sale, upgrade or manual repair) and `created_at` (`utils/playerActivity.ts`), so a player who signs up, logs in or buys something during a season is never dormant in it.
- Admin accounts, Automatons and system/test accounts are never deleted this way.
- Season Control's preview lists the count and the first 50 names; the run summary and the rollover history report `dormantStablesDeleted`.
- Players are told in the guide article "What Resets and What Survives"; they can register again.

### Automaton stables (Spec #55)

Active_Automatons are `is_generated = false`, so every stage treats them as Human_Stables: they are archived, counted by verify, and reset by the Human_Reset_Contract (₡3,000,000, prestige 0, robots and facilities deleted). Their persistent definition lives outside the reset scope: `automaton_profiles`, `automaton_robot_blueprints`, `automaton_strategy_drafts`, `automaton_program_settings` and uploaded images in `uploads/automatons/` are never touched by a rollover. `automaton_turns` is purged with the history tables. Preserved-state achievements are re-awarded to Automatons like humans, because Activation sets `hasCompletedOnboarding = true`.

The archive records the Stable_Type: `stable_season_archives.stable_type`, and `subject_stable_type` on `season_standing_snapshots` and `season_accolades` alongside `is_generated_subject`. The season archive page uses it for the Automaton_Badge.

No `settlement` Automaton_Turn runs on the boundary settlement, so Automatons spend nothing that the reset erases. Stage 5 gives each Automaton its `season_open` turn instead. See `PRD_AUTOMATON_STABLES.md`.

### Bot population after a rollover

Stage 3 deletes every generated stable. Every settlement tops them back up to `GENERATED_STABLE_TARGET` (default 150 three-robot filler stables), preparation days included, so the **first preparation day** rebuilds the whole population. Battle jobs and tournament creation are skipped during preparation, so competitive cycle 1 schedules and creates the first tournaments with the full population (Automaton opening builds plus the filler stables). The population then stays fixed for the season. Rule and sizing: [PRD_AUTO_USER_GENERATION.md](PRD_AUTO_USER_GENERATION.md#current-behaviour-v30). Before October 2026 cycle N created N stables, so the population started at one stable and grew all season.

## Rollover stages

```
Stage 1 ARCHIVE  — write stable/robot archives, standings snapshot, accolades.
                   No destructive writes. Batched 50 stables per transaction.
Stage 2 VERIFY   — one stable archive per Human_Stable, robot archive count
                   equals Human_Stable robot count. Counts humans only.
                   Failure aborts with all operational data intact.
Stage 3 PURGE    — delete generated stables and dormant human stables (50
                   per transaction), reset competitive/economic state, purge
                   history, reset counter, open the next season in preparation.
Stage 4 POST     — orphan sweep, preserved-state achievement re-award,
                   achievement rarity cache refresh, VACUUM. All non-fatal.
Stage 5 AUTOMATON — `season_open` Turn_Step (Spec #55): every
                   Active_Automaton takes its opening-build turn in the
                   new season. Non-fatal; runs for every rollover trigger.
```

The orphan sweep is scoped to `uploads/user-robots/`, so Automaton images in `uploads/automatons/` are never swept.

Stage 3 is batched by user so an interruption leaves whole users done and whole users untouched, never a half-reset stable. Stage 4 is non-transactional because `VACUUM` cannot run inside a transaction block.

The rollover is idempotent per season: a retry detects a complete archive and skips to Stage 3 (Stage 2 is then skipped: the archive was verified when written).

Both triggers run under the scheduler's job lock. The settlement-triggered rollover runs inside the settlement job, which already holds it. The admin trigger (Season Control) takes it as `seasonRollover` (`adminSeasonRolloverRunService`), so it waits for a running job and scheduled jobs wait for it; it returns `409 ROLLOVER_IN_PROGRESS` while a rollover of either trigger is queued or running, and a queued admin rollover refuses a season that stopped being current while it waited. Every rollover is a `scheduler_job_runs` row (job `seasonRollover`, trigger `manual` or `cron`) whose summary carries the stage progress and result; Season Control's rollover history reads these, and the `admin_audit_logs` rows for rollovers before the first run.

## Archive model

| Table | Contents |
|---|---|
| `seasons` | One row per season. `phase`, cycle counters, `generated_stable_count`, timestamps. |
| `stable_season_archives` | One row per Human_Stable per season. Final credits, prestige, aggregate record, highest ELO, fame, titles, achievements, facilities, counts, cycles run. |
| `robot_season_archives` | One row per robot. Identity, combat stats, loadout names, per-mode standings and team memberships as JSON. |
| `season_accolades` | Captured Hall of Records placements. Belongs to the season; `user_id` null for bot subjects. |
| `season_standing_snapshots` | Top `ACCOLADE_DEPTH` entities per mode/tier/instance, bots included. Bounded, so row count does not scale with the bot population. |

Every value is denormalized text or numbers. The only foreign keys are `stable_season_archives.user_id` and the internal archive link.

The aggregate record on `stable_season_archives` (`total_battles`, `wins`, `losses`, `draws`, `win_rate`) counts each battle once per stable, by the same rule as the dashboard ([PRD_DASHBOARD_PAGE.md](../prd_pages/PRD_DASHBOARD_PAGE.md) "Counting rule"): the stable's summed robot counters minus the shared-side overlap from `services/auth/stable-battle-overlap.ts` (`getStableBattleOverlapsByUser`, one query per archive batch). The archive is written before the purge, so the robots and battles it reads all belong to the season being archived. Byes count as the robot counters count them; KotH and Grand Melee stay out of the record. `robot_season_archives` keeps each robot's own counters. Archive rows are never rewritten: rows written before this rule (Season 0 and any season archived earlier) keep the summed robot counters, which count a team battle once per member.

The `mostBattles` accolade captures the Hall of Records "Most Battles" value: battles in every mode, `robots.total_battles` plus KotH and Grand Melee `standings.total_matches` (a battle is a battle). `writeAccolades` only replaces the rows of the season it is archiving. Season 0's `mostBattles` accolade, and any written before this rule, keep the win/loss-mode count (`total_battles`) they were archived with. They are historical and are not backfilled or recomputed.

`Instance_Rank` is computed at archive time by ordering standings on `leaguePoints DESC, wins DESC, entityId ASC` within each mode/tier/instance, counting Generated_Stable entities so an archived rank is the robot's true position.

## Season 0

The migration does not create it — the Season_Service creates it lazily on first read, with `competitiveCyclesCompleted` backfilled from `cycle_metadata.total_cycles`. This keeps the migration pure DDL plus one backfill, with no one-shot insert that cannot be rerun.

Season 0 has **no fixed length** and never rolls over automatically, regardless of how far its cycle count exceeds `SEASON_LENGTH_CYCLES`. It closes only when an administrator triggers a manual rollover. `Season_Number === 0` is itself the legacy marker — there is no legacy flag column, because the number already carries that information.

Its archived figures are career totals: no season baseline was ever recorded for prestige earned, battle record, highest ELO, achievement counts, or titles. Every surface labels Season 0 accordingly rather than presenting it as a completed 100-cycle season.

## Balance changes

The Preparation_Phase is the window in which balance changes are applied. This is **convention and documentation, not an enforced code path**: acceptance is the only deployed environment and must stay deployable at any point in a season.

No mechanism is needed because the reset itself is the effective-date mechanism. At the start of a preparation window every player holds zero robots, weapons, facilities, and attribute levels, so a changed cost curve or damage constant has nothing to act on retroactively. Archives store literal outcomes and are never recomputed, so an archived season stays readable under later balance rules.

Announcing the changes is a manual step: an administrator writes a `balance` changelog entry at `/admin/changelog` and publishes it during the window. Nothing is drafted automatically.

## Uploaded images

Robot rows are deleted at rollover; their uploaded image files are not. Files live at `uploads/user-robots/{userId}/{uuid}.webp` and survive both a rollover and an account reset, capped at `RETAINED_IMAGES_PER_STABLE` per user.

The critical companion is `cleanupOrphans`: its referenced set is built from live `robots.imageUrl` **and** every `robot_season_archives.image_url`, plus every file still in a live user's directory. Without the archive paths the nightly sweep would delete exactly the files the archive depends on — retention would appear to work at rollover and silently fail days later.

`cleanupSeasonOrphans` is the only sweep. The rollover, the admin bulk cycle runner and the admin "Clean up" button on Image Uploads all call it. Until November 2026 the last two used a live-robots-only sweep (`runOrphanCleanup`, removed) that would have deleted every retained image not on a current robot. Confirming a new upload keeps the robot's previous file in the library too; it used to delete it unconditionally, which broke archived seasons and other robots that used the same file. On ACC, 30 archived image paths from season 0 point at files that no longer exist (measured 1 November 2026); they cannot be restored because uploads are not in the database backup. The admin cleanup clears such references so history shows the default frame. Only the player's own Image_Library delete and account removal delete upload files.

The Image_Library is scoped strictly to the owning user. Ownership is enforced by resolving the path through the traversal guard and then requiring it to sit under `uploads/user-robots/{callerId}/` **with a trailing separator** — without the separator, user 1's prefix also matches user 12's directory. Failure returns a generic `403 Access denied` that does not reveal whether the file exists.

Deleting an image nulls `image_url` on affected archive rows so history renders a default silhouette. This is the single deliberate mutation of an archive row, confined to a cosmetic column.

## Related documents

- `docs/game-systems/PRD_CYCLE_SYSTEM.md` — settlement steps and phase gating
- `docs/game-systems/PRD_AUTO_USER_GENERATION.md` — generated stable lifecycle
- `docs/game-systems/PRD_AUTOMATON_STABLES.md` — Automaton stables across rollovers
- `docs/architecture/PRD_SERVICE_DIRECTORY.md` — cron schedule and suspension
- `docs/architecture/DATABASE_SCHEMA.md` — table definitions
- `docs/guides/ADMIN_PANEL_GUIDE.md` — admin season controls
