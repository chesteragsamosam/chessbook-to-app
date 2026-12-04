# CAISSA brand: portable prompt

Paste everything under "THE PROMPT" into Claude Code (or any coding agent) in
a new project. For best results also copy these files into the new project
first, or tell the agent where they are:

- `public/brand/svg/` (vector masters: mark, lockups, tiles, avatars)
- `app/components/site/Mark.vue` and `app/assets/css/mark.css` (animated mark)
- `app/assets/css/main.css` (tokens and component classes)

Source of truth is the CAISSA repo. If this file and the repo disagree, the
repo wins; update this file.

---

## THE PROMPT

You are applying the **CAISSA "Board Core"** brand to this project. Follow it
exactly. Do not invent new colors, fonts or logo variants. If something is not
covered here, derive it from these rules and say what you assumed.

### 1. Personality
Trustworthy, precise, engineered. A chess board crossed with a circuit trace.
Calm navy and blue, a single cyan "signal" accent. Generous whitespace, large
confident headings, pill buttons, soft rounded cards, hairline borders. No
decorative gradients, no heavy shadows, no emoji as decoration.

### 2. Color tokens (use these names; never raw hex in components)
| Token | Hex | Use |
|---|---|---|
| `ink` / `navy` | `#0B1F44` | body text, dark surfaces |
| `accent` (Trust Blue) | `#1662F0` | actions, links, eyebrows, mark ring |
| `accent-deep` | `#0A4FD1` | primary button hover |
| `cyan` (Signal Cyan) | `#12B8E8` | circuit traces, mark board and trace only |
| `sky` | `#9BE6FF` | accents and focus rings on navy |
| `cloud` | `#EEF4FF` | tinted sections, pills, icon tiles |
| `paper` / `surface` | `#FFFFFF` | page and card background |
| `mute` | `#4A5A78` | secondary text |
| `dim` | `#5E6E8E` | tertiary text, placeholders, column heads |
| `line` | `#E3ECFB` | hairline borders |
| `line-strong` | `#C3D3EE` | input borders |
| `navy-2/3/line` | `#112A55` `#17336A` `#1D3B6E` | layered dark surfaces, dark borders |
| `haze` / `haze-dim` | `#B9CCEC` `#8FA6CC` | secondary text on navy |
| `danger` | `#B3261E` | errors only |

Rules: text is `ink` on light and white on navy. Cyan is a signal, not a
fill: never use it for buttons or large areas. Light theme is the default
(`color-scheme: light`).

Tailwind v4 `@theme` block to drop in:

```css
@theme {
  --font-display: "Outfit", ui-sans-serif, system-ui, sans-serif;
  --font-sans: "Outfit", ui-sans-serif, system-ui, sans-serif;
  --font-mono: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  --color-paper:#FFFFFF; --color-surface:#FFFFFF; --color-cloud:#EEF4FF;
  --color-ink:#0B1F44; --color-mute:#4A5A78; --color-dim:#5E6E8E;
  --color-line:#E3ECFB; --color-line-strong:#C3D3EE;
  --color-accent:#1662F0; --color-accent-deep:#0A4FD1; --color-accent-ink:#FFFFFF;
  --color-cyan:#12B8E8; --color-sky:#9BE6FF;
  --color-navy:#0B1F44; --color-navy-2:#112A55; --color-navy-3:#17336A; --color-navy-line:#1D3B6E;
  --color-haze:#B9CCEC; --color-haze-dim:#8FA6CC; --color-danger:#B3261E;
  --radius-bubble:1.125rem; --radius-panel:1.25rem;
  --shadow-float:0 10px 28px rgb(11 31 68 / 30%);
}
```

### 3. Typography
One family: **Outfit** (Google Fonts), weights 400/500/600/700/800. Mono is
the system stack. Body is 1.03125rem / 1.65.

| Role | Spec |
|---|---|
| `display` | `clamp(2.3125rem, 4.6vw, 4.125rem)`, 800, tracking -0.015em, line-height 1.04, `text-wrap: balance` |
| `h2` | `clamp(1.6875rem, 3.1vw, 2.6875rem)`, 700, tracking -0.012em, lh 1.12 |
| `h3` | 1.1875rem (1.3125rem on lg), 700, lh 1.3 |
| `lede` | max-w 40rem, 1.03125rem (1.1875rem lg), `mute`, lh 1.62 |
| `eyebrow` | 0.75rem, 700, UPPERCASE, tracking 0.2em, `accent` (`sky` on navy) |
| `col-head` | 0.75rem, 700, UPPERCASE, tracking 0.17em, `dim` |
| `stat` | 2.375rem (3.125rem lg), 800, tracking -0.02em, lh 1 |

### 4. Layout and components
- Content width `78rem` max, `px-6` gutters. Sections `py-14` (lg `py-26`);
  compact sections `py-10` (lg `py-18`). Alternate white and `cloud`; use a
  full-bleed `navy` section (`.on-dark`) for emphasis, headings turn white.
- **Buttons**: fully rounded pill, min-height 3.125rem (lg 3.25rem), `px-7`,
  16px/600. `primary` = accent bg, white text, hover `accent-deep`.
  `ink` = navy bg, hover `navy-3`. `ghost` (on navy) = white text, inset
  1.5px white 38% ring. `quiet` = cloud bg, ink text. Small variant:
  min-height 2.75rem.
- **Card**: `rounded-[1.0625rem]` (lg 1.25rem), 1px `line` border, white bg,
  `p-6` (lg `p-7.5`). Borders over shadows.
- **Icon tile**: 2.875rem square, `rounded-[0.8125rem]`, `cloud` bg, `accent`
  icon.
- **Pill/tag**: h-7, rounded-full, `cloud` bg, 0.78125rem/600.
- **Input**: `rounded-xl`, 1px `line-strong`, white bg, px-4 py-3; focus =
  `accent` border + 4px `accent/15` ring. Labels 0.875rem/600.
- **Links**: `accent`, underline with `accent/30` decoration, offset 4px.
- **Focus**: `2px solid accent`, offset 3px (`sky` on navy). Always visible.
- Selection: `sky` bg, `ink` text. Provide a skip link.
- Motion: ease `cubic-bezier(0.2, 0.9, 0.3, 1)`, 200-300ms for UI. Always
  honor `prefers-reduced-motion` (collapse durations to ~0).

### 5. The logo: "Board Core" (do not redraw)
A blue C-ring with two navy notches, a four-square chessboard core, and a
cyan circuit trace ending in a ring node. Canonical geometry (viewBox
0 0 120 120):

```svg
<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120" viewBox="0 0 120 120" role="img" aria-label="CAISSA">
  <mask id="cut-mark" maskUnits="userSpaceOnUse" x="0" y="0" width="120" height="120">
    <rect width="120" height="120" fill="#FFFFFF"/>
    <path d="M8.00 60.00L24.00 60.00A36 36 0 0 0 47.10 93.61L41.36 108.55M41.36 11.45L47.10 26.39A36 36 0 0 1 86.75 35.91" fill="none" stroke="#000000" stroke-width="3" stroke-linejoin="round"/>
  </mask>
  <g mask="url(#cut-mark)">
    <path fill="#1662F0" d="M98.64 94.79A52 52 0 1 1 98.64 25.21L74.86 46.62A20 20 0 1 0 74.86 73.38Z"/>
    <path fill="#0B1F44" d="M41.36 108.55A52 52 0 0 1 8.00 60.00L24.00 60.00A36 36 0 0 0 47.10 93.61ZM41.36 11.45A52 52 0 0 1 98.64 25.21L86.75 35.91A36 36 0 0 0 47.10 26.39Z"/>
    <path d="M73 60H97" stroke="#12B8E8" stroke-width="6" stroke-linecap="round" fill="none"/>
    <circle cx="105" cy="60" r="7.5" fill="none" stroke="#12B8E8" stroke-width="3.4"/>
    <circle cx="105" cy="60" r="3.4" fill="#12B8E8"/>
    <rect x="47" y="47" width="13" height="13" rx="2" fill="#0B1F44"/>
    <rect x="60" y="47" width="13" height="13" rx="2" fill="#12B8E8"/>
    <rect x="47" y="60" width="13" height="13" rx="2" fill="#12B8E8"/>
    <rect x="60" y="60" width="13" height="13" rx="2" fill="#0B1F44"/>
  </g>
</svg>
```

Rules:
- The hairline gap between ring and notches is **cut by the mask**, never
  painted, so it shows whatever is behind the mark (and is transparent in
  exports). Keep the mask on light and dark.
- **Reversed** (on navy or dark): same file but navy fills (`#0B1F44`) become
  Cloud `#EEF4FF`; ring stays `#1662F0`, cyan stays cyan. Never place the
  standard mark on navy: it vanishes.
- Retired: the trace running under the board (`M60 60H103`) and a hollow
  node. Do not use those.
- Wordmark is "CAISSA" in Outfit, converted to outlines in the exports. Copy
  the lockups from `public/brand/svg/` (`mark`, `logo-horizontal`,
  `logo-horizontal-descriptor`, `icon-squares` for favicons and app icons,
  `avatar` for social profiles; each has a `-reversed` / `-navy` twin).
- Never recolor, stretch, rotate, outline, or add shadows or effects.
- Favicon and tiny sizes: use the four-square tile, not the full mark.

### 6. Logo motion (optional, decorative)
Port `Mark.vue` + `mark.css`. Base CSS rules are the finished logo, so the
static mark is always correct and animation only layers on top. Modes: `none`
(default), `reveal` (assembles on scroll-into-view), `assemble` (once on
mount, e.g. page loader), `scroll` (rings counter-rotate with scroll, squares
slide a cell per 180px). The mark never scales: rings only turn, squares only
slide. Skip all of it under `prefers-reduced-motion`. The mark is
`aria-hidden`; the wordmark or link label next to it carries the name.

### 7. Voice
Plain, confident, specific. Short sentences. Say what we build and what the
client gets. No hype words ("revolutionary", "cutting-edge"), no exclamation
marks, no filler.

### 8. Accessibility (non-negotiable)
WCAG 2.2 AA. `ink` on white and white on navy pass; do not put `cyan` text on
white, and use `dim` or darker for any small text on `cloud`. Visible focus
states, 44px minimum touch targets, correct heading order, alt text or
`aria-hidden` on every graphic.

### 9. How to proceed in this project
1. Inspect the existing stack and say which parts you will change.
2. Install the tokens (section 2) in whatever form the stack uses (Tailwind
   `@theme`, CSS variables, theme object). Load Outfit.
3. Add the logo files and favicon from the brand kit; wire reversed versions
   for dark areas.
4. Restyle shared primitives first (button, card, input, link, heading,
   section), then pages.
5. Verify in the browser at mobile and desktop widths, keyboard focus,
   reduced motion, and contrast. Report what you checked and anything you
   deviated on.
