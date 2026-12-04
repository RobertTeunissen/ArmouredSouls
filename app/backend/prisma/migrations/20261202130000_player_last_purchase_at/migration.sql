-- Record when a stable last spent or earned credits by its own action, so the
-- admin activity rules (Players segments, dashboard counts, the dormant purge
-- at rollover, achievement rarity) no longer depend on password logins alone.
-- Sign-ins last 30 days on ACC, so active players rarely log in again.
--
-- Player actions are the purchase-type ledger rows and manual repairs; the
-- automatic pre-battle repair and all income rows happen without the player.
-- Keep this list in step with `PLAYER_ACTION_TRANSACTION_TYPES` in
-- src/utils/playerActivity.ts.
ALTER TABLE "users" ADD COLUMN "last_purchase_at" TIMESTAMP(3);

-- Backfill from the ledger (one pass over financial_ledger). Running it again
-- changes nothing.
UPDATE "users" u
SET "last_purchase_at" = l."last_at"
FROM (
  SELECT "user_id", MAX("created_at") AS "last_at"
  FROM "financial_ledger"
  WHERE "transaction_type" IN (
      'robot_creation', 'attribute_upgrade', 'facility_upgrade',
      'weapon_purchase', 'weapon_sale', 'weapon_refinement'
    )
    OR ("transaction_type" = 'repair_cost' AND "metadata"->>'repairType' = 'manual')
  GROUP BY "user_id"
) l
WHERE l."user_id" = u."id"
  AND u."last_purchase_at" IS DISTINCT FROM l."last_at";
