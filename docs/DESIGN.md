# Design

The visual identity of Przepisy Marysi: light, airy and calm, like a good modern app on a phone.
A powder-blue background, translucent white surfaces, near-black text, muted olive for what
matters, and large photographs of food. It is comfortable for an older woman because it is clear,
not because it looks like an app for seniors.

It follows two mockups by the owner, one of a phone and one of a tablet. See everything in one
place: run `pnpm dev` and open http://localhost:3000/design-system.

**This is the only design system.** Every screen uses the tokens and components below. No component
has its own colours, sizes or shadows. If something is missing, add it here first.

What does not belong to it: serif type, weights above 600, thick or grey outlines, strong shadows,
bright green, cream or ivory, decorative patterns or illustrations, emoji as icons, cards inside
cards, stacked or layered photographs, and promotional or decorative texts.

## Colours

`apps/web/src/app/tokens.css` defines them by meaning for both themes, and `globals.css` gives them
to Tailwind. Tailwind's own palette is removed, so `bg-gray-100` does nothing.

| Token                                  | Class                         | Light                         | Dark                          | Use                                              |
| -------------------------------------- | ----------------------------- | ----------------------------- | ----------------------------- | ------------------------------------------------ |
| `background-top`, `-middle`, `-bottom` | none, drawn once on `body`    | `#DCE3EA` `#D2E2ED` `#BED9EC` | `#171E25` `#1B2631` `#203344` | The gradient behind everything                   |
| `text-primary`                         | `text-ink`                    | `#101113`                     | `#F3F6F8`                     | Main text                                        |
| `text-secondary`                       | `text-ink-secondary`          | `#4B5157`                     | `#D8E0E5`                     | Hints and categories                             |
| `text-muted`                           | `text-ink-muted`              | `#545C63`                     | `#C4CED6`                     | Placeholders and quiet icons                     |
| `text-heading-muted`                   | `text-heading-muted`          | `#626B73`                     | `#A8B5C0`                     | The first word of a large title, nothing smaller |
| `accent-primary`, `-hover`, `-active`  | `bg-accent` …                 | `#55672F`                     | `#A7BC76`                     | Main buttons, switches, focus                    |
| `on-accent`                            | `text-on-accent`              | `#FFFFFF`                     | `#161B0E`                     | Text on the accent                               |
| `accent-text`                          | `text-accent-text`            | `#425126`                     | `#C4D89E`                     | Text buttons, links, a filled heart              |
| `selected`                             | `bg-selected`                 | `#35381C`                     | `#E4EBD3`                     | A chosen chip                                    |
| `navigation-*`                         | `bg-navigation` …             | `#0C0D0E`                     | the same                      | The capsule. Dark in both themes                 |
| `danger`, `danger-soft`                | `bg-danger`, `bg-danger-soft` | `#9B2F2F` `#F8E3E1`           | `#F8C0BA` `#4B2C2D`           | Deleting and errors                              |
| `warning`, `warning-soft`              | `text-warning` …              | `#74490A` `#FBECC9`           | `#F0C878` `#453819`           | An uncertain place of an import                  |
| `success`, `info`                      | `text-success`, `text-info`   | `#3F5D2B` `#2C566F`           | `#B4CF9A` `#9CC7E2`           | Reserved for states                              |
| `border-control`                       | `border-outline`              | `#66727C`                     | `#A3B0BB`                     | The edge of a checkbox, radio button and switch  |

Some values are darker than in the brief for the redesign, and the reason is contrast on the real
background: `#626B73` reaches only 3.7 to 1 on the lower end of the gradient, so it is left for large
titles.

`tokens.test.ts` lays the translucent surfaces on the gradient, on a panel and on a photograph, and
checks the result: 4.5 to 1 for text and 3 to 1 for controls. Add new pairs there. Devices that ask
for more contrast get opaque surfaces with dark edges.

Colour never stands alone. A chosen thing also has a filled shape, a check mark or a dot, and an
error has an icon and words.

### Background

One fixed layer (`body::before`) covers exactly the screen: almost neutral at the top, a little
bluer at the bottom. So a long page has no seam, and scrolling does not paint it again. Nothing else
in the app has a gradient, except for the row of categories, which fades where it goes on.

## Surfaces

| Class             | White     | Use                                                                  |
| ----------------- | --------- | -------------------------------------------------------------------- |
| `surface-subtle`  | 26%       | Chips and other quiet controls                                       |
| `surface-default` | 42%       | Cards, steps, groups of settings, secondary buttons                  |
| `surface-photo`   | 84%, blur | Controls that lie on a photograph                                    |
| `surface-panel`   | opaque    | Dialogs, sheets, suggestions, the save bar. The only one with shadow |

Each has a fine white border. The background is smooth, so a blur behind cards would change nothing
and only slow down scrolling. Only controls on photographs are blurred.

Panels are opaque, because text that shines through disturbs reading. Inside a panel, the same tokens
get values that are visible there, so components need no variants.

## Type

Outfit for everything, through `next/font` (`src/lib/fonts.ts`), with all Polish letters.

| Class              | Phone | From 48rem | Weight  | Use                                                                              |
| ------------------ | ----- | ---------- | ------- | -------------------------------------------------------------------------------- |
| `text-name`        | 19 px | 21 px      | 400     | "Przepisy Marysi" and the top bar                                                |
| `text-page`        | 30 px | 34 px      | 500     | The main heading of a page                                                       |
| `text-recipe`      | 32 px | 38 px      | 500     | The title of a recipe on its page                                                |
| `text-section`     | 21 px | 24 px      | 500     | Headings of sections and dialogs                                                 |
| `text-card`        | 18 px | 20 px      | 400–500 | Recipe names in lists                                                            |
| `text-body`        | 17 px | 19 px      | 400     | Everything else, and the default                                                 |
| `text-instruction` | 17 px | 19 px      | 400     | Steps, with more space between lines                                             |
| `text-control`     | 17 px | 17 px      | 400–500 | Buttons, labels, fields                                                          |
| `text-chip`        | 16 px | 16 px      | 400     | Chips and navigation                                                             |
| `text-small`       | 15 px | 16 px      | 400     | Hints and categories. Nothing is smaller, except the number on the filter button |

Weights: 400 for text, 500 for headings and important labels, 600 only as an exception. Never 700 or
more. Not every heading has to stand out.

**Two-tone titles.** `RecipeTitle` and `PageHeading` show the first word in a lighter charcoal and the
rest in near-black. A page heading does it only up to three words. Other headings have one colour. The
line breaks where it needs to, and a screen reader hears one text.

**Text size setting.** Standardowa is 100%, Duża 120%, Bardzo duża 140%. It changes the root font size,
so everything in rem grows together. It multiplies the size chosen in the browser.

- Write sizes in rem, or with Tailwind's classes, which are in rem.
- Media queries do not see this setting. When a layout has to change with larger text, use a container
  query (`@container`) or let the content wrap, as `RecipeCard` does. `large-text:` is for the few
  places that change with the setting itself, such as the navigation.

## Space and shape

Everything lies on a grid of 4 px: 4, 8, 12, 16, 20, 24, 32, 40, 48, 64.

- Pages have 16 px at the sides on a phone and 32 px from 48rem. Sections are 28 px apart, components
  12 to 16 px, cards 16 to 20 px.
- The collection is at most 80rem wide, a recipe 64rem, and pages to read or fill in 48rem
  (`ReadingColumn`).
- Corners: `rounded-small` 12 px, `rounded-control` 16 px for fields, `rounded-tile` 20 px for small
  cards and pictures in cards, `rounded-card` 24 px, `rounded-photo` 26 px, `rounded-panel` 30 px for
  dialogs and the top of sheets. Buttons, chips, the search and the navigation are fully round.
- Buttons are 50 px high and round controls 48 px. No target is smaller than 48 by 48 px.

## Icons

Lucide, through `<Icon name="…">`, with a stroke of 1.6. The names describe meanings, such as
`favourite` or `delete`, so one idea always has the same picture. Add new icons in `icon.tsx`.

- The main action of a screen and everything in a dialog has words.
- An icon may stand alone only as a round control in a known place: back, "Aa", heart, search, filters,
  close, and the navigation at standard text size. It then has an accessible name and a tooltip.
- `IconButton` puts the word below the picture. `labelHidden` is allowed only for an X inside the
  thing it clears or removes. In a list, `about` adds the name of the row for screen readers.

## Logo

`BrandMark` is an open cookbook with two leaves that grow from its centre, in one olive colour.
`BrandName` puts "Przepisy Marysi" beside it. `src/app/icon.svg` is the same mark for the browser tab,
lighter on a dark device. No gradients, no shadows, no subtitle.

## Navigation

- **The capsule** (`AppNavigation`) floats at the bottom on every device: Przepisy, Ulubione, Dodaj,
  Więcej, always all four and always in this order. The current one is an olive pill with its name, the
  others are round. From the text size "Duża", all four show their names below the icons.
- `AppShell` measures its height (`--navigation-height`), so that no content, save button or notification
  is hidden behind it. While the keyboard of a phone is open it is not there (`watch-keyboard.ts`).
- **`AppHeader`** is on the three pages without a page behind them: logo, name and "Aa".
- **`TopBar`** is on all others: the round button "Wstecz", where the page belongs, and round controls.
- **`AppearanceButton`** ("Aa") opens appearance and text size on every page.

## Recipes

**Cards.** `RecipeCard` has two arrangements.

- `adaptive`, for the collection. In one column, a wide photograph with the heart on it, and below it
  the name and the categories on a light footer. In several columns it looks like `compact`.
- `compact`, for favourites and larger screens: the name at the top left, the heart at the top right,
  the photograph below, and the categories as a small label on it. Two columns also on a phone.

Cards never show times, difficulty, servings, ratings or descriptions, and never several photographs.
`RECIPE_GRID` holds the columns: two from 30rem, three from 50rem, four from 68rem. Because the
width is in rem, larger text gives fewer.

**Photographs** fill their frame (`object-cover`): 1.6 to 1 on wide cards, 1.9 to 1 on compact ones,
4 to 3 on the page of a recipe and 2.2 to 1 there from 44rem. Backgrounds are never removed, and
nothing is generated for the design. Without a photograph, `RecipeImage` shows a plain plate with the
first letter of the name.

**The recipe page.** Photograph, title, ingredients, steps, tips, notes, original, and at the end
"Popraw przepis".

- Ingredients are plain text, one on each line, exactly as written. No checkboxes, icons, pictures,
  bullets or strikethrough. On a phone they lie on the background, on a tablet in one surface.
- Each step has its own surface with its number in a circle: 01, 02, 03.
- From 44rem of width, ingredients take 42% and steps 58%. With larger text it returns to one column.

**Cooking tools.** They are on the same page, and none of them is in the way of the text.

- "Czytaj na głos": on a phone a `PhotoButton` in the lower left corner of the photograph, and below
  the title when there is none. From 44rem a primary button beside the title. It asks what to read.
- "Nie wygaszaj ekranu": a `Switch` in one `surface-default` row below the title.
- "Uruchom minutnik — 30 min": a secondary button below the text of its step. A running timer takes its
  place, with the time that is left and its controls.
- The step that is being read has an olive edge and a loudspeaker in place of its number.
- "Drukuj przepis": beside "Popraw przepis" at the end of the page. Deleting belongs there, too.

**Bars above the navigation** (`CookingDock`). A running timer is there on every page, and the controls
of the voice while it reads. Each is one `surface-panel`. When four words do not fit side by side, for
example with larger text on a phone, `BarButton` shows only the pictures, because a second row would hide
the recipe. On a phone on its side, the bars lie beside the navigation. All measure into
`--navigation-height`.

**Paper** (`src/app/print.css`) is the one place without tokens: black on white, in points, whatever the
theme and the text size are.

## Search and filters

The search is one pill: filters on the left, text in the middle, a round search button on the right.
While it holds text, an X clears it. The suggestions are a panel below it with the groups Przepisy,
Składniki and Tagi.

Below it, `CategoryChips` shows all categories in one row. A press shows only this one. A round arrow
moves the row, so nobody has to know that it can be swiped. The panel "Filtry" combines several
categories, tags, "Tylko ulubione" and the order. Chosen tags and "Tylko ulubione" stay visible above
the list, each with an X.

## Motion

Only answers to an action: colours 150 ms, the navigation 220 ms, dialogs 200 ms, sheets 240 ms.
Nothing bounces, grows or delays. Loading is the only thing that repeats. With reduced motion, nothing
moves.

## Components

All are in `apps/web/src/components/ui`.

| Need                                    | Use                                                                          |
| --------------------------------------- | ---------------------------------------------------------------------------- |
| The main action, once per screen        | `Button`                                                                     |
| Other actions                           | `Button variant="secondary"`, `"text"` for the least important               |
| Deleting                                | `Button variant="destructive"` in a question, `"destructive-soft"` on a page |
| Going to another page                   | `ButtonLink`                                                                 |
| A round control without a word          | `RoundButton`, `RoundLink`                                                   |
| A small action with a picture           | `IconButton`                                                                 |
| An action with words on a photograph    | `PhotoButton`                                                                |
| A control in a bar above the navigation | `BarButton`                                                                  |
| Saving a file on the device             | `IconDownloadLink`                                                           |
| Typing                                  | `TextInput`, `TextArea`, `SearchInput`                                       |
| One of many                             | `Select`                                                                     |
| One of a few                            | `RadioGroup`                                                                 |
| An ingredient or a step                 | `TextArea`, with `compact` for one line and an X in its `corner`             |
| A whole text to paste                   | `TextArea` with `large`                                                      |
| Saving a long form                      | `ActionBar` around the `Button`, always in view                              |
| Yes or no, saved later                  | `Checkbox`                                                                   |
| On or off, at once                      | `Switch`                                                                     |
| Choosing several                        | `FilterChip` in a `ChipList`                                                 |
| Choosing one view                       | `TabChip`                                                                    |
| A tag or a chosen filter                | `TagChip`, with `onRemove` to take it away                                   |
| An existing tag to add                  | `SuggestionChip`                                                             |
| A recipe in a list                      | `RecipeCard`, `RecipeCardSkeleton` while loading                             |
| Marking a favourite                     | `FavouriteButton`                                                            |
| A photograph                            | `RecipeImage`, which falls back to a plate with the first letter             |
| Headings                                | `AppTitle`, `PageHeading`, `RecipeTitle`, `SectionHeading`                   |
| A short task                            | `Dialog`                                                                     |
| Looking at one thing closely            | `FullscreenDialog`                                                           |
| Settings that apply at once             | `BottomSheet`, which is in the middle of screens from 48rem                  |
| A question before something big         | `ConfirmDialog`                                                              |
| Good news                               | `useToast()`                                                                 |
| A problem                               | `ErrorMessage`                                                               |
| Waiting                                 | `LoadingIndicator`, with `Skeleton` below it                                 |
| Progress that can be measured           | `ProgressBar`                                                                |
| Nothing there yet                       | `EmptyState`                                                                 |
| Extra text                              | `ExpandableSection`                                                          |
| Something uncertain in an import        | `DoubtNote` in a `DOUBT_AREA`, in `src/components/recipes/import`            |
| Appearance and text size                | `DisplaySettings` in `src/components`                                        |
| A part that is not built yet            | `UnfinishedPage` in `src/components/shell`                                   |

Behaviour that is easy to break:

- **Dialogs** close with their button, Escape and the back gesture. A press beside a `Dialog` or
  `ConfirmDialog` does nothing, because typed text could be lost. A `BottomSheet` closes.
- **Confirmations** start on the button that changes nothing. Both buttons name their result:
  "Przenieś do kosza" and "Zostaw przepis", never "Tak" and "Nie".
- **A dialog with one field** starts in that field. Put it into an element with `data-initial-focus`.
- **Suggestions of the search** float over the list and keep the focus in the field. They close with
  Escape, a press elsewhere, or "Pokaż wyniki". Suggestions in forms stay on the page instead.
- **Toasts** lie above the navigation and the save bar. They stay 8 seconds, longer while the pointer
  or focus is on them. With an action such as "Cofnij" they stay until closed. They never report errors.
- **Errors** stay until the problem is solved, and say what to do next.
- **A button that is working** gets `pending` and a new label, "Zapisuję…". It keeps the focus,
  which `disabled` would lose.
- **Disabled buttons** keep readable text. Prefer an active button that explains what is missing.

## Dark mode

The same shapes, type and order on a dark blue-grey gradient. Surfaces are white at 5 to 14%, the
accent is a light olive with dark text on it. Nothing is pure black except the navigation. "Jasny",
"Ciemny" and "Jak w telefonie" apply before the first drawing, so the page never flashes.

## Screens

320 px to 1440 px. Phones have one column, and two for favourites. From 48rem, type and spacing grow a
little, sheets become dialogs and the collection has two or more columns. A computer gets more columns
and a centred page, not larger components.

## Accessibility

The target is WCAG 2.2 AA. When the look and readability conflict, readability wins.

- The focus is a 3 px outline. Never remove it without a replacement.
- Nothing depends on hovering or swiping.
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
