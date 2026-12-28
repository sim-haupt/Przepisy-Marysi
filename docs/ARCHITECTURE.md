# Architecture

## Overview

```
Browser ── HTTPS ──► apps/web   Next.js, on Vercel
                        │  /api/* is passed on
                        ▼
                     apps/api   Fastify, on Railway
                        ├──► PostgreSQL on Railway     (packages/database)
                        ├──► private S3 storage        (photographs)
                        └──► OpenAI API                (reading recipes, dish photographs)
```

The browser uses one address for the pages and the API. Only the API holds credentials and
reaches the database, storage and OpenAI. It answers only authorized devices:
[AUTHORIZATION.md](AUTHORIZATION.md) explains how.

## Repository

| Path                | Responsibility                                           | May import           |
| ------------------- | -------------------------------------------------------- | -------------------- |
| `apps/web`          | User interface in Polish. No secrets, no database        | `shared`             |
| `apps/api`          | REST API, business rules, integrations                   | `shared`, `database` |
| `packages/shared`   | Zod schemas, endpoint contracts, error codes, `parseEnv` | nothing              |
| `packages/database` | Prisma schema, migrations, database access functions     | `shared`             |
| `docs`              | Product and technical documentation                      |                      |

The packages export TypeScript source and have no build step of their own. Next.js compiles
`shared` into the web app, and tsup compiles both packages into the API bundle.
`tsconfig.base.json` holds the compiler settings for all four.

## How things work

### Type-safe communication

An endpoint is described once, in `packages/shared`:

```ts
export const healthEndpoint = defineEndpoint({
  method: "GET",
  path: "/health",
  response: healthResponseSchema,
});
```

- The API uses the schema to validate and serialize the response. Fields missing from the
  schema are dropped, so internal data cannot leak.
- The web app calls `api.request(healthEndpoint)`. The result is typed and validated again
  on arrival. TanStack Query handles caching, loading states and retries.

Contracts cover `GET`, `POST`, `PUT` and `DELETE`, with path parameters, a query and a body. A phase that
needs another method extends `EndpointContract` and the client together.

### Validation

`useZodSchemas` (`apps/api/src/plugins/validation.ts`) lets any Fastify route declare Zod
schemas. An invalid request is answered with `VALIDATION_FAILED` and a list of the fields.

### Errors

Every failed API response has the same shape:

```json
{ "error": { "code": "NOT_FOUND", "message": "…", "requestId": "…", "issues": [] } }
```

- Routes throw `AppError` with a code. `plugins/error-handler.ts` is the only place that
  turns failures into responses. Unexpected errors are logged in full and answered with a
  neutral `INTERNAL_ERROR`.
- `message` is English text for developers. The user never sees it.
- The web client turns every failure into an `ApiError`, including lost connections.
  `errorMessage()` translates its code into Polish. A code without a Polish message does
  not compile.
- `error.tsx`, `global-error.tsx` and `not-found.tsx` cover failures in the page itself.

### Logging

The API writes JSON lines with Pino, and readable text in development. Each request gets an
id, which is also sent as the `x-request-id` header and in error bodies. Authorization
headers and cookies are redacted. Request bodies are never logged. `console` is a lint error.

### Environment variables

| File                  | Read by                         | Contains secrets |
| --------------------- | ------------------------------- | ---------------- |
| `.env`                | `apps/api`, `packages/database` | yes              |
| `apps/web/.env.local` | `apps/web`                      | never            |

The API validates its variables with `parseEnv`, and `next.config.ts` checks the only one of
the web app. The API refuses to start and the web build stops when one is missing or wrong.
The message names the variable but not its value.
`.env.example` and `apps/web/.env.example` describe every variable.

### Database

`createDatabase` returns the Prisma client with a small connection pool. It connects on the
first query, so the API starts without a database and recovers when the database returns.
[DATABASE.md](DATABASE.md) describes the tables, their rules and the access functions.

### Interface

`apps/web/src/components/ui` holds the reusable components, and `src/app/tokens.css` the colours
and the text size setting. [DESIGN.md](DESIGN.md) describes both. Components that know the
cookbook or the API stay one level up, in `src/components`.

The colour theme, light or dark, and the text size are saved in `localStorage` on each device. A small script inside the
page (`src/lib/apply-display-preferences.ts`) applies them before the first drawing, so the page
never flashes in the wrong colours. If a Content Security Policy is added, it has to allow this
script.

`src/components/shell` surrounds every page in `(private)` with the header and the navigation. Pages
below another one begin with a `TopBar`. `src/lib/watch-keyboard.ts` hides the navigation while the
keyboard of a phone is open.
Pages outside it use `StandalonePage`.

### The recipe collection

`GET /recipes` returns 24 recipes at a time, with search, categories, tags, favourites and order in
its query. `src/lib/recipes.ts` holds every request of the web app for recipes.

- Search and filters are in the address of the first page (`/?szukaj=…`), so the back
  button and a reload find them again. Typing replaces the entry in the browser history.
- The order is remembered on the device (`src/lib/recipe-order.ts`), not in the address.
- Loaded lists stay in memory for a day. On the way back from a recipe the list is complete at
  once, and the browser returns to the old place on the page. A reload starts with the first 24.
- The heart answers before the API does. If saving fails, it returns to what the API said last and
  explains why.
- `photoUrl` is null until photo storage exists. The cards can already show photographs.

`pnpm fixtures add` puts invented recipes into a local development database, and `remove` takes
exactly those out again. `clean` removes what the end-to-end tests have written. The command refuses any other database, and builds do not contain it.

Files named `page.dev.tsx` are pages only in `next dev`. The design system preview is one.

### Search

`packages/shared/src/search.ts` decides which words are the same: accents, small words, forms and
misspellings. It needs neither a server nor a database, so `collection-search.ts` beside it uses the same rules
for the search without a connection. [DATABASE.md](DATABASE.md) describes the part in PostgreSQL.

- Names, ingredients and tags are searched, and every word has to be found. Words are combined with
  "and". Filters of one kind are combined with "or", different kinds with "and".
- Better matches come first: the exact name, its beginning, a part of it, then ingredients and tags.
  The chosen order decides among equally good ones.
- `GET /search-suggestions` returns a few recipes, ingredients and tags. `ingredientName` turns
  "1,5 kg kwaśnych jabłek" into "Kwaśne jabłka" with a list of common ingredients. Others are shown
  as they were written.
- `RecipeSearch` waits 200 ms before it asks for suggestions and 300 ms before it searches. A newer
  text cancels the request for the older one.

### Adding and editing a recipe

`src/lib/recipe-form.ts` holds the state of the form and every change to it as plain functions.
The components are in `src/components/recipes/form`, and `useSaveRecipe` sends the result.

- Every change is written to `localStorage` at once (`src/lib/recipe-drafts.ts`): one draft for a
  new recipe and one for each edited recipe.
- `POST /recipes` takes an id from the form and answers `saved`, or `similar` with recipes that
  may be the same. In that case nothing was saved, until the request says `allowSimilar`.
- `PUT /recipes/:id` names the version it is based on. `VERSION_CONFLICT` makes the web app load
  the newest text and ask, unless only the version has changed.
- Validation happens twice: `findErrors` explains problems in Polish, and the API checks
  `recipeInputSchema`.

### Offline access

A device keeps a copy of all recipes and uses it when the API cannot be reached. The API always decides
otherwise. A small service worker in `apps/web/public` keeps the pages, and `src/lib/offline` the
recipes and photographs. [OFFLINE.md](OFFLINE.md) explains storage, synchronization and its limits.

### Cooking tools

Everything happens in the browser, without a request to the API and without a paid service.
`src/lib/cooking` holds the rules, `src/components/recipes/cooking` the interface.

| File               | Task                                                                                     |
| ------------------ | ---------------------------------------------------------------------------------------- |
| `durations.ts`     | Finds times in the text of a step. Rather finds none than a wrong one                    |
| `timers.ts`        | The timers of this device, in `localStorage`. A running one is only its end              |
| `alarm-sound.ts`   | The sound, made with Web Audio                                                           |
| `wake-lock.ts`     | Keeps the screen on, and knows whether that is true                                      |
| `spoken-polish.ts` | "1/2 łyż." becomes "pół łyżki", only for the voice                                       |
| `reader.ts`        | Reads sentence by sentence with `speechSynthesis`                                        |
| `print-recipe.tsx` | A second, plain version of the recipe beside the app. `src/app/print.css` prints only it |

- Timers and the voice are module stores, so that `CookingDock` in the shell and the recipe page show the
  same. Leaving the recipe ends the reading and lets the screen go dark. Timers go on.
- The id of a timer is the step and its time. A corrected time gets a new timer, and the old one stays in
  the bar until it ends or is cancelled.
- A device that has lost its access also forgets its timers.

### Importing a recipe

| Address                         | Screen                                                               |
| ------------------------------- | -------------------------------------------------------------------- |
| `/dodaj`                        | The ways of adding, and imports that are not finished                |
| `/dodaj/zdjecie`, `/zdjecia`    | Collecting photographs. "Odczytaj przepis" starts a job              |
| `/dodaj/tekst`                  | Pasting a text. "Uporządkuj przepis" starts a job                    |
| `/dodaj/odczyt/:id`             | Reading, a failure, the review of one recipe, or the list of several |
| `/dodaj/odczyt/:id/przepis/:id` | The review of one of several recipes                                 |

`src/lib/recognitions.ts` holds the requests, `src/lib/import-review.ts` the rules as plain
functions, and `src/components/recipes/import` the screens. The review is the usual `RecipeForm` with
a `review` task.

What is kept where, so that nothing gets lost:

| What                                   | Where                                     |
| -------------------------------------- | ----------------------------------------- |
| Photographs and text before sending    | This device. The photographs are uploaded |
| Jobs, results, merged and split drafts | API                                       |
| Corrections during the review          | This device, at every change              |
| A recipe that was marked as checked    | API                                       |

- An uncertain place is open, confirmed, corrected or removed. The state is calculated from the text
  and the confirmations, never stored by itself, so undoing a correction opens the place again.
- `editLine` lets a line keep its id when something is typed or pasted in front of it.
- A checked recipe with later corrections on the device counts as unchecked in the list.
- `usePublishDrafts` and `useSaveReview` survive an answer that got lost: the second request finds the
  recipe that the first one has saved.

### Photographs

A photograph is either an original recipe or a dish, from the moment it is uploaded. The database
refuses to use one as the other.

| Part                                   | Task                                                                     |
| -------------------------------------- | ------------------------------------------------------------------------ |
| `packages/shared/src/photos.ts`        | The endpoints and what the web app knows about a photograph              |
| `apps/api/src/photos/signature.ts`     | Recognizes a format by its first bytes, never by its name or stated type |
| `apps/api/src/photos/images.ts`        | Checks and decodes a file, and makes the copies with `sharp`             |
| `apps/api/src/photos/heic.ts`          | Decodes iPhone photographs in a worker thread with `libheif-js`          |
| `apps/api/src/photos/photo-service.ts` | Upload, turning, reading and cleaning up                                 |
| `apps/api/src/storage.ts`              | The only code that talks to the storage                                  |
| `packages/database/src/media.ts`       | What the database knows about photographs and their files                |
| `apps/web/src/lib/photos.ts`           | Requests, with progress and repeated attempts                            |
| `apps/web/src/components/photos`       | Choosing, ordering and looking at photographs                            |

An upload is the file itself as the body of `POST /photos?role=ORIGINAL` or `role=DISH`:

1. The API checks size, format, dimensions and whether the picture can be decoded completely.
2. A file that is already stored for this role, by its SHA-256 fingerprint, is returned as it is.
   A repeated request therefore does no harm.
3. The API makes the copies. One photograph at a time, because each needs much memory.
4. The names of the files are written to `loose_file`, then the files to the storage, and then
   the photograph to the database, which takes the names out of `loose_file` again.

| Role     | Copies                                                                                            |
| -------- | ------------------------------------------------------------------------------------------------- |
| Original | `THUMBNAIL` 640 px, `DISPLAY` 2400 px (both WebP), `RECOGNITION` 3000 px (JPEG, full colour data) |
| Dish     | `THUMBNAIL`, `CARD` and `DISPLAY`: 480, 960 and 1600 px wide, cut to 4:3 (WebP)                   |

Copies are upright and have no EXIF data, such as the place where they were taken. The uploaded
file is stored byte for byte and never changed. Turning a photograph is a number in the database
and makes new copies.

The recipe form sends the ids of its photographs with the recipe, so both are saved together or
not at all. A photograph that no recipe uses lives for 30 more days. Opening an unfinished form
starts these days again. The cleanup runs when the API starts and every hour. It deletes only files
whose names are in the database, and never searches the storage for others.

Recognition of recipes begins at `photos.readForRecognition(id)`, which returns the large JPEG.

### Reading recipes with AI

A job in PostgreSQL reads recipes from photographs or a text in the background and saves drafts for a
later review. [RECOGNITION.md](RECOGNITION.md) describes the request, the checks, the jobs and the
evaluation. Without `OPENAI_API_KEY`, only this part is missing, and the rest of the API works.

### Photographs of dishes made by AI

Only when the user asks, a second queue of jobs makes a photograph from the text of a recipe. It gets
into a recipe like an uploaded one: chosen by the user, and saved with the form.
[DISH_IMAGES.md](DISH_IMAGES.md) describes the prompt, the jobs, the decisions and the cleanup. Both
queues share `apps/api/src/lib/job-loop.ts` and the key.

### Categories and tags

The code calls both "labels", because they are created, renamed and deleted in the same way.

- `packages/shared/src/labels.ts` describes the endpoints. A name that is taken is refused with
  `NAME_TAKEN`. `GET /categories` counts the published recipes outside the trash.
- `src/lib/labels.ts` holds every request. A change is written at once into all loaded recipes and
  unfinished forms, and then everything is loaded again.
- `LabelManager` is the page for both, and `LabelDialog` asks for a name there and in the recipe
  form. The Polish sentences are in `label-texts.ts`.
- `suggestTags` finds existing tags while a new one is typed, without accents and capitals.

### Trash, backup and restoration

[BACKUPS.md](BACKUPS.md) explains the rules, the format of the file and the backups of the servers.

| Part                                              | Task                                                                    |
| ------------------------------------------------- | ----------------------------------------------------------------------- |
| `apps/api/src/maintenance.ts`                     | Every hour: empties the trash after 30 days, then cleans up photographs |
| `apps/api/src/backup/format.ts`                   | The versioned format of the file                                        |
| `apps/api/src/backup/write-backup.ts`, `pages.ts` | Writes the ZIP file into the answer, with the pages for people          |
| `apps/api/src/backup/read-backup.ts`              | Checks a file that nobody trusts                                        |
| `apps/api/src/backup/restoration-service.ts`      | Upload, check, report and restoration, one at a time                    |
| `packages/database/src/restoration.ts`            | Compares with the cookbook, and writes all recipes in one transaction   |
| `apps/web/src/lib/trash.ts`, `backup.ts`          | The requests                                                            |

`GET /trash`, `POST /trash/:id/restore` and `DELETE /trash/:id` serve the trash, and `DELETE /recipes/:id` moves a recipe
there. `GET /backup` says what a backup would contain, and `GET /backup/file` is the file. `/restoration` belongs to
the restoration. All of them are only for authorized devices.

### Health

`GET /health` runs a query. It answers 200 when the database responds, and 503 with
`DATABASE_UNAVAILABLE` when it does not.

## Tests

| Kind        | Tool       | Location                                                 | Needs PostgreSQL and storage |
| ----------- | ---------- | -------------------------------------------------------- | ---------------------------- |
| Unit        | Vitest     | `test/` in each package, beside the code in `apps/web`   | no                           |
| Integration | Vitest     | `test/integration` in `packages/database` and `apps/api` | yes                          |
| End to end  | Playwright | `apps/web/e2e`                                           | yes                          |

End-to-end tests run against the production builds at desktop and phone size in Chromium.
The tests of the design system use `next dev` on port 3001, where the preview page exists.
They include an automated accessibility check with axe. `e2e/fixtures.ts` provides a browser
that is already authorized. The tests add the example recipes of `pnpm fixtures`, and remove them
afterwards unless they were there before. `apps/api/test/e2e-openai.ts` stands in for OpenAI on port 4010. Playwright always starts the API itself, so that no test can reach the real one. Tests that need a new visitor import from Playwright directly.

## Deployment

Nothing is deployed yet. These settings are the plan and have not been tried on the real
services.

**Railway, API service** (root directory: the repository root)

| Setting            | Value                                                                                                                                                                 |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Build command      | `pnpm build:api`                                                                                                                                                      |
| Pre-deploy command | `pnpm db:deploy`                                                                                                                                                      |
| Start command      | `pnpm start:api`                                                                                                                                                      |
| Health check path  | `/health`                                                                                                                                                             |
| Variables          | `NODE_ENV=production`, `DATABASE_URL` (reference to the PostgreSQL service), `WEB_ORIGIN` (address of the web app), `OPENAI_API_KEY`, and the storage variables below |

**Railway, storage bucket**

Create a bucket in the same project and give the API references to its variables:
`S3_ENDPOINT` = `ENDPOINT`, `S3_REGION` = `REGION`, `S3_BUCKET` = `BUCKET`,
`S3_ACCESS_KEY_ID` = `ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` = `SECRET_ACCESS_KEY`. Leave
`S3_FORCE_PATH_STYLE` at `false`. The bucket is private, and only the API has its keys. Railway
does not back buckets up. Until the service in [BACKUPS.md](BACKUPS.md#backups-of-the-servers) runs, the bucket
holds the only copy of each photograph, apart from backups that the user downloads.

A backup that is being restored lies on the disk of the API. `MAX_BACKUP_GIGABYTES` (10) limits it. Railway gives a
service on a paid plan 100 GB, and on the free plan 1 GB.

The API has no spending limit of its own. A limit can be set in the OpenAI project of the key.
`OPENAI_IMAGE_MODEL` and `OPENAI_IMAGE_QUALITY` change how dish photographs are made.

Give the API at least 2 GB of memory: decoding a 48 megapixel HEIC file needs about 1.1 GB.

**Vercel, web app** (root directory: `apps/web`)

| Setting   | Value                                                                                                                     |
| --------- | ------------------------------------------------------------------------------------------------------------------------- |
| Framework | Next.js, with default commands                                                                                            |
| Variables | `API_URL` (address of the API), `ENABLE_EXPERIMENTAL_COREPACK=1` so that Vercel uses the pnpm version from `package.json` |

Changing `API_URL` requires a new build. Run one instance of the API: rate limits are counted
in its memory.

Preview deployments on Vercel have their own addresses. Activation and changes work there only
if the address is in `WEB_ORIGIN`. Do not connect previews to the database with real recipes.

Uploads pass through the rewrite of Vercel. Its documentation names a limit of 120 seconds for the
answer and no limit for the size, so upload a large photograph over a slow connection after the
first deployment.

After the first deployment, authorize a device as described in
[AUTHORIZATION.md](AUTHORIZATION.md).
