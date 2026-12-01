# Local stack (Docker)

Local Supabase (Postgres, Auth, REST, Storage, gateway) with `supabase/migrations` applied. Needs Docker only.

| | dev | test |
|---|---|---|
| Data | named volumes, survive `down`, restart and reboot | memory, gone on `down` |
| Ports | gateway 54621, Postgres 54622 | gateway 54721, Postgres 54722 |
| Start | `npm run stack:dev:up` | `npm run stack:test:up` |

Dev commands: `stack:dev:up` (starts, applies new migrations and new seeds, prints the env lines), `stack:dev:down` (keeps data), `stack:dev:reset` (erases data), `stack:dev:seed [-- --force]`, `stack:dev:psql`, `stack:dev:logs`, `stack:dev:status`, `stack:dev:env`.

Point the app at it: copy the lines printed by `npm run stack:dev:env` into `.env.local` (`STORAGE_PROVIDER` empty = Supabase Storage). First login: the admin from `20261005000100_seed_admin.sql`.

Seeds: `supabase/seeders/dev/*.sql`, applied once each (ledger `public._stack_seeds`), idempotent, run as the admin. Add a file to extend the dev data. Currently: categories, attributes, collections, products with variants, customers, stock items. Markets stay closed.

Tests: `npm run test:db` starts the test stack if needed, seeds it, runs every `supabase/tests/L*.sql`, reports pass/fail and tears down (`-- --keep` is not wired: use `stack:test:up` first to keep it).

The keys in `supabase/stack/*.env` are public test keys for 127.0.0.1 only.
