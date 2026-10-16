# Routes

TanStack Start uses **file-based routing**. Every `.tsx` file in this directory
defines a route. Do **not** create `src/pages/`, `src/routes/_app/index.tsx`, or
`app/layout.tsx` — those are Next.js / Remix conventions. The only root layout
is `src/routes/__root.tsx`.

## Conventions

| File                     | URL                                                     |
| ------------------------ | ------------------------------------------------------- |
| `index.tsx`              | `/`                                                     |
| `about.tsx`              | `/about`                                                |
| `users/index.tsx`        | `/users`                                                |
| `users/$id.tsx`          | `/users/:id` (dynamic — bare `$`, no curly braces)      |
| `posts/{-$category}.tsx` | `/posts/:category?` (optional segment)                  |
| `files/$.tsx`            | `/files/*` (splat — read via `_splat` param, never `*`) |
| `_layout.tsx`            | layout route (renders children via `<Outlet />`)        |
| `__root.tsx`             | app shell — wraps every page; preserve `<Outlet />`     |

`routeTree.gen.ts` is auto-generated. Don't edit it by hand.

## Groups by space

The files are organised by space with **route groups**: folders in parentheses. A group only
organises: it does not change the URL and adds no layout. See `docs/padroes/project-structure.md`.

| Folder | Space |
| --- | --- |
| `(site)/` | public site (`/`, `/catalog`, `/$`, `robots.txt`, `sitemap.xml`) |
| `(erp)/`, `admin/_app/(erp)/` | management (ERP) |
| `admin/_app/(pdv)/` | point of sale (`/admin/pos`) |
| `admin/_app/(cms)/` | the Site space of the backoffice (`/admin/site`) |
| `(shared)/`, `admin/(shared)/`, `admin/_app/(shared)/` | used by more than one space (sign-in, profile, users, media library, shared links) |

The group is part of the route **id**, so `createFileRoute` carries it, for example
`createFileRoute("/admin/_app/(cms)/site/menus/")`. The router plugin rewrites that line when a
file moves. Links (`to="/admin/site/menus"`) and `navigate` use the URL and do not change.
Any code that compares a route id (`match.routeId` in `admin/_app.tsx`) must include the group.
