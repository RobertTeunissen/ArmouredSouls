-- Give KotH and Grand Melee battle rows the tier and league instance of the
-- match they were scheduled in, like every other league mode.
--
-- KotH battles stored the literal 'koth' in `league_type` (a leftover from
-- before KotH had tiers), and neither mode stored `league_instance_id`. The
-- orchestrators and the bye/below-minimum writers now write both from the
-- scheduled match; this copies them onto the existing rows from the same
-- source, `scheduled_matches_v2` (linked by `battle_id`).
--
-- Battles are current-season data; no archive table is touched. Rows without
-- a scheduled match keep their values. Running it again changes nothing.

UPDATE "battles" b
SET "league_type" = COALESCE(sm."league_type", b."league_type"),
    "league_instance_id" = COALESCE(b."league_instance_id", sm."league_instance_id")
FROM "scheduled_matches_v2" sm
WHERE sm."battle_id" = b."id"
  AND b."battle_type" IN ('koth', 'grand_melee')
  AND (
    (sm."league_type" IS NOT NULL AND b."league_type" IS DISTINCT FROM sm."league_type")
    OR (b."league_instance_id" IS NULL AND sm."league_instance_id" IS NOT NULL)
  );
