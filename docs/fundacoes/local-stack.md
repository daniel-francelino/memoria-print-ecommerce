# Local stack (Docker)

Local Supabase (Postgres, Auth, REST, Storage, gateway) with `supabase/migrations` applied. Needs Docker only.

| | dev | test |
|---|---|---|
| Data | named volumes, survive `down`, restart and reboot | memory, gone on `down` |
| Ports | gateway 54621, Postgres 54622 | gateway 54721, Postgres 54722 |
| Start | `npm run stack:dev:up` | `npm run stack:test:up` |

Dev commands: `stack:dev:up` (starts, applies new migrations and new seeds, prints the env lines), `stack:dev:down` (keeps data), `stack:dev:reset` (erases data), `stack:dev:seed [-- --force]`, `stack:dev:psql`, `stack:dev:logs`, `stack:dev:status`, `stack:dev:env`.

Point the app at it: copy the lines printed by `npm run stack:dev:env` into `.env.local` (`STORAGE_PROVIDER` empty = Supabase Storage). First login: the admin from `20261005000100_seed_admin.sql`.

Seeds: `supabase/seeders/dev/*.sql`, applied once each (ledger `public._stack_seeds`), run as the admin. `001` is a small sample catalog (committed). `002_prod_snapshot.sql` is a copy of production made by `npm run stack:dev:pull-prod` (needs `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`, read-only GETs): it replaces the dev copy of every table it pulls (`truncate ... cascade`), anonymizes customers, suppliers, addresses and free text, and skips auth, roles, tokens, gateway data, job queues and visitor telemetry. It is git-ignored: regenerate it, then `npm run stack:dev:seed -- --force`. Tables missing in production (the e-commerce ones) are left as migrations created them. Files are not copied: media rows exist, the objects do not.

Tests: `npm run test:db` starts the test stack if needed, seeds it, runs every `supabase/tests/L*.sql`, reports pass/fail and tears down (`-- --keep` is not wired: use `stack:test:up` first to keep it).

The keys in `supabase/stack/*.env` are public test keys for 127.0.0.1 only.
