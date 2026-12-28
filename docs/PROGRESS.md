# Progress

Update this file at the end of every phase.

## Status

| Phase | Content                                                                                 | State   |
| ----- | --------------------------------------------------------------------------------------- | ------- |
| 1     | Foundation, architecture and development infrastructure                                 | Done    |
| 2     | Database schema, data integrity, migrations and access layer                            | Done    |
| 3     | Private device authorization                                                            | Planned |
| 4     | Design system, manual recipe creation and editing, 30-day trash                         | Planned |
| 5     | Private photo storage, preservation of original photographs                             | Planned |
| 6     | Recipe recognition, multiple photographs and recipes, translation, review before saving | Planned |
| 7     | Categories, tags, favourites, search, filters and sorting                               | Planned |
| 8     | Ingredient checklists, timers, text-to-speech, wake lock, printing                      | Planned |
| 9     | Dark mode, adjustable text size, offline access                                         | Planned |
| 10    | Optional AI-generated dish photographs                                                  | Planned |
| 11    | Backup and restoration, final accessibility and reliability review                      | Planned |

The order of phases 3 to 11 is a proposal. The prompt for each phase decides what is built.
Authorization comes early because a deployed API is open to anyone until it exists.

## Phase 1: foundation (2026-12-28)

### Built

- pnpm monorepo with `apps/web`, `apps/api`, `packages/shared` and `packages/database`
- Shared TypeScript settings, ESLint with accessibility rules, Prettier
- Validation of environment variables, with templates
- Fastify API with structured logs, one error format, CORS, security headers and `/health`
- Prisma connection to PostgreSQL and migration commands, without models
- Typed API client with Polish error messages
- Temporary start page that shows whether the API and database respond
- Unit tests with Vitest, end-to-end tests with Playwright

### Verified

Run on Linux with Node.js 24 and PostgreSQL 16:

- Formatting, lint, type checking and both production builds
- 29 unit tests
- 4 end-to-end tests, each at desktop and phone size in Chromium, against the production
  builds and a real database
- `pnpm dev` starts both apps
- Installation and type checking in a fresh clone
- `pnpm db:migrate`, with a throwaway model in a throwaway database
- The API answers 503 while the database is stopped and recovers when it returns
- The API stops cleanly on SIGTERM and refuses to start with invalid settings

### Not verified

- Deployment to Vercel and Railway
- `docker-compose.yml` and its PostgreSQL 18, because Docker was not available
- Safari and Firefox, and real phones or tablets

### Known limitations

- The API has no authorization. Do not deploy it with real data yet.
- Storage, OpenAI and offline access are documented but have no code.

## Phase 2: database (2026-12-28)

### Built

- Prisma schema for recipes, categories, tags, images, imports, image generation and devices
- Four migrations: tables, constraints, search preparation, predefined categories
- Rules inside PostgreSQL: complete published recipes, order, unique names, protected images
- Access functions for recipes, categories, tags, images and the trash, with transactions and
  version checks
- Shared Zod schemas for recipes, import drafts, category and tag names, and images
- Integration tests that create and remove their own databases
- [DATABASE.md](DATABASE.md)

### Verified

Run on Linux with Node.js 24 and PostgreSQL 16:

- Formatting, lint, type checking and both production builds
- 37 unit tests and 52 integration tests
- The 4 end-to-end tests of phase 1, at desktop and phone size
- All migrations on an empty database, as a user who is not a superuser
- The migrated database matches the Prisma schema
- Deleted and renamed categories stay that way when migrations are deployed again

### Not verified

- PostgreSQL 18, which `docker-compose.yml` uses, and Railway PostgreSQL
- Speed with a large number of recipes

### Known limitations

- The API has no recipe endpoints, and the web app does not use the database yet.
- Imports, image generation and devices have tables and constraints but no access functions.
- Nothing empties the trash or deletes expired images on a schedule yet.
- Images of purged recipes are kept. The photo storage phase must decide when to delete them.
- `pg` prints a deprecation warning when Prisma 7 loads several relations in one transaction.
  The cause is in Prisma, and it has no effect with the installed versions.
