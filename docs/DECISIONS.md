# Decisions

Important architectural decisions, newest last. Add an entry when a choice would be hard to
reverse or would surprise the next reader. When a decision changes, add a new entry and mark
the old one as replaced.

## 001: Contracts in `packages/shared` instead of tRPC or generated clients

2026-12-28. The brief asks for a REST API. Endpoints are described with Zod in
`packages/shared` and used by both sides. This gives checked types from end to end without a
code generation step or another framework.

## 002: Packages export TypeScript source

2026-12-28. `shared` and `database` have no build step. The apps compile them. Changes show
up at once in development, and there is no build order to maintain. The cost is that the API
must be bundled for production, which tsup does.

## 003: Prisma 7 instead of Prisma 8

2026-12-28. Prisma 8 became the latest stable release only recently and replaces the client,
schema syntax and migration commands. `@prisma/client` has no version 8. Some features are
still missing, such as filtering inside JSON. Prisma 7 is still maintained, and Prisma
announced 12 months of bug and security fixes for it. Reliability is worth more here than
the newest version. Revisit this before Prisma 7 loses support, late in 2027.

## 004: Versions held back for compatibility

2026-12-28. Everything else is at its latest stable release, except:

| Package    | Version | Reason                                                      |
| ---------- | ------- | ----------------------------------------------------------- |
| Node.js    | 24 LTS  | The Prisma 7.10 installer reports Node.js 26 as unsupported |
| TypeScript | 6.0     | `typescript-eslint` 8 supports versions below 6.1           |

A few packages are a patch release behind, because pnpm waits before it accepts brand-new
releases. That protects against compromised packages.

## 005: ESLint without `eslint-config-next`

2026-12-28. ESLint 9 is no longer maintained, and `eslint-config-next` depends on plugins
that do not support ESLint 10. The configuration uses the Next.js plugin directly, together
with the React Hooks plugin and `eslint-plugin-jsx-a11y-x`, a fork of the accessibility rules
that supports ESLint 10.

## 006: The API starts without a database

2026-12-28. A database outage should not put the API in a restart loop. It starts, reports
503 at `/health`, and works again when the database returns.

## 007: The browser calls the API directly

Replaced by 016.

2026-12-28. There is no proxy in Next.js. Photographs will be large, and a direct connection
avoids the limits of a second server. CORS allows only the addresses in `WEB_ORIGIN`.

Open question for the device authorization phase: if it uses cookies, the web app and the API
need addresses under one domain, because browsers block cookies from other sites.

## 008: Storage, OpenAI and IndexedDB code waits for its phase

2026-12-28. Phase 1 documents these integrations but installs no packages for them. Code that
nothing uses cannot be verified. The planned library for IndexedDB is `idb`.

## 009: Categories are seeded by a migration

2026-12-28. A seed script that runs with each deployment would need a list of deleted
categories to avoid creating them again. A migration runs once per database, so no such list
is needed.

## 010: PostgreSQL enforces that published recipes are complete

2026-12-28. The access layer checks this first and explains what is missing. Triggers check it
again at commit, because family recipes must survive a bug in later code. The cost is
handwritten SQL that Prisma does not show in its schema.

## 011: Saving a recipe replaces its lists

The part about ids is replaced by 030.

2026-12-28. An update deletes and rewrites ingredients, steps and tips in one transaction. It
is simple and cannot leave a wrong order. Their ids change with every save, so nothing may
refer to them for long. An ingredient checklist, for example, must expect that.

## 012: A version number per recipe for offline synchronization

2026-12-28. One user with some hundreds of recipes can compare the full list of ids and
versions. A change log or deletion records would add complexity without a benefit.

## 013: The use of an image is a link, not a type

Replaced in part by 043: whether an image is an original or a dish is now fixed.

2026-12-28. An image records only where it came from: uploaded or generated. Whether it is a
dish photograph, an original or an import page follows from what links to it. One file can
then serve several recipes and imports without copies.

## 014: Recipe names may repeat

2026-12-28. Normalized names prevent duplicate categories and tags. Recipes are exempt,
because a family can have two recipes for "Sernik".

## 015: `packages/database` may import `packages/shared`

2026-12-28. The access layer uses the shared recipe types, the rule for complete recipes and
the normalization of names. A second copy of these could drift apart.

## 016: The API is reached through the address of the web app

2026-12-28. Replaces 007. Device sessions need a cookie, and browsers restrict cookies from
other sites. Next.js passes `/api/*` on to Railway, so the cookie belongs to the site itself
and no custom domain is needed. A separate API subdomain was rejected because Safari can limit
its cookies to 7 days. [AUTHORIZATION.md](AUTHORIZATION.md) has the details, including the
caching by Vercel's CDN that must stay off.

## 017: The setup token is in the fragment of the link

2026-12-28. Browsers do not send the part after `#`, so it cannot reach server logs or
referrers. The activation page therefore needs JavaScript, as the rest of the app does.

## 018: Pages are public shells, and the API decides

2026-12-28. The Next.js server does not check devices. Pages contain nothing private and stay
static, which offline access needs later. The cost is one short request before the cookbook
appears.

## 019: Session tokens do not rotate

2026-12-28. A new token with every renewal could detect a stolen cookie, but an answer lost on
a weak connection would lock the device out. Reliability is worth more here.

## 020: `pnpm devices` runs from TypeScript source

2026-12-28. The command works the same on a developer's computer and on Railway without a build.
`tsx` is therefore a normal dependency of the API.

## 021: The look follows `data-theme`, set by a script inside the page

2026-12-28. "Jak w telefonie" is resolved by a script and not by a media query, so each theme is
written once in the CSS. The script runs before the first drawing. Without JavaScript the light
theme appears, but the app needs JavaScript anyway.

## 022: Dialogs use the `<dialog>` element

2026-12-28. The browser keeps the focus inside, blocks the page behind and supports the back
gesture. This replaces a component library. The cost is that jsdom cannot open dialogs, so they
are tested end to end.

## 023: Text size changes the root font size

2026-12-28. Every size is in rem, so one value enlarges text, buttons, forms and spacing, also in
components written later. Layouts that must react to it use container queries, because media
queries ignore the root font size.

## 024: The preview page is a `page.dev.tsx` file

2026-12-28. `pageExtensions` includes `dev.tsx` only in development, so production builds contain
neither the page nor its fixtures. A check inside the page would still ship its code.

## 025: Fonts come from Google at build time

The fonts have changed, see 067. How they are loaded has not.

2026-12-28. `next/font` downloads Lora and Atkinson Hyperlegible during the build and serves them
from our own address. The browser never contacts Google. The cost is that a build needs access to
Google Fonts.

## 026: The navigation is at the bottom on every device

Still true. Since 068 it is a floating capsule.

2026-12-28. A computer usually has it at the top. One place for everything is easier to learn, and
on a tablet in the kitchen the bottom is closer to the hand.

## 027: The address holds the search, memory holds the loaded recipes

The order of the list has moved from the address to the device, see 041.

2026-12-28. Together with the browser's own scroll restoration, this returns the user to the same
place without code that saves and restores positions. The cost is that a reload, or a tab that the
phone has closed, starts at the top of the same search.

## 028: Pages of the list are counted with an offset

2026-12-28. A cursor would not shift when a recipe is added while the list is open, but it is
harder to combine with the Polish alphabet. One person rarely does both at once, and the web app
drops recipes that arrive twice.

## 029: Example recipes are a command, not part of the app

2026-12-28. The pages always show the real API and database. Example recipes are written into a
local development database through the normal access layer, carry a note that marks them, and can
be removed by it.

## 030: Ingredients, groups and steps keep their ids

2026-12-28. Replaces a part of 011. The form sends the id of each line, and saving still deletes
and rewrites the lists, but with the old ids. A checklist can then remember an ingredient. An id
that does not belong to the recipe is ignored, so a wrong one can never touch another recipe.

## 031: The form chooses the id of a new recipe

2026-12-28. A second tap, or a second try after a lost answer, sends the same id and gets the same
recipe back. A disabled button alone cannot protect against a lost answer.

## 032: Drafts are in localStorage

2026-12-28. It writes at once, also in the moment when the page closes. IndexedDB does not promise
that. A draft is short text, so the small space is enough. Drafts are removed when the device
loses its access, like everything else it has loaded.

## 033: Similar recipes are compared in the API, not in SQL

2026-12-28. Comparing names and ingredients without amounts, units and Polish endings is easier to
read and test in TypeScript. It loads the ingredients of all recipes, which is fine for hundreds.

## 034: Conflicts are judged by the text, not only by the version

2026-12-28. A heart or a renamed category raises the version too. If the text is still what the
form started with, the web app saves again without asking. The user is asked only when there is
something to lose.

## 035: Tags are created together with the recipe

2026-12-28. The form sends names, and the API creates missing tags in the same transaction. A form
that is never saved leaves no unused tags behind.

## 036: A category is created at once, also from the recipe form

2026-12-28. Unlike a tag (035), a category is created in a dialog that has its own button, so the
user has clearly asked for it. The recipe then refers to it by id like to any other. If the recipe
is never saved, the category stays, and can be deleted in "Więcej".

## 037: A renamed or deleted label also changes unfinished forms

2026-12-28. Drafts hold the names of tags. Without this, saving an old draft would bring a deleted
tag back, and an unfinished edit would ask about a change that the user made herself. It reaches
only the drafts of the same device.

## 038: Suggestions for tags are buttons on the page, not a floating list

2026-12-28. A list that opens over the page and closes by itself is hard to use with little
experience. Buttons below the field stay where they are and are as large as all others.

## 039: Forms of Polish words are found by rules, not by a dictionary

2026-12-28. PostgreSQL comes without a Polish dictionary, and one would have to be installed as
files on the server, which hosted databases usually do not allow. Ten rules cut endings and undo common changes of consonants. They are the same in SQL and
TypeScript, which an offline search needs. The cost is that rare changes are missed ("gołąb" and
"gołębie") and that a few different words become the same.

## 040: Only words that exist nowhere are corrected

2026-12-28. "Śliwki" and "oliwki" differ by one letter. Always adding similar words would fill the
end of every list with wrong recipes. The cost is that a recipe with a misspelled name is not found
by the right spelling as long as another recipe has it.

## 041: The order is a habit, the search is not

2026-12-28. Changes 027. The order is remembered on the device and applies to every visit. In a
search, better matches come first, and the order decides only among equally good ones.

## 042: Search functions are indexed expressions, without extra tables

2026-12-28. Indexes on expressions can never be out of date, whoever writes a recipe. A table with
the words of each recipe would be faster for thousands of recipes, but needs triggers. With 5,000
recipes the slowest measured search took about 0.3 seconds.

## 043: An image is an original or a dish, for good

2026-12-28. Replaces a part of 013. The two kinds must never mix, and with a fixed role the database
itself refuses it. The two also need different copies. If someone uploads one file as both, it is
stored twice.

## 044: The uploaded file is stored untouched, and turning is a number

2026-12-28. Family notebooks may be lost one day, and then this file is the original. The API
therefore never writes to it. Copies are made from it whenever they are needed.

## 045: Photographs pass through the API, in both directions

2026-12-28. Uploading straight to the storage with a signed address would save traffic. But the API
would have to read each file again to check it, unfinished uploads would need more cleaning, and a
signed address works for everyone who has it. With one user, the traffic does not matter.

## 046: HEIC is decoded with libheif in WebAssembly

2026-12-28. The ready-made `sharp` cannot decode HEIC from an iPhone, for reasons of patents and
licences. Building it ourselves would make every deployment slower and more fragile. `libheif-js`
(LGPL-3) is slower, about 3 seconds for 12 megapixels, and runs in a thread of its own so that the API
keeps answering. Safari turns most HEIC photographs into JPEG by itself when the page asks for
`image/*`. In the browsers that send HEIC, the user notices no difference.

## 047: The cleanup knows files by name and never searches the storage

2026-12-28. A job that deletes every file unknown to the database would delete all photographs after
someone restores an old backup or sets a wrong address. The table `loose_file` names what may go.

## 048: Nothing deletes a photograph at once

2026-12-28. Removing a photograph from a recipe only ends the link when the recipe is saved. The file
follows after 30 days without any recipe. That allows "Cofnij", keeps unfinished forms complete and
needs no endpoint for deleting.

## 049: Turning is saved at once

2026-12-28. The form cannot show a turned original without new copies, and the copies belong to the
photograph and not to one recipe. Turning therefore applies to every recipe with this photograph, even
if the form is then left without saving. Three more presses bring the old state back.

## 050: "Zrób zdjęcie" opens the camera of the device

2026-12-28. The camera app of a phone is familiar, focuses well and needs no permission for the
page. A camera inside the page would need all of that again. Browsers do not tell whether they
can open a camera, so the button appears on devices with a touch screen.

## 051: The queue of recognitions is a table in PostgreSQL

2026-12-28. A separate queue service would be one more thing to run, pay for and back up. With one
user, a table with claims (`FOR UPDATE SKIP LOCKED`) does the same and survives every restart. The API
works on the jobs itself, without a second service.

## 052: Requests to OpenAI run in the background there

2026-12-28. A normal request is lost, and paid for, when the connection breaks or a deployment
restarts the API. A background request has an id, and its result can be fetched again for free. The
cost is that OpenAI stores the photographs until the API deletes them after saving the result.

## 053: The strongest model by default

Replaced on 2026-12-29: the default is now `gpt-6.2-sol` at low effort. The owner asked for the cheapest
model that is accurate, and [RECOGNITION.md](RECOGNITION.md) has the measurements on a real page.

2026-12-28. `gpt-6.3-astra` costs about four times as much as `gpt-6.2-sol`. At OpenAI's prices in
December 2026 that is an estimated 0.10 to 0.20 dollars for a page, and a family has some hundreds of
pages, once. A wrong quantity in a recipe costs more. This is a choice from documentation, not from
measurements: compare both with `pnpm evaluate:recognition` on real pages.

Added on 2026-12-29: a page costs about 0.05 dollars with Astra and 0.015 with Sol. Both read the
drawn test pages without an error, so the choice still waits for real pages.

## 054: Uncertainties refer to ids, not to positions

2026-12-28. The model names a place as a path. The API replaces it with the id of the line, because
positions change as soon as the user moves or removes a line in the review.

## 055: Faulty answers are kept as far as possible

2026-12-28. A wrong photograph number or an unknown path does not make a good transcription
worthless, and a new attempt costs money. Such faults are recorded in the draft for the review. Only an
answer that does not have the shape of the schema is refused.

## 056: The API starts without a key for OpenAI

2026-12-28. The cookbook has to open when the key is missing. Only reading recipes then answers with
`RECOGNITION_UNAVAILABLE`.

## 057: The review is stored beside what was read

2026-12-28. `import_draft.review` holds the checked recipe, and saving reads only that. So neither a
mistake in a screen nor a direct request to the API can publish something that nobody has reviewed, and
a `CHECK` in the database says the same. What the AI has read stays as evidence.

## 058: Uncertain places block saving

2026-12-28. The user has to correct, confirm or remove each one. The API refuses a review with open
places. A hint that can be passed over would let "[?] g cukru" into the cookbook unnoticed. The guess of
the AI is shown as words and never filled in.

## 059: Corrections stay on the device until the recipe is checked

2026-12-28. They use the same storage as every other form, which writes at once and without a
connection. Sending each change to the API would need a way to join two versions, for one user with
usually one device. The cost: an unfinished review cannot go on at another device.

## 060: Merging and splitting replace drafts on the server

2026-12-28. The list of found recipes has to be the same after a reload and on every device. Replaced
drafts are kept. Both halves of a split keep all photographs, because an extra page does less harm than
a missing one. A dropped title becomes the heading of the ingredients or a note.

## 061: End-to-end tests run against a stand-in for OpenAI

2026-12-28. `OPENAI_BASE_URL` points the real SDK at a small server. Everything else is real. The
API refuses the setting in production, where it could send photographs elsewhere.

## 062: Dish photographs come from the Image API

2026-12-28. The image tool of the Responses API lets another model rewrite the prompt, and the prompt
is part of the brief. The Image API uses it as it is. The cost: it has no requests in the background, so
a restart in the middle of a request can be charged twice. The model `gpt-image-2.6-sunburst` and medium
quality were chosen from the documentation. Three real photographs on 2026-12-29 confirmed them.

## 063: The template stays word for word, and a style paragraph follows

2026-12-28. The brief asks for a look that the template mentions only in part. A second, fixed text
keeps the template comparable with the brief and is the same for each recipe.

## 064: An image generation job has no foreign key to a recipe

2026-12-28. Images can be made while a new recipe is typed, and that recipe exists only on the device.
Saving it early would put unfinished recipes into the cookbook. The job also outlives the recipe, so
that the origin of a stored image stays known.

## 065: The previous photograph is the last one that the user has seen

2026-12-28. After "Wygeneruj ponownie", "Zachowaj poprzednie zdjęcie" returns to the result before it.
Without one it keeps the photograph of the recipe. Without either, the button is not there. The dialog
shows the previous photograph in small, so that nobody has to guess.

## 066: Accepting an image does not save the recipe

2026-12-28. It fills the photograph into the form, like a chosen file. So there is one way into a
recipe, and leaving the form changes nothing.

## 067: One look from two mockups, without the old one beside it

2026-12-28. The owner replaced the first design with a new one. The tokens got new names by meaning,
all components were changed in place, and nothing of the old look remains. Two themes of the same
app would have to be tested twice and would drift apart. The colours of the brief were darkened where
they missed 4.5 to 1 on the real background, because readability ranks above visual quality.

## 068: Icons alone in the navigation, but not with larger text

2026-12-28. The mockups show a name only for the current destination. That is less clear than four
names, so from the text size "Duża" all four are named. Someone who enlarges the text reads the words.

## 069: Panels are opaque, and cards are not blurred

2026-12-28. Behind cards lies a smooth gradient, where a blur cannot be seen but costs speed on old
phones. Behind dialogs lies text, where transparency disturbs reading. So only controls on photographs
are blurred. `surface-panel` gives the tokens other values for everything inside it.

## 070: The row of categories chooses one, the panel several

2026-12-28. A row that adds up choices would quietly hide or show recipes that nobody expects. A press
in the row therefore replaces the choice. The panel "Filtry" still combines categories.

## 071: The keyboard of a phone is recognized by the height of the page

2026-12-28. No browser says that its keyboard is open. `watch-keyboard.ts` compares the visible height
with the largest one while a text field has the focus. A mistake would only show or hide the navigation.

## 072: A timer is only the moment when it ends

2026-12-28. Counting down would be wrong as soon as a phone sleeps. The end is saved in `localStorage`, so
a timer is right again after a reload, and a page that was closed says when the time was up.

No website can ring while the phone sleeps. Push messages could, but they need a server, a permission and
on an iPhone an installed app. The page says plainly that the alarm may stay silent.

## 073: A missing timer is better than a wrong one

2026-12-28. `findDurations` needs a unit of time beside the number. It leaves out "co 10 minut", "10 minut
przed końcem" and "20 minut na każdy kilogram", where a timer would mislead, and everything over 24 hours.

## 074: Pausing the voice means stopping it

2026-12-28. `speechSynthesis.pause()` does not work on Android. The reader stops, remembers the sentence and
starts it again. Texts go to the voice sentence by sentence, because Chrome falls silent in long ones.
Without a Polish voice nothing is read, since another one would read nonsense. A voice on the device
itself is preferred. Some voices of Chrome on computers are online, and then the browser sends them the text.

## 075: The switch for the screen shows what the device does

2026-12-28. "Nie wygaszaj ekranu" is on only while the device has granted it. It ends with the recipe, and is
not remembered, so that no phone stays lit by surprise.

## 076: An alarm pauses the voice

2026-12-28. Both at once cannot be understood. "Kontynuuj" goes on with the same sentence.

## 077: Paper gets its own copy of the recipe

2026-12-28. Hiding parts of the page for print would depend on every later change of it. A plain copy is
put beside the app when printing starts, and `print.css` shows only this one. A photograph is loaded for it only when it was chosen.

## 078: Two colour themes, and dark mode apart from them

2026-12-28. The owner asked for a green and a blue theme to choose from. This replaces the part of 067 about
a single look. A colour theme is only two blocks of values in `tokens.css`, so the risk named there, two
versions that drift apart, stays small: shapes, sizes and components exist once, and `tokens.test.ts` checks
the contrast of every combination. `data-palette` and `data-theme` are separate attributes, so four looks
need no third setting. The blocks also match a part of the page, which gives the previews their real colours.

## 079: White surfaces tint what lies inside them

2026-12-28. This replaces the translucent surfaces of 069. White cards on white panels, or white buttons on
white cards, would disappear, and variants for each place would be forgotten sooner or later. So a surface
replaces a few tokens for its content. Panels are still opaque, and nothing is blurred any more.

## 080: Sorting is beside the heading again

2026-12-28. The mockups show two arrows beside "Moje przepisy". The same choice moved there from the panel
"Filtry", so it exists once.

## 081: The amount of an ingredient is marked only when it is certain

2026-12-28. Ingredients are free text. `splitIngredient` cuts it into three parts that together are always
what was written, and marks a known amount at the start, or a single one with a unit later on. "Mąka typ 500"
and "śmietana 18%" stay as they are. A missing mark is better than a wrong one. Nothing is stored.

## 082: With a connection, the copy on the device is not used

2026-12-28. Showing the copy first would be faster, but could show an old recipe, and hide that access has ended.
The API decides whenever it answers. The copy is for the time when it does not.

## 083: The service worker is written by hand and knows no recipes

2026-12-28. It is one short file without a library. It keeps the pages, which are the same for everyone. The recipes
are loaded and stored by the page, which already knows about versions, access and full storage. So no answer
of the API can slip into a cache by a general rule.

## 084: Deleted recipes are found by comparing all ids

2026-12-28. A list of deletions could be incomplete on a device that was away for months. A few hundred ids and versions
are small enough to be sent each time, and what is missing there is gone.

## 085: Offline, only the text of recipes can be written

2026-12-28. The brief asks for drafts of recipes. Queues for favourites, categories and photographs would each need their own
conflicts and explanations. They say instead that they need the internet.

## 086: Unsent recipes stay in `localStorage`

2026-12-28. It writes at once, also when the page closes in the same moment, and IndexedDB does not. Texts are small. The
copy of the collection, which is large and can be loaded again, is in IndexedDB.

## 087: The copy has no expiry date

2026-12-28. It could limit how long a revoked device stays readable, but it would also take the recipes from the owner on a long
stay without the internet. Reliability ranks higher, and the limit is documented.

## 088: The trash is a date, and the clean-up looks for what is due

2026-12-28. A recipe in the trash keeps every row and only gets `deletedAt`, so restoring cannot forget anything. The hourly task
asks the database what is due. No timer or queue can lose an entry, and a missed run is made up for.

## 089: Photographs outlive their recipe by 30 days

2026-12-28. The API cannot see unfinished forms on devices, which may still name a photograph. Losing one is worse than
keeping one a month longer.

## 090: A backup is an uncompressed ZIP file with pages and data

2026-12-28. Anyone can open it in many years, without the app. Photographs do not get smaller by compression, and without it the
size is known, so a browser notices a broken download.

## 091: Restoring only adds

2026-12-28. Nothing in the cookbook is changed or replaced, whatever the file says. The user can add another version beside
the present one and decide later. Merging versions would need a screen that is harder than the problem.

## 092: Doubts about the file refuse it, damage in a part is reported

2026-12-28. A strange archive may be an attack. A single broken photograph is not, and the file may be the last copy of
the other recipes.

## 093: Photographs first, then all recipes in one transaction

2026-12-28. Files cannot be part of a transaction. Stored first, they are invisible and expire by themselves when the second
step fails, and no half of a backup can appear.

## 094: The uploaded backup lies on the disk of the API

2026-12-28. Checking needs to jump around in the file. Parts of 4 MB can be repeated and need no large requests. The state is
in memory, because the disk of the API does not survive a restart either.

## 095: Backups of the servers are separate from the app

2026-12-28. Whatever breaks the app or its account must not reach them. So they run in a service of their own, with their own
keys, and copy the storage without ever deleting there.

## 096: Production starts Node directly, and the settings stay in the dashboard

2026-12-28. pnpm keeps the SIGTERM signal to itself, so `pnpm start:api` would end every deployment by force. Seen on Linux and
described by Railway. A `railway.json` was planned and left out: Railway stops reading it on 1 January 2027, and what replaces it
cannot be tried without an account. DEPLOYMENT.md lists the few settings instead.

## 097: A content security policy with inline scripts

2026-12-28. The app loads and sends nothing elsewhere, and the browser now enforces it. Next.js puts inline scripts into pages that
are built ahead of time. A nonce for each answer would mean building every page on request, and would break the offline copy of the
pages. The app never puts text from users into HTML, so the policy is a second line of defence.

## 098: A form says when its text exists only on the screen

2026-12-28. A draft that the browser could not store was noticed only when the tab closed. Now the form warns at once, above
"Zapisz przepis". Keeping such drafts in memory was left out, because it would only move the moment of the loss.

## 099: Logs contain no searches and no text of recipes

2026-12-28. Addresses are logged without what follows the "?", and Prisma uses its short messages, because the long ones can repeat
the values of a query.

## 100: New devices ask for access, and the owner grants it from an email

2026-12-29. Wanted by the owner, in place of a shared name and password that was planned for an hour. The device gets its token when it
asks and the token starts to work when the request is granted, so an answer that gets lost cannot lock the device out. The page behind
the link waits for a button, because mail programs open links to check them. Resend was chosen because Railway blocks SMTP on small
plans, and because it can write to the owner without a domain. Setup links stay as the way in when email does not work.

## 101: Categories have an emoji instead of an outline icon

2026-12-29. Wanted by the owner. This is the only exception to "no emoji as icons". Only emoji from 2017 or earlier are used, so that
older phones have them. They are hidden from screen readers, which would otherwise read their names aloud before each category.

## 102: The camera and the gallery open from "Dodaj przepis"

2026-12-29. Wanted by the owner: the page between the press and the camera asked the same question again. The chosen files travel to
the next page in memory, because they are too large for the storage of the browser. Photographs that wait on the device have a card
of their own on "Dodaj przepis", because the buttons no longer lead to them. On a computer, "Zrób zdjęcie" opens the window with files.
On an iPhone, the system itself asks whether to take from the photo library or from files, and a web page cannot skip that.

## 103: The recipe page has fewer things above the ingredients

2026-12-29. Wanted by the owner. Keeping the screen on and reading aloud are icons beside "Aa", the heart and the
categories lie on the photograph, and section headings have no icons. The icon is a light bulb, because a sun beside "Aa" would look
like the choice between light and dark. A button without words cannot explain itself, so a refusal of the device is still
written out on the page.

## 104: The page with chosen photographs offers only the chosen way

2026-12-29. Wanted by the owner: the other ways are on "Dodaj przepis" already. The device remembers the way that was chosen last, so
that it is the same after a reload. Turning and typing by hand stay possible in the form of the recipe, which takes photographs too.

## 105: The logo is an avatar of Marysia

2026-12-29. Wanted by the owner. The drawing was made with OpenAI from a photograph and a style sample of the owner. Neither of them
is in the repository. It is a picture with fixed colours, so the two colours of the old logo left the design tokens. The favicon shows
only the head, because the whole avatar cannot be read at 16 pixels.

## 106: A recipe needs no preparation steps

2026-12-29. Wanted by the owner: many family recipes are only a list of ingredients. A name and an ingredient are still required,
in the form, the API, the database and backups. The review of a read recipe does not mention missing steps, and the
recipe page, the paper and "Czytaj na głos" leave the part out. `STEPS_MISSING` stays in the schema only so that
older drafts can still be opened.

## 107: The first page greets Maria, in a serif font

2026-12-29. Wanted by the owner. "Witaj Mario!" with "Co dzisiaj pieczemy?" replaces the name at the top of the first page. Lora is the
only serif font and is used only there. The owner then wanted it on "Dodaj przepis" and "Więcej", too. The name of the
cookbook stays on the pages for new devices and in the title of the browser tab.

## 108: The review of a read recipe only shows the original

2026-12-29. Wanted by the owner. The photographs have just been collected, so the review shows them as the page of a recipe does, and a
press enlarges them. Adding, turning and removing stay in the form of a saved or handwritten recipe. "Anuluj" leaves the review and
keeps what was read, because reading costs money and a press by mistake must not lose corrections. Deleting has its own words: "Nie
dodawaj tego przepisu", and "Usuń ten odczyt" on "Dodaj przepis".

## 109: The name of a recipe begins with a capital letter

2026-12-29. Wanted by the owner. `capitalizeName` changes only the first letter, because Polish writes the other words of a
title small, and names such as "babci Zosi" must stay. A name that begins with a number or with "[?]" stays as it is. The access layer applies it to
every write and restored backup, the form shows it when the user leaves the field, and a migration changed the recipes that were
saved before. In the review of a read recipe, the capital letter alone does not settle a doubt about the name.

## 110: A black and white colour theme

2026-12-29. Wanted by the owner. "Czerń i biel" is a third colour theme beside the green and the blue, light and dark, in neutral
greys. Only the interface is black and white: photographs, emoji, the avatar, hearts, warnings and errors keep their colours, because
they carry meaning. The colour of controls on photographs moved from the shared tokens into the colour themes, because it was
slightly green in dark mode.

## 111: The original of a saved recipe can only be replaced and removed

2026-12-29. Wanted by the owner. Turning, changing the order and adding further pages were on the form of a saved recipe before. They
belong to collecting the photographs now, and to the form of a recipe that is typed by hand. A saved recipe without any original still
offers to add photographs, because there is no other way to give it one.

## 112: Favourites look like the first page

2026-12-29. Wanted by the owner. Favourites had smaller cards in two columns on a phone. They now have the same wide cards as the first
page, and "Aa" in the upper right corner beside the search. The small arrangement of the card had no other use and is gone.

## 113: Checking and editing a recipe have no navigation

2026-12-29. Wanted by the owner: only saving and "Anuluj" at the bottom. "Anuluj" on a saved recipe returns to it, and asks first when something
was changed, because giving changes up cannot be undone. In the review it keeps everything, as before. "Sprawdzone, zapiszę później", which
exists only when several recipes were read, moved from the bar to the end of the form. The form for a recipe typed by hand keeps the navigation.

## 114: Black and white is the default colour theme

2026-12-29. Wanted by the owner. It replaces the green as the look of a device where nothing was chosen. A device now saves only the
settings that were changed. Before, changing the size of the text also saved the green theme, so such a device stays green
until another theme is chosen: a saved green that was wanted cannot be told from one that was not.

## 115: The pages of the navigation share one header

2026-12-29. Wanted by the owner. "Ulubione przepisy", "Dodaj przepis" and "Więcej" begin with "Wstecz", the title and "Aa" in one row, and
the title is not repeated below. The greeting is only on the first page. The search stays in the favourites. The title is smaller
than the headings of other pages, so that it fits into one line on a phone. With larger text it may take two.

## 116: All missing photographs are ordered at once, and saved without a look at each

2026-12-29. Simon asked for it and agreed that these images are saved without a decision about each one.
Asking for 50 decisions would be more work than changing the few that are not good. It stays an order of the
user: a button, a question that names the number and says that it costs money, and nothing that starts by itself.

A run is jobs with a common id in the queue that already exists, not a new table or a loop in the page.
So a closed page, a restart and a repeated request need no code of their own. It works on one image at a time,
because two at once can reach the limits of OpenAI, and because a single wish in a form should not wait.

## 117: The API sends a notification when a timer is up

2026-12-30. Simon asked for it. No page runs while a phone sleeps, so only a message from outside can come
through. The timers stay on the device (decision 072). After every change, the device sends all its running
timers, and they replace the ones before. So a lost or repeated request leaves nothing wrong behind.

The device sends the time that is left, not the time of day, because its clock can be wrong. The API takes a
message out of the table before sending it. A crash in between loses it, but nothing arrives twice. After 30
minutes nobody needs it any more. The messages are encrypted for the browser, so Apple and Google cannot read the
names of recipes. The API sends only to the known push services, because the address comes from the device.

The page promises a notification only after the browser has allowed it and the API knows the timer.

## 118: A manifest, only for notifications

2026-12-30. iPhones and iPads allow notifications only for an icon on the home screen that opens as an app,
and this needs a manifest. It replaces the earlier choice to have none. Installation prompts stay excluded: the
app stops the one of the browser, and explains the icon only after a press on "Włącz powiadomienia".

## 119: The API makes its own key for notifications

2026-12-30. Push services want messages signed with a key. The usual way is two more settings in Railway. Losing or
changing them would silently end all notifications. The API makes the key once and keeps it in the database, beside the
addresses that it is good for. Whoever can read this table could send notifications to these devices, but
could already read every recipe. The key is not part of the backup that the user downloads.
