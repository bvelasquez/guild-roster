# GuildManager Initial Brand/Style Guideline

Visual reference: `.cursor/assets/garmoth-reference-home.png`

## Brand Direction

- Dark, tactical, game-native interface with high information density.
- Strong content hierarchy through card sections and horizontal bands.
- Utility-first navigation with clear quick actions and filters.
- Accent colors are used as semantic indicators, not decoration.

## Color System (Initial)

- `bg.canvas`: `#0B0E13` (app background)
- `bg.surface`: `#11151D` (cards, containers)
- `bg.elevated`: `#171C26` (hover/active cards, controls)
- `border.subtle`: `#262C38`
- `text.primary`: `#F2F5FA`
- `text.secondary`: `#A8B1C2`
- `text.muted`: `#7D8798`

Accent palette (stateful use):
- `accent.gold`: `#D9A441` (premium/highlight CTA)
- `accent.blue`: `#4EA3FF` (info, links, selected tabs)
- `accent.green`: `#3FC17A` (success/confirmed)
- `accent.red`: `#D95C5C` (danger/cancelled)
- `accent.purple`: `#8A6DFF` (special event/category)

## Typography

- Tone: compact, readable, modern sans-serif.
- Suggested stack: `Inter`, `system-ui`, `Segoe UI`, `Roboto`, sans-serif.
- Scale:
  - Page title: `24/30`, weight `700`
  - Section header: `18/24`, weight `700`
  - Card title: `15/20`, weight `600`
  - Body: `14/20`, weight `400`
  - Meta labels: `12/16`, weight `500`
- Use high contrast for primary text and muted tones for metadata.

## Layout and Spacing

- Desktop content width: `max-width: 1200-1320px`.
- Section rhythm: `24px` vertical between major sections.
- Card padding: `12-16px`.
- Grid/list gap: `10-14px`.
- Corner radius:
  - base controls/cards: `10px`
  - pills/tags: `999px`

## Components

- Top navigation:
  - sticky dark header
  - concise links + utility icons
  - active state via subtle fill and border contrast
- Cards:
  - image-forward or data-forward variants
  - clear title/meta/secondary actions
  - hover lift + border tint
- Chips/tags:
  - compact pills with semantic background colors
  - used for status, event type, urgency
- Buttons:
  - primary = filled accent
  - secondary = surface + border
  - danger = red accent; reserve for destructive actions

## Data-Dense Surfaces

- Prioritize scanability:
  - left-aligned labels
  - fixed row height where possible
  - clear separators and consistent spacing
- Use color-coded bars/chips to represent categories and event states.
- Keep visible metadata near items (age, duration, counts) in muted text.

## Empty State Standards

- No empty section should appear without context.
- Every empty state must include:
  - a concise reason ("No upcoming events yet")
  - one primary action ("Create Event")
  - optional secondary action ("Import Schedule" or "View Template")
- Tone should be helpful and action-oriented, never dead-end.

## Schedule UX Standards

- Primary schedule mode is calendar-first (month/week context with day selection).
- Provide optional list-oriented views:
  - date-grouped list
  - upcoming-only compact list
- Keep calendar and list views synchronized to the same filters/date range.
- Use clear status tags on events (scheduled, cancelled, completed).
- Preserve mobile usability by allowing fast view toggle between calendar and list.

## Scheduled Event Content

- Scheduled event creation/editing includes an optional `description`.
- Description supports short operational context (objectives, prep notes, attendance notes).
- Event cards show a truncated preview (1-2 lines); full description appears in detail modal/page.
- If description is empty, do not render a blank block; show other key metadata instead.

## Motion and Interaction

- Fast, subtle transitions (`120-180ms`, ease-out).
- Hover/focus states must be visible on dark backgrounds.
- Avoid heavy animations on dense views; prioritize responsiveness.

## Accessibility and Mobile

- Minimum contrast target: WCAG AA for text and controls.
- Ensure tap targets are at least `40x40`.
- Collapse dense multi-column layouts into stacked cards on mobile.
- Maintain semantic colors but add text/icon cues (do not rely on color alone).

## GuildManager Application Notes

- Keep this style as the visual baseline for roster, events, and schedule views.
- Preserve project role and behavior constraints while applying visual style.
- When introducing a new screen, validate alignment against `.cursor/assets` references first.
