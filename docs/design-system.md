# Design system

Tailwind CSS 4 with its own tokens (`src/index.css`), no component library. `pnpm storybook`
shows the components and every screen, with a language switch in the top bar and an
accessibility check on each story.

## Color

- **Tomato `#F4442E`**, always flat, for icons, borders, selection marks and highlights.
- **Strong tomato `#D8341F`** wherever red is the background of white text (main button, the home
  page block, badges), because it passes 4.5:1 contrast. The focus screen stays tomato.
- **`-ink` colors** (`tomato-ink`, `break-ink`, `go-ink`) for small colored text on light
  backgrounds: the same hue, darkened until it passes 4.5:1. They are never backgrounds.
- **Selectors:** the chosen option is tomato, the others light grey.
- **On the tomato focus background**, small text goes in white pills or cards.

## Type

- **Manrope** for body text.
- **Bricolage Grotesque**, bold, for the logo, headings and the timer digits, which all have the
  same width.

## Logo and icons

The logo is a pair of tomatoes sharing one leaf, in leaf green `#2E7D32` (`#3A8F3E` in the dark
theme), followed by the name in Bricolage Grotesque: "Pair" in the text color and "modoro" always
tomato. The favicon has a single tomato. The app icons come from `scripts/app-icons.html`.

Avatars are a solid circle with the initial; the color is fixed per person.

## Dark theme

The theme follows the system preference, or the choice made in the theme button. The choice
becomes the `data-theme` attribute of `<html>`, applied before the first paint by
`public/theme.js` so the screen doesn't flash.

The background is an almost black brown, and tomato, orange and green don't change. Card, field
and dialog backgrounds use `bg-surface` (never `bg-white`) so they switch by themselves. In the
dark theme the focus screen isn't all tomato: the background stays dark and tomato goes only to
the timer ring (`useTomatoFocus`).
