#!/usr/bin/env bash
# Usage: bash supabase/tests/pgbench/city-concurrency.sh      LOCAL SUPABASE STACK ONLY (docker container supabase_db_*), never a remote database.
# Needs migrations up to 20270205000500 and the local stack running. It writes rows with rule_version 32000 only, restores both switches and deletes those rows.
# Checks: 100 parallel calls on one key total exactly 100; 30 parallel distinct new cities (2 calls each) never exceed 25 non-sentinel keys and lose no count.
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
CONTAINER="$(docker ps --format '{{.Names}}' | grep '^supabase_db_' | head -n 1)"
if [ -z "$CONTAINER" ]; then
  echo "local supabase database container not running" >&2
  exit 2
fi

SAFE_RULE=32000
psqlc() { docker exec -i "$CONTAINER" psql -U postgres -v ON_ERROR_STOP=1 -At "$@"; }
bench() { docker exec -i "$CONTAINER" pgbench -U postgres -n -f - "$@" postgres; }

PREVIOUS="$(psqlc -c "select analytics_render_enabled || ',' || analytics_city_enabled from public.shop_settings limit 1")"
restore() {
  psqlc -c "delete from public.shop_render_city_daily where rule_version = $SAFE_RULE" >/dev/null
  psqlc -c "update public.shop_settings set analytics_render_enabled = ${PREVIOUS%%,*}, analytics_city_enabled = ${PREVIOUS##*,}" >/dev/null
}
trap restore EXIT

psqlc -c "delete from public.shop_render_city_daily where rule_version = $SAFE_RULE" >/dev/null
psqlc -c "update public.shop_settings set analytics_render_enabled = true, analytics_city_enabled = true" >/dev/null

bench -c 20 -j 4 -t 5 < "$HERE/city-same-key.sql" >/dev/null
SAME="$(psqlc -c "select coalesce(sum((cities ->> 'Lisboa')::int), 0) from public.shop_render_city_daily where rule_version = $SAFE_RULE")"
echo "same key: total $SAME (expected 100)"
[ "$SAME" = "100" ]

psqlc -c "delete from public.shop_render_city_daily where rule_version = $SAFE_RULE" >/dev/null
bench -c 30 -j 4 -t 2 < "$HERE/city-new-cities.sql" >/dev/null
KEYS="$(psqlc -c "select count(*) from public.shop_render_city_daily c, jsonb_object_keys(c.cities) k where c.rule_version = $SAFE_RULE and k not like '~%'")"
SUM="$(psqlc -c "select coalesce(sum(v.value::bigint), 0) from public.shop_render_city_daily c, jsonb_each_text(c.cities) v where c.rule_version = $SAFE_RULE")"
echo "new cities: $KEYS non-sentinel keys (expected 25), total $SUM (expected 60)"
[ "$KEYS" = "25" ]
[ "$SUM" = "60" ]
echo "ok"
