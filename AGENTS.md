# Instructions for development

Przepisy Marysi is a private, single-user digital cookbook for an older Polish-speaking
woman with limited technical experience. It is built in phases, one prompt per phase.

These rules are permanent and apply to every phase.

## Before you start a phase

Read these files first:

1. [docs/PRODUCT.md](docs/PRODUCT.md): what the product is, and what it must never become
2. [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): how the code is organized
3. [docs/PROGRESS.md](docs/PROGRESS.md): what exists, what is verified, what comes next
4. [docs/DECISIONS.md](docs/DECISIONS.md): why things are the way they are
5. [docs/DATABASE.md](docs/DATABASE.md): tables, data rules and the access layer
6. [docs/AUTHORIZATION.md](docs/AUTHORIZATION.md): who may open the cookbook, and how
7. [docs/DESIGN.md](docs/DESIGN.md): colours, type, components and how to use them
8. [docs/RECOGNITION.md](docs/RECOGNITION.md): how AI reads recipes, and what it must never do
9. [docs/DISH_IMAGES.md](docs/DISH_IMAGES.md): photographs of dishes made by AI, only on request
10. [docs/OFFLINE.md](docs/OFFLINE.md): what a device keeps for the time without a connection
11. [docs/BACKUPS.md](docs/BACKUPS.md): trash, backups, restoration and the backups of the servers

## Rules

**Scope**

- Preserve previously implemented functionality.
- Avoid unrelated refactoring.
- Never silently introduce additional product features. If something seems to be missing,
  say so in the report instead of building it.
- Do not build anything on the exclusion list in `docs/PRODUCT.md`.

**Product**

- Keep all user-facing content in Polish. This includes error messages, page titles, image
  descriptions and labels read by screen readers.
- When goals conflict, follow the order of priorities in `docs/PRODUCT.md`. Simplicity
  comes first.
- Build every screen from the shared components in `apps/web/src/components/ui` and the tokens in
  `docs/DESIGN.md`. There is one design system. Do not write colours, font sizes, corners or shadows
  into a component. If a token or a component is missing, add it to the design system first.
- Sizes are in rem, so that the text size setting reaches them.
- Ingredients are shown as plain text, without checkboxes, icons or photographs.
- Never change or delete an original photograph as a side effect of another action.

**Data**

- Never reset or empty a database that can hold real recipes.
- Never edit a merged migration. Add a new one.
- Write recipes, categories, tags and images through the functions in `packages/database`.

**Security and integrations**

- Never expose secrets to the frontend. `apps/web` has no secrets, and its only variable is
  the address of the API. Storage, OpenAI and the database are used only by `apps/api`.
- API routes are closed to unauthorized devices by default. Do not mark a route as `public`
  unless it reveals nothing private. Never let a shared cache store an answer.
- Pages with recipes belong in `apps/web/src/app/(private)`, and private data comes only from
  the API.
- Never commit secrets or real family recipes and photographs.
- Never replace working integrations with mock implementations. Fakes belong in tests.

**Quality**

- Write tests for implemented functionality.
- Run linting, type checking, relevant tests and builds before you finish.
- Report actual limitations honestly.
- Never claim untested functionality is verified. Say what you ran and what you could not.

## At the end of a phase

1. Run `pnpm check`, `pnpm test:integration` and `pnpm test:e2e`.
2. Update `docs/PROGRESS.md`.
3. Record important architectural decisions in `docs/DECISIONS.md`.
4. Update `docs/ARCHITECTURE.md` and the `.env.example` files if they changed.

## Practical notes

- Setup and commands are in [README.md](README.md).
- Installed versions can be newer than your training data. The Next.js documentation for
  the installed version is in `apps/web/node_modules/next/dist/docs/`.
- `pnpm test:e2e` needs PostgreSQL, S3-compatible storage and a `.env` file with `NODE_ENV=development`. If Playwright cannot find its browser,
  run `pnpm --filter @przepisy/web exec playwright install chromium`, or set
  `PLAYWRIGHT_CHROMIUM_PATH` to an installed Chromium.
- Code, comments and these documents are in English. Only what the user sees is in Polish.
