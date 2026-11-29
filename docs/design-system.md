# Design system

The rules of the Teacher Box interface: Material 3 Expressive (M3E) on PrimeNG 21. This page says
**how** things look and behave everywhere; how each screen is composed of them is in
[`screens.md`](screens.md); **why** a rule was taken is in the ADRs (ADR-0015, 0017–0027, 0030,
0044–0046, 0048, 0050). If an ADR disagrees with this page, this page is right. A change to a rule
updates this page in the same commit; a new decision also gets an ADR. UI wording follows
[`glossary.md`](glossary.md); texts live in dictionaries (§14).

**Marks.** **M3** — a value or rule published by Material 3 / M3 Expressive (the `m3-expressive`
skill holds the references). *Ours* — a decision of the portal where M3 publishes nothing or where
we deviate; a deviation says so («*ours, against M3*»). Unmarked rules are project conventions.

**Where it lives:** preset `core/theme/teacher-box-preset.ts`, colour scheme
`core/theme/color-scheme.ts`, tokens and shared classes `src/styles.scss` (an index of the parts in
`src/styles/`: `_tokens`, `_fields`, `_lists`, `_dialogs`…), components `shared/ui/*`,
breakpoints `core/layout/mobile.ts`. **Styles of one screen load with that screen** (stage 375), not
with `styles.scss`: a class family of one feature lives in the `.scss` files of the components that
own its markup (`ViewEncapsulation.None` when the names are global: hosts, PrimeNG `styleClass`,
overlays in `body` — the call in `features/meetings/call/`); third-party CSS and rules for its DOM
are a style bundle of `angular.json` with `inject: false`, loaded by name through
`core/theme/style-bundles.ts` — `excalidraw` (the editor's loader) and `calendar` (the schedule
routes, `withStyleBundle`); a new bundle gets its `no-cache` location in nginx. A sheet that depends
on another one's order names both classes instead. A class
used by two features stays global. **Gallery** (ADR-0059): `npm start`, then `/gallery` — every
part below links its section; a sample is one file `features/gallery/<section>/<sample>.ts` built
from these components and tokens, with the class, component or token named beside it. Take a
sample from there; this page keeps the rules. No other UI kits (Angular Material, Material Web); no
primeicons. Minimum browsers: Chrome 119, Safari 17.2, Firefox 128 (`linear()`, `:has()`,
`color-mix()`); older ones get no springs.

**Cascade layers** ([ADR-0065](adr/0065-primeng-css-layer.md)): PrimeNG's theme and component CSS
is `@layer primeng`, under it `@layer base` — element defaults PrimeNG's components override (`a`);
the order is in `styles/_layers.scss` and `cssLayer.order` of `app.config.ts`. Everything else is
unlayered and beats PrimeNG at any specificity: no `!important` against its selectors (only against
its inline styles — the dialog mask, the toast — and for reduced motion). `::ng-deep` only for
another template's DOM (inside a PrimeNG component: `.p-button` of `p-button`, `.p-card-body`; a
child component; projected content); a class on a host in the own template — PrimeNG 21 puts
`styleClass` on the host — needs none.

**Checks.** `core/theme/design-rules.spec.ts` fails on Aura tokens, hex colours outside
`core/theme/` and `boards/`, `size="small"` buttons, outlined ones not written as
`variant="outlined"`, and when the icon font and the
used icon classes disagree. E2E runs axe on the main screens and checks button rules (§13).
The gallery's specs render every sample and fail when a `shared/ui` component or directive has
none.

## Part A — Foundations

## 1. Tokens

Gallery: [`/gallery/tokens`](../frontend/src/app/features/gallery/tokens/) — shape, spacing,
elevation with their values; springs —
[`/gallery/motion`](../frontend/src/app/features/gallery/motion/).

- **Spacing** — 4 px grid, `--tb-space-N` = N × 4 px, plus the **M3** nested units
  `--tb-space-half` (2 px), `--tb-space-1-5` (6), `--tb-space-2-5` (10); no other off-grid values.
  Component styles take spacing only from tokens; preset tokens reference `--tb-*`; no literal
  values in component styles. Padding and gap sit on the parent, not margins on the children
  (**M3**). Sources in the order **M3E** → **M3** → *ours* (ADR-0068): a component keeps its own
  M3E or M3 values (list rows §10, dialogs §11); places of the page take the rhythm tokens (§7).
  Guard: `scripts/spacing.mjs` (in `npm run lint`) fails on a px/rem literal in
  `padding|margin|gap|inset` outside `_tokens.scss` and the preset; a needed one (touch-target inset,
  value without a token) takes `/* spacing-ok: reason */` on its line or the line before.
- **Shape** — radii only from this scale:

  | Token | Use |
  |---|---|
  | `--tb-shape-xs` | tooltips, inner corners of split buttons and list tiles, field top corners |
  | `--tb-shape-sm` | pressed button (**M3E** CornerSmall), chips, tags, inner corners of connected groups |
  | `--tb-shape-md` | selected toggle, menu items |
  | `--tb-shape-lg` | FAB, menus and dropdowns, outer corners of a list right on the page |
  | `--tb-shape-lg-plus` | cards |
  | `--tb-shape-xl` | dialogs, top of the bottom sheet, panes |
  | `--tb-shape-xl-plus` | login and invite card |
  | `--tb-shape-2xl` | loading indicator |
  | `--tb-shape-full` | buttons, search fields, navigation indicator |

  `--tb-shape-button` is half a 40 px button.
- **Nested corners** (**M3** optical roundness, ADR-0044): a child inside a padded container takes
  `inner = outer − padding`, never below `--tb-shape-xs`, written as `max(xs, calc(outer −
  padding))` beside the padding. Segmented lists and tile tables are the exception (stage 354,
  *ours*): `--tb-list-outer` is the 16 px of the **M3** list group (CornerLarge) on the page, in a
  card, a dialog and a pane alike, the rows between 4 px — the list is a component with its own
  shape, and a 4 px outer corner hid the group.
- **Elevation** — surfaces differ by tone, not shadow (**M3**). Shadows `--tb-elevation-1..3` only
  on floating elements: bottom sheet (1), FAB, menus, dropdowns, floating toolbars (2), dialogs
  and the date and time pickers (3).
- **State layers** — the content colour over the element: hover `--tb-state-hover` 8 %, focus and
  pressed 10 %; disabled — container 12 %, content 38 % (`--tb-state-disabled*`) (**M3**). Hover
  only on things that act (§10). Ripple is on. Custom controls use `color-mix` with `--tb-state-*`,
  never `filter` or a literal opacity.
- **Motion** — **M3E** springs, precomputed as `linear()` with a duration
  (`transition: border-radius var(--tb-spring-fast-spatial)`); curves are sampled until within
  0.001 of 1, never the cubic-bezier fallback.
  - Spatial (overshoot; position, size, shape): `--tb-spring-{fast,default,slow}-spatial`; effects
    (no overshoot; colour, opacity): `--tb-spring-{fast,default,slow}-effects` (**M3**).
  - `--tb-spring-standard-fast-spatial` (standard scheme, 0.9 / 1400, barely overshoots) only for
    turns that must not bounce (the split-button chevron) and for leaving overlays.
  - Overlays (`styles/_motion.scss` «Overlays on M3E springs») replace PrimeNG's cubic-bezier:
    they enter with size or position on a spatial spring and opacity on an effects spring; side
    sheets slide in on default spatial; they leave without a bounce on the standard fast spring
    and fast effects. Dialogs and confirmations take no scale (**M3** video 7-1): the scrim fades
    in first, 80 ms later the container opens downwards from its top edge (a clip with its
    corners) on the standard fast spring with fast effects, the content fades in 70 ms after it
    on default effects; it closes at once with the scrim, fading while it collapses by a quarter
    towards its top edge (both on fast effects), its scrim fading on default effects and going
    last — PrimeNG replays a dialog's leave if its scrim ends first; with less motion it only
    fades. A picker (`tb-time-picker`, `tb-date-field`) keeps its content mounted until the
    dialog's `gone` output: removing it on `visible = false` shrinks the window (506 → 162 px
    for the time picker) in the first frame of the leave. Menus and dropdowns
    take no scale either (**M3**: scale implies an elevation change; they
    expand along an axis, away from the anchor — videos of transition patterns 7-2): a clip
    with the surface's corners opens from the anchored edge, down under the field or up above
    it, on the standard fast spring with fast effects, the rows fade in from the anchor 30 ms
    apart (the fourth and later together); they close the same way back, the fade quicker. The
    snackbar opens upwards from its bottom edge,
    opaque, on the standard fast spring, its text fades in 50 ms later (**M3** video 7-3); it
    leaves as before (fade, its line closes). The spring and the timings are *ours*, measured on
    the videos (no bounce there); the clip leaves room for the shadow (`--tb-motion-room`), so it
    moves with the surface. *Ours* (M3 publishes no choreography): the bottom sheet sits on the
    bottom edge and would lift off it on an overshoot, so it enters on the standard
    fast spring too; the scrim fades on default effects (in) and fast effects (out); list items of a
    FAB menu enter 30 ms apart; a flexible pane that appears after the page enters on default
    spatial, panes of a new page don't.
  - Coplanar panes (**M3**: a side sheet at the elevation of the content shrinks the area of the
    content): the docked notifications pane and a fixed or sheet `tb-pane` that appears or leaves
    beside others open by growing their room from 0 and close by shrinking it, so the neighbours
    resize instead of jumping; the content keeps its width, moves with the leading edge and is
    clipped at the trailing one (`tb-motion-dock-in/out` animate the trailing margin). *Ours*:
    `--tb-spring-coplanar-spatial` (770 ms, a critically damped spring 1 / 130 on the effects
    curve) — measured on the M3 video of the pattern (half the width at 150 ms, 90 % at 340 ms, no
    overshoot); the expressive spatial springs are faster and bounce. The content fades in on fast
    effects.
  - List rows (`shared/ui/list-row.ts`, `li[tbListRow]`; *ours*: M3 publishes no motion for
    them, enter and exit within bounds expand and collapse along an axis): a new row opens its
    height on the standard fast spring (no overshoot, the rows under it must not bounce) and fades
    in on default effects; a leaving row fades out on fast effects and, from halfway through the
    fade (70 ms), closes its height, so the rows under it close up. The height is measured into
    `--tb-motion-height` (`height: auto` does not animate). The rows of a list's first render
    stand still, and so does a list whose rows are all replaced in one update (another student
    in the same card): with no row staying and more than one changing, the rows swap at once.
    The 2 px gap of `.tb-list` goes with the row.
  - Global search (`core/search/global-search-view.ts`, **M3** container transform, search
    video 3-4): the docked search view is one container with the 56 px bar as its header
    (extra-large corners, elevation 3). It opens from the bar's pill: a clip grows down from the
    bar's box to the whole container (corners from half the bar's height to 28 px) on the
    standard fast spring, the bar row never moves, the results fade in on default effects 50 ms
    later; closing runs back, the results fading out on fast effects. The view is as wide as the
    bar (*ours*). On compact the full-screen view grows out of the search icon of the top app bar
    (its round box, `--tb-search-from`; the top edge after Ctrl K) on default spatial, its content
    fading in after 100 ms, and shrinks back into it on the standard fast spring. *Ours*: the
    springs and delays, measured on the video (~130 ms to open, no bounce). Reduced motion: the
    container fades in and out, nothing grows.
  - The navigation rail (**M3**: the expanded rail is the «default spatial» example)
    springs its width between 96 and 280 px on default spatial when the window crosses 1600 px (a
    page never collapses it); the page and the top strip beside it follow, and the labels fade in on
    fast effects (*ours*: an item's own layout switches at once).
  - PrimeNG controls (fields, selects, checkboxes, tables, tabs, the paginator) change colour,
    outline and shadow on the fast effects spring: the semantic `transitionDuration` of the preset
    is `var(--tb-spring-fast-effects)`, a duration and a curve. The radio dot grows on the fast
    spatial spring. *Ours*: the check mark grows in from 0.4 on the fast spatial spring; the one tab
    indicator of a bar slides to the label of the chosen tab and takes its width on the slow spatial
    spring, the leading edge first and the trailing one 50 ms later, so it stretches on its way (as
    in the **M3** transition patterns video; the 50 ms is ours), while a first placement and a
    resize jump; inline messages (`p-message`) open their line on the standard fast spring and fade
    in on default effects, they leave like the snackbar; the value of a progress bar moves on the
    standard fast spring (no overshoot past it).
  - Pages (view transitions of the router, `core/routing/page-transitions.ts`, ADR-0066) follow
    the M3 transition patterns on their **legacy easing and duration** (**M3**: transitions are not
    on springs yet): `--tb-easing-{standard-accelerate,standard-decelerate,emphasized-decelerate}`,
    `--tb-duration-{short1,short2,short4,medium4}` (CSS has no full emphasized curve, M3). Only the
    content moves, the bars and the rail stay. Clean fades (**M3**): the old page fades out
    (standard accelerate), and only then the new one fades in (standard decelerate, delayed by the
    fade out) — no cross-fade: top level, the detail pane and reduced motion short 1 + short 2
    (a quick fade, as in the M3 video), forward and backward short 2 + short 4. Top level — between sections and pages of
    equal depth, on a phone too: only the fades, no scale or slide (**M3**: a quick fade, no
    connection between destinations). Forward and backward — deeper into a section and back: both
    pages also slide 30 dp together (medium 4, emphasized decelerate — M3's pair for entering): the
    fades are over early in a long, soft slide, as in the M3 video of the pattern. The slide is
    clipped to the frame of the panes (the content minus the margins of `tb-panes`, pane corners):
    nothing slides over the rail or into the margins; behind a single pane lies its surface, so
    the surface stays and only its content moves. One route with other segments (a list and its
    detail, `/teacher/homework` → `/teacher/homework/:id`): on one pane it is deeper or
    back by the depth of the address, an item of equal depth fades through; beside the list only
    the detail pane fades (`detail`), the list stays; a side sheet is not a detail. The same
    holds for the detail column of a list inside one pane (`data-tb-detail`, Settings) and for
    one page on two routes of a section (`help` → `help/:topic`): the first choice and every
    later one fade the detail only (414.3); on compact they stay deeper or back. *Ours*: the
    duration of each part and the 30 dp. Reduced motion keeps only the fades (**M3**). The bars
    show only their live new state (the old snapshot is hidden): one indicator, and it grows from
    its middle during the transition. Nothing moves on the first load and when only the query
    changes (a tab, a filter) — except a page that keeps the choice of its detail in the query
    and marks it `data-tb-detail-params` (Materials: `course`, `tab`): beside the list that
    change fades the detail. The pointer does not hit the page during a transition, so the
    hover layer of the rail and of `tb-nav-menu` waits it out (`transition-delay`) instead of
    vanishing and coming back. Browsers without view transitions swap the page.
    The parts get their `view-transition-name` only while `<html data-tb-page>` is set: a named
    element is a stacking context, and a sheet drawn inside the content sank under its scrim.
  - No transition or animation is timed by hand (`200ms`, `ease`, `cubic-bezier`): only the spring
    tokens and, for page transitions, the M3 easing and duration tokens; loops (`infinite`) are
    the exception. `design-rules.spec.ts` checks it outside
    `core/theme/` and `_tokens.scss`.
  - `prefers-reduced-motion: reduce` disables transitions and animations (the loading indicator
    holds its initial SoftBurst shape, without rotation or pulsing); pages keep a short fade.
- **Frame sizes** in **px**, so a large font grows text, not frames: content up to
  `--tb-content-max` (1440 px); short pages (not found) `--tb-content-narrow` (56 rem); form fields
  `tb-form--narrow` (26 rem); top strip 80 px (compact top app bar 64 px), bottom bar 64 px, rail
  96 / 280 px.

## 2. Colour

Gallery: [`/gallery/colour`](../frontend/src/app/features/gallery/colour/) — every role in both
themes, severities, the colours of students.

- **Only roles `--p-md-*`** in styles. Never `--p-surface-N`, `--p-<colour>-N` palettes, Aura tokens
  (`--p-primary-color`, `--p-text-*`, `--p-content-*`, `--p-highlight-*`) or opacity for dimming:
  muted text is on-surface-variant; 38 % only for disabled controls.
- **Scheme from the portal colour** (seed, ADR-0034): a preset palette or a custom `#rrggbb` →
  shades 50–950 (PrimeNG primary palette, `updatePrimaryPalette`, `palette()`); shade 500 seeds the
  M3 dynamic scheme of `@material/material-color-utilities` — **Fidelity** (default), Tonal Spot,
  Vibrant, Expressive, Neutral, Monochrome, Content, Rainbow or Fruit Salad (MCU spec 2025 for
  Neutral, Tonal Spot, Vibrant, Expressive; spec 2021 for the rest). M3E component patterns do not
  require the Expressive colour variant. All roles of both themes and the neutral palette (tones
  99…10 as shades 0–950) come from it (`color-engine.ts`) and are pushed via `updatePreset`; no
  `oklch(from …)` in CSS. **Computed once, not at every start** (stage 376): the roles of the
  default appearance and of the label colours are generated constants (`generated-colors.ts`,
  `npm run colors`); any other appearance is computed the first time on a device — the library is
  loaded with `import()` — and kept as the device setting `tb.scheme`, keyed by the seed, scheme,
  contrast and the stamp of the engine; the settings preview loads the library with their screen.
  Applied on load and when colour, scheme or contrast is saved. Contrast
  Reduced / Standard / Increased / Maximum = MCU −1 / 0 / 0.5 / 1; Standard is the default; numbers
  never appear in the UI.
- **Contrast is guaranteed by tone** (ADR-0023), also at Reduced, after MCU: primary, error,
  success, warning ≥ 4.5:1 against their on-colour, page, card and list tiles; secondary, tertiary,
  on-surface-variant ≥ 4.5:1 on every surface; every on-*-container ≥ 4.5:1 on its container;
  inverse-primary on inverse-surface. A role short of it is moved along its hue (`readable`). Text
  ≥ 4.5:1, outlines and focus rings ≥ 3:1. All preset palettes and sample colours are tested in
  both themes. The custom-colour check reports darkening and warns when primary is close to error
  (OKLab ΔE×100 < 12).
- **Custom roles:** success and warning are **M3** custom colours (`customColor`): Aura green 500 /
  amber 500 harmonized with the seed, tones 40 / 100 / 90 / 10 (dark 80 / 20 / 30 / 90). Error is
  the M3 error palette. No info role — info uses tertiary.
- **Status = severity = role.** The map status → severity lives in the module's `*-labels.ts`;
  tags, calendar and widgets take it from there:

  | Meaning | severity | Container |
  |---|---|---|
  | main state («Запланировано», «Выдано») | `primary` | primary-container |
  | neutral («В архиве», «Отключён», «Не отмечено») | `secondary` | secondary-container |
  | success («Проведено», «Принято», «Оплачено») | `success` | success-container |
  | waits for action / warning («Пропуск», «На проверке», «Ждёт ответа») | `warn` | warning-container |
  | error, debt, cancellation («На доработке», «Отменено учеником») | `danger` | error-container |
  | info, hint | `info` | tertiary-container |

  A status grid (the homework journal, 339.2) uses the same roles as 48 dp button cells: success,
  warning and error containers; a waiting cell is `surface container` with `on surface variant`;
  an empty cell has no fill and a dashed `outline variant` (*ours*, M3 has no status grid).

- **Messages and badges:** `p-message` — role container, no border or shadow, Body Medium.
  Tags of one object (status + «Просрочено») go in a wrapping row, never a column (*ours*).
  `p-badge` — error by default, `warn`, calm counter `secondary`; a badge on an icon has no outline
  and sits inside the 40 px button, its start at the icon's middle, 4 px from the top (**M3**). The
  **M3** large badge (`tb-nav-badge`: error / on-error, 16 dp pill, «999+» at most) counts things to
  do on a navigation item.
- **Surfaces** (*ours* unless marked): window and navigation — surface-container; page content —
  `surface`, in panes (dark: panes surface-container-low); cards, menus, dropdowns —
  surface-container-lowest (light) / surface-container (dark), `--tb-card` in component styles; list
  tile `--tb-list-item` — surface-container (light) / surface-container-high (dark). **Dialogs**
  (**M3**, ADR-0044) — surface-container-high in both themes: inside a dialog `--tb-card` is the
  dialog's colour and list tiles are surface-container-lowest (`color-scheme.spec.ts`);
  surface-container-highest is used only by fields. The top bar keeps its tone when the page
  scrolls. Scrim 32 % in both themes.
- **Colours of students and groups** (`core/theme/label-colors.ts`): **M3** static colours — ten
  reference colours (Tailwind 500, red 600; hues about 30° apart), each giving `label-<c>`,
  `on-label-<c>`, `label-<c>-container`, `on-label-<c>-container` of both themes from its Fidelity
  scheme (2025 spec), plus its surface containers lowest / low / high and on-surface(-variant)
  (`--p-md-label-<c>-surface-*`; no `--tb-*` alias while nothing reads them). *Ours:* not harmonized with the
  portal colour; on-roles moved along the hue to 4.5:1; containers at least ΔE×100 10 apart and the
  colour role 3:1 on list and dialog surfaces (`label-colors.spec.ts`). `data-tb-label="<c>"` (or
  `tb-label--<c>`) brings `--tb-label`, `--tb-label-container`,
  `--tb-on-label-container`. Teacher only, looked up by id (`TeacherColors`): avatars and group
  icons take the label container and its on-role, a photo keeps its image with a 2 px colour ring;
  chips of member multiselects take the container (`tbChipColors`); rows keep the neutral surface.
  Dialogs pick the colour in a select «Цвет» with a 20 px swatch («Без цвета» — an outlined empty
  circle). The calendar use is in [`screens.md`](screens.md#schedule-teacher).
- **System bars** (`core/theme/system-bars.ts`): `<meta name="theme-color">` carries the top
  bar's colour for the status bar — light surface-container, dark surface (on a phone page of
  panes: `surface`). The manifest's `theme_color` and `background_color` are the bottom bar's
  surface-container of the current theme: the installed app (Chrome 153+) paints the navigation
  bar with `theme_color` and rereads it only when it updates the app, so a theme change reaches it
  later (stage 336.1). In the browser the meta tag cannot colour the Android navigation (gesture)
  bar apart, so the app is **edge-to-edge** (*ours*, stage 327.3):
  `viewport-fit=cover` lets Chrome 135+ on Android draw the page under the gesture bar (older
  versions and other browsers keep the inset at 0 and nothing changes); the bottom bar's
  surface-container fills that area. Everything fixed at the bottom adds
  `env(safe-area-inset-bottom)`, the shell adds the left and right insets (landscape cutout).
- **Themes:** «Светлая», «Тёмная», «Как в системе», stored on the device; a class on `<html>`.
  Chosen in «Мой аккаунт» → «Оформление» as a connected button group with `light_mode` /
  `dark_mode` / `brightness_auto`.

## 3. Typography

Gallery: [`/gallery/typography`](../frontend/src/app/features/gallery/typography/) — every role
with its value and tracking, Markdown.

- Google Sans variable (400–700) with its grade axis, bundled from
  `@fontsource-variable/google-sans/grad.css` (no CDN); dark theme: text grade −25 like the icons
  (**M3**, ADR-0070); no optical-size axis (17–18 only in this font). Monospace
  `var(--tb-font-mono)`.
- Roles with the shorthand `font: var(--tb-type-<role>)` plus, in the same rule,
  `letter-spacing: var(--tb-tracking-<role>)` — every role, emphasized ones too
  (`--tb-tracking-<role>-emphasized`). Values from **M3** in rem (sp / 16): display, headline and
  title large 0; title M 0.2 (emphasized 0.15), title S and label L 0.1, body L 0.5, body M 0.2,
  body S 0.4, label M/S 0.5. The `font` shorthand resets no tracking, so a role without the pair
  inherits its parent's (stage 457.2: everything had Body Large's 0.5 px). The pair is written
  out, not a SCSS mixin, so that the same form works in `.scss` and in component `styles`
  strings; `scripts/tracking.mjs` (`npm run lint`) fails on a role without its tracking, a
  deliberate other value takes `/* tracking-ok: reason */` in the rule. Page text is Body Large
  (`:root`). No caps overlines — M3 has no overline role: a small label is Label M/L,
  on-surface-variant, sentence case (457.4). Money and figures (`.tb-amount`, `.tb-figure__value`)
  take `tabular-nums` from one rule in `_home.scss`. The scale has Display S and Headline L besides
  the roles below.
- Page title — Headline Medium emphasized (phone: Headline Small emphasized); card and pane section
  title — Title Large emphasized (on a pane Title Medium emphasized, §7); dialog title — Headline
  Small emphasized; subtitles — Title Medium; field labels, buttons, menu items, options — Label
  Large; tooltip, `small`, details — Body Small.
- **Emphasized roles** (**M3E**, ADR-0044) — `--tb-type-<role>-emphasized`: same size and line,
  heavier. Display S, Headline M/S, Title L — 500; Title M/S, Label L/M — Bold 700 (Headline L and
  Label S have no emphasized token: nothing uses them, `scripts/tokens.mjs`). Weights are
  400 and 500, and 700 only through those tokens (never a bare `font-weight: 600/700`). Emphasized
  marks the exception (titles, the hero time, the active navigation label, selected items).
- Wrap between words (`overflow-wrap: break-word`); `anywhere` only for codes, URLs, paths, env
  names and table cells. Empty-state titles have no trailing full stop.
- Dates, plurals and numbers — glossary (`CountPipe`, non-breaking space between number and unit).

## 4. Icons

Gallery: [`/gallery/icons`](../frontend/src/app/features/gallery/icons/).

Material Symbols Rounded (ADR-0046), weight 400, outlined (`'FILL' 0`); filled (`tb-i--filled`) only
for the active navigation item and checked states.

- **Markup:** `<i class="tb-i tb-i-<name>" aria-hidden="true"></i>`; `icon="tb-i tb-i-<name>"` on
  `p-button`; `icon="tb-i-<name>"` on `tb-empty-state`. The class names the symbol
  (`tb-i-calendar_month`) and is always written whole: `npm run icons` finds the classes in `src/`
  and builds the subset font `core/theme/symbols.woff2` with the map `core/theme/icons.scss`. In
  generated content — `@include icon-font; @include glyph('tb-i-<name>')`.
- **Sizes:** 24 px (lists, navigation, icon buttons — **M3**), 20 px in labelled buttons (**M3E**
  small), 18 px in chips; `--tb-icon-opsz` follows the size. Dark theme: grade −25, icons and text (ADR-0070).
- A glyph is a private code point with an empty alternative text: nothing shows before the font
  loads and screen readers skip it; the meaning is in the label or the tooltip.
- **PrimeNG's own icons** are SVG components: `npm run icons` also writes our symbols as masks
  (`core/theme/prime-icons.scss`, map `PRIME` in the script) and `styles/_icons.scss` masks the
  box —
  select `arrow_drop_down` / `_up`, «×» of dialogs, drawers, toasts and chips `close`, date picker
  `calendar_month`, `chevron_left` / `_right`, number steps and time `keyboard_arrow_up` / `_down`,
  checkbox `check` / `remove`, paginator `first_page` / `chevron_*` / `last_page`, sorting
  `unfold_more` / `arrow_upward` / `arrow_downward`, toast and message `info` / `warning` / `error`
  / `check`, busy `progress_activity`, filters `search`. 24 px; 20 in number steps, 18 in the
  checkbox and the sort mark. A new component showing another PrimeNG icon adds it to `PRIME`.
- **One meaning — one symbol:**

  | Meaning | Symbol |
  |---|---|
  | Home | `home` |
  | Schedule, lesson date | `calendar_month` |
  | New lesson | `calendar_add_on` |
  | Lesson request waiting | `event_upcoming` |
  | Time, deadline soon | `schedule` |
  | Repetition, retry, return for rework, re-invite | `replay` |
  | Off time; dark theme | `dark_mode` |
  | Homework, assignment | `assignment` |
  | Review | `rate_review` |
  | Textbook / workbook | `menu_book` / `stylus_note` |
  | Board | `co_present` |
  | External board, external link | `open_in_new` |
  | Open (go to the page) | `arrow_outward` |
  | Students / add a student / remove from the lesson | `group` / `person_add` / `person_remove` |
  | Me (user button without a photo) | `account_circle` |
  | Account | `badge` |
  | Calls, camera | `videocam` / `videocam_off` |
  | Microphone | `mic` / `mic_off` |
  | End the call / share the screen | `call_end` / `present_to_all` |
  | Back to the tab (floating call) | `open_in_full` |
  | Weak connection | `network_wifi_1_bar` |
  | Statistics, reports | `bar_chart` |
  | Billing / receipt | `account_balance_wallet` / `receipt_long` |
  | Notifications / inbox, nothing new | `notifications` / `inbox` |
  | Send, broadcast, Telegram | `send` |
  | VK, messengers, answers / MAX | `forum` / `chat` |
  | AI assistant / AI draft / prompt library | `auto_awesome` / `edit_document` / `bookmark` |
  | Settings / help / language | `settings` / `help` / `translate` |
  | Theme light / dark / system | `light_mode` / `dark_mode` / `brightness_auto` |
  | Palette | `palette` |
  | Photo / picture / PDF / other file | `photo_camera` / `image` / `picture_as_pdf` / `draft` |
  | Attach / upload / download | `attach_file` / `upload` / `download` |
  | Copy / link, connect Google | `content_copy` / `link` |
  | Backups, database | `database` |
  | Google Drive / upload to Drive | `cloud` / `cloud_upload` |
  | Restore, history | `history` |
  | Admin: status / log / events | `dns` / `list_alt` / `sync` |
  | Set in Docker / set in .env, locked | `deployed_code` / `lock` |
  | Archive / block | `inventory_2` / `block` |
  | Not found | `explore` |
  | Add / edit / delete | `add` / `edit` / `delete` |
  | Close, remove, unbind | `close` |
  | Cancel a lesson / stop following repeats | `cancel` / `stop_circle` |
  | Undo, withdraw / save | `undo` / `save` |
  | Done, chosen / accepted, completed | `check` / `check_circle` |
  | Not done yet (checklist) | `radio_button_unchecked` |
  | Error / warning | `error` / `warning` |
  | Search / filter / refresh | `search` / `filter_list` / `refresh` |
  | Sign in / out | `login` / `logout` |
  | Show / hide the password; preview as the student | `visibility` / `visibility_off` |
  | More: menu / navigation | `more_vert` / `more_horiz` |
  | Back / forward | `arrow_back` / `arrow_forward` |
  | Expand / collapse / go into | `expand_more` / `expand_less` / `chevron_right` |
  | Lesson outcome «Итог» | `fact_check` |
  | Busy | `progress_activity` + `tb-i--spin` |

## Part B — Frame and pages

## 5. Window sizes

**M3** breakpoints (600 / 840 / 1200 / 1600 px, ADR-0048) as em ranges, the same in CSS and
`mobile.ts` (`BREAKPOINT_QUERIES`, `injectWindowSize()`, `injectMobile()`), no gaps, no others:

| Window | Query | Navigation | Panes | «Создать» (teacher) |
|---|---|---|---|---|
| compact (phone) | `width < 37.5em` | bottom bar, ☰ → modal rail | 1 | extended FAB above the bar |
| medium | `37.5em <= width < 52.5em` | collapsed rail 96 px | 1 | FAB atop the rail |
| expanded | `52.5em <= width < 75em` | collapsed rail 96 px | 2: fixed 360 + flexible | FAB atop the rail |
| large | `75em <= width < 100em` | collapsed rail 96 px (*ours*) | 2: fixed 412 + flexible | FAB atop the rail |
| extra-large | `width >= 100em` | expanded rail 280 px | 2–3: 412 + flexible + sheet ≤ 400 | small extended FAB atop the rail |

- Below 30em height the top bar is not sticky. At 200 % font the layout moves to rail / phone
  without horizontal scroll.
- Narrow table cells next to the rail on medium and expanded (`37.5em <= width < 75em`); the main
  list column keeps 13rem from large.

## 6. Navigation

- **Regions** (**M3**): the window and the navigation (rail, top bar, bottom bar) are
  surface-container; page content lives on `surface` in panes. Region roles are the same at every
  width.
- **Rail** (`side-nav.ts`): brand · «Создать» (teacher) · destinations · spacer · bottom group
  (teacher «Настройки», everyone «Справка»). From medium it runs the full window height (sticky,
  `z-index` 1001 so the «Создать» list paints over the page); its brand stands in the row of the top
  strip, which starts where the rail ends (`--tb-rail-width`, *ours*).
  - Brand: the portal logo (`tb-portal-logo round`) and name, plain text, not a link (**M3**: a logo
    in the rail must not look like an action); expanded rail 28 px logo + name in Title Large
    emphasized, wrapping; collapsed rail the 40 px logo, name `tb-sr-only` (*ours*).
  - Collapsed item (**M3E**): 56×32 pill indicator, secondary-container, moving on
    `--tb-spring-fast-spatial`, label under the icon. Expanded item: the target spans the rail,
    the 56 px pill hugs icon + label (16 dp before and after, 8 dp between), items 56 px, 4 px gap,
    on-secondary-container, Label Large.
  - Active item (**M3E**): label in secondary and Label Medium emphasized, icon
    on-secondary-container and filled (`'FILL' 1` on `--tb-spring-fast-effects`); inactive labels
    on-surface-variant, Label Medium. Icons 24 px. Labels are never truncated: a larger font wraps
    them with hyphens.
- **«Создать»** (`core/layout/create-menu.ts`, ADR-0048): the teacher's one create action, under the
  brand (none for student and admin, none in the rail on compact). Small extended FAB in the
  expanded rail (56 px, corner large, 16/8/16, Title Medium), FAB 56 px in the collapsed rail
  (**M3**: collapsed rail → FAB, expanded → extended FAB); elevation 0 inside the rail,
  primary-container; 16 px to the destinations (*ours*). It opens `tb-fab-menu` (§7) with seven
  items — Занятие, Задание, Оплата, Ученик, Доска, Учебник, Сообщение — the current section's item
  first. *Ours, against M3:* seven items (M3: up to six — «Доска» and «Учебник» are two kinds of one
  section) and one global entry point on a rail (M3 keeps FAB menus off rails). An item opens
  `/teacher/<section>?create=<kind>`; the section opens its form via `openOnCreate()`
  (`core/routing/create-param.ts`) and drops the parameter with `replaceUrl`. «Сообщение» is a
  `button` item that opens the broadcast dialog over the current page (`NewMessageState`,
  `NEW_MESSAGE_DIALOG`, focus back on the FAB). From 600 px it is the screen's only FAB: a section
  renders its `tb-page-fab` only on compact. Actions «Создать» does not make keep their header
  button at every width.
- **Bottom bar** (compact, **M3E** flexible navigation bar): five destinations of the role
  (`BAR_ITEMS` in `shell.ts`, **M3**: 3–5), no «Ещё»; 64 px surface-container, no top border, item
  padding 4 px, 4 px icon → label; indicator and active item as the rail. Its background extends
  under the gesture bar: the content keeps 64 px, `padding-bottom: env(safe-area-inset-bottom)`
  grows the bar (*ours*, see «System bars»). The other destinations
  and the rail's bottom group are in the **modal expanded rail** under ☰ (**M3E**: more than five
  destinations): `p-drawer` + `tbModalDrawer` on the start edge, scrim 32 %, closed by Esc, the
  scrim, a destination or its `menu_open` button «Закрыть»; focus back to ☰; surface-container,
  elevation 2, 16 dp trailing corners (**M3E**), 280 px wide (*ours*; **M3** 220–360); items as
  wide as their label, ≥ 64 px (`minmax(64px, auto)`). Destinations per role:
  [`screens.md`](screens.md#frame-by-role).
- **Top bar** (sticky, no divider): from medium the **top strip** — 80 px (*ours*), the global
  search in the middle (teacher), the bell at the end; on compact the **M3 small top
  app bar** — 64 dp: ☰ («Разделы», `aria-haspopup="dialog"`), the section title in Title Large on
  one line (not a heading: the h1 stays in `tb-page-header`), search icon (teacher), the page's own
  icon actions (a page may add some; the bell is never replaced), bell. There
  is no user button (330.1): the account is a navigation item.
- **«Аккаунт»** — the last item of the rail's bottom group (after «Настройки», «Справка») and of
  the ☰ drawer, for every role: a 24 px `tb-avatar` (photo or initials) in place of the icon, the
  user's name as the label (two lines at most in the 96 px rail, never hyphenated; «Аккаунт» while
  the name is unknown), accessible name «Аккаунт: <имя>». It leads to
  `/teacher/settings/account`, `/cabinet/account` or `/admin/account`; active as any item
  (`NavItem.account`; `except` keeps the teacher's «Настройки» from lighting up with it). Theme,
  language and «Выйти» live in «Мой аккаунт» (section «Оформление», `tb-segment-group`).
- **Global search** (`core/search/global-search-view.ts`, teacher): in the top strip the **M3**
  docked search bar (as `tb-search-field`, §9, with the hint chip «Ctrl K» / «⌘ K») and under it the
  search view — a surface-container dropdown, 28 px corners (*ours*), results grouped «Ученики ·
  Группы · Задания · Доски · Учебники» (up to 5 each, «Ещё N»); states: hint, loading, no results,
  group failed. ARIA combobox + listbox (`aria-activedescendant`); ↑ ↓, Enter, Esc. **Ctrl K / ⌘ K**
  focuses the bar. Compact: the top bar's search icon opens a **full-screen search view** with
  «back»; focus returns to the icon.
- **Tabs** `tb-tabs` (**M3** primary tabs, every tab bar): no container, 48 dp, Title Small,
  label primary when active, a 3 dp primary indicator with 3 dp rounded top corners as wide as the
  label — one per bar (`::after` of the tab list, placed under the active `tb-tab-label` by
  `shared/ui/tab-indicator.ts`), one 1 dp outline-variant divider under the bar; an optional
  20 dp icon before the label. Tabs keep the width of their label from the start edge and scroll
  (**M3** scrollable tabs, sketches 11, 21); `tb-tabs--fixed` — two or three short labels that
  share the width (**M3** fixed tabs), as the bell's «Входящие · Отправленные» and the editor on a
  phone. The state layer (hover 8 %, keyboard focus 10 %) and the press ripple are clipped to the
  tab's pill shape (*ours*: **M3** gives tabs no shape token); hover only where a pointer hovers,
  focus only on `:focus-visible`, so a tap leaves no dark layer on a phone. The tab is in the
  address (`?tab=`), the default one left out.

## 7. Panes and page anatomy

Gallery: [`/gallery/frame`](../frontend/src/app/features/gallery/frame/).

- **Panes** (`shared/ui/panes.ts`, **M3** canonical layouts): `tb-panes` holds `tb-pane`s of kind
  `fixed` (360 dp on expanded, 412 dp from large — **M3**), `flexible` (the rest, at least one) or
  `sheet` (standard side sheet ≤ 400 dp — **M3**). Every pane, side sheets and supporting panes
  too, is one tone with the same lists (M3 allows surface-container-low for a side sheet; one tone —
  *ours*, 0.57.0). A pane is a `surface` sheet with 28 dp corners on the window, 24 dp inner padding (16 on compact) (*ours*); 24 dp
  between panes, 24 dp at the trailing edge and bottom, 16 dp at the sides on compact (**M3**). From
  expanded panes stand side by side and each scrolls on its own; below they follow one another and
  the window scrolls. Focus order = template order = visual order; `label` makes a pane a named
  region. The shell drops its content padding for a page of panes.
- **Drag handle** (`shared/ui/pane-handle.ts`, **M3** DragHandle): `tb-pane kind="fixed"`
  or `kind="sheet"` with `resizeKey="<page>"` gets a handle in the spacer on its flexible side while
  the panes stand side by side (from expanded; none in `single`); a resizable sheet drops its 400 dp
  cap (360 dp up to half the panes, as a fixed pane). The docked notifications sheet (extra-large)
  has the same handle in the page's trailing margin; the page beside it gives way (`beside`). Look: 4×48 dp, full corners;
  pressed and dragged 12×52 dp, corner medium, morph on `--tb-spring-standard-fast-spatial`
  (no overshoot, ours: the bar must not bounce under a moving pane); outline-variant at rest,
  outline on hover, primary pressed and dragged, no tooltip; hit zone the 24 dp spacer plus 8 dp
  over each pane (*ours*). Limits (*ours*): from 360 dp, the flexible pane keeps
  360 dp, at most 50 % of the panes; CSS `clamp()` keeps them on window resize, the stored width
  stays. A drag writes `--tb-pane-width` once a frame (pointer capture, no change detection), the
  panes drop their motion, the page gets `col-resize`; a drop within 24 dp (*ours*) snaps to
  360 dp, 412 dp or the centred split (**M3**) on `--tb-spring-default-spatial`. Double click or
  Enter: default width ↔ last custom one (**M3** toggle); ←/→ 16 dp (*ours*, mirrored in RTL),
  Home/End to the limits; `role="separator"` with `aria-valuenow/min/max` in px. The width is
  kept in `localStorage` under `tb.pane-width.<userId>.<resizeKey>` (**M3** persistent resizing).
- **List-detail:** `injectListDetail(() => routeHasDetail)` — from expanded both panes; on compact
  and medium the list or the detail by the route, the detail with «back» (`tb-page-header [back]`).
  `tb-panes medium="two"` with `injectListDetail(open, 'two')` keeps both panes on medium at 50 %
  (Settings only, *ours*).
- **Pane scrolling** (*ours*, **M3** publishes no scrollbars): a pane is a clipped rounded shell
  (`overflow: clip`) with `tb-pane__scroll` inside, so the bar never sticks out past a corner; the
  bar is thin, its track keeps 16 px from the corners, the thumb is a rounded outline-variant bar
  (Firefox `scrollbar-width: thin`); dialogs, sheets and the search results the same.
  **Persistent heading** `[tbPaneHeader]` / `<ng-template tbPaneHeader>` (`PaneHeader`, registers
  with the enclosing `Pane`): the title, search, filters and save actions stay above the scroll with
  a fixed 16 px gap; no nested scroll list; without a pane it renders in place; compact keeps the
  window's scroll.
- **Phone page of panes** (*ours*): the pane has no surface and corners, the window and the top bar
  take `surface` (`SystemBars` the same), the pane's own 16 px are the side room; the bottom bar
  keeps surface-container. The gap under the top bar is one `--tb-top-gap`, 8 px (*ours*, M3
  compact: the bar has its own): the pane header and scroll area (`shared/ui/panes.ts`), a pane
  header that takes no room (`styles/_phone.scss`) and the shell content (`core/layout/shell.scss`)
  take it on top, 16 px at the sides and the bottom. From medium a page without panes takes the
  same 8 px; the pane sheets stand flush under the top strip (0, *ours*, 444.1: M3 publishes only
  the side margins and the spacer). On a phone a card stands on the 16 px margin with 16 px inside
  (**M3**), a card with a list or search too.
- **Page rhythm** (ADR-0068; screens move over in stages 442–448): one value per place.

  | Place | Value | Token | Source |
  |---|---|---|---|
  | Screen margin | 16 px compact, 24 px wider | `--tb-margin` | **M3** |
  | Section → section (page and pane) | 24 px | `--tb-gap-section` | *ours* |
  | Page header → first content (the parent's gap, 444.1) | 16 px | `--tb-gap-header` | *ours* |
  | Section title → its content, block → block in a section | 12 px | `--tb-gap-title` | *ours* |
  | Under the top bar | 8 px | `--tb-top-gap` | *ours* |
  | Inside a card surface (section card, setup and portal cards, preset card) | 20 px; 16 px compact | `--tb-surface-padding` | *ours* / **M3** |
  | A hint under a field or a list (indent from the card edge) | 20 px | `--tb-hint-indent` | *ours* |
  | Inside an element (title and supporting lines) | 2–4 px | `--tb-space-half`, `--tb-space-1` | *ours* |

- **One column inside a pane** (ADR-0021, ADR-0048): a pane is never narrower than 360 dp; inside it
  sections are stacked (`tb-stack`, or `tb-pane--stack` on the pane itself; 24 px apart, *ours*,
  445.1) by importance (what needs action first); running text at most
  66 ch; no card grids except the feeds named in [`screens.md`](screens.md), with a fixed column
  order that is also the reading order. Columns only inside one row of data (name — value, table
  columns, row buttons, filter fields).
- **Settings grid** (`tb-settings-grid`, *ours*, 448.9): every section of Settings (teacher and
  administrator, «Аккаунт» too) lays its cards in CSS columns: two while each gets 360 dp, else
  one; the cards flow down and the browser balances the columns by height; 24 px between cards
  and columns. A card never splits; cards that belong together go in one `tb-stack`.
- **No wrapping cards in a pane** (*ours*): inside `tb-pane` a `p-card` has no surface, corner or
  padding — the section title stands on the pane (Title Medium emphasized), its rows or blocks
  (`tb-list`, `tb-figures`) lie under it, 12 px apart; the list group's outer corner is 16 px. The
  one container left is the filled `tb-hero`. *Exception* `tb-section-card` (the assignment editor,
  sketch Elements): an **M3** outlined card — `surface-container-lowest`, 1 dp outline-variant, 20 dp
  corners (large-increased), 20 dp inside and the title (Title Medium emphasized) 12 px under the
  top; the cards of a form stand 16 px apart (*ours*).
- **Header** `tb-page-header`: «Назад» icon button on nested pages (tooltip = destination); h1; «?»
  help if the section has an article; a detail line; actions on the title line (56 px), the main one
  last. On a phone a section page hides its title (kept for screen readers; the top bar names the
  section) and «?»; nested pages keep «Назад» + title on one line; actions go under it, equal width.
  A title the teacher types (the assignment editor, `tb-page-header--one-line`) stays on one line
  cut with «…», the actions on its right at every width (a phone: «?» under ☰).
- **Sections** — a titled block (`p-card` h2, Title Large; Title Medium emphasized on a pane);
  section actions tonal in the title row (`tb-card-title__actions`). A section holding the page's
  only list gets a hidden `h2.tb-sr-only`. `tb-fold-card` exists but no page uses it.
- **Main action** — one per page: on compact the extended FAB `tb-page-fab` (icon + label,
  primary-container, shadow, always visible); from 600 px «Создать» or, when «Создать» does not make
  it, the last header action, filled. FAB only for create / record.
- **FAB menu** `tb-fab-menu` (**M3E**): the FAB «+» (56 px, primary-container) opens up to six pills
  (56 px, full corners, primary-container, Title Medium, 24 px icon, 24 px padding, 4 px apart,
  end-aligned) and turns into the round «Закрыть» (primary, at every width; the full corner is
  28 px, not 999 px, so the overshooting spring never dips to sharp corners). Motion: state
  layers; pressed, the
  corner morphs large → medium and the FAB shrinks to 96 % on `--tb-spring-fast-spatial` (hover:
  elevation 4); the icon turns 90°; items enter one after another and leave on an effects spring.
  Esc, a tap outside, focus leaving or an item close it; focus goes to the first item and back; ↓ ↑
  Home End move. In the rail (`variant` `rail` / `extended`) the list opens 8 px under the FAB,
  start-aligned (*ours*).
- **Key figures** `tb-figures`: one tonal block (`--tb-list-item`, corner 16), two columns, each a
  `tb-figure__label` (Label Small, sentence case) over `tb-figure__value` (Headline Small);
  `tb-figure--wide` spans both (*ours*). Name — value pairs: `tb-stats` / `tb-stat` (name left,
  number right, details below).
- **Hero** `tb-hero` — the filled primary-container card of the nearest lesson, the portal's one
  hero moment (*ours*); it carries only on-primary-container (links underlined). Layout:
  [`screens.md`](screens.md#nearest-lesson-hero).
- **Answer panel** (student task, *ours*, M3 allows a docked surface for the page's main input): an
  outlined container (corner 16, outline-variant, `--tb-card`), «Мой ответ» title, a text field, the
  attachment rows, assist chips «Фото тетради» / «Файл» and the filled «Сдать» at the end. On compact it is
  the phone bottom action bar (below), the field shrinks to two rows.
- **Phone bottom action bar** `.tb-bottom-actions` (sketch Elements; the compact assignment page and
  the student answer panel): sticky at the bottom of the page, `surface-container-low`, 28 dp top
  corners (the bottom sheet surface, **M3**), 12 / 16 px inside, 40 dp buttons; one button fills
  the row (*ours*).
- **Forms on a page** — buttons in `tb-form-actions` bottom right, full width on a phone; a form
  keeps a readable width (`tb-form--narrow`) unless it is a review or editor form.
- **Toolbar above a list** `tb-toolbar`: search first, filters and period after; it wraps.
- **Print** (*ours*, **M3** publishes no print layout; the period summary, 465.2): the shell hides
  its app bar, rail, bottom bar and sheets, `tb-panes` / `tb-pane` flow at full height without
  their corners and surface; a page marks screen-only parts `tb-no-print` (fields, buttons,
  editors) and paper-only ones `tb-print-only` (a heading, rendered Markdown) —
  `styles/_print.scss`, which also takes the light system colours `Canvas` / `CanvasText` and keeps
  a `p-card` whole.

## Part C — Components

## 8. Buttons

Gallery: [`/gallery/buttons`](../frontend/src/app/features/gallery/buttons/).

Variant = **weight**, colour = **one accent** (ADR-0045): filled is primary (the portal colour),
tonal is neutral secondary, red only destroys; green and amber are statuses, never buttons.
40 px pill (icon button 40×40, 48 px target), Label Large (14 / 20, set in the preset), 16 px
sides, 20 px icon (**M3E** small); icon buttons 24 px icon; shape morphs to 8 px while pressed.
Never `size="small"` (32 px is `tb-button-xs`), `success`, `warn`, `info`, `help`, `contrast`.
Outlined (**M3** medium emphasis: 1 dp outline, primary label, no container) only as
`variant="outlined"`, for the secondary action beside a page's filled main action — «Изменить» next to «Проверить N работ» (homework sketches, stages 339–342) — and for
«Сегодня» of the calendar; never a second outlined button in the same bar.

| Role | Variant | PrimeNG |
|---|---|---|
| Main page action / dialog confirm / login | filled primary | no severity |
| Secondary page or section action, section save | tonal | `severity="secondary"` |
| Secondary action beside the filled main action in a page header («Изменить») | outlined | `variant="outlined"` |
| «Отмена», «Скрыть», «Понятно», labelled row action | text | `[text]="true"` (+ `severity="secondary"` for «Отмена») |
| Header actions on a phone | — | the wide action stretches; an icon («⋮»), a text button and a split button keep their own size |
| Icon action (edit, link) | text, round, neutral, tooltip | `[text]="true" [rounded]="true" severity="secondary"` + `pTooltip` |
| Delete or unbind in a row (bin / «×», «Удалить» with a bin) | text red | `[text]="true" severity="danger"` |
| Confirm an irreversible action (in a dialog) | filled red | `severity="danger"` |

- **Red means destruction only.** «Пропуск», «Вернуть на доработку», «Отменить занятие…», «Отозвать
  запрос», «Вернуть как в .env» are tonal or text: the status they produce shows the meaning.
- **At most one filled button per page** outside dialogs — the FAB, or the page's main decision
  («Принять», «Сохранить и перезапустить», «Далее», «Войти»), always primary. «Подключиться» is
  tonal in rows, filled only in the hero.
- **«Отмена» means only "close without consequences"** — neutral text, never red. «Назад» is
  navigation. A window that only informs closes with «Закрыть».
- **Row actions:** at most three; labelled — text; icons — neutral round, red for delete.
- **Loading:** an action that sends a request shows `[loading]` (`shared/ui/busy.ts`); a submit is
  never disabled for invalid fields — only while the request runs. A button whose label changes
  («Отменить» / «Не приду») keeps its width (`tb-button-steady`).
- **Size XS** `tb-button-xs` (**M3E** ButtonXSmall): 32 px, full corners, 8 px pressed, 16 px
  sides, Label Large; the 48 px target is an invisible `::before` 8 px above and below (**M3**).
  Only a text button on a status line inside a row — «Позвать» of the teacher's Today (sketch
  «Сегодня — один урок»; the sketch's 12 px sides gave way to M3's 16).
- **Size M** `tb-button-m` (ADR-0045, **M3E** ButtonMedium): 56 px, full corners, 12 px pressed, 24
  px icon, 24 px sides, 8 px gap, Title Medium label (*ours*); split `tb-split--m` (trailing 56 px,
  26 px chevron, inner corners 4 px, 12 px pressed — *ours*). Only in the hero.
- **Connected button group** `tb-button-group--connected`, `p-selectbutton`, `tb-segment-group` —
  **toggles only** (a value, a view, a filter; **M3**: never when
  no button can be toggled): 40 dp, 2 dp gap (**M3** ConnectedButtonGroupSmall), inner corners 8 dp
  (4 dp pressed), outer full; unselected tonal (secondary-container), selected primary and fully
  round; no outline. `tb-segment-group` (`@shared/ui/segment-group`) is the list-view variant:
  `role="group"` with a name, `aria-pressed`, a count after the label, takes the whole width
  (*ours*). Examples: «Итог» of a lesson, a member's attendance, «На проверку · Активные · Готовые»,
  «Ученик · Группа», «Согласовать | Отклонить».
  **Outlined variant** (`tb-segment-group [outlined]`, **M3** segmented buttons, and the calendar
  views `tb-fc-segments` restyled to it; the homework list's «Списком · По ученикам» and
  «Активные · Черновики · Готовые», «Доски · Учебники» of Materials, «Неделя · Месяц · Список» of
  the calendar, sketch `.seg`): 40 dp, no gap, the
  whole group in one 1 dp `outline` border with a full pill outer shape and a 1 dp divider between
  buttons; the chosen button `secondary-container` with a leading 18 dp check (it replaces the
  button's own icon; `[checkmark]="false"` leaves it to the colour — the filter «Активные ·
  Черновики · Готовые», sketch), the others transparent, `on-surface`. A screen takes one variant for all
  its groups; the other screens keep the tonal one.
- **Standard button group** `tb-button-group` — actions side by side: an invisible container with
  separate buttons, 12 dp gap (**M3** ButtonGroupSmall.BetweenSpace); a pressed button morphs its
  shape; the neighbours' width change is not done (*ours*). Never a primary button in a connected
  group: it reads as «already selected». A dialog footer keeps its own 8 dp (§11). A decision pair
  of actions («Вернуть на доработку | Принять», «Проведено | Пропуск» under a past lesson, the
  student's «Перенести | Отменить» on a phone) is a standard group, not a connected one (**M3**:
  connected only when a button can be toggled); `tb-button-group--fill` spreads it across its
  surface in equal parts with 16 px sides (*ours*).
- **Split button** `tb-split` («Начать урок» | «Открыть в браузере»): 2 px gap, inner corners 4 px
  (8 px pressed, *ours*), trailing part 48 px with a 22 px chevron (**M3E** small); while its menu
  is open the trailing part is round and the chevron turns 180° on the standard fast spring. The
  arrow has only an `aria-label`, no tooltip (*ours*).
- **Stepper** `p-inputnumber.tb-stepper` (the points of a question, sketch 28; *ours* — M3
  publishes no stepper): «− N +» in one 40 dp pill with a 1 dp `outline`, 40 dp icon buttons, the
  value Label Large 600; the field stays a spinbutton (↑ / ↓ change it).
- **Drag handle** `.tb-drag-handle` (rows that reorder: quiz questions, options; *ours*): a 40 dp
  icon button with `drag_indicator` that CDK drag-drop uses as the handle; ↑ / ↓ on it move the row
  and keep the focus there, so dragging is never the only way.
- **Icon buttons:** tooltip = accessible name, with row context («Отменить занятие: Анна, 14:00»);
  help «?» names the article («Справка: Портал»); menu buttons have `aria-haspopup` +
  `aria-expanded` (`tbAttributes`).
- **Tooltip** = M3 plain tooltip: Inverse surface / Inverse on surface, Body Small, 4 dp corners,
  8 dp side padding, at least 24 dp high, no caret (**M3**). Placed centred **below** the element
  (M3: below in an app bar and on desktop) and flipped above by PrimeNG when there is no room,
  never to the side, kept inside the window (*ours*: one rule for the whole app). The default is
  set once in `@shared/ui/tooltip-defaults` (PrimeNG `Tooltip` has no global default; applied in
  `app.config.ts`), so `pTooltip` needs nothing extra. Max width 240 px (*ours*; M3 gives none).
  Shown on hover and focus, on a phone by long press.

## 9. Fields

Gallery: [`/gallery/fields`](../frontend/src/app/features/gallery/fields/) (chips:
`fields/chips.ts`).

- **M3 filled text field, 56 px, is the only field style** (ADR-0050) for every control of a
  `.tb-field`: native `input` / `textarea` (`pInputText`, `pTextarea`), `p-select`, `p-multiselect`,
  `p-datepicker`, `p-inputnumber`, `p-password`, `p-autocomplete`, `tb-member-picker`. The rules are
  the global `.tb-field` block of `styles/_fields.scss`; no feature picks a variant (**M3**:
  variants are never mixed in one area). Not `.tb-field`, so not filled: the search field, `p-selectbutton`,
  chips, checkboxes, toolbar controls outside forms.
- **Markup:** the `label` first, then the control (or a `tb-copy-row` / `tb-inline` row whose first
  child is the control), then the optional supporting text. Every field has a visible label (filters
  too); a field with its own header (`tb-field__header`) keeps the label above.

  ```html
  <div class="tb-field">
    <label for="field-id">Label from the dictionary</label>
    <input pInputText id="field-id" formControlName="field" />
    <small class="tb-hint">Optional supporting text</small>
  </div>
  ```

- **M3:** container surface-container-highest, 4 px top corners, square bottom, 16 px sides; empty
  and unfocused — the label in Body Large 16 px from the top; focused or populated — Body Small 8 px
  from the top (textareas too); active indicator 1 px, 2 px primary on focus; error — label,
  indicator and caret in error, supporting text in error 4 px below; disabled — container 4 %, the
  rest 38 % on-surface; hover 8 % state layer.
- *Ours:* the indicator is on-surface (M3: on-surface-variant, too weak on a dialog) and drawn as an
  inset shadow so nothing shifts; the fill differs from dialog, card or pane by only 1.05–1.4:1, so
  the indicator (11–17:1) tells the field apart; the placeholder shows only while the label is
  small; "populated" comes from PrimeNG state classes (`p-filled`, `p-inputwrapper-filled`, a select
  label that is not `p-placeholder`); a native control shows the 24 px error icon at its end when
  `aria-invalid` / `p-invalid`, a composite one keeps its arrow; a textarea's label has the fill, so
  scrolled text never runs under it; PrimeNG form tokens are overridden on `.tb-field`, the global
  `inputVariant: 'filled'` is not used (it would also fill search and toolbar controls).
- **Required:** `*` after the label + `aria-required` (`tb-field--required`); optional unmarked.
- **Errors:** `<form tbFieldErrors>` (`shared/ui/field-errors.ts`) shows the text under the field
  (Body Small, error, replacing the hint), sets `aria-invalid` / `aria-describedby`, maps server
  codes (`login.taken`) to their field; a submit with errors shows all and focuses the first.
- **Search field** `tb-search-field` (`@shared/ui`, a form control) — the **M3** docked search bar:
  56 px filled pill without outline (focus is the state layer), the magnifier and «×» «Очистить
  поиск» (while there is text; Esc clears) centred in round ends (4 + 48 + 4), text from 56 px; the
  browser's own clear button is hidden; it takes the full width of its pane or card and «×» never
  resizes it (*ours*). A dropdown filter is the same pill, 48 px, named «Поиск».
- **Copy field** `tb-copy-field` (`@shared/ui`) — a read-only field (a link, an address, a code with
  `mono`) with a round 40 px «Копировать» icon button centred on the 56 px field (*ours*); a
  snackbar confirms the copy.
- **Markdown field** `tb-markdown-field` (`@shared/ui`; the assignment text, the lesson plan) —
  the label with the connected «Текст · Просмотр» (`p-selectbutton`) beside it, the text area or
  the preview (`tb-markdown`), the hint ending with what Markdown can do; the preview keeps the
  height of the text area, so switching never moves the page (*ours*). Its own `tbFieldErrors`
  shows the errors of its control.
- **Typed entry** (dates and times, **M3**, ADR-0067): every date and time field takes typing;
  the parser (`shared/dates`) accepts dots, slashes, dashes and spaces, a leading 0 or none, a 2-
  or 4-digit year; times «14:30», «1430», «14.30», «14 30», «9» → 09:00. No input masks; the value
  is formatted only on Enter or leaving the field, unparsed text stays and gets a field error. The
  trailing icon button is the only way into the picker and a separate tab stop. *Ours:* the format
  («ДД.ММ.ГГГГ», «ЧЧ:ММ») is the placeholder, shown while the label is small; no clear button.
- **Date** `tb-date-field` (`@shared/ui`, value `Date`, `minDate` / `maxDate`, a month mode) — the
  filled field with a trailing `calendar_month` icon button «Выбрать дату».
  - **Modal date picker** (**M3**) on every window size, the same shell as the time picker
    (430.1, user choice, ADR-0067: one picker pattern for date and time; M3 recommends docked
    from medium and full screen on compact): `tb-dialog kind="alert"` — a dialog over the scrim,
    centred, CornerExtraLarge, `--tb-elevation-3`, the enter / leave motion of dialogs (§1
    «Motion»); a click on the scrim, Esc or «Отмена» close without change, «ОК» keeps the picked
    date (picking a day or a month only marks it).
    **M3:** container `surface-container-high`, width 360 dp (not scaled with the window); the
    supporting text «Выберите дату» / «Выберите месяц» on-surface-variant over the headline — the
    picked date («пн, 17 авг.», a month field «август 2026 г.») on-surface — and a divider
    outline-variant; days 40 dp round (`DateContainer*`), on-surface; today 1 dp primary outline
    and primary text; selected primary / on-primary; outside-month days on-surface-variant;
    header month and year menu buttons, each with previous / next icon buttons
    (on-surface-variant); the month or year list **replaces** the grid; weekdays on-surface, not
    focusable; hover 8 %, focus and pressed 10 % state layers; disabled days 38 % on-surface;
    «Отмена» / «ОК» text buttons (primary) at the end.
  - *Ours* (M3 publishes no date picker measurements and no picker type roles): 12 dp around the
    day grid, 24 dp to the supporting text, the headline and the actions; on a phone narrower than
    376 px the dialog keeps 8 px from the window edges and the 7 grid columns share the width
    (below 48 dp); no edit icon — typing stays in the field itself; type — supporting text Label
    Medium (as the time picker's headline), the picked date Headline Large, menu buttons and list
    items Label Large, weekdays and days Body Large. Rows 48 dp: header ‹ month ▾ › ‹ year ▾ ›
    (icon buttons 40 dp in 48 dp targets, the two menu buttons share the rest; the month is
    short, «сент.»), weekdays, days in 48 dp cells; a divider outline-variant under the header
    while a list is open. Lists: the 12 months, the years from `minDate` (or this year − 10) to
    `maxDate` (or + 10), 48 dp items, opened at the selected one; the selected item and a pressed
    menu button are **primary** / on-primary (user choice, 424.2). The picker body is a group
    named by the field's label. The day grid is PrimeNG `p-datepicker [inline]` with its header
    hidden; our header shows a month through `defaultDate`, paging in the grid comes back through
    `onMonthChange`. The month mode (monthly report) has no grid: the year header and the month
    list.
  - **Keyboard** (**M3**): the picker opens on the selected day (or today); arrows move by a day,
    Page Up/Down a month, Shift+Page Up/Down a year, Home/End the first and last day, Shift+M /
    Shift+Y open the month and year lists, Enter picks, Esc closes without change; focus returns
    to the icon button. The previous / next tooltips name their keys («Следующий месяц (Page
    Down)»).
  - **Screen readers** (**M3**): the grid is `role="grid"`, weekdays column headers (full name in
    `abbr`, *ours*); each day is named by its full date («понедельник, 17 августа 2026 г.»); the
    menu buttons say what they choose and the current value, with `aria-expanded`.
  - Motion (*ours*): the list ↔ grid swap fades on fast effects; the menu button arrow turns on
    `--tb-spring-standard-fast-spatial` (no bounce, user choice, 424.2).
- **Time** `tb-time-field` (`@shared/ui`, value `HH:mm`, input `step` 5 or 15) — the filled field
  with a trailing `schedule` icon button «Выбрать время» that opens `tb-time-picker`, the **M3**
  modal time picker, 24-hour (no AM/PM).
  - **M3:** a dialog over the scrim, container `surface-container-high`, CornerExtraLarge
    (`--tb-shape-xl`), elevation level 3 (`--tb-elevation-3`), 24 dp padding, headline
    left-aligned on-surface-variant («Выберите время» / «Введите время»). The lower left icon button
    (on-surface-variant, `keyboard` «Ввести время с клавиатуры» / `schedule` «Выбрать время на
    циферблате») switches the views; «Отмена» / «ОК» text buttons (primary) at the end.
  - **Dial view (M3):** hour and minute selectors 114×80 dp vertical (96×80 dp horizontal),
    CornerSmall (`--tb-shape-sm`), `surface-container-highest` / on-surface, the selected one
    `primary-container` / on-primary-container (M3 sets this colour, so not primary), separator
    «:» on-surface; dial 256 dp round `surface-container-highest`, labels on-surface, the selected
    one on-primary; handle 48 dp, centre 8 dp and track 2 dp, all primary; hours 0–11 on the outer
    ring, 12–23 on the inner; targets 48×48 dp; screen readers hear «9 часов из 24» / «30 минут из
    60».
  - **Input view (M3):** hour and minute fields 96×72 dp, CornerSmall, `surface-container-highest`
    / on-surface, focused `primary-container` / on-primary-container with a 2 dp primary outline,
    the labels «Часы» / «Минуты» below; named «Час», «Минута».
  - **Layouts (M3):** vertical by default; horizontal (selectors beside the dial) when the window is
    short; the input view alone when even that does not fit — the picker never scrolls. *Ours:*
    horizontal below 560 px of window height, input only below 400 px.
  - *Ours:* type — digits Display Small (M3 shows larger, the scale has no Display L/M and 36 px
    fits 80 dp), headline Label Medium, dial labels Body Large, input labels Body Small; the dial
    view opens by default (the field already takes typing), the last view chosen is remembered for
    the session; after an hour is picked the dial turns to minutes; minutes show every 5, the dial
    snaps to the field's step, typed minutes are kept as typed. Keyboard: the dial is one tab stop,
    arrows move by an hour or the step, Enter confirms the hour, then the time; Esc cancels.
    Motion: the hand turns on `--tb-spring-standard-fast-spatial` (no bounce, user choice, 424.2),
    the numbers swap and the selector colours change on fast effects.
- **Date and time** `tb-date-time-field` (`@shared/ui`, value `Date`, inputs `label`, `minDate`,
  `step`; **M3** has no combined picker, ADR-0067): two fields in one row — date, then time
  («Время», id `<inputId>-time`) —, each with its own label. *Ours:* the row is 3fr / 2fr with a
  16 dp gap, never stacked; its one error (a wrong text, too early) goes under the row; `minDate`
  stays (today: no time before now, rounded up to the step); the row joins the two into one
  moment and splits it back in the zone the screen already works in (`shared/dates/date-time`,
  `shared.time` rules, the fields convert nothing).
- **Password** — `tb-password-toggle`, a 40×40 icon button inside the field, «Показать пароль» /
  «Скрыть пароль», `aria-pressed`.
- A 40 px button next to a 56 px field is centred on it (`tb-copy-row`).
- **Textarea** resizes only vertically and never wider than its field.
- **Autosave** (settings and «Мой аккаунт», sketch `Changes`): a field or switch saves on change
  (leaving a text field, Enter, a switch or select at once) and answers with a short snackbar (the
  page says «Изменения сохраняются сразу» once); such a page has no «Сохранить» and no «Отменить
  изменения?» guard. The one exception is a group whose change is visible to everyone and needs a
  look first («Портал»): it keeps a draft and, while the draft differs from the saved state, a row «Отменить» / «Сохранить»
  under the colour choice (no floating bar). Groups are outlined `.p-card.tb-section-card` cards.
- **Member field** `tb-member-picker` (`identity/parts`): a grouped multiselect with one search,
  Students / Groups sections, removable typed chips and clearing (**M3**: checkboxes for related
  choices, input chips for chosen entities). *Ours:* both kinds in one dropdown, the type before the
  chip label, an optional limit. Callers wrap it in `.tb-field` with a label for its `inputId` and
  use a reactive control. Unavailable options cannot be newly chosen; prefilled unavailable or
  missing ids stay visible (missing names fall back to ids) and removable. It stores `{ kind, id }`;
  the caller resolves groups (`memberRecipients` deduplicates against available students); an empty
  group choice never becomes a broadcast to everyone.

## 10. Lists, tables, chips, cards

Gallery: [`/gallery/lists`](../frontend/src/app/features/gallery/lists/). Rows, chips and cards
keep their own **M3E** / **M3** spacing (ADR-0068), not the page rhythm of §7.

- **Every list of data in a card, pane or dialog is a segmented list** `ul.tb-list` (CSS subgrid:
  lead, text and trail columns shared by all rows, so buttons line up): tiles `--tb-list-item`, 2 px
  gap, inner corners 4 px, outer `--tb-list-outer` (§1; a single tile has it on all corners), height
  ≥ 56 px, padding 10 / 16 px, 12 px between lead, text and trail (**M3E** `List`:
  `ItemTopSpace` 10, `ItemLeadingSpace` 16, `ItemBetweenSpace` 12, as menu items; the settings
  rows `tb-tile` and the phone rows of `tb-cards` the same). No custom row markup for data. Lists
  that read as one (the editor's textbooks and files) sit in `tb-list-group`: 2 px apart, no
  margins, the outer corners only on the first row of the group and the last.
  - `tb-list__lead` — 40 px secondary-container circle: people `tb-avatar` (`@shared/ui/avatar`:
    photo cut to a circle, otherwise initials; `size`: only 1.5rem in a chip, 2rem in a dense journal row, 40 px by default in a list;
    the account photo is a picture, not an avatar), an icon for things. A list whose
    icon only decorates takes `tb-list--no-phone-lead` (on a phone the icon goes); lists of people
    keep avatars; `tb-list--no-lead` has no icon at all.
  - `tb-list__text` — `tb-list__title` (Body Large) + `tb-list__supporting` (Body Medium,
    on-surface-variant). The list panes of «Ученики» and «Задания» and the editor's «Материалы»
    take `tb-list--clamp`: at most two lines of each, cut with an ellipsis (**M3**: label and
    supporting text can be truncated,
    supporting text one to three lines; *ours*: two lines, the full text in the detail beside).
  - `tb-list__trail` — an amount (Title Medium, `tb-list__trail--amount`), a status or ≤ 3 actions;
    `tb-list__trail--icons` keeps a status and icon buttons on the right on a phone. Rows share
    the trailing column (subgrid); a list whose rows differ much in it (the students: a debt, a
    tag or nothing) takes `tb-list--own-trail`: each row has its own columns, the column is as wide
    as its row's trail, and a row without `tb-list__trail` gives the width to the text.
  - On a phone (list < 26 rem) row buttons go under the text, full tile width; an amount goes under
    the text while its icon button stays on the right.
- **Row interaction:** only rows that open or select as a whole have the hover state layer
  (`tb-list__link` — a title link whose `::before` covers the row, `tb-list__stretched` — a button
  over the row, `tb-list__item--link`); their extra controls (`⋮`) stay above it; static rows have
  none. The row of the open detail is `tb-list__item--current`: secondary-container, title weight
  500 (**M3** selected list item), also over a student's colour.
- **Swipe** `tbSwipe` (`@shared/ui/swipe`, phone): follows the finger and fades, ≥ 30 % of the width
  acts, otherwise it comes back; vertical moves stay the scroll.
- **Tables** — `p-table styleClass="tb-cards"`: rows are the same tiles (no cell lines, 2 px gaps);
  on a phone each row becomes a card «column: value» (`data-label`); main column `tb-col-main`,
  amounts `tb-amount`; row typing `tbRowType`.
- **Tags** `p-tag` — one shape on every width: 24 dp, 8 dp corners, 12 / 600, no wrapping, colour
  by §2. Its icon is 16 px (*ours*, 467.3; 18 px is for chips), not the 24 px default.
- Not data lists — wizard steps, help items, checklists, bot capabilities, files before upload —
  are plain text lists.
- **Filter chips** `tb-filter-chips` (`@shared/ui/filter-chips`, **M3**: an alternative to segmented
  buttons when viewing a list): single-select, `role="group"` with a name, each chip a button with
  `aria-pressed`; **M3** 32 dp, 8 dp corners, Label Large; unselected 1 dp outline-variant,
  on-surface-variant; selected secondary-container without outline, a leading 18 dp check. *Ours:*
  the set wraps, 8 dp gaps, a 48 dp target, a count after the label (Label Large emphasized) when
  not zero. A long set (`[oneRow]="true"`, the students of the schedule): one row, the chips that
  do not fit are measured (`ResizeObserver`) and go to a «Ещё N» chip (trailing drop-down arrow,
  at least 88 dp wide) that opens a menu of them; the first chip and the chosen one always stay in
  the row, so the filter in force is never hidden.
  **Menu chip** (`[menu]`, **M3** dropdown filter chip; «Кому: все ▾» of the homework list on a
  phone, homework sketches): a second filter after the set, a trailing drop-down arrow and no check;
  it opens a menu (`p-menu`), and while a choice is in force it is selected and names it («Кому:
  Анна»), so the filter in force is visible (*ours*). `[scrollable]` (a phone): one row that
  scrolls sideways without a visible scrollbar (touch and keyboard still scroll, the focus ring has
  6 px of room), the chips keep their width (*ours*, homework sketches).
- **Outlined select** (the «Кому» of the homework list, sketch `.select`): **M3** outlined field
  shrunk to 40 dp to stand beside the segmented buttons — 8 dp corners, 1 dp `outline`, a leading
  18 dp person icon, «Кому: все ▾» (*ours*: height).
- **Assist chips** `tb-assist-chip` (`@shared/ui/assist-chip`, **M3** assist chip: a smart,
  optional action next to a field — «Файл», «Учебник», «Видео» under a text): 32 dp, 8 dp corners, 1 dp
  outline-variant, on-surface Label Large, a leading 18 dp primary icon (`icon="attach_file"`); hover
  state layer; disabled 38 %. `[dashed]="true"` — the chip that adds a missing entity («Ученик или
  группа», «+ План» / «+ ДЗ» of the lesson card; dashed border, *ours*); `[menu]="true"` — it opens
  the host's menu (`aria-haspopup="menu"`), `ariaLabel` names a short label («Добавить план»). A
  48 dp target as in filter chips. Not an outlined button (§8): it needs no filled action beside
  it.
- **Input chips** `tb-input-chip` (`@shared/ui/input-chip`, **M3** input chip: a chosen entity the user
  can remove): 32 dp, 8 dp corners, outline-variant border, a leading 24 dp `tb-avatar` or 18 dp icon
  (`<… lead>`), the label, a trailing 18 dp «×» button named «Убрать: <name>». With a dashed assist chip
  at the end it is the «Кому» field of the assignment editor: `tb-member-picker` `[bare]` keeps
  the data and the panel (`open()`), the chips are the field (*ours*). `[readonly]="true"` drops the «×»
  (the students an assignment is already given to; *ours*). `[menu]="true"` makes the label a
  button (`aria-haspopup="menu"`) that opens the host's menu: the AI context chips «Учитываю об
  учениках» (`ai/student-context.ts`) pick one value of a tag that differs across recipients that
  way. Such a mixed chip is in the warning tone — `warning-container` fill, `warning` border,
  `on-warning-container` label and icon (*ours*: M3 publishes no warning chip); otherwise the 18 dp
  `sell` icon is primary. On a phone sheet the chips keep one scrolling row (**M3**: input chips
  may sit in a horizontally scrollable list).
- **Section list** `tb-section-nav` (`@shared/ui/section-nav`, the contents of a long page, e.g. the
  assignment editor from expanded width): a one-line list in the **M3** navigation-drawer manner — 48 dp
  items (the drawer's 56 dp is *ours* lowered for an in-page list), full corners, a leading 20 dp icon,
  label large; the section in view is filled with secondary container and set in label large
  emphasized (`aria-current="location"`); a click scrolls to the section. About 200 dp wide and sticky;
  hidden below expanded and while a supporting pane is open (*ours*). Optional actions under a
  divider (`outline-variant`) and a section headline (title small, on-surface-variant) — the
  drawer's divider and headline (**M3**): buttons of the same shape with a primary icon
  (`[actions]`, `(pressed)`; the editor's «Добавить: Видео, Доску»).
- **Navigation menu of a pane** `nav.tb-nav-menu` (`styles/_nav-menu.scss`, 466.4, the list pane of
  «Материалы»; sample `gallery/frame/nav-menu.ts`): the destinations of the **M3** navigation drawer
  inside a pane, not a segmented list — one surface with 16 px corners and 12 / 8 px inside, no tile
  or divider per row (*ours*, the sketch). `li.tb-nav-menu__item`: a 48 px pill (*ours*, as the
  section list; 56 px and Body Large on the list screen of a phone, `tb-nav-menu--touch`), the 24 dp
  icon, the label in Label Large, the count at the end in Label Medium, on-surface-variant; its
  `tb-nav-menu__link` covers the item, buttons in it lie over the link. The chosen item
  (`--current`, `aria-current` on the link) has the pill indicator of the rail — the `nav-indicator`
  mixin (`styles/_mixins.scss`) that `side-nav.scss` uses too: secondary-container across the item,
  springing out from its middle, on-secondary-container, Label Large emphasized, the filled icon;
  hover 8 %, keyboard focus 10 % and the 3 px secondary ring. Groups: a headline
  (`tb-nav-menu__headline`, Label Small, on-surface-variant — *ours*, **M3** shows Title
  Small) and `hr.tb-nav-menu__divider` (1 px outline-variant, 12 px from the sides; **M3** drawer
  divider). `--action` — an item that acts («+ Новый курс»): primary. `tb-nav-menu__more` — «⋮»
  shown on the chosen item, on hover (where a pointer hovers) and on focus within; always in
  `tb-nav-menu--touch`.
- **Material card** `tb-material-card` (`@shared/ui`): corner 20, surface-container-low, a preview
  on top (8:5; fetched as a blob by `tb-blob-image`, the kind icon while there is none; an external
  board shows a tonal tile with the service tag), the title (Title Medium) and «кому · дата» under
  it, «⋮» at the end only when it has an actions label. The title link covers the card. Grid
  `tb-material-grid`: 2 shrinkable columns on compact, auto-fill from medium with 192–240 px tracks;
  12 px gaps on a phone, 16 px wider. *Ours:* cards cap at 240 px (15 rem) even when sparse.

## 11. Dialogs, sheets, menus

Gallery: [`/gallery/dialogs`](../frontend/src/app/features/gallery/dialogs/); their motion —
[`/gallery/motion`](../frontend/src/app/features/gallery/motion/).

**One dialog model** (ADR-0050). The author picks the **kind** by content; the window width only
changes the container; content and markup are the same at every width. Every dialog goes through
`<tb-dialog>` (`shared/ui/dialog`); no feature sets `p-dialog` attributes, widths or phone rules.

| Kind | For | Compact (< 600 dp) | Medium and wider |
|---|---|---|---|
| `alert` | confirmations, one decision, ≤ 1 field (password, link, language) | basic dialog | basic dialog |
| `form` | ≥ 2 fields, wizards, pickers | full-screen dialog | basic dialog |
| `sheet` | an object and its actions (lesson, link code, backups) | modal bottom sheet | basic dialog |
| `screen` | a focused task over the page (the student's test) | full-screen dialog | a pane in the frame: where the panes are, the rail and the top strip stay (sketch 23, *ours* as a dialog) |

- **API:** `kind` (required); `width` `normal | wide`; `[(visible)]`, `headline`, `confirmLabel` /
  `confirmSeverity`, `cancelLabel` (default «Отмена», `null` = none), `pending`, `error`, `dirty`,
  `closable`; `formId` ties the confirm button to the `<form id>` in the content (Enter submits),
  without it `(confirm)` fires. Slots: `<ng-template tbDialogHeaderActions>` (✎, ⋮),
  `<ng-template tbDialogFooter>` (a custom footer, rare). `dialogSubmit({ visible, form, failed,
  request, done })` returns `pending`, `error`, `dirty` and `run()`: reset on open, `revealErrors`,
  one request at a time, close on success. `<tb-dialog-confirm-step>` is the inline question.
- **Built when first opened:** content projected into `<tb-dialog>` is built with its host even
  while hidden, so a dialog wraps it in `@if (built())`, `built = openedOnce(this.visible)`
  (`shared/ui/dialog/opened-once.ts`, stage 419): a page's hidden forms no longer slow its render.
- **Basic dialog** (**M3**): 280–560 dp, 28 dp corners, 24 dp padding, 16 dp headline → body, 24 dp
  body → actions, 8 dp between buttons, surface-container-high, scrim; buttons at the trailing edge,
  the confirming one closest to it; with scrolling content the headline and buttons stay pinned.
  *Ours:* `normal` 32 rem, `wide` 40 rem (= 560 dp), `alert` 32 rem (a confirmation ≤ 35 rem);
  never closer than 1 rem to the screen edge. **AI actions** («Написать с ИИ», «Сгенерировать», the «Черновик ИИ» badge) take
  the tertiary roles (M3: tertiary is for a contrasting accent): the filled ones are
  `on-tertiary-container` with `tertiary-container` text (the sketch's `#390035` on `#FFD7F3`; the
  theme has no `on-tertiary`, and `tertiary` itself is tuned as a text colour), the badge and the
  unpressed toggle `tertiary-container`. One filled primary action per
  surface still holds: in the editor it is «Выдать», so the draft's «Вставить в задание» is tonal
  and «Ещё вариант» a text button; tertiary «Сгенерировать» is the pane's own action, not a second
  primary one. An AI action beside other actions («С ИИ», «Составить с ИИ») is a
  tonal tertiary button `p-button.tb-button-ai` (`tertiary-container`); the action of a tertiary
  note («Создать копию для правок») is the filled `p-button.tb-button-tertiary`.
- **Full-screen dialog** (`form` and `screen` on compact, **M3**; from medium `screen` is a pane in
  the frame — *ours*, sketch 23: the test is a task of its own the page waits behind;
  `closeLabel` names «✕» when it says more than «Закрыть»): 56 dp header, 24 dp sides, 8 dp between
  elements; «✕» first and the only navigation, the headline (one line, truncated), the confirming
  button at the end with a clear verb («Создать», «Отправить», not «Готово»), never disabled for
  invalid fields. Field errors inline. *Ours (M3 has 0 dp corners and a text button):* 28 dp top
  corners and the notifications sheet's inset (8 px + `safe-area-inset-top`, transparent scrim, so
  the page shows above it); the confirming button is **filled**, small (40 dp). Under the rounded
  corners the header is padded by inner = outer − padding: «✕» 8 px from the top and the start, the
  confirming button 12 px from the top and the end, 16 px down to the content. No swipe to close (a
  form may hold unsaved data): «✕», Esc and «Отменить изменения?».
- **Bottom sheet** (`sheet` on compact only): modal, handle with a 48 dp target, 28 dp top corners,
  surface-container-low (**M3**), height by content up to 50 % of the screen, then scrolling
  (**M3**). *Ours:* compact only (**M3** allows medium); no swipe — Esc, the scrim and an action
  inside close it; no «✕».
- **Footer:** at most **two** actions — dismiss («Отмена», neutral text) and confirm, the confirm
  one last; a dialog that only informs has one, «Закрыть». Extra and dangerous actions («Сбросить»,
  «Удалить…», «Снять отметку») go to «⋮» in the header (`tb-menu-item--danger`); at most **one red
  button** — the confirmation of a dangerous action.
- **Closing** (*ours*): from medium `alert` and `form` have no «✕» (exit «Отмена», Esc); `sheet`
  keeps «✕». The scrim closes `alert` and `sheet`, never a `form`. Stages that must not be
  interrupted (restart) set `[closable]="false"`.
- **Dirty form:** closing a `form` with changes asks «Отменить изменения?» (Esc = «Отмена»): on
  compact a basic dialog over the full-screen one (the only dialog over a dialog, **M3**; the
  discard button red, *ours*); from medium and inside `alert` / `sheet` the inline
  `<tb-dialog-confirm-step>` — its text and two buttons replace the footer.
- **Inline form not saved** (settings cards, *ours*): a card with a form calls
  `guardUnsaved(() => dirty)` (`core/routing/unsaved-changes.ts`); the page (`SettingsPage.canLeave`
  + `canLeaveGuard`) asks the shared `Confirm` «Отменить изменения?» on a route or category change,
  the browser's `beforeunload` prompt stops a reload.
- **Initial focus** (*ours*): `form` — the first field (**M3**); `alert` and `sheet` — the headline
  (`tabindex="-1"`), so Enter never confirms a dangerous action. Focus returns to the opener.
- **Errors:** a server error of a `form` stands above the form (the dialog scrolls to it); in an
  `alert` under the text; a failed action in a `sheet` — an error snackbar, the card stays clean.
- **Confirmations:** `Confirm` (`@shared/ui/confirm`) over the one `<p-confirmdialog>` in `app.ts`:
  `confirm.danger({ header, message, acceptLabel, icon? })` — filled red; `confirm.safe(…)` — filled
  primary; both return `Promise<boolean>` with the fixed neutral «Отмена». Features declare no
  `ConfirmationService` and no host. Inside a dialog use `<tb-dialog-confirm-step>`. The header is a
  clear statement, never «Вы уверены?» (**M3**).
- **Single choice:** a `tb-list` with `p-radiobutton` in the lead and a `label` covering the tile
  (hover state layer); the checked tile secondary-container / on-secondary-container (*ours*: **M3**
  publishes no selected-tile role); the default option is checked, so the action is never disabled;
  a note the choice needs goes above the list. A choice of two with one verdict is a connected group
  (§8) and one submit button whose label follows the choice.
- **Side sheets.** Modal `tb-side-sheet` (help; the bell below extra-large as
  `tb-side-sheet--narrow`): a right drawer with `tbModalDrawer` (`role="dialog"`, `aria-modal`,
  named by its title, focus trap, Esc, scroll lock, focus back), surface-container-low, scrim 32 %;
  help 42 rem wide, 1 rem from the window edges, large corners; header «←» (only when there is a way
  back), the headline (Title Large) and «×»; on a phone the whole screen. Standard (non-modal) side
  sheet — `tb-pane kind="sheet"` (§7), e.g. the bell on extra-large and the review sheet.
- **Wizard steps** `tb-steps` (`@shared/ui/steps`; *ours*: **M3** publishes no stepper): a
  vertical list of rows in the navigation-rail manner — 56 dp, full corners, label large, a 28 dp
  numbered circle (1 dp outline); a step behind is a primary circle with a check, the current row
  is secondary container with an on-secondary-container circle (`aria-current="step"`). The setup
  wizard shows rows only; `[selectable]` makes them buttons (`(selected)`, a step that can't open
  yet is `disabled`) and an `ng-template` inside is the body of the current step under its row,
  behind a 1 dp outline-variant rule (the bot wizard).
- **Menus and dropdowns:** 16 px container, 4 px padding, elevation 2; items are tiles with 2 px gap
  — 4 px corners, 12 px on the outer side of the first and last item and of the selected one;
  *ours:* items next to a separator get the outer 12 px too, so each group reads as one segment (the
  divider stays, as **M3** separates groups on the web); hover 8 %; selected item
  secondary-container / on-secondary-container with a check at its end (`menuitemradio` +
  `aria-checked`); destructive item red. Overlays inside panes append to `body`, so the pane does
  not clip them.

## 12. States and feedback

Gallery: [`/gallery/states`](../frontend/src/app/features/gallery/states/).

- **Loading states:** every section that loads data has three states via `LoadState`
  (`shared/ui/load-state.ts`, `track()`) and `tb-load-state`:
  - loading — `tb-loading-indicator`, centred in the section's place: a 38 px nominal shape in
    on-primary-container inside a 48 px primary-container circle, uniformly scaled to fit while
    rotating. The seven Material shapes (SoftBurst, Cookie9Sided, Pentagon, Pill, Sunny,
    Cookie4Sided, Oval) morph through matched cubic curves. AndroidX motion: 650 ms morph interval,
    spring stiffness 200 / damping ratio 0.6, spring-driven quarter-turn plus 360° / 4666 ms global
    rotation. The indicator waits 200 ms and appears on the next animation frame; completion or
    destruction cancels the delay and animation. Content appears immediately on completion.
    Reduced motion holds SoftBurst without rotation or pulsing. Min height, «Загрузка…»
    `role="status"`; the visible indicator has one labelled `progressbar` and a decorative SVG;
  - loading a list section — `[skeleton]="true"` (ADR-0066, 417.1): three `.tb-list` rows (two
    when `compact`) with a lead circle and two text bars in surface-container-highest instead of
    the indicator; a lighter diagonal band (a mask over the whole list, 1.6 s linear loop) runs
    from top left to bottom right; the content fades in over the rows on default effects while
    they fade out under it. Reduced motion: the band stops off the rows, the skeleton is static.
    Only list sections; the rest keep the indicator;
  - error — icon, «Не удалось загрузить …», the error with its code, «Повторить»;
  - ready — data or the empty state (only after a successful load; a bad link is an error).
- **Wavy progress** `tb-wavy-progress` (`@shared/ui/wavy-progress`, 450.2; PrimeNG 21.1 has only
  the flat bar): determinate, a `progressbar` with `aria-valuenow` 0–100 and a name. The active
  part a wave of 3 dp amplitude, 40 dp wavelength, 4 dp thick, 10 dp high, primary, with round
  ends that ride the wave (a dash of an SVG path, 457.1); 4 dp space, then the flat 4 dp track in
  secondary-container ending in a 4 dp primary stop (**M3E** `LinearProgressIndicator`). The wave
  drifts one wavelength in 2 s toward the end (*ours*: M3 publishes no speed); reduced motion stops
  it. On a hero (primary container) the wave and the stop take on-primary-container and the track
  that colour at 38 % (`--tb-wavy-active`, `--tb-wavy-track`; **M3**: the active indicator needs
  3:1 against its container, primary there is about 1.3:1; the 38 % is *ours*). Only the elapsed
  time of a running lesson on both heroes; other progress keeps `p-progressbar`.
- Load requests are quiet (`quietContext()` / `SKIP_ERROR_TOAST`): the error shows in the section.
- **Empty state** — only `tb-empty-state`: icon, what is empty, what will appear, a first-action
  button (omitted if the same action is the FAB or a section button); `compact` for home widgets and
  the calendar.
- **Board capacity hint** (*ours*): a persistent `p-message` with `severity="warn"` below the
  editor header at 80% of the scene limit. It occupies layout space, never covers the canvas or
  takes focus, and uses the existing message tokens (§2).
- **Snackbar** (`core/snackbar`): bottom centre, inverse-surface, above the bottom bar and FAB on a
  phone; never takes focus; success / info `role="status"`, error `role="alert"`; 5 s, error 8 s,
  paused on hover / focus; «Закрыть» 40×40; an identical message is not repeated while visible.
  A result that can be taken back (`Snackbar.undoable`, e.g. «Отмечено: пропуск») has a text button
  «Отменить» before «Закрыть» (*ours:* `inverse-primary`, `label large`) and stays 6 s.
  A new version of the installed app (`Snackbar.action`, «Доступна новая версия» + «Обновить»,
  `core/pwa`) is the same snackbar with its own button label that stays until closed.
  Actions toast their result only if it is not visible in place.

## Part D — Across the portal

## 13. Accessibility (WCAG 2.2 AA)

- **Focus ring** — only after keyboard interaction (`KeyboardFocus`, also on autofocus and focus
  return; pointer input hides it, *ours*): 3 px secondary, 2 px offset; fields show focus by their
  2 px primary indicator (§9). In navigation the ring goes around the item and state layers lie over
  the active indicator.
- Rail and bottom bar are `<nav>` with links, active `aria-current="page"`; ☰
  `aria-haspopup="dialog"` + `aria-expanded`; the account item's name starts with the visible
  label.
- **Headings:** one h1 (the page title; «Вход», «Приглашение»); h2 sections (`p-card` title via the
  global pass-through `core/a11y/pass-through.ts`); Markdown headings one level below their
  container.
- **Modal surfaces** — dialogs (§11) and side sheets trap focus, close on Esc, lock scroll, are
  named by their title; focus **returns** to the opener after a dialog, sheet or menu
  (`core/a11y/focus-return.ts`, `shared/ui/dialog/focus-return.ts`); after a failed login to the
  password field.
- «×» of dialogs, sheets and toasts — a 40×40 button «Закрыть». PrimeNG and FullCalendar service
  labels in Russian. Progress bars — `tbProgressLabel`.
- Links inside text are underlined; navigation, button-links, row title links (`tb-link`) and menu
  items are not.
- Media queries in `em` ranges (§5).
- E2E runs axe (no critical / serious) on the main screens and checks button height (40 px), the
  number of filled buttons per page (outlined ones are not filled), no red «Отмена», no
  `size="small"` / `success` / `warn` / `info` buttons, red buttons only for danger confirmations and deletion.

## 14. Texts and languages (ADR-0035)

- **No text in templates or code:** every word the user reads comes from a dictionary —
  `core/i18n/{ru,en}.ts` (the frame), `shared/i18n/{ru,en}.ts` (common words:
  `SHARED_T.common.cancel`, `.save`, `.close`…) or the feature's `i18n/{ru,en}.ts` (`T`). A
  component keeps its part as `protected readonly t = T.<part>` (and `c = SHARED_T.common`) and
  binds it. Texts with numbers or names are functions (`t.saved(name)`, `countOf` for plurals); a
  date or an amount is formatted before it goes in.
- Russian and English are equal writing languages. Write both versions in the same change from
  the same user intent, independently in idiomatic Russian and British English; do not translate
  Russian sentences literally. Review each version on its own for clarity, tone and context.
- The Russian dictionary defines the key and parameter contract (`Translation<typeof ru>`), checked
  by `expectComplete`; it is not the prose source for English. Keep meaning, variables and action
  labels aligned across UI, help and server messages. Wording follows [`glossary.md`](glossary.md):
  Homework names the section, assignment names one item, and submission names work handed in.
- Help in every language explains how to complete tasks and what actions do. Keep layout geometry,
  styling rules and implementation mechanics in developer documentation; include technical details
  only when they help the reader make a decision or solve a problem.
- **Language switch** — in «Мой аккаунт» → «Оформление» under the theme: a connected button
  group, each language in its own name, the chosen one `aria-pressed`; on the sign-in and
  invitation pages the `tb-language-picker` row under the card. Switching reloads the page.
- Numbers, money and dates use the language's locale (`locale()`: `ru-RU`, `en-GB`); fixed formats
  `dd.MM.yyyy` / `HH:mm` in both languages.
- **Server texts** ([ADR-0036](adr/0036-server-texts-in-the-users-language.md)): every `/api`
  request carries `Accept-Language` (`core/i18n/language.interceptor.ts`); a language chosen on the
  device is saved to the account after sign-in, and notifications, bot messages and calendars use
  it.

## 15. Portal branding

- **Appearance** — the source colour, the scheme and the named contrast (§2), stored in `platform`
  settings and applied at start; the settings screen is in
  [`screens.md`](screens.md#settings-teacher).
- **Base colours** (`core/theme/appearance.ts`) — the original indigo and screen approximations
  inspired by Pantone Colours of the Year: Classic Blue (2020), Very Peri (2022), Emerald (2013),
  Viva Magenta (2023), Peach Fuzz (2024), Mocha Mousse (2025), Illuminating (2021), Cloud Dancer
  (2026) — screen colours, not exact Pantone reproductions or a ranking
  ([2022](https://www.pantone.com/color-of-the-year-2022),
  [2026](https://www.pantone.com/na/en-us/color-of-the-year/2026)).
- **Custom colour** — the PrimeNG picker as a popup from its swatch (appended to `body`), with a
  labelled HEX input beside it.
- **Logo** — PNG, JPEG, WebP or SVG ≤ 1 MB in `platform` storage (backed up, removed by full reset),
  served without login at `/api/public/portal/logo`, SVG with `Content-Security-Policy: sandbox`. In
  the rail and its preview it is cut to a circle (`object-fit: cover`); on the sign-in page it keeps
  its shape.
- **Browser icon** — `favicon.svg` (graduation cap on indigo, rounded square) with `favicon.ico`
  (16/32/48) and `apple-touch-icon.png` (180 px); the portal logo, when set, replaces them.
