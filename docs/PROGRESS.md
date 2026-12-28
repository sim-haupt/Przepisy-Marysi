# Progress

Update this file at the end of every phase.

## Status

| Phase | Content                                                                                 | State   |
| ----- | --------------------------------------------------------------------------------------- | ------- |
| 1     | Foundation, architecture and development infrastructure                                 | Done    |
| 2     | Private device authorization                                                            | Planned |
| 3     | Design system, manual recipe creation and editing, 30-day trash                         | Planned |
| 4     | Private photo storage, preservation of original photographs                             | Planned |
| 5     | Recipe recognition, multiple photographs and recipes, translation, review before saving | Planned |
| 6     | Categories, tags, favourites, search, filters and sorting                               | Planned |
| 7     | Ingredient checklists, timers, text-to-speech, wake lock, printing                      | Planned |
| 8     | Dark mode, adjustable text size, offline access                                         | Planned |
| 9     | Optional AI-generated dish photographs                                                  | Planned |
| 10    | Backup and restoration, final accessibility and reliability review                      | Planned |

The order of phases 2 to 10 is a proposal. The prompt for each phase decides what is built.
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
