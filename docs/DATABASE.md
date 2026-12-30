# Database

PostgreSQL, described by `packages/database/prisma/schema.prisma`. The comments there explain
single fields. This file explains the structure and the rules.

## Tables

```
Recipe ─┬─ IngredientGroup ── Ingredient
        ├─ PreparationStep
        ├─ RecipeTip
        ├─ RecipeCategory ── Category
        ├─ RecipeTag ── Tag
        └─ RecipeMedia ── MediaAsset ── MediaVariant

ImageGenerationJob ── MediaAsset (the result)

ImportJob ─┬─ ImportJobMedia ── MediaAsset
           └─ ImportDraft ─┬─ ImportDraftMedia ── MediaAsset
                           └─ Recipe (once saved)

LooseFile (names of files in the storage without an image)

AuthorizedDevice ─┬─ DeviceSession
                  ├─ PushSubscription ── TimerNotification (deleted when it is sent)
                  └─ SetupToken

PushKey (one row, made by the API)

AccessRequest (becomes a device when it is granted)
```

Three tables were not in the brief:

- `MediaVariant`: a smaller copy has no fingerprint, origin or lifetime of its own.
- `ImportJobMedia` and `ImportDraftMedia`: one notebook page can hold two recipes, and one
  recipe can continue on a second page. The links record which photographs belong to which
  recipe.

## Rules the database enforces

| Rule                                                               | How                                  |
| ------------------------------------------------------------------ | ------------------------------------ |
| A published recipe has a name and an ingredient                    | `CHECK`, and triggers at commit      |
| Positions in one list are unique and not negative                  | Unique constraint and `CHECK`        |
| Text is never blank. Drafts leave a line out                       | `CHECK`                              |
| No two categories, and no two tags, have the same normalized name  | Unique constraint                    |
| A recipe has at most one dish photograph                           | Unique constraint and `CHECK`        |
| An original is never used as a dish photograph, nor the reverse    | Foreign key over the id and the role |
| The same file is stored once for each role                         | Unique SHA-256 fingerprint and role  |
| Tokens are stored as hashes                                        | `CHECK` on the format                |
| A finished job has an end time, and a running job does not         | `CHECK`                              |
| An import job belongs to a process exactly while it runs           | `CHECK`                              |
| An image generation job belongs to a process exactly while it runs | `CHECK`                              |
| An import draft is saved only with the review of the user          | `CHECK`                              |

The `CHECK` constraints, triggers and search indexes are written by hand in the migrations,
because Prisma cannot express them. Prisma ignores them and does not try to remove them.

## What happens on deletion

| Deleted                   | Goes with it                     | Stays                          |
| ------------------------- | -------------------------------- | ------------------------------ |
| Category or tag           | Its links to recipes             | Recipes                        |
| Recipe, moved to trash    | Nothing. Only `deletedAt` is set | Everything                     |
| Recipe, purged from trash | Its text and links               | Images and their jobs, drafts  |
| Import job                | Its drafts and links             | Images, saved recipes          |
| Image                     | Its variants                     | Refused while anything uses it |
| Device                    | Its sessions                     | The used setup token           |

"Uses" means a link from a recipe, also one in the trash, or from an import. An import holds
its photographs until the import job is deleted.

## Access layer

`packages/database/src` has functions for recipes, categories, tags and images. Use them for
every write to these tables. They set normalized names, versions and dates, which a direct
Prisma call would forget.

- Every function takes the client or an open transaction. `inTransaction` combines several
  calls into one unit. Let errors leave the transaction, so that it is undone.
- Input is expected as the Zod schemas in `packages/shared` return it. Routes validate it.
- Expected failures have their own classes in `errors.ts`, such as `VersionConflictError`.

`devices.ts` does the same for setup links, requests for access, sessions and revoking. Tokens leave it only as
return values, and only their hashes are stored.

`imports.ts` holds the queue of recognition jobs. A job is written only by the process whose claim
is stored in it, and the drafts are saved together with its end. [RECOGNITION.md](RECOGNITION.md)
explains the rest.

`import-review.ts` holds what the user does with the result. A draft keeps what the AI has read in
`content`, which never changes, and the recipe that the user has checked in `review`.
`saveReviewedDrafts` is the only way from an import to a recipe. It reads nothing but `review`, runs
in one transaction for all chosen drafts, and gives a recipe the id of its draft, so that a repeated
request cannot save twice. Drafts that were merged or split stay as `REPLACED`. A closed job
(`closed_at`) was put aside by the user.

`dish-images.ts` holds the queue of generated photographs and the decision of the user about each. A job
names its recipe without a foreign key, because a recipe that is still being typed has no row yet. The
job stays as long as its image, also without the recipe. `dish-image-runs.ts` orders images for all recipes
without one: jobs with the same `run_id`, whose images go into their recipes at once. [DISH_IMAGES.md](DISH_IMAGES.md) explains the
rest.

`restoration.ts` adds recipes from a backup, all in one transaction. It keeps ids that are free, so devices recognize
a recipe, and gives each a version that it cannot have had before, so they load it again.
[BACKUP.md](BACKUP.md) explains the rest.

`findRecipes` returns one part of the collection for the screen. `listRecipes` returns all recipes
and is meant for offline copies.

### Versions and dates

- `version` grows with every change to what a recipe shows, including favourites, photographs
  and renamed categories. An update names the version it is based on and fails if the recipe
  has changed since.
- `updatedAt` changes only when the user edits the recipe. Favourites, the trash and changes
  to categories leave it alone.
- An offline copy compares the ids and versions of `listRecipes` with its own ([OFFLINE.md](OFFLINE.md)). A recipe
  missing from the list was deleted, so no separate record of deletions is needed.

### Saving

- `publishNewRecipe` saves a new recipe once under an id from the caller. `updateRecipe` keeps the
  ids of groups, ingredients and steps that already belong to the recipe. Neither brings a recipe back
  from the trash: only `restoreRecipe` does.
- `listCategories` also counts the published recipes outside the trash in each category.
- `ensureTags` returns the ids of tags by name and creates missing ones.
- `findSimilarRecipes` finds published recipes that may be the same as a new one: the same words
  in the name, a similar name with mostly the same ingredients, or a long list of the same
  ingredients.

### Images

- The database stores the storage key and metadata, never the file and never a public address.
- `origin` and the image generation job are internal provenance.
- `role` says whether an image is a dish or an original, and never changes. Pages of an import are
  originals.
- `rotation` is what the user has turned. The original file stays as it was.
- `expiresAt` is the last day of an image that nothing uses. Adding it to a recipe clears the day,
  and `scheduleUnusedMedia` sets it again when the last recipe has let go of the image.
- `loose_file` names files in the storage that belong to nothing, or not yet. `announceFiles` writes
  a name before its upload, and deleting an image writes the names of its files. A crash at any
  moment therefore leaves a name, and never an unknown file.

## Migrations

| Migration                 | Content                                                                             |
| ------------------------- | ----------------------------------------------------------------------------------- |
| `init`                    | Tables, foreign keys and indexes, generated by Prisma                               |
| `constraints`             | `CHECK` constraints and the triggers for published recipes                          |
| `search`                  | Extensions `unaccent` and `pg_trgm`, `search_text()`, two indexes                   |
| `seed_categories`         | The 22 predefined categories                                                        |
| `setup_token_device_name` | The name a device gets from its setup link                                          |
| `polish_search`           | `search_words()`, `search_stems()` and four indexes that replace the two older ones |
| `photo_storage`           | Role and rotation of images, two kinds of copies, `loose_file`                      |
| `recognition_jobs`        | Pasted text, claims, retries and the request to OpenAI of an import job             |
| `import_review`           | The review of a draft, closed jobs, `REPLACED`, ids for uncertainties               |
| `dish_images`             | Claims, retries, prompt version and the decision about a generated photograph       |
| `access_requests`         | Devices that ask for access and wait for an answer                                  |
| `dish_image_runs`         | `run_id` for the jobs of one order for all missing photographs                      |

- `pnpm db:deploy` applies missing migrations. It never resets anything.
- `pnpm db:migrate --name <name>` creates a migration after a schema change. Read the
  generated SQL before you commit it. If Prisma offers to reset a database, decline unless it
  is a local database without real recipes.
- Never edit a migration that has been merged. Add a new one.
- The categories are seeded by a migration because a migration runs once per database. A
  category the user deleted or renamed does not come back.

### Search

Two functions prepare a text for comparison, and trigram indexes on recipe names and ingredients
hold their results:

| Function         | "1 kg kwaśnych jabłek" becomes | Finds                                       |
| ---------------- | ------------------------------ | ------------------------------------------- |
| `search_words()` | `1 kg kwasnych jablek`         | Beginnings and parts of words               |
| `search_stems()` | `1 kg kwasn jablk`             | Other forms: "jabłko", "jabłka", "jabłkiem" |

- Both repeat the rules of `packages/shared/src/search.ts`, and an integration test compares them.
  To change a rule, change the TypeScript and add a migration that replaces the function and
  rebuilds its indexes with `REINDEX`. Otherwise the indexes keep the old results.
- `src/search.ts` builds the queries. `rankedRecipes` explains the ranks.
- A word that occurs nowhere in the collection is compared with similar words (`<%` of `pg_trgm`),
  and `correctTerm` picks the closest. Words that exist are never corrected.
- Tags are few and have no index.

`test/integration/many-recipes.ts` fills a temporary test database with 5,000 invented recipes, and
`search-performance.test.ts` prints how long searches take there. No command adds them to another
database.

## Integration tests

`pnpm test:integration` needs `TEST_DATABASE_URL`. It creates a database with a random name on
that server, applies the real migrations, gives each test file its own copy, and deletes them
all at the end. Existing databases are never opened for writing. After a crash, a database
named `przepisy_test_…` can remain and may be dropped.
