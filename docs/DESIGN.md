# Design

A warm, calm family cookbook for one older woman. It should feel like a good book, not like an
app for seniors: large and clear because that is pleasant, not because someone is old.

See everything in one place: run `pnpm dev` and open http://localhost:3000/design-system.

## The idea: a blank notebook page

Family recipes in Poland live in squared school notebooks with a margin line. That page is the
one decorative element of the app, and it always means the same thing: **nothing is written here
yet**.

- A recipe without a photograph shows an open notebook with squared pages and its first letter
  (`ImagePlaceholder`), on a warm linen background.
- An empty list shows a squared page that says how to fill it (`EmptyState`).

The brand mark (`BrandMark`) is the closed notebook with a wooden spoon on its cover. It always
stands beside the name.

Everything else stays quiet. Do not use the pattern as a background, on headers or on buttons.

## Colours

`apps/web/src/app/tokens.css` defines them by meaning. Tailwind's own palette is removed, so
`bg-gray-100` does nothing. Use `bg-surface`, `text-primary` and so on.

| Token              | Light     | Dark      | Use                                               |
| ------------------ | --------- | --------- | ------------------------------------------------- |
| `background`       | `#FAF7F0` | `#171D19` | The page                                          |
| `surface`          | `#FFFFFF` | `#222B25` | Cards, fields, dialogs                            |
| `text`             | `#252D27` | `#F2F4EE` | Main text                                         |
| `text-secondary`   | `#58635B` | `#C0CAC1` | Hints and categories                              |
| `primary`          | `#28543F` | `#A7D5B0` | Main buttons, links, chosen things, focus         |
| `primary-hover`    | `#1D402F` | `#C2E5C8` | Pointer over a main button                        |
| `on-primary`       | `#FFFFFF` | `#14261B` | Text on `primary`                                 |
| `soft`             | `#E5EFE6` | `#2F4035` | Secondary buttons, tags, chosen rows              |
| `border`           | `#DEDCD2` | `#414C44` | Edges of cards. Decoration only                   |
| `control`          | `#78837A` | `#849088` | Edges of fields, checkboxes and chips             |
| `accent`           | `#DDA45D` | `#DDA45D` | The margin line and list dots. Never text         |
| `destructive`      | `#A73732` | `#F2A8A0` | Deleting and errors                               |
| `destructive-soft` | `#F9E9E6` | `#452A28` | Background of an error                            |
| `warning`          | `#8A5200` | `#F0C06A` | The icon and words of something to check          |
| `warning-soft`     | `#FBEDCD` | `#43361C` | Behind an uncertain place of an import            |
| `paper`            | `#FBFCF7` | `#28322B` | The notebook page, with `paper-line` for its grid |
| `linen`            | `#EEE5D5` | `#302C25` | Behind the notebook in place of a photograph      |

All values of the brief are unchanged. Additions and their reasons:

- `control` exists because `border` has a contrast of about 1.4 to 1. The edge of a field has to
  be recognizable, which needs 3 to 1.
- `accent` has a contrast of 2.2 to 1 on white. It must never carry information.
- The dark theme had no hover, soft, accent or destructive colour. These follow its green.
- Colour never stands alone. Chosen things also have a check mark or dot, errors an icon.

`tokens.test.ts` checks every used pair: 4.5 to 1 for text and 3 to 1 for controls. Add new pairs
there. Devices that ask for more contrast get stronger values automatically.

## Type

Lora for the name of the cookbook, headings and recipe titles. Atkinson Hyperlegible for all
other text. It was designed for people with low vision, and its letters are hard to confuse. Its
zero has a stroke through it, which belongs to the typeface. Both contain all Polish letters.

| Class              | Size at standard | Use                                      |
| ------------------ | ---------------- | ---------------------------------------- |
| `text-app-title`   | 32 px            | "Przepisy Marysi". 24 px on phones       |
| `text-page`        | 28 to 34 px      | The main heading of a page               |
| `text-section`     | 24 px            | Headings of sections and dialogs         |
| `text-recipe`      | 22 px            | Recipe titles on cards                   |
| `text-instruction` | 21 px            | Preparation steps, read from a distance  |
| `text-body`        | 19 px            | Everything else, and the default         |
| `text-button`      | 19 px            | Buttons                                  |
| `text-label`       | 18 px            | Labels of fields, chips                  |
| `text-secondary`   | 17 px            | Hints and categories. Nothing is smaller |

Tailwind's other sizes are removed. Weights are 400 and 700, and 600 for headings. No capital
letters for emphasis, no italics.

**Text size setting.** Standardowa is 100%, Duża 120%, Bardzo duża 140%. It changes the root font
size, so everything in rem grows together: text, buttons, fields, dialogs, icons and spacing. It
multiplies the size chosen in the browser.

- Write sizes in rem, or with Tailwind's classes, which are in rem.
- Media queries do not see this setting. When a layout has to change with larger text, use a
  container query (`@container`) or let the content wrap, as `RecipeCard` does.

## Space and shape

- Pages to read have one column with left-aligned text, at most 48rem wide (`ReadingColumn`).
- Lists of recipes use `RECIPE_GRID`: columns of at least 14rem, up to four in 78rem. Because the
  width is in rem, larger text gives fewer columns: one on a phone, two or three on a tablet.
- The navigation is at the bottom on every device, so its place is learned once. Its labels stop
  growing on narrow screens, so that four of them fit at 320 px, but stay at least 17 px.
- Corners: 1rem for buttons, fields and cards, 1.5rem for dialogs, 0.625rem for pictures, fully
  round for chips. The corner tells what a thing is.
- There are no shadows and no gradients. A card is a white surface with a thin edge.
- Buttons are at least 56 px high, and every target at least 48 by 48 px.

## Motion

Only answers to an action: a sheet slides up, a dialog appears, an arrow turns. At most 220 ms.
Loading is the one exception. With reduced motion, nothing moves.

## Icons

Lucide, through `<Icon name="…">`. The names describe meanings, such as `favourite` or `delete`,
so one idea always has the same picture. Add new icons in `icon.tsx`. Screen readers skip icons,
because the text beside them says it.

**An icon has a visible label.** `IconButton` puts the word below the picture. `labelHidden` is
allowed only for an X inside the thing it clears or removes: a search or a tag. In a list, `about`
adds the name of the row for screen readers. The heart of a
recipe says "Do ulubionych" or "Ulubiony".

## Components

All are in `apps/web/src/components/ui`.

| Need                             | Use                                                                      |
| -------------------------------- | ------------------------------------------------------------------------ |
| The main action, once per screen | `Button`                                                                 |
| Other actions                    | `Button variant="secondary"`, `"text"` for the least important           |
| Deleting                         | `Button variant="destructive"`, followed by a `ConfirmDialog` or an undo |
| Going to another page            | `ButtonLink`                                                             |
| A small action with a picture    | `IconButton`                                                             |
| Saving a file on the device      | `IconDownloadLink`                                                       |
| Typing                           | `TextInput`, `TextArea`, `SearchInput`                                   |
| One of many                      | `Select`                                                                 |
| One of a few                     | `RadioGroup`                                                             |
| An ingredient or a step          | `TextArea`, with `compact` for one line and an X in its `corner`         |
| A whole text to paste            | `TextArea` with `large`                                                  |
| Saving a long form               | `ActionBar` around the `Button`, always in view                          |
| Yes or no, saved later           | `Checkbox`                                                               |
| On or off, at once               | `Switch`                                                                 |
| Narrowing a list                 | `FilterChip` in a `ChipList`                                             |
| Opening the filters or the order | `ListControl`                                                            |
| A tag or a chosen filter         | `TagChip`, with `onRemove` to take it away                               |
| An existing tag to add           | `SuggestionChip`                                                         |
| A recipe in a list               | `RecipeCard`, `RecipeCardSkeleton` while loading                         |
| Marking a favourite              | `FavouriteButton`, as the `action` of a `RecipeCard`                     |
| A photograph                     | `RecipeImage`, which falls back to `ImagePlaceholder`                    |
| Headings                         | `AppTitle`, `PageHeading`, `SectionHeading`                              |
| A short task                     | `Dialog`                                                                 |
| Looking at one thing closely     | `FullscreenDialog`                                                       |
| Settings that apply at once      | `BottomSheet`, which is in the middle of screens from 48rem              |
| A question before something big  | `ConfirmDialog`                                                          |
| Good news                        | `useToast()`                                                             |
| A problem                        | `ErrorMessage`                                                           |
| Waiting                          | `LoadingIndicator`, with `Skeleton` below it                             |
| Progress that can be measured    | `ProgressBar`                                                            |
| Nothing there yet                | `EmptyState`                                                             |
| Extra text                       | `ExpandableSection`                                                      |
| Something uncertain in an import | `DoubtNote` in a `DOUBT_AREA`, in `src/components/recipes/import`        |
| Appearance and text size         | `DisplaySettings` in `src/components`                                    |
| A part that is not built yet     | `UnfinishedPage` in `src/components/shell`                               |

Behaviour that is easy to break:

- **Dialogs** close with their button, Escape and the back gesture. A press beside a `Dialog` or
  `ConfirmDialog` does nothing, because typed text could be lost. A `BottomSheet` closes.
- **Confirmations** start on the button that changes nothing. Both buttons name their result:
  "Przenieś do kosza" and "Zostaw przepis", never "Tak" and "Nie".
- **A dialog with one field** starts in that field. Put it into an element with `data-initial-focus`.
- **Suggestions of the search** float over the list and keep the focus in the field. They close with
  Escape, a press elsewhere, or "Pokaż wyniki". Suggestions in forms stay on the page instead.
- **Toasts** stay 8 seconds, longer while the pointer or focus is on them. With an action such as
  "Cofnij" they stay until closed. They never report errors.
- **Errors** stay until the problem is solved, and say what to do next.
- **A button that is working** gets `pending` and a new label, "Zapisuję…". It keeps the focus,
  which `disabled` would lose.
- **Disabled buttons** have a dashed edge and readable text. Prefer an active button that explains
  what is missing.

## Accessibility

The target is WCAG 2.2 AA.

- The focus is a 3 px outline with a gap. Never remove it without a replacement.
- Nothing depends on hovering. Hover only changes a colour or underlines.
- Use the native element first: `button`, `a`, `select`, `dialog`, `fieldset`.
- Every field has a visible label. Hints stay visible, so placeholders are not used for them.
  There are two exceptions with a hidden label: the search on the first page, which repeats it in
  its placeholder, and fields right below a heading that says the same, such as the ingredients.
- Headings follow their order. Components accept `headingLevel` for this.
- The page works at 320 px width, which equals 400% zoom on a computer.

Automatic checks find only part of all problems. Listen to new screens with TalkBack or VoiceOver.

## Words

Plain, everyday Polish, addressed to one person ("Twoja książka"). Buttons say what happens:
"Zapisz przepis", not "Zatwierdź". The result uses the same word: "Przepis zapisany."
