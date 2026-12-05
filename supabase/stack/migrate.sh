#!/usr/bin/env bash
# Applies supabase/migrations to the local stack once Auth and Storage have created their own schemas.
# Idempotent: applied files are recorded in public._stack_migrations, so a persistent stack only runs the new ones.
set -euo pipefail

export PGPASSWORD="${POSTGRES_PASSWORD}"
PSQL=(psql -h db -U postgres -d postgres -v ON_ERROR_STOP=1 -X -q)

echo "[migrate] waiting for auth.users and storage.buckets..."
ready=f
for _ in $(seq 1 90); do
  ready=$("${PSQL[@]}" -At -c "SELECT to_regclass('auth.users') IS NOT NULL AND to_regclass('storage.buckets') IS NOT NULL" 2>/dev/null || echo f)
  [ "$ready" = "t" ] && break
  sleep 2
done
[ "$ready" = "t" ] || { echo "[migrate] Auth/Storage did not create their schemas in time" >&2; exit 1; }

"${PSQL[@]}" -c "CREATE TABLE IF NOT EXISTS public._stack_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())"

declare -A already
while IFS= read -r name; do
  [ -n "$name" ] && already["$name"]=1
done < <("${PSQL[@]}" -At -c "SELECT name FROM public._stack_migrations")

applied=0
for file in /migrations/*.sql; do
  name=$(basename "$file")
  [ -n "${already[$name]:-}" ] && continue
  echo "[migrate] $name"
  "${PSQL[@]}" --single-transaction -f "$file" -c "INSERT INTO public._stack_migrations (name) VALUES ('$name')"
  applied=$((applied + 1))
done

"${PSQL[@]}" -c "NOTIFY pgrst, 'reload schema'"
echo "[migrate] done ($applied new migrations)"
