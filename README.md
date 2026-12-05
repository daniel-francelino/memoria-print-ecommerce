# Memoria Print

Memoria Print is a brand of authorial and custom prints. A single app serves four spaces:

| Space      | Route         | Purpose                                      |
| ---------- | ------------- | -------------------------------------------- |
| ERP        | `/admin`      | Back office: catalog, orders, payments, etc. |
| POS        | `/admin/pos`  | Point of sale                                |
| CMS        | `/admin/site` | Content management for the public site       |
| Public shop | `/`          | Storefront and customer area                 |

## Stack

- TanStack Start (React 19), Vite, TanStack Router and Query
- Supabase: Postgres, Row Level Security, Auth, Storage
- Cloudflare Workers (Nitro) and Cloudflare R2 for file storage
- Tailwind CSS 4, shadcn/Radix-style components
- zod, react-hook-form, Tiptap
- Stripe for payments, Gelato for print-on-demand production
- E-mail through an HTTP provider interface

## Requirements

- Node.js and npm
- Docker (local database stack)
- Supabase CLI (used by `npm run db:types`, fetched through `npx`)

## Setup

```sh
npm install
cp .env.example .env.local
npm run stack:dev:up
npm run dev
```

`stack:dev:up` starts the local development database through Docker Compose. Fill in `.env.local` with your own values; never commit it.

Database helpers:

```sh
npm run stack:dev:status
npm run stack:dev:reset
npm run stack:dev:seed
npm run stack:dev:psql
npm run stack:dev:logs
npm run stack:dev:down
```

After applying a migration, regenerate the database types with `npm run db:types` (requires a running local Supabase instance, e.g. `npx supabase start`).

## Environment variables

Names only; see `.env.example` for details. Server-only variables never use the `VITE_` prefix.

| Group          | Variables                                                                                                          | Purpose                                                    |
| -------------- | ------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------- |
| App            | `APP_ENV`, `SITE_URL`                                                                                              | Environment mode (`live`/`test`) and public site origin    |
| Supabase       | `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SERVICE_ROLE_KEY`                                  | Project URL, public key, server-only service key           |
| Storage        | `STORAGE_PROVIDER`, `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`, `R2_ENDPOINT`, `R2_PUBLIC_BUCKET`, `SITE_MEDIA_BASE_URL` | Cloudflare R2 (or Supabase Storage when empty) and public media origin |
| Stripe         | `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRETS`                                                                      | API key and webhook signing secrets                        |
| Gelato         | `GELATO_API_KEY`, `GELATO_WEBHOOK_SECRET`                                                                          | API key and webhook shared secret                          |
| E-mail         | `EMAIL_PROVIDER`, `EMAIL_HTTP_ENABLED`, `EMAIL_HTTP_ENDPOINT`, `EMAIL_HTTP_API_KEY`, `EMAIL_FROM_TRANSACTIONAL`, `EMAIL_FROM_MARKETING`, `EMAIL_REPLY_TO`, `EMAIL_WEBHOOK_SECRET`, `EMAIL_MARKETING_ENDPOINT`, `EMAIL_MARKETING_API_KEY`, `EMAIL_MARKETING_WEBHOOK_SECRET` | Transactional and marketing delivery, senders, webhooks |
| Secrets        | `CUSTOMER_CODE_SECRET`, `CUSTOMER_PASSWORD_PEPPER`, `IP_HASH_SECRET`, `JOBS_TICK_SECRET`                           | Customer codes, password pepper, hashing, background-jobs scheduler auth |
| Google sign-in | `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET`                                                             | Optional customer sign-in with Google                      |

## Scripts

| Script                      | Description                                  |
| --------------------------- | -------------------------------------------- |
| `npm run dev`               | Start the dev server                         |
| `npm run build`             | Production build                             |
| `npm run build:dev`         | Build in development mode                    |
| `npm run preview`           | Preview a build                              |
| `npm run typecheck`         | TypeScript check                             |
| `npm run lint`              | ESLint, zero warnings allowed                |
| `npm run lint:fix`          | ESLint with autofix                          |
| `npm run format`            | Format with Prettier                         |
| `npm run format:check`      | Check formatting                             |
| `npm run check:consistency` | Check SQL and TypeScript enums/permissions match |
| `npm run test`              | Unit tests (Vitest)                          |
| `npm run test:db`           | Database tests against the test stack        |
| `npm run db:types`          | Regenerate Supabase types from the local DB  |
| `npm run stack:dev:*`       | Manage the local dev database stack          |
| `npm run stack:test:*`      | Manage the test database stack               |

## Project structure

```
src/
  routes/       File-based routes: admin (ERP, POS, CMS), site, and api (webhooks, jobs, e-mail)
  components/   cms, erp, pdv, site, shared
  lib/          cms, erp, pdv, site, shared (logic per space; shared is common code)
supabase/
  migrations/   SQL migrations
  seeders/      Seed data
  tests/        Database tests
scripts/        Tooling (local stack, type generation, consistency check)
```

## Conventions

- Code, files, routes, columns and SQL are in English; interface copy follows the site locale.
- A space never imports from another; common code goes in `shared` (the POS may import from the ERP). ESLint enforces it.
- Secrets stay on the server and never use the `VITE_` prefix.
- Never edit an existing migration; fix with a new one in `supabase/migrations/`.
- Money is stored as integer cents.
- Run `npm run typecheck` and `npm run lint` before pushing.
