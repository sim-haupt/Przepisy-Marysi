# Preserving recipes

Recipes and photographs of handwritten pages cannot be replaced. Three things protect them, each
against something else:

| Protection             | Against                                               | Who acts               |
| ---------------------- | ----------------------------------------------------- | ---------------------- |
| Trash                  | Deleting a recipe by mistake                          | The user, for 30 days  |
| The user's own backup  | Losing the service or the account, or access to it    | The user, now and then |
| Backups of the servers | A broken or deleted database or bucket, a wrong query | A schedule             |

**The third one does not exist until someone sets it up.** See [Backups of the servers](#backups-of-the-servers).

## Trash

`DELETE /recipes/:id` only sets `deletedAt`. Nothing of the recipe is touched, so `POST /trash/:id/restore`
brings all of it back. Only a category or tag that was itself deleted meanwhile stays away.

`maintain()` in `apps/api/src/maintenance.ts` runs when the API starts and every hour:

1. Recipes that have been in the trash for more than 30 days are deleted.
2. Photographs that nothing uses any more get their last day, 30 days later.
3. Photographs whose last day has passed are deleted, first in the database and then in the storage.

It looks for what is due in the database and keeps no list, so a run that was missed or failed is made up
for by the next one. A photograph is in use while any recipe, also one in the trash, an import, or the open
review of an import refers to it. The database itself refuses to delete one that is linked. The 30 further
days exist because an unfinished form on some device may still contain the photograph. So the files of a
recipe that was deleted for good are gone after about 30 more days.

Other devices drop a deleted recipe with their next update ([OFFLINE.md](OFFLINE.md)). The device on which it was
deleted drops it at once.

## The user's own backup

"Więcej → Kopia zapasowa" downloads one ZIP file.

```
CZYTAJ-TO-NAJPIERW.txt       What this is and how to use it
Spis-przepisow.html          Links to all recipes
przepisy/                    One page for each recipe, to read and print
kosz/                        The same for recipes in the trash
zdjecia/oryginaly/           Original photographs, byte for byte as they were uploaded
zdjecia/potrawy/             Photographs of dishes, byte for byte
zdjecia/do-ogladania/        Smaller upright copies for the pages, which every browser can show
dane/manifest.json           Version of the format, counts, size and SHA-256 of every other file
dane/kategorie-i-tagi.json   All categories in their order, and all tags
dane/przepisy/               Everything about each recipe as JSON
```

- The pages need neither the app nor the internet, and contain no scripts.
- A photograph that several recipes share is in the archive once.
- The archive is written straight into the answer, one photograph at a time. Measured with 100 photographs of
  20 MB: a file of 2.1 GB took 89 MB more memory than the API uses anyway.
- It is not compressed, so its size is known at the start, and browsers notice a download that was cut off.
- A photograph whose file is missing in the storage does not stop the backup. The page says how many are missing
  before the download, and the data of the recipe marks them.

Not included: imports that were not saved, unfinished forms, the prompts of generated photographs, and devices.

`apps/api/src/backup/format.ts` defines the format. **Files outside have to stay readable for many years.** Never
change what version 1 means. For a new shape, raise `FORMAT_VERSION` and keep reading the old one.

## Restoring from it

"Przywróć przepisy z kopii" has four steps. Nothing in the cookbook changes before the last one.

1. The file arrives in parts of 4 MB. A part that got lost is sent again.
2. The API checks the whole file, with the fingerprint of every recipe and photograph.
3. The page shows the number of recipes and photographs, what is in the cookbook already, similar recipes and
   problems. The user decides.
4. Photographs are stored, invisible. Then all recipes are written in **one transaction**, so they appear together
   or not at all. After a failure, the photographs are deleted like any others that nothing uses.

Recipes are only added. None is ever changed or overwritten.

| In the file                                               | What happens                                                     |
| --------------------------------------------------------- | ---------------------------------------------------------------- |
| The same text and photographs as a recipe in the cookbook | Skipped                                                          |
| Another version of a recipe in the cookbook, or similar   | Skipped, or added with "(z kopii)" in its name. The user chooses |
| Not in the cookbook, or only in its trash                 | Added, with its dates, favourite, categories and tags            |
| In the trash when the copy was made                       | Added to the trash, with 30 new days                             |
| A photograph whose file the storage has lost              | The file is put back                                             |

### What is refused

The whole file is refused when it is not a backup, was cut off, comes from a newer version, or is larger than
`MAX_BACKUP_GIGABYTES`; when its manifest is invalid; when it contains anything the manifest does not list, a file of
another kind, a link, an encrypted file, or a name that leads out of the archive.

A single damaged recipe or photograph is only reported, because the file may be the last copy of all the others.

The archive is never unpacked to the disk. Sizes are limited before and while reading, so a small file cannot unpack
into a huge one. The HTML pages are never read. Text stays text, and photographs go through the same checks as an
upload. An archive that a computer has unpacked and packed again is accepted, because Safari unpacks downloads by
itself.

### Limits

- Railway ends a request after 15 minutes. At 10 Mbit/s, a download of about 1.1 GB fits into that time. A larger cookbook
  needs a faster connection. A file that was cut off is noticed by the browser and refused here.
- The uploaded file lies on the disk of the API, so the disk needs that much room. The API restores one file at a time.
- Its state is in memory. After a restart or a deployment of the API, the user chooses the file again. With more than
  one instance of the API, it would not work.
- A file that nobody continues with is deleted after 24 hours.

## Backups of the servers

Not set up yet. Everything here has to be created in Railway by the owner.

**A backup of PostgreSQL contains no photographs.** It has only their names and fingerprints. The photographs are
files in the bucket, and both are needed:

| What                                               | Where                       | In a backup of PostgreSQL |
| -------------------------------------------------- | --------------------------- | ------------------------- |
| Recipes, categories, tags, trash, imports, devices | PostgreSQL                  | Yes                       |
| Original photographs                               | Bucket, `recipe-originals/` | **No**                    |
| Dish photographs, uploaded and generated           | Bucket, `dishes/`           | **No**                    |
| Smaller copies                                     | Bucket, `copies/`           | **No**                    |

### What Railway offers

As documented by Railway in December 2026. Check it again when setting this up.

- [Volume backups](https://docs.railway.com/volumes/backups): daily ones are kept for 6 days, weekly for 27, monthly for 89. They
  can be restored only in the same project and environment, and wiping the volume deletes them.
- [Point-in-time recovery](https://docs.railway.com/volumes/point-in-time-recovery) for PostgreSQL reaches back about 4 weeks.
- [Buckets](https://docs.railway.com/storage-buckets) have no automatic backups, no versions and no protection against
  deletion. A deleted bucket can be restored for 52 hours.

So Railway alone protects the database for a while, and the photographs not at all.

### The strategy

1. **Railway's own backups of the PostgreSQL volume**, daily, weekly and monthly. Quick to restore after a mistake.
2. **An independent copy each night**, outside the Railway project and best with another provider. A scheduled service
   dumps the database and copies new files of the bucket.
3. **The user's own backup**, about once a month and before every larger change. Kept on a computer and on a second
   medium.

The nightly service needs `pg_dump` of at least the version of the server, and [rclone](https://rclone.org/s3/). Railway runs it as a
[cron service](https://docs.railway.com/cron-jobs), for example with `0 3 * * *`. Variables: `DATABASE_URL`, `S3_BUCKET`, `BACKUP_BUCKET`, and
for rclone `RCLONE_CONFIG_APP_…` (the bucket of the app, with **read-only** keys) and `RCLONE_CONFIG_BACKUP_…` (the
other bucket), each with `TYPE=s3`, `PROVIDER`, `ENDPOINT`, `ACCESS_KEY_ID` and `SECRET_ACCESS_KEY`.

```sh
set -eu
file="$(date -u +%Y-%m-%dT%H%M%SZ).dump"

# The database first. Files that arrive afterwards do no harm, but a missing one would.
pg_dump --format=custom --no-owner --file="$file" "$DATABASE_URL"
pg_restore --list "$file" > /dev/null
rclone copyto "$file" "backup:$BACKUP_BUCKET/database/$file"

# All photographs: originals, dishes and copies. Names are never used twice, so only new files are copied.
rclone copy "app:$S3_BUCKET" "backup:$BACKUP_BUCKET/files" --immutable --size-only
rclone check "app:$S3_BUCKET" "backup:$BACKUP_BUCKET/files" --one-way --size-only
```

- **Use `copy`, never `sync`.** `sync` would repeat every deletion in the backup, also one by mistake.
- The keys for the backup bucket belong only to this service, never to the API. Turn on versions or object lock there if
  the provider has them.
- Delete old dumps by a rule of that bucket for `database/`, for example after 90 days. Never add such a rule for `files/`.
- Let the service report a failure, and look once a month whether the newest dump is from last night.
- The dumps contain private notes. The bucket must be private. Photographs that were deleted for good stay in `files/`
  until someone removes them.

### Restoring the servers

Never into the running database. Practise this once after setting it up, and then twice a year.

```sh
rclone copyto "backup:$BACKUP_BUCKET/database/<file>" back.dump
pg_restore --no-owner --exit-on-error --dbname="$NEW_DATABASE_URL" back.dump
rclone copy "backup:$BACKUP_BUCKET/files" "new:$NEW_BUCKET"
```

1. Create a new, empty database and a new, empty bucket, and fill them as above.
2. Start an API with both. "Więcej → Kopia zapasowa" compares the database with the bucket: it must not mention missing
   photographs.
3. Compare the number of recipes and open a few with photographs.
4. Only then point the real API to them. Keep the old ones until everything has been checked.

The commands were tried on Linux with PostgreSQL 16 and Versity S3 Gateway, and all rows and files came back. They have
not run on Railway.
