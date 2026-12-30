# Progress

Update this file at the end of every phase.

## Status

| Phase | Content                                                                                        | State |
| ----- | ---------------------------------------------------------------------------------------------- | ----- |
| 1     | Foundation, architecture and development infrastructure                                        | Done  |
| 2     | Database schema, data integrity, migrations and access layer                                   | Done  |
| 3     | Private device authorization                                                                   | Done  |
| 4     | Design system, dark mode, text size, reusable components                                       | Done  |
| 5     | Application shell, navigation, recipe collection, basic search, favourites                     | Done  |
| 6     | Manual recipe creation, editing and viewing                                                    | Done  |
| 7     | Categories, tags and favourites: managing, choosing, autocomplete                              | Done  |
| 8     | Polish search with suggestions, filters and sorting                                            | Done  |
| 9     | Private photo storage, preservation of original photographs                                    | Done  |
| 10    | Recipe recognition in the API: jobs, multiple photographs and recipes, translation, evaluation | Done  |
| 11    | Adding recipes from photographs and text: progress and review before saving                    | Done  |
| 12    | Optional AI-generated dish photographs                                                         | Done  |
| 13    | Redesign of the whole app from two mockups                                                     | Done  |
| 14    | 30-day trash                                                                                   | Done  |
| 15    | Timers, text-to-speech, wake lock, printing                                                    | Done  |
| 16    | Offline access                                                                                 | Done  |
| 17    | Backup and restoration                                                                         | Done  |
| 18    | Two colour themes and a refined look from new mockups                                          | Done  |
| 19    | Production-readiness audit and deployment documents                                            | Done  |
| 20    | Asking for access by email                                                                     | Done  |

All planned phases are done. The app is not deployed. [PRODUCTION_READINESS.md](PRODUCTION_READINESS.md) says what is
proven, what is not, and what remains.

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

- The API has no authorization. Do not deploy it with real data yet. (Added in phase 3.)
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
- Imports and image generation have tables and constraints but no access functions.
- Nothing empties the trash or deletes expired images on a schedule yet.
- Images of purged recipes are kept. The photo storage phase must decide when to delete them.
- `pg` prints a deprecation warning when Prisma 7 loads several relations in one transaction.
  The cause is in Prisma, and it has no effect with the installed versions.

## Phase 3: private device authorization (2026-12-28)

### Built

- Setup links that work once within an hour, and device sessions that last 365 days from the
  last use, stored as hashes
- A guard that closes every API route by default, with an origin check and rate limits
- One address for the web app and the API, through a rewrite in Next.js
- The activation page and the private notice in Polish
- `pnpm devices` to create links and to list and revoke devices
- A migration that stores the device name with the setup link
- [AUTHORIZATION.md](AUTHORIZATION.md)

### Verified

Run on Linux with Node.js 24 and PostgreSQL 16:

- Formatting, lint, type checking and both production builds
- 44 unit tests and 108 integration tests. They cover authorized and unauthorized access,
  expired, reused and simultaneously redeemed tokens, expired and revoked sessions, invalid and
  cross-site requests, rate limits, and logs without tokens
- 14 end-to-end tests (7 at desktop and phone size) in Chromium, using the real command
- Once by hand, behind a local HTTPS proxy: activation with the production cookie settings

### Not verified

- Vercel and Railway: the rewrite, the CDN setting in `vercel.json`, the network addresses the
  rate limit sees, and `pnpm devices` in a Railway shell. Check these at the first deployment
- Safari and Firefox, real phones and tablets, browsers inside messaging apps, and icons on
  the home screen

### Known limitations

- There is no recipe collection yet, so an authorized device opens the temporary start page.
- Photograph and AI endpoints do not exist yet. Tests use stand-in routes to show that new
  routes are protected without extra code.
- Revoking cannot delete data from a device that is offline. Nothing is stored offline yet.
- Rate limits assume one API instance and restart with it.

## Phase 4: design system (2026-12-28)

Phase 13 has replaced its look, colours and fonts. [DESIGN.md](DESIGN.md) describes the current ones.

### Built

- Colour tokens for a light and a dark theme, with a variant for devices that ask for more contrast
- Lora and Atkinson Hyperlegible, a type scale in rem, and one icon for each meaning
- The settings "Jasny / Ciemny / Jak w telefonie" and "Standardowa / Duża / Bardzo duża", saved on
  the device and applied to the whole app
- Reusable components in `apps/web/src/components/ui`
- A development-only preview at `/design-system` with invented recipes
- The existing pages (activation, private notice, errors, start page) in the new look
- [DESIGN.md](DESIGN.md)

### Verified

Run on Linux with Node.js 24 and PostgreSQL 16:

- Formatting, lint, type checking and both production builds
- 63 unit tests, 108 integration tests and 33 end-to-end tests in Chromium
- The preview in both themes and all three text sizes, at 320, 390 and 820 px: no automatically
  detectable accessibility problem, nothing wider than the screen, no target below 48 px
- Contrast of every used pair of colours, in both themes and with more contrast
- Keyboard use of dialogs, focus, reduced motion, and the 404 answer in a production build
- By eye: screenshots of the preview at 360 and 768 px in both themes and all text sizes, and of
  the open dialogs, sheet and toast in four of these combinations

### Not verified

- Screen readers (TalkBack, VoiceOver) with a person listening
- Safari, Firefox, real phones and tablets, and Windows high contrast mode
- Whether the intended user finds the text sizes and words comfortable

### Known limitations

- No page of the app shows `DisplaySettings` yet, because there is no settings screen. Until then
  the app follows the device and uses the standard text size.
- `ErrorMessage`, `EmptyState` and the forms have no real data behind them yet.

## Phase 5: application shell and recipe collection (2026-12-28)

### Built

- Header with brand mark and text size, and a navigation with four destinations
- The first page with search, filter by category, two orders, recipe cards and "Pokaż więcej"
- `GET /recipes`, `GET /recipes/:id`, `GET /categories` and `PUT /recipes/:id/favourite`
- The page "Ulubione", with an undo for a removed heart
- "Więcej" with the working settings for appearance and text size
- Addresses for adding a recipe, categories, tags, trash and backup, which say that they are not
  ready, and a recipe page that shows only what the card shows
- `pnpm fixtures`, example recipes for local development
- The temporary start page is gone

### Verified

Run on Linux with Node.js 24 and PostgreSQL 16:

- Formatting, lint, type checking and both production builds
- 68 unit tests, 120 integration tests and 55 end-to-end tests in Chromium
- The first page in both themes and all text sizes at 320, 390, 768, 1024 and 1440 px: nothing
  wider than the screen, no cut label, no target below 48 px, no automatically detectable
  accessibility problem
- The way back from a recipe, with order, loaded recipes and scroll position
- By eye: the first page at 390, 820 and 1440 px in both themes and all text sizes, and the other
  pages, sheets and states in single combinations

### Not verified

- Safari, Firefox, real phones and tablets, and the safe areas of a phone with rounded corners
- Screen readers with a person listening
- Real photographs: the cards were checked with drawings put into the answer of the API
- Speed with a large number of recipes

### Known limitations

- Recipes cannot be added or read in the app yet.
- Search finds parts of words without accents, but no misspelled words, and has no suggestions.
- Filters cover categories. Tags follow when they can be created.
- After a reload, the list starts with the first 24 recipes again.

## Phase 6: manual recipes (2026-12-28)

### Built

- "Dodaj przepis" with four ways to add a recipe. Typing works. The photograph and pasted text
  entries have their addresses and say that they are not ready
- The form for new and saved recipes: one text field for each ingredient and step, ingredient
  groups, pasting of whole lists, buttons for the order, optional sections, categories and tags
- Drafts on the device, with the offer to return to them
- `POST /recipes`, `PUT /recipes/:id`, `GET /tags`, and the whole recipe in `GET /recipes/:id`
- Protection against repeated saving, similar recipes and overwritten changes
- The recipe page with ingredients, steps, tips, notes and tags
- `pnpm fixtures clean`, which removes what the end-to-end tests have written

### Verified

Run on Linux with Node.js 24 and PostgreSQL 16:

- Formatting, lint, type checking and both production builds
- 87 unit tests, 131 integration tests and 81 end-to-end tests in Chromium, through the real
  form, API and database
- In these: a recipe after a reload, ids of lines after an edit, a double tap, simultaneous
  requests, a lost answer, two windows that edit one recipe, and drafts after a reload
- The new pages at 320, 390, 768 and 1280 px, in light with standard text and in dark with the
  largest: nothing wider than the screen, no target below 48 px, no automatically detectable
  accessibility problem
- By eye: the new pages at 390 and 820 px

### Not verified

- Safari, Firefox, real phones and tablets, their keyboards and their clipboards. The code for
  text areas in browsers without `field-sizing` ran only in Chromium with that feature hidden
- Screen readers with a person listening
- Whether the suggestions of similar recipes feel right with real family recipes

### Known limitations

- Photographs cannot be added yet. Their places in the form say so.
- Recipes cannot be deleted in the app yet. The trash was planned for this phase, but was not in
  its brief.
- Similar recipes are looked for only when a recipe is added, not when one is edited.
- There is no drag and drop. Buttons change the order.
- Ingredient groups cannot be moved as a whole.
- Drafts stay on the device where they were typed. Losing access to the cookbook deletes them.

## Phase 7: categories, tags and favourites (2026-12-28)

### Built

- "Kategorie" and "Tagi" in "Więcej": add, rename and delete, with the number of recipes in each
  category and a way to them
- A new category inside the recipe form, without leaving it
- Tags as chips in the form, with suggestions from existing tags
- `POST`, `PUT` and `DELETE` for `/categories` and `/tags`, with protection against repeated names
- Changes appear at once in loaded recipes, filters and unfinished forms
- The heart and "Ulubione" exist since phase 5. New are the words of the empty page, and the right
  state after several quick presses that fail
- The first page names the chosen categories, and ignores one that has been deleted

### Verified

Run on Linux with Node.js 24 and PostgreSQL 16:

- Formatting, lint, type checking and both production builds
- 92 unit tests, 141 integration tests and 97 end-to-end tests in Chromium, through the real
  pages, API and database
- In these: deleting a category and a tag leaves every recipe with its text, heart and other
  categories, equal names with other capitals or spaces, simultaneous requests, lost connections in
  the dialogs, and a favourite after a reload
- The two new pages at 320, 390, 768 and 1280 px, in light with standard text and in dark with the
  largest: nothing wider than the screen, no target below 48 px, no automatically detectable
  accessibility problem
- By eye: the new pages, dialogs and form sections at 390 px in both of these looks, and the list of
  categories at 820 px

### Not verified

- Safari, Firefox, real phones and tablets, and their keyboards over the new dialogs
- Screen readers with a person listening

### Known limitations

- Deleting a category or a tag cannot be undone. The recipes stay, but no longer belong to it.
- The collection cannot be filtered by tag yet.
- Categories cannot be put into another order. A new one comes last.
- A device that is open elsewhere sees changes when it loads its lists again, after a minute at the
  earliest.

## Phase 8: search (2026-12-28)

### Built

- Search in names, ingredients and tags that understands missing accents, parts of words, other
  forms of a word, several words and misspellings, without AI
- Ranking: exact name, beginning of the name, part of the name, ingredients and tags
- Suggestions in the groups "Przepisy", "Składniki" and "Tagi", for touch, keyboard and screen readers
- Filters by category, tag and favourites, with removable chips and the number of recipes on the
  button. They open at the lower edge of a phone and in the middle of a larger screen
- Four orders. "Ostatnio dodane" is now the date of adding, and no longer of the last edit. The
  choice is remembered on the device
- `packages/shared/src/search.ts`, the rules of the search for a later offline search
- The migration `polish_search`

### Verified

Run on Linux with Node.js 24 and PostgreSQL 16:

- Formatting, lint, type checking and both production builds
- 168 unit tests, 176 integration tests and 113 end-to-end tests in Chromium
- The same results of the rules in TypeScript and PostgreSQL for a list of Polish texts
- Speed with 5,000 invented recipes and about 45,000 ingredients in a temporary database, measured
  in the access layer: 10 to 300 ms for a search, 25 to 80 ms for suggestions
- The way back from a recipe, with search, filters, order and place
- Suggestions and filters at 320, 390, 768 and 1280 px, in light with standard text and in dark with
  the largest: nothing wider than the screen, no target below 48 px, no automatically detectable
  accessibility problem
- By eye: suggestions, filters, order and the empty result at 390 and 820 px

### Not verified

- Safari, Firefox, real phones and tablets, and the suggestions above a real phone keyboard
- Screen readers with a person listening
- The migration and the speed on Railway

### Known limitations

- The rules for word forms are not a dictionary. Rare changes are missed, such as "gołąb" and
  "gołębie", and a few different words count as the same.
- "Mąka" also finds "makaron", because it may be an unfinished word. Exact matches come first.
- Misspellings are corrected only when a word occurs nowhere in the collection. A recipe with a
  misspelled name can therefore be missed.
- An ingredient outside the built-in list keeps the form in which it was written: "Topinamburu".
- "Ulubione" always shows the last added first.

## Phase 9: photographs (2026-12-28)

### Built

- Private S3-compatible storage behind the API, with a local one in `docker-compose.yml`
- `POST /photos`, `POST /photos/renew`, `PUT /photos/:id/rotation`, and authorized reading of copies
  and of the original file
- JPEG, PNG, WebP, HEIC and HEIF, recognized by their content, with limits for size and dimensions
- Upright copies for thumbnails, reading, recognition, recipe cards and recipe pages
- "Zrób zdjęcie" and "Wybierz zdjęcia" as ways to add a recipe: collect the pages, put them in order,
  then fill in the form
- Adding, removing with an undo, turning, moving, taking again and enlarging originals, with progress
  and repeated attempts
- The dish photograph with a preview before it is used, replacing and removing
- "Oryginalny przepis" on the recipe page, with a viewer for the whole screen: two fingers, buttons,
  keyboard, previous and next, and download of the original file
- A cleanup for unfinished uploads and unused photographs
- `photos.readForRecognition`, the entry for the recognition of recipes
- The migration `photo_storage`

### Verified

Run on Linux with Node.js 24, PostgreSQL 16 and the storage server Versity S3 Gateway:

- Formatting, lint, type checking and both production builds
- 196 unit tests, 200 integration tests and 128 end-to-end tests in Chromium
- With the real storage: upload, reading, replacing and deleting, a repeated upload, a storage that
  fails, two recipes that share an original, and a downloaded original that equals the uploaded file
- In the browser: order, turning, taking again, undo, a lost connection, a wrong file, an unfinished
  recipe with its photographs, zoom with buttons and with two simulated fingers, and no access for
  a device without a session
- The form and the viewer at 320, 390, 768 and 1280 px, in light with standard text and in dark with
  the largest: nothing wider than the screen, no automatically detectable accessibility problem
- Once by hand, with invented pictures: 12 megapixels take about 1.6 s as JPEG and 3.1 s as HEIC, and
  48 megapixels as HEIC 4.7 s and 1.1 GB of memory
- By eye: the new screens at phone size and at 1280 px

### Not verified

- Real phones and tablets, Safari and Firefox: the camera, the gallery and two real fingers
- Photographs from a real iPhone. The HEIC files of the tests were made by a program
- A Railway bucket, and large uploads through Vercel. Check both at the first deployment
- The storage in `docker-compose.yml`, because Docker was not available. The tests ran the same
  server without Docker
- Screen readers with a person listening

### Known limitations

- Nothing reads the text of a photograph yet. The user types the recipe.
- Railway does not back up its buckets. Until phase 17, the storage holds the only copy.
- Turning is saved at once and applies to every recipe with the photograph.
- Photographs that are still on their way are lost when the user leaves the page. It says so.
- A dish photograph is cut to 4:3 from the middle. The part cannot be chosen.
- Recipes cannot be deleted in the app yet, so no originals are deleted that way either.

## Phase 10: recipe recognition in the API (2026-12-28)

### Built

- Reading recipes from photographs and pasted text with OpenAI's official SDK, a strict schema and a
  prompt with a version
- Several pages, several recipes, translation into Polish, ingredient groups, incomplete recipes, and
  uncertainties that refer to lasting ids
- Checks of every answer: shape, cut off answers, refusals, photographs that do not exist, unreadable
  marks, and numbers that a pasted text does not contain
- A queue in PostgreSQL that survives restarts, with claims, limited retries and time limits, and
  with protection against paying twice
- `POST /recognitions` and `GET /recognitions/:id`
- 14 evaluation cases with invented recipes, and `pnpm evaluate:recognition` for the real model
- The migration `recognition_jobs`
- [RECOGNITION.md](RECOGNITION.md)

### Verified

Run on Linux with Node.js 24, PostgreSQL 16 and the storage server Versity S3 Gateway:

- Formatting, lint, type checking and both production builds
- 279 unit tests, 242 integration tests and 128 end-to-end tests in Chromium
- With the real SDK, a real database and a fake OpenAI on the same computer: all cases from the
  request to the saved drafts, every kind of failure, a planned restart, a crash before and after the
  request was accepted, two processes at once, and repeated requests
- The scoring finds 15 kinds of mistakes that were put into correct answers
- The built API starts with and without a key, and the key is not in its log

### Not verified

- **No real call to OpenAI has been made.** The development environment had no key and no access to
  OpenAI. How well the model reads, what a page costs and how long it takes are unknown
- That OpenAI accepts this request as it is: background, strict schema and images together. It follows
  the documentation and the types of the SDK
- Real handwriting. The pictures of the cases were drawn with fonts that look like handwriting
- The choice of `gpt-6.3-astra` and medium effort, which has not been measured

### Known limitations

- No screen uses the recognition yet. The user still types each recipe. (Added in phase 11.)
- A wrong transcription without an uncertainty can only be found by comparing it with the photograph.
- One small gap remains in which a request can be charged twice. RECOGNITION.md describes it.
- Nothing deletes finished jobs and discarded drafts yet, and their photographs stay with them.
- The API does not limit how much is spent. Set a limit in the OpenAI project.

## Phase 11: importing recipes from photographs and text (2026-12-28)

### Built

- "Zrób zdjęcie" and "Wybierz zdjęcia" with large previews and "Odczytaj przepis", and "Wklej tekst"
  with "Uporządkuj przepis". "Wpisz ręcznie" stays possible with the same photographs
- A page that says what is happening without a percentage. The user can leave, and finds unfinished
  imports on "Dodaj przepis"
- The review in the usual form. Uncertain places are amber, explained in Polish, and lead to the right
  photograph. They have to be corrected, confirmed or removed before saving
- The original beside the form from 52rem of width, and a button for it on smaller screens
- Several recipes: status of each, leaving out, saving one or all checked ones, merging, splitting
- Saving in one transaction, after a comparison with the cookbook and with the other recipes of the
  same import. The original photographs are linked and never changed
- After a failure: trying again, changing the photographs or the text, or typing the recipe
- The migration `import_review`, seven endpoints, and the photograph of each uncertainty in the
  answer of the AI (prompt version 2)

### Verified

- Formatting, lint, type checking, unit tests and both production builds
- Integration tests with PostgreSQL and S3-compatible storage. Among them: a draft without a review
  cannot be saved, an open uncertainty is refused, all chosen recipes are saved or none, and the
  endpoints are closed to unauthorized devices
- End-to-end tests at desktop and phone size, from the upload to the saved recipe, with a stand-in for
  OpenAI: leaving and returning, corrections after a reload, a mark that follows its line, a lost
  answer while saving, similar recipes, three recipes from two pages with a shared photograph, merging,
  splitting, nothing found, an overloaded service. They check that nothing is in the cookbook before
  the user saves
- The review and the list at 320 to 1280 px, in light, and in dark with the largest text, with axe

### Not verified

- **The real OpenAI, as in phase 10.** No key was available. The changed prompt and schema have only
  been tested with the stand-in. Run `pnpm evaluate:recognition` first
- Real phones and tablets, their cameras, Safari and Firefox
- Whether the user understands the amber places and the list of several recipes without help

### Known limitations

- Corrections stay on the device where they were made until the recipe is checked.
- Merging and splitting cannot be undone, except by splitting or merging again.
- Both recipes of a split keep all photographs. Extra ones are removed by hand in the review.
- A tag that is renamed or deleted between the check and the saving of a recipe comes back with it.
- A wrong transcription that the AI does not mark can only be found by comparing.
- Nothing deletes old imports yet, and their photographs stay with them.

## Phase 12: AI-generated dish photographs (2026-12-28)

### Built

- "Wygeneruj zdjęcie" beside "Zrób zdjęcie potrawy" and "Wybierz zdjęcie", in the form for new recipes,
  in the review of an import and when a recipe is edited
- The dialog that says that the photograph is on its way, shows it large, and offers to use it, to make
  another, to keep the previous one or to cancel
- `POST /dish-images`, `GET /dish-images`, and the routes to accept and to discard
- A queue in PostgreSQL with claims, limited retries, cancelling, one job at a time for each recipe, and
  10 starts a minute for each device
- The prompt with a version, and settings for the model and the quality
- Cleanup of images that nobody wants. The origin of each image is kept in the database only
- `pnpm evaluate:dish-images` for the real model
- The migration `dish_images`
- [DISH_IMAGES.md](DISH_IMAGES.md)

### Verified

Run on Linux with Node.js 24, PostgreSQL 16 and the storage server Versity S3 Gateway:

- Formatting, lint, type checking and both production builds
- 312 unit tests, 282 integration tests and 150 end-to-end tests in Chromium
- With the real SDK, database and storage and a fake Image API: success, each kind of failure, retries,
  a storage that fails, a planned restart, a crash, simultaneous requests, accepting, cancelling before
  and during the work, and original photographs that stay as they were
- In the browser: nothing is generated without the button, an image without a decision after a reload,
  the old photograph until the new one is accepted, replacing, removing, a refusal and a new attempt
- The preview at 320, 390, 768 and 1280 px, in light, and in dark with the largest text, with axe

### Not verified

- The way through the app with the real OpenAI. The prompt, the model and the image processing were
  checked on 2026-12-29 with three real photographs, see [DISH_IMAGES.md](DISH_IMAGES.md)
- The button inside the review of an import in a browser. It is the same form as for other recipes, which
  was tested
- Real phones and tablets, Safari and Firefox
- Screen readers with a person listening

### Known limitations

- A connection that breaks while OpenAI works can cost an image that is never seen.
- An image shows what the model expects from the recipe, and not what was cooked.
- Generating needs a name and an ingredient. Without steps, the model guesses more.
- The camera button appears only on devices with a touch screen, as in phase 9.

## Phase 13: redesign (2026-12-28)

### Built

- New tokens, the font Outfit, a powder-blue gradient, translucent surfaces and a new logo, in a light
  and a dark theme. [DESIGN.md](DESIGN.md) is new from the first line to the last
- All shared components, and every page, dialog, form and state of the app
- The floating navigation, the header with "Aa", and a top bar on every page below another one
- The first page: search with filters inside it, all categories in one row, recipes. The order has
  moved into the panel "Filtry"
- One recipe card with two arrangements, two columns of favourites on a phone
- The recipe page with a large photograph, a two-tone title, plain ingredients and numbered steps
- The navigation makes room for the keyboard of a phone
- The old colours, fonts, pattern and components are gone

Data, API, recognition, prompts and image generation are unchanged.

### Verified

Run on Linux with Node.js 24, PostgreSQL 16 and the storage server Versity S3 Gateway:

- Formatting, lint, type checking and both production builds
- 312 unit tests, 282 integration tests and 154 end-to-end tests in Chromium
- Contrast of text and controls on the composited surfaces, in both themes and with more contrast
- By eye, beside the mockups: the first page, favourites and a recipe, on a phone and a tablet
- By eye: all other screens with their dialogs, errors, loading and empty states, at 320, 390, 820 and
  1280 px, in dark, and at 320 px with the largest text. axe found no problem there

### Not verified

- Safari and Firefox, real phones and tablets, their keyboards and their safe areas
- Screen readers with a person listening
- Whether the intended user finds the icons without words in the navigation clear
- Reading aloud, wake lock, timers, printing, offline access, trash and backup. The brief names their
  look, but they are not built. DESIGN.md keeps a place for them

### Known limitations

- In the mockups, dishes on small cards have no background. The app shows the photograph as it is,
  because stored copies have no transparency and backgrounds must not be removed.
- A dish photograph is stored as 4:3, so the wide frame on a tablet shows its middle.

## Phase 15: cooking tools (2026-12-28)

### Built

- Timers for the times in the steps, also "pół godziny" and "1 godzinę i 20 minut", with a choice for
  ranges. Several at once, with pausing, more and less time, cancelling and "Cofnij". They are above the
  navigation on every page, survive a reload and ring
- "Nie wygaszaj ekranu", which is on only while the device really keeps the screen on
- "Czytaj na głos" with a Polish voice of the device: everything, the ingredients, the steps or one step.
  The current step is marked. Abbreviations, fractions, temperatures and units become spoken words
- "Drukuj przepis" on A4, with or without the photograph and the notes

Not built: the checklist of ingredients from the same brief. The brief for phase 18 says again that
ingredients have no checkboxes.

### Verified

Run on Linux with Node.js 24, PostgreSQL 16 and the storage server Versity S3 Gateway:

- Formatting, lint, type checking and both production builds
- 455 unit tests, 282 integration tests and 178 end-to-end tests in Chromium. They use a stand-in for
  the voice and for the wake lock, and count the tones of the alarm
- By eye: phone, tablet and a phone on its side, light and dark, 320 px with the largest text
- By eye: a PDF from Chromium, one page with a photograph and all Polish letters

### Not verified

These need a real phone, best an iPhone and one with Android:

- Whether the alarm is heard, also with the switch for silence, headphones or music
- What happens to the alarm when the screen is off or another app is open
- How the Polish voice sounds, whether it says all words well, and whether pausing works
- Whether the screen really stays on, and what a nearly empty battery does
- Printing from the phone, and saving as PDF there. Safari may print its own header and footer
- Safari and Firefox at all

### Known limitations

- A website cannot ring reliably while the phone sleeps. The page says so beside each running timer.
- After a reload the browser allows sound only after a press. The bar then says "Dotknij, żeby włączyć
  dźwięk".
- While a dialog is open, the bar with "Wyłącz" lies behind it. The alarm stops after a minute.
- Without words for its unit, a time is not found. Neither are "kilka minut", days, or "całą noc".
- The voice still says some forms wrongly, such as cases that depend on the whole sentence.
- Where four words do not fit side by side, the controls of the voice are pictures without words.

## Phase 16: offline access (2026-12-28)

### Built

- A service worker that opens every page without a connection. No manifest and no installation
- A copy of all recipes, categories, tags and photographs on each authorized device, kept up to date by version
- Reading, search with suggestions, filters, favourites, timers, reading aloud and printing without a connection
- Recipes written or edited without a connection, sent later, with a decision of the user after a conflict
- A quiet notice without a connection, and "Więcej → Przepisy bez internetu" with the state of the copy
- `pnpm fixtures trash <id>` for the tests, because the app cannot delete recipes yet
- [OFFLINE.md](OFFLINE.md)

Not built: the checklist of ingredients from the brief. Ingredients stay plain text, as the owner has decided.

### Verified

Run on Linux with Node.js 24, PostgreSQL 16 and the storage server Versity S3 Gateway:

- Formatting, lint, type checking and both production builds
- 531 unit tests, 292 integration tests and 208 end-to-end tests in Chromium at desktop and phone size, with the two colour themes
- Without a connection (`offline.spec.ts`, `cooking.spec.ts`): reloading, navigation, search, suggestions, filters,
  favourites, photographs, drafts, timers, reading aloud with a stand-in for the voice, printing
- Reconnecting, changes and deletions from elsewhere, full storage (simulated), and a revoked device
- By hand: a second real build replaced the first while a page was open. The open page went on, and the new
  build then opened without a connection
- The search without a connection finds the same as PostgreSQL, in an integration test

### Not verified

- Safari and Firefox, real phones, and storage that is really full
- Service worker, cache headers and a real deployment on Vercel
- A Polish voice that works without the internet

### Known limitations

- Favourites, categories, tags and photographs cannot be changed without a connection.
- A new photograph that has not arrived yet has to be removed before a recipe can be saved offline.
- A device that stays offline keeps its recipes after access was revoked. [OFFLINE.md](OFFLINE.md) lists all limits
  of browser storage.

## Phase 18: colour themes and a refined look (2026-12-28)

### Built

- Two colour themes, "Naturalna zieleń" (the default) and "Skandynawski błękit", each light and dark. They
  are chosen under "Wygląd i wielkość tekstu" with small previews, apply at once and are remembered on the
  device
- White cards with soft shadows in place of the translucent surfaces, in every component and on every page
- The first page: a simpler search, pictures on the categories, the number of recipes, and sorting beside
  "Moje przepisy" again. It is no longer in "Filtry"
- One form of recipe card: photograph, name, category with a picture. Terracotta hearts
- The recipe page: category pills, pictures beside headings, the number of ingredients, all ingredients in
  one surface with bolder amounts, steps with tinted numbers
- The navigation as a dark capsule in the colour of the theme, with a light pill for the current place
- The cooking tools, forms, dialogs, imports and photographs in the same look

Data, API and all functions are unchanged. [DESIGN.md](DESIGN.md) describes the new look.

### Verified

Run on Linux with Node.js 24, PostgreSQL 16 and the storage server Versity S3 Gateway:

- Formatting, lint, type checking and both production builds
- 505 unit tests, 282 integration tests and 182 end-to-end tests in Chromium
- Contrast of all colours on all surfaces, for both themes, light and dark, and with more contrast
- By eye, beside the mockups: the first page, favourites and a recipe on a phone, in both colour themes,
  light and dark, and on wider screens in light
- By eye, each in one or two of the looks: adding, forms, categories, filters, sorting, suggestions, a
  running timer, the bar of the voice, finished imports, original photographs, a question before deleting,
  a notification, and the largest text
- By eye, after phase 16 was on main: its notice, status page and recipes kept on the device, in all four
  looks and at 320 px with the largest text. 75 end-to-end tests passed after the small corrections

### Not verified

- Safari and Firefox, real phones and tablets
- By eye: the review of a recipe before it is saved, and the viewer of photographs. Their tests pass

### Known limitations

- A category gets its picture from its name. Names without a rule get a fork and a knife.
- With the largest text, favourites have one column on a phone, because two would cut the words.

## Phases 14 and 17: trash, backup and restoration (2026-12-28)

### Built

- "Przenieś do kosza" on the page of a recipe, with a question. "Więcej → Kosz" shows photograph, name, date and
  time left, and restores or deletes for good after another question
- An hourly task that deletes recipes after 30 days, and photographs only when nothing refers to them
- A deleted recipe leaves the offline copy of its device at once, and of others with their next update
- "Więcej → Kopia zapasowa": one ZIP file with pages to read, JSON, all photographs and fingerprints
- "Przywróć przepisy z kopii": upload in parts, a complete check, a report, a choice for similar recipes, and all
  recipes in one transaction. It also puts back photographs that the storage has lost
- [BACKUP.md](BACKUP.md) with a strategy for backups of PostgreSQL and the storage, and tried commands

### Verified

Run on Linux with Node.js 24, PostgreSQL 16 and the storage server Versity S3 Gateway:

- Formatting, lint, type checking and both production builds
- 541 unit tests, 321 integration tests and 216 end-to-end tests in Chromium
- The round trip between two separate databases and buckets: recipes with several photographs, a turned one, shared
  ones, categories, tags, notes, groups, dates and one in the trash. Records, relations and SHA-256 of the uploaded
  files are the same afterwards
- Expiry after 30 days with simulated dates, missed runs, and photographs shared with another recipe, one in the
  trash, and an import
- A storage that fails halfway, and a database that fails at the last step: nothing becomes visible
- Archives with names that lead out, links, unknown files, wrong sizes, a file that unpacks to 40 MB, cut off,
  changed, and with HTML in names
- The pages of a backup, opened from the disk without a connection
- Memory with a backup of 2.1 GB: 89 MB more than before
- The commands for the servers in BACKUP.md, from a local database and bucket into empty ones

### Not verified

- Anything on Railway and Vercel, such as a download or upload of several gigabytes through Vercel
- Safari, Firefox and real phones. Saving a ZIP file on an iPhone goes to the app "Pliki"
- Restoring a very large file from a slow connection

### Known limitations

- **Nobody has set up the backups of the servers yet.** Until then, the bucket holds the only automatic copy of each
  photograph.
- Photographs of a recipe that was deleted for good stay in the storage for about 30 more days.
- A restart of the API during an upload or a check means choosing the file again.
- Backups are made only when the user asks. The app does not remind anyone.
- Trash, backup and restoration need a connection.

## Phase 19: production-readiness audit (2026-12-28)

[PRODUCTION_READINESS.md](PRODUCTION_READINESS.md) has the results, the evidence and the limits.

### Fixed

- A running timer pushed "Dodaj" and "Więcej" off the screen of a phone on its side
- Names of categories were cut off on the cards of favourites
- A form did not say when the device could not keep its draft, and "Wpisz ręcznie" did nothing when the device was full
- With the keyboard, some categories got the focus while they were outside their row
- "Spróbuj ponownie" on the error page did not help after a file of the app failed to load
- The planned start command would have cut off open requests at every deployment
- The logs contained what the user searches for
- No content security policy, and two dependencies of the Prisma tool with known problems

### Added

- [DEPLOYMENT.md](DEPLOYMENT.md), [ENVIRONMENT.md](ENVIRONMENT.md) and [TROUBLESHOOTING.md](TROUBLESHOOTING.md). The document about
  backups is now [BACKUP.md](BACKUP.md)

### Removed

- `Select`, which no page used, and exports that nothing imported

## Phase 20: asking for access by email (2026-12-29)

### Built

- The first page of a device without access asks for a name and sends a request to the owner
- An email with a link, through Resend, and the page `/dostep` that grants access with one button
- The waiting page opens the cookbook by itself. Access lasts as before, 365 days from the last use
- Limits against strangers, and a migration for the table `access_request`

Setup links and `pnpm devices` work as before.

### Verified

- 550 unit tests, 341 integration tests, formatting, lint, types and both builds
- The end-to-end tests in Chromium: 223 passed in the complete run. One test of photographs, `nobody else can open a photograph`,
  timed out there while saving, which also kept the 2 backup tests from starting. Run again on their own, it passed 8 times in a row
  and the backup tests passed

### Not verified

- A real email through Resend, which needs the key of the owner. The tests use a stand-in for it
- Railway, Vercel and real phones

## Evaluation of the recognition with the real OpenAI (2026-12-29)

- The 14 invented cases, twice with `gpt-6.3-astra` and once with `gpt-6.2-sol`: no wrong or missing
  quantity, unit, temperature or ingredient, and nothing invented. Unreadable places were marked and not
  guessed, and an instruction hidden in a text was ignored
- The case with the German text was changed: it now accepts an ingredient that the original names only
  in the description. [RECOGNITION.md](RECOGNITION.md) has the results
- This closes the open points of phases 10 and 11 about real calls
- One real handwritten page was then read with four models. The default changed from `gpt-6.3-astra` at
  medium effort to `gpt-6.2-sol` at low effort, which costs about a quarter. More real pages, older
  handwriting and photographs of printed cookbooks are still not tested

## Emoji for categories (2026-12-29)

- Categories have an emoji in place of an outline icon: in the row above the recipes, on the cards, on the recipe page, and where categories
  are chosen in the form and in "Filtry".
  Main courses, side dishes, pasta, dumplings and pancakes now have one of their own instead of the fork and knife
- On the cards, each category is a small pill. In "Ulubione" at 320 px, the word "wegetariańskie" still takes two lines
- Verified: `pnpm check`, the end-to-end tests in Chromium, and by eye on a phone and a wide screen, light and dark. The emoji of
  iPhones and Samsung phones look different from those seen here and were not checked

## Adding photographs in fewer steps (2026-12-29)

- "Zrób zdjęcie" on "Dodaj przepis" opens the camera and "Wybierz zdjęcia" the gallery, without a page in between. The page with the
  chosen photographs comes after that. `/dodaj/zdjecie` is gone
- Photographs that were not read yet have a card on "Dodaj przepis" with "Wróć do zdjęć"
- The page with the chosen photographs offers only the way that was chosen: "Zrób kolejne zdjęcie" or "Wybierz kolejne zdjęcia".
  "Powiększ", "Obróć" and "Wpisz ręcznie" are gone from it. Replacing and deleting are icons in the corner of the photograph.
  The form of a recipe still has all controls, and pressing a photograph still enlarges it
- Verified: formatting, lint, types, both builds and 555 unit tests. The 341 integration tests and all 226 end-to-end tests in Chromium ran after the
  first point, and the end-to-end tests of photographs, forms, import, dish photographs and offline use again at the end
- Not verified: a real camera and gallery on a phone

## Recipe page rearranged (2026-12-29)

Wanted by the owner. The screen is kept on with a light bulb beside "Aa", the heart and the categories lie on the photograph,
"Czytaj na głos" is a loudspeaker beside the light bulb, the section headings have no icons, and the pages of the original
have no visible captions. The buttons at the end are "Edytuj", "Drukuj" and "Do kosza", in one row.

- Verified: formatting, lint, types, 341 integration tests, the unit tests and the end-to-end tests in Chromium. By eye: phone and
  tablet, green and light
- Not verified: real phones. The tests use a stand-in for keeping the screen on

## An avatar as logo and favicon (2026-12-29)

- A drawing of Marysia in a chef's hat replaces the open book beside "Przepisy Marysi", in the browser tab and on the home screen
- The service worker also keeps pictures that only scripts name. Without that, the logo was missing on a device that had only synchronized
- Verified: formatting, lint, types, both builds, the unit tests, 341 integration tests and the end-to-end tests in Chromium. The complete
  run had failures only in the new check of the kept logo, which then passed together with all tests of offline use and backup. By eye:
  phone and tablet, light and dark, both colour themes, and the largest text
- Not verified: Safari, and the icon on the home screen of a real phone

## Recipes without preparation steps (2026-12-29)

- A recipe needs only a name and an ingredient. This holds for the form, the review of a read recipe, the API, the database (a new
  migration) and backups. Where there are no steps, the recipe page, the paper and "Czytaj na głos" leave that part out
- Verified: formatting, lint, types, both builds, the unit and integration tests, and the end-to-end tests in Chromium. One
  end-to-end test ran out of time in the full run, waiting to press "Moje notatki", and passed when it was repeated alone
- Not verified: a real photograph of a recipe without steps read by the real OpenAI

## A greeting on the first page (2026-12-29)

- "Witaj Mario!" in the serif font Lora, with "Co dzisiaj pieczemy?" in grey below, replaces "Przepisy Marysi" at the top of the first page,
  and later also of "Dodaj przepis" and "Więcej"
- Verified: formatting, lint, types, both builds, the unit and integration tests and the end-to-end tests in Chromium. In the complete
  run, one test of the recipe form met the limit of requests of the API, because all tests share one address. It then passed 6 times in
  a row, and the 2 backup tests that wait for the others passed on their own. By eye: phone and tablet, light and dark, and the largest text
- Not verified: Safari and real phones

## A simpler review of a read recipe (2026-12-29)

- "Oryginalny przepis" in the review of a read recipe shows the photographs without any buttons. A press enlarges them. Without
  photographs, as after pasting a text, the section is not there
- The bar at the bottom has "Zapisz przepis" and "Anuluj" in place of "Pokaż zdjęcie". "Anuluj" goes back to "Dodaj przepis", or to the
  list of several found recipes, where the recipe waits with its corrections. A pasted text is in a section of its own on narrow screens
- Verified: formatting, lint, types, both builds, the unit tests of the web app, and the end-to-end tests of import, photographs and forms in Chromium. The test of a
  pasted text failed once for a reason that was not recorded, and then passed 14 times in a row

## Names of recipes with a capital letter (2026-12-29)

- The name of a recipe always begins with a capital letter: typed, read by the AI, restored from a backup or saved before (a new migration)
- Verified: formatting, lint, types, both builds, the unit and integration tests, and the end-to-end tests in Chromium
- Not verified: the migration on the database at Railway

## A black and white colour theme (2026-12-29)

- "Czerń i biel" is the third choice under "Motyw kolorystyczny", light and dark, with its own preview
- Verified: formatting, lint, types, both builds, the unit tests, and the end-to-end tests of the cookbook, design system, foundation and
  offline use in Chromium. By eye: phone, light and dark, one wide screen in light, and the settings with the largest text
- Not verified: Safari and real phones

## Black and white by default (2026-12-29)

- "Czerń i biel" is the default colour theme and the first choice in the settings. A device that saved a theme before keeps it
- Changing the size of the text or light and dark no longer saves the colour theme too
- Verified: formatting, lint, types, both builds, the unit tests, and the end-to-end tests of the cookbook, design system, foundation and
  offline use in Chromium. By eye: the settings in all three themes
- The offline test of kept photographs sometimes failed beside other tests. It now scrolls to its recipe, because photographs load only
  near the screen, and waits for its own photographs, because the numbers on the status page can be from the run before
- Not verified: Safari and real phones

## The original while editing a saved recipe (2026-12-29)

- "Oryginalny przepis" shows each photograph with two icons, replacing and deleting. A press enlarges it. The hint, "Powiększ", "Obróć",
  the order of pages and the buttons for further photographs are gone. Without any photograph, one can still be added
- The button of this form says "Zapisz". For new and read recipes it stays "Zapisz przepis"
- Verified: formatting, lint, types, both builds, the unit tests of the web app, and the end-to-end tests of photographs, dish photographs, forms,
  import, categories and offline use in Chromium. The form is not wider than the screen at 320 to 430 px, also with very long words

## Favourites like the first page (2026-12-29)

- On a phone, "Ulubione przepisy" has one wide card in a row, the same as the first page, and "Aa" in the upper right corner beside
  the search. The smaller arrangement of the card is gone
- The name on the card of a recipe is 1.5rem on every screen, on the first page and in the favourites
- Verified: formatting, lint, types, both builds, the unit and integration tests, and the end-to-end tests in Chromium. In the
  complete run, two tests of other pages ran out of time and passed when they were repeated. After combining this with other
  changes of the day, the end-to-end tests that touch cards and favourites ran again. By eye: a phone, also 320 px wide with the largest text
- Not verified: Safari and real phones

## Only save and cancel at the bottom of a recipe form (2026-12-29)

- The review of a read recipe and the form of a saved one have no navigation. The bar has "Zapisz przepis" or "Zapisz", and "Anuluj"
- Fixed: on an iPhone, the bar covered a part of the navigation after scrolling. Safari then makes the safe area below larger, and the
  measured height of the navigation did not follow. This concerned every page with a bar at the bottom, and notifications
- Verified: formatting, lint, types, both builds, the unit tests of the web app, and the end-to-end tests in Chromium of forms, import, photographs,
  offline use, cooking tools and the first page. The changed safe area is imitated there
- Not verified: Safari on an iPhone

## One header for the pages of the navigation (2026-12-29)

- "Ulubione przepisy", "Dodaj przepis" and "Więcej" have the same header: "Wstecz", the title and "Aa". It replaces the greeting on the
  last two and the heading below. Favourites keep the search beside "Aa"
- Verified: formatting, lint, types, both builds, the unit tests of the web app, and the end-to-end tests of the cookbook, categories, forms,
  import, search and offline use in Chromium. By eye: a phone, also 320 px wide with the largest text, and a wide screen
- Not verified: Safari and real phones

## All missing dish photographs at once (2026-12-29)

- "Więcej" has "Brakujące zdjęcia": the number of recipes without a photograph of the dish, and "Wygeneruj brakujące zdjęcia",
  which asks first and then makes and saves one image after the other. Progress, "Przerwij", and the result for a day
- The run is in the database, so it goes on without the page and after a restart. A recipe with a photograph is never changed
- The migration `dish_image_runs`
- Verified: formatting, lint, types, both builds, unit and integration tests, and all end-to-end tests in Chromium. The
  integration tests use a fake Image API: repeated and simultaneous orders, a restart, stopping, a photograph that is chosen meanwhile, a
  refusal, missing credit. The end-to-end tests of the page use written answers, because a real run would change the
  recipes of the other tests. Once by hand, a run through the page, the API and the storage filled 30 recipes with images of the stand-in
- Not verified: a run with the real OpenAI, and on Railway
- Known limitation: a crash of the API (not a planned restart) while OpenAI works can cost one image twice

## A timer for any time (2026-12-30)

Simon asked for one more round button on the recipe page, with a box like the timer of an iPhone.

- "Minutnik" opens a sheet with wheels for hours, minutes and seconds. They start at 10 minutes. A wheel
  turns under the finger, a number in sight can be pressed, and the arrow keys work, too.
- The timer runs in the same bar as the timers of the steps, with the same controls. Several can run.
- Tested in Chromium with 320 px, 390 px and a phone on its side, the largest text and dark mode. How the
  wheels feel under a finger in Safari, and VoiceOver, still need a real iPhone.

## Notifications when a timer is up (2026-12-30)

Simon asked for web push notifications that also work on iPhones and iPads.

- Every timer, from a step or set freely, sends "Czas minął" with its step and recipe, also when the screen is
  dark or the cookbook is closed. A press opens the cookbook. Pausing, changing and cancelling a timer
  changes the message, too.
- The browser asks for permission when the first timer starts. "Włącz powiadomienia" is below each timer until
  it is allowed. On an iPhone or iPad, it explains how to put the cookbook on the home screen first.
- No settings are needed. The migration `timer_notifications` runs with the deployment.

Verified with tests: planning, replacing, sending, trying again and ended access on a real database, the
encryption, the questions of the page, a message from a running timer to a stand-in, and Chromium showing one.

Limits, and what needs a real device:

- Not tried with the real services of Apple and Google. An iPhone and an iPad (iOS 16.4 or newer), and Android.
- The icon on the home screen can have cookies and storage of its own. It may ask for access once more, and
  recipes that were written offline in Safari and not sent yet stay in Safari.
- Printing from the icon on the home screen of an iPhone.
- The sound follows the device: silent mode, "Focus" and the volume decide. It rings once, not like an alarm clock.
- Without internet at the start or at the end of the timer, no notification comes. The page says so.
- The API must run all the time. "Serverless" in Railway would put it to sleep.

## Titles of boxes stay in sight (2026-12-30)

Simon asked that the title and the close button of a box never scroll away.

- Changed in the shared `Modal`, so it applies to every dialog, sheet and question. Only the content scrolls.
- Tested in Chromium on phone sizes, on a phone on its side, on a tablet size and with the largest text. Not
  tried on a real iPhone.

## Lower navigation on an iPhone (2026-12-30)

- From the home screen of an iPhone, the navigation was 34 px above the edge. It is now 18 px above it, still
  clear of the home indicator. Without a safe area nothing changed.
- Verified in Chromium with an imitated safe area. The icon on a real iPhone still needs a look.
