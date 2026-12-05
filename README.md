# Memoria Print

Brand website and back office for **Memoria Print**, a print-on-demand ecommerce store. Production site: [memoriaprint.pt](https://memoriaprint.pt).

The project is under active development. Functional documentation and the observed state of each module live in the [documentation index](docs/README.md) (written in Portuguese). Read the [review and open items](docs/revisao-documentacao.md) before implementing new modules.

## What's inside

- **Public site**: the brand's landing pages and storefront.
- **Back office** (`/admin`): management modules, site content management (CMS), point of sale (POS) and a mobile/tablet-friendly PWA.
- **Media storage**: Cloudflare R2 (private and public buckets) or Supabase Storage.

## Tech stack

- [TanStack Start](https://tanstack.com/start) (React, TanStack Router and Query) built with Vite
- TypeScript, Tailwind CSS, Radix UI primitives
- [Supabase](https://supabase.com) (database, auth and storage), with migrations in `supabase/migrations`
- Cloudflare R2 for media files (optional)
- Deployed on Vercel

## Getting started

Requirements: Node.js and npm. [Install Node with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
cp .env.example .env   # then fill in the values
npm run dev
```

### Environment variables

See [`.env.example`](.env.example) for the full list. In short:

| Variable | Purpose |
|---|---|
| `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` | Supabase project (client side) |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase service role. **Server only**, never with the `VITE_` prefix |
| `STORAGE_PROVIDER` | `r2` for Cloudflare R2, or empty for Supabase Storage |
| `R2_*`, `SITE_MEDIA_BASE_URL` | Cloudflare R2 credentials, buckets and public media domain |

## Scripts

| Command | Description |
|---|---|
| `npm run dev` | Start the development server |
| `npm run build` | Production build |
| `npm run build:dev` | Build in development mode |
| `npm run preview` | Preview the production build |
| `npm run lint` | Run ESLint |
| `npm run format` | Format the code with Prettier |

## Project conventions

Brand, language and design decisions are recorded in [`AGENTS.md`](AGENTS.md) and take precedence over other documents. The brand design system lives in `src/styles.css`.

## Build with Lovable

This project was built with [Lovable](https://lovable.dev). Continue developing it in the [Lovable editor](https://lovable.dev/projects/89a7f9cd-b0c8-4e4a-8491-2be58c515ecb).

- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: push to `main` on GitHub and your changes sync back into Lovable.
- Avoid rewriting published git history (force push, rebase, squash): it rewrites history on Lovable's side.
