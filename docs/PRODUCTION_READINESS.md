# Production readiness

Audit of 2026-12-28. **The code is ready for a first deployment. It is not proven in production**: nothing has run on Vercel or
Railway, the AI has read drawn test pages and only one real handwritten page, and no real phone or tablet has been used.

| Status         | Meaning                                                                                             |
| -------------- | --------------------------------------------------------------------------------------------------- |
| **PASS**       | Tried in the running app: production builds, real PostgreSQL and S3 storage, Chromium on Linux      |
| **PARTIAL**    | The part that can be tried here works. Something that matters needs a real service or a real device |
| **FAIL**       | Does not work                                                                                       |
| **NOT TESTED** | Exists, but has not been tried                                                                      |

## Functions

Evidence names the end-to-end tests in `apps/web/e2e` and the integration tests in `apps/api/test/integration`.

| Function                               | Status     | Evidence, and what is missing                                                                                                                                                   |
| -------------------------------------- | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Private device authorization           | PASS       | `device-access` in both: single use, expiry, revoking, simultaneous use. A home screen icon and Safari are open                                                                 |
| Homepage                               | PASS       | `cookbook.spec`                                                                                                                                                                 |
| Manual recipe creation, editing        | PASS       | `recipe-form.spec`, `recipes.test`                                                                                                                                              |
| Ingredient groups, preparation steps   | PASS       | `recipe-form.spec`: adding, pasting several lines, order, removing with undo                                                                                                    |
| Categories, tags, favourites           | PASS       | `organization.spec`, `labels.test`                                                                                                                                              |
| Search, autocomplete, filters, sorting | PASS       | `search.spec`, `cookbook.spec`: word forms, missing accents, misspelled words. Measured with 5,000 recipes                                                                      |
| Camera capture                         | NOT TESTED | The button opens the file field with `capture`. No camera was used                                                                                                              |
| Gallery uploads                        | PASS       | `photos.spec`: several pages, order, turning, replacing, wrong files, lost connection                                                                                           |
| HEIC photographs                       | PARTIAL    | HEIC test files are converted with orientation and colours, and the original stays. No photograph straight from an iPhone                                                       |
| Handwritten recipe recognition         | PARTIAL    | The real model read all drawn test pages without an error on 2026-12-29. One real page was read with every quantity right. **More real handwriting is needed**                  |
| Printed recipe recognition             | PARTIAL    | The real model read the drawn test pages without an error. No photograph of a real cookbook                                                                                     |
| Multiple-page recipes                  | PARTIAL    | `import.spec` with a stand-in, and the real model joined the drawn pages correctly                                                                                              |
| Multiple recipes in one photograph     | PARTIAL    | `import.spec` with a stand-in, and the real model separated the drawn recipes correctly                                                                                         |
| Translation into Polish                | PARTIAL    | The real model translated an English page and a German text with every number and unit right                                                                                    |
| Uncertainty highlighting               | PARTIAL    | `import.spec`: every uncertain place must be settled before saving. The real model reported all blotted and blurred places of the test pages. Doubtful real handwriting is open |
| Review before saving                   | PASS       | `import.spec`, `import-review.test`: nothing is published without it                                                                                                            |
| Preservation of original photographs   | PASS       | `photos.test`: the same bytes afterwards, also after turning, replacing and deleting the dish photograph                                                                        |
| AI dish photograph generation          | PARTIAL    | `dish-images.spec`: request, wait, cancel, failure and choice work with a stand-in. Three real images are good, made outside the app                                            |
| Image replacement                      | PASS       | `photos.spec`, `dish-images.spec`: the old one stays until a new one is accepted                                                                                                |
| Ingredient checklists                  | Not built  | Left out on purpose: the design brief says "Do not add … checkboxes". Ingredients are plain text                                                                                |
| Timers                                 | PARTIAL    | `cooking.spec`: several timers, reload, alarm. The sound on a real phone is open. A browser cannot ring while the screen is off                                                 |
| Text-to-speech                         | PARTIAL    | `cooking.spec` with an artificial voice. A real Polish voice was not heard                                                                                                      |
| Screen wake lock                       | PARTIAL    | `cooking.spec` with an artificial lock. No real screen                                                                                                                          |
| Printing                               | PARTIAL    | `cooking.spec`: PDF pages from Chromium. No printer, and no Safari                                                                                                              |
| Dark mode, colour themes, text size    | PASS       | 29 page states in all four looks, two widths and two text sizes without a contrast problem                                                                                      |
| Offline access                         | PARTIAL    | `offline.spec`: start, reload, search and photographs without a connection. Safari can delete stored data of sites that are not used for a while                                |
| Synchronization                        | PASS       | `offline.spec`: waiting recipes, conflicts, deletions, revoked devices                                                                                                          |
| Trash, recovery                        | PASS       | `trash.spec`, `trash.test`: 30 days with simulated dates, missed runs, shared photographs                                                                                       |
| Backup                                 | PASS       | `backup.spec`, `backup.test`. 5,000 recipes and 7,500 photographs gave a file of 730 MB in 115 seconds, and `unzip -t` found no error. Not tried through Vercel                 |
| Restoration                            | PASS       | `backup.test`: into an empty cookbook with equal fingerprints, damaged files, failures halfway. Not tried through Vercel                                                        |
| Backups of the servers                 | NOT TESTED | **Do not exist yet.** The commands worked locally                                                                                                                               |
| Deployment                             | NOT TESTED | Builds, migrations and the start command work on Linux                                                                                                                          |

## Other areas

| Area          | Status  | Evidence                                                                                                                                                                                                                                                                                                                                                             |
| ------------- | ------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Layout        | PASS    | 29 page states at 320, 375, 390, 430, 768, 820, 1024 and 1440 px, upright and sideways, in three text sizes: nothing too wide, no control below 44 px. By eye in two looks at 390 px, and at 820 and 1440 px                                                                                                                                                         |
| Accessibility | PARTIAL | axe with the WCAG 2.2 AA rules in all looks. Its only reports are controls that lie under the floating navigation until the page is scrolled. All 14 pages were walked through with the Tab key at three sizes, up to 45 stops each: every stop has a visible outline and is in view. Dialogs, zoom to 200% and reduced motion have tests. No screen reader was used |
| Language      | PASS    | All texts of the web app were read. No English, and plural forms are right, such as "202 przepisy" and "50 przepisów"                                                                                                                                                                                                                                                |
| Security      | PASS    | See below. Reviewed and tried by the author of the code, not by an independent tester                                                                                                                                                                                                                                                                                |
| Performance   | PASS    | See below                                                                                                                                                                                                                                                                                                                                                            |
| Reliability   | PASS    | See below                                                                                                                                                                                                                                                                                                                                                            |
| Code          | PASS    | No unused files or dependencies, no debug output and no development page in the production build                                                                                                                                                                                                                                                                     |

### Security

- Every private address answers 401 without a device. New routes are closed unless they are opened on purpose.
- Sessions are random tokens, stored as hashes, in a `__Host-` cookie with `HttpOnly`, `Secure` and `SameSite=Strict`.
- Changes without an `Origin`, from another site, or with `Sec-Fetch-Site: cross-site` answer 403. Other sites get no CORS.
- Photographs have no public address. Uploads are checked by content, size and pixels, and backups before anything is written.
- The browser gets no key: the built files were searched for names of secrets and for the address of the API.
- `pnpm audit` finds no known problem.

### Performance

About 5,000 invented recipes with 7,500 photographs in a separate database, on a machine with few cores that ran tests meanwhile.

| What                                                        | Result                                                                    |
| ----------------------------------------------------------- | ------------------------------------------------------------------------- |
| List, one recipe                                            | 20 ms, 9 ms                                                               |
| Search, misspelled search                                   | 20 to 240 ms, about 300 ms                                                |
| Suggestions in the browser                                  | 435 ms, of which 200 ms are a pause on purpose                            |
| First recipes on a phone with a processor four times slower | 1.5 s, 849 KB, layout shift 0.006                                         |
| All recipes copied for the time offline                     | 11 s. Photographs follow in the background, about 200 each minute         |
| Start without a connection                                  | 4.3 s, because all recipes are read at once. With a few hundred, no issue |
| Memory of the web page, of the API                          | 37 MB, 630 MB                                                             |

### Reliability

| Failure                         | What happens                                                                     | Evidence                           |
| ------------------------------- | -------------------------------------------------------------------------------- | ---------------------------------- |
| Connection lost during saving   | Nothing is lost or saved twice. The recipe waits on the device                   | `recipe-form.spec`, `offline.spec` |
| Failed photograph upload        | Explained, and can be repeated                                                   | `photos.spec`                      |
| Failed recognition or image     | The photographs stay. Tried again, by hand, or left                              | `import.spec`, `dish-images.spec`  |
| Repeated presses                | One recipe, one job, one image                                                   | `recipes.test`, `dish-images.test` |
| API killed during a recognition | Tried with `kill -9`: the reading was finished about four minutes later          | By hand, `recognition.test`        |
| Database stopped                | 503 at once, and the same process goes on when the database is back              | By hand                            |
| Access revoked                  | Page that asks for access. **Drafts on the device are deleted**, by decision     | `device-access.spec`               |
| Page reloaded during editing    | The form is back                                                                 | `recipe-form.spec`                 |
| Storage of the device full      | Warning in the form, and the recipe can still be saved                           | `recipe-form.spec`, `offline.spec` |
| Conflicting changes             | The user chooses. Nothing is overwritten without a question                      | `recipe-form.spec`, `offline.spec` |
| Damaged backup                  | Refused, or the damaged part is named                                            | `backup.test`                      |
| Missing photograph              | A picture with the first letter, named in backups, and put back by a restoration | `photos.test`, `backup.test`       |

## Problems found and fixed

PROGRESS.md lists them under [phase 19](PROGRESS.md#phase-19-production-readiness-audit-2026-12-28).

## Failed tests

None at the end. The last complete runs:

| Check                                           | Result                                                                                      |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------- |
| Installation from the lock file, `pnpm audit`   | Passed, no known problem                                                                    |
| Formatting, lint, types, both production builds | Passed                                                                                      |
| Unit tests                                      | 542 passed                                                                                  |
| Integration tests with PostgreSQL and storage   | 321 passed                                                                                  |
| End-to-end and accessibility tests in Chromium  | 222 passed. 17 more are skipped on the phone, because they set their own sizes and run once |

One end-to-end test failed once in the complete run: it pressed "Wstecz" before the page had changed after saving. The test
waits now, and passed 20 times in a row. It and the tests touched by later corrections were run again on their own, not the
whole suite.

## Known limitations

- A timer cannot ring while the screen is off or another app is open. The app says so.
- A revoked device keeps its offline copy until it connects again.
- Railway ends a request after 15 minutes. At 10 Mbit/s, a backup of more than about 1.1 GB does not fit.
- After a crash of the API, a running recognition waits for up to four minutes.
- The nightly server backup does not alert anyone by itself.
- The limits for OpenAI count requests for each minute. A limit for money exists only in the OpenAI project.

## What only the owner can do

**Missing credentials**

- `OPENAI_API_KEY` for a project with credit and a spending limit
- Accounts for Railway (paid plan) and Vercel, and a domain
- A bucket at another provider for the nightly backup, with its own keys

**External configuration**, with the steps in [DEPLOYMENT.md](DEPLOYMENT.md): PostgreSQL with backups of its volume, private bucket, API
service, Vercel project, DNS, nightly backup, and the Resend account for requests for access.

**Tests with real devices**, with the iPhone or Android phone and the tablet that will be used:

1. Asking for access in the everyday browser with a real email, and the icon on the home screen
2. Camera and gallery, with a real HEIC photograph over mobile data
3. Alarm of a timer, a real Polish voice, "Nie wygaszaj ekranu" for ten minutes
4. Flight mode after a day, saving a new recipe in it, and connecting again
5. Printing, and saving and restoring a backup
6. VoiceOver or TalkBack, and the largest text of the phone itself
7. Ten real pages of the notebook, compared word by word

## Remaining work, in this order

1. Run `pnpm evaluate:recognition` and `pnpm evaluate:dish-images` with a real key. The result can change the model or the instructions.
2. Deploy, and go through the checks in [DEPLOYMENT.md](DEPLOYMENT.md#7-checks-after-the-first-deployment).
3. Set up the nightly backup and practise a restoration, **before the first real recipe**.
4. Test with the real devices, best together with the person who will use the book.
