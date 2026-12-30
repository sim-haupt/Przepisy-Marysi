# Product

## Vision

Przepisy Marysi is a private digital cookbook for one person: an older Polish-speaking
woman with limited technical experience. It gathers family recipes in one place, turns
handwritten recipe notebooks into readable text, and stays comfortable to use in a kitchen,
with busy hands and the screen at a distance.

The notebooks matter as much as the text. A photograph of a handwritten page is a family
keepsake, so the original is always kept next to the digital version.

The entire user-facing application is in Polish.

## Priorities

When two goals conflict, the higher one wins.

1. Simplicity
2. Readability
3. Accessibility
4. Reliability
5. Preservation of original recipes
6. Visual quality
7. Performance

### What this means on screen

- One main action per screen, with a text label. An icon stands alone only as a round control in a
  fixed place, such as back, the heart or the search, and always has a name for screen readers.
- The first page starts with the name of the cookbook, the search, the categories and the recipes.
  No second heading such as "Moja książka kucharska", no greetings, banners or statistics.
- One recipe, one photograph. No stacked or layered cards.
- Large text and large touch targets, with strong contrast.
- Plain, everyday Polish without technical words.
- Every error says what to do next.
- Nothing important is lost by accident. Deleting can be undone for 30 days.
- The result of AI is a suggestion. The user reviews it before it is saved.

## Planned functionality

### Collecting recipes

- Manual recipe creation
- Recipe editing
- Recognition of printed and handwritten recipes from photographs
- Import of multiple photographs
- Detection of multiple recipes
- Translation of foreign-language recipes into Polish
- Review before saving
- Preservation of original photographs
- Optional AI-generated dish photographs, only when the user asks for one, or for all
  recipes without one

### Organizing and finding

- Categories
- User-created tags
- Favourites
- Search with autocomplete and spelling tolerance
- Filters and sorting

### Cooking

- Ingredients as plain text, one on each line, exactly as they were written
- Cooking timers for the times that a step names, and for any time that the user sets, with a notification when
  the time is up
- Polish text-to-speech with the voice of the device, never a paid service
- Screen wake lock
- Printing on A4, with or without the photograph

All of these are on the page of the recipe. There is no separate cooking mode.

### Comfort

- Dark mode
- Adjustable text size
- Offline recipe access

### Safety

- Backup and restoration
- 30-day trash
- Private device authorization: a new device asks for access, and the owner grants it from an email

## Explicitly excluded

Do not build these, and do not prepare for them:

- Traditional login and registration
- Multiple users
- Sharing
- Public recipe pages
- Shopping lists
- Meal planning
- Calories
- Nutritional information
- Servings
- Difficulty levels
- Preparation time metadata
- Recipe ratings
- AI-generated categories or tags
- Automatic image generation
- Photographs or icons of ingredients
- Checkboxes, strikethrough or other ways to tick off ingredients
- URL and PDF importing
- Installation prompts
- Native applications
