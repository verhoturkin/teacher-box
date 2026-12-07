# Design system

The rules of the Teacher Box interface: Material 3 Expressive (M3E) on PrimeNG 21. This page says
**how** things look and behave everywhere; how each screen is composed of them is in
[`screens.md`](screens.md); **why** a rule was taken is in the ADRs (ADR-0015, 0017–0027, 0030,
0044–0046, 0048, 0050). If an ADR disagrees with this page, this page is right. A change to a rule
updates this page in the same commit; a new decision also gets an ADR. UI wording follows
[`glossary.md`](glossary.md); texts live in dictionaries (§14).

**M3 values** (sizes, paddings, roles of a standard component) are in the `m3-expressive` skill
and are not repeated here: a component named «M3 <name>» follows them. This page keeps what is
*ours* — where M3 publishes nothing or where we deviate («*against M3*»).

**Where it lives:** preset `core/theme/teacher-box-preset.ts`, colour scheme
`core/theme/color-scheme.ts`, tokens and shared classes `src/styles.scss` (an index of the parts in
`src/styles/`: `_tokens`, `_fields`, `_lists`, `_dialogs`…), components `shared/ui/*`,
breakpoints `core/layout/mobile.ts`. **Styles of one screen load with that screen**, not with
`styles.scss`: a class family of one feature lives in the `.scss` files of the components that own
its markup (`ViewEncapsulation.None` when the names are global: hosts, PrimeNG `styleClass`,
overlays in `body` — the call in `features/meetings/call/`); third-party CSS and rules for its DOM
are a style bundle of `angular.json` with `inject: false`, loaded by name through
`core/theme/style-bundles.ts` — `excalidraw` (the editor's loader) and `calendar` (the schedule
routes, `withStyleBundle`); a new bundle gets its `no-cache` location in nginx. A sheet that depends
on another one's order names both classes instead. A class used by two features stays global.
**Gallery** (ADR-0059): `npm start`, then `/gallery`; a sample is one file
`features/gallery/<section>/<sample>.ts` built from these components and tokens, with the class,
component or token named beside it. Take a sample from there; this page keeps the rules. No other
UI kits (Angular Material, Material Web); no primeicons. Minimum browsers: Chrome 119, Safari 17.2,
Firefox 128 (`linear()`, `:has()`, `color-mix()`); older ones get no springs.

**Cascade layers** ([ADR-0065](adr/0065-primeng-css-layer.md)): PrimeNG's theme and component CSS
is `@layer primeng`, under it `@layer base` — element defaults PrimeNG's components override (`a`);
the order is in `styles/_layers.scss` and `cssLayer.order` of `app.config.ts`. Everything else is
unlayered and beats PrimeNG at any specificity: no `!important` against its selectors (only against
its inline styles — the dialog mask, the toast — and for reduced motion). `::ng-deep` only for
another template's DOM (inside a PrimeNG component, a child component, projected content); a class
on a host in the own template — PrimeNG 21 puts `styleClass` on the host — needs none.

**Checks.** `core/theme/design-rules.spec.ts` fails on Aura tokens, hex colours outside
`core/theme/` and `boards/`, `size="small"` buttons, outlined ones not written as
`variant="outlined"`, hand-timed motion (§1) and when the icon font and the used icon classes
disagree. E2E runs axe on the main screens and checks button rules (§13). The gallery's specs render
every sample and fail when a `shared/ui` component or directive has none.

## Part A — Foundations

## 1. Tokens

Gallery: `/gallery/tokens` (shape, spacing, elevation with their values), `/gallery/motion`.

- **Spacing** — 4 px grid, `--tb-space-N` = N × 4 px, plus the M3 nested units `--tb-space-half`
  (2 px), `--tb-space-1-5` (6), `--tb-space-2-5` (10); no other off-grid values. Component styles
  take spacing only from tokens; preset tokens reference `--tb-*`. Padding and gap sit on the
  parent, not margins on the children. Sources in the order M3E → M3 → ours (ADR-0068): a component
  keeps its own M3E or M3 values (list rows §10, dialogs §11); places of the page take the rhythm
  tokens (§7). Guard: `scripts/spacing.mjs` (in `npm run lint`) fails on a px/rem literal in
  `padding|margin|gap|inset` outside `_tokens.scss` and the preset; a needed one takes
  `/* spacing-ok: reason */` on its line or the line before.
- **Shape** — radii only from this scale:

  | Token | Use |
  |---|---|
  | `--tb-shape-xs` | tooltips, inner corners of split buttons and list tiles, field top corners |
  | `--tb-shape-sm` | pressed button, chips, tags, inner corners of connected groups |
  | `--tb-shape-md` | selected toggle, menu items |
  | `--tb-shape-lg` | FAB, menus and dropdowns, outer corners of a list right on the page |
  | `--tb-shape-lg-plus` | cards |
  | `--tb-shape-xl` | dialogs, top of the bottom sheet, panes |
  | `--tb-shape-xl-plus` | login and invite card |
  | `--tb-shape-2xl` | loading indicator |
  | `--tb-shape-full` | buttons, search fields, navigation indicator |

  `--tb-shape-button` is half a 40 px button.
- **Nested corners** (ADR-0044): a child inside a padded container takes `inner = outer − padding`,
  never below `--tb-shape-xs`, written as `max(xs, calc(outer − padding))` beside the padding.
  Exception: segmented lists and tile tables keep `--tb-list-outer` (16 px) on the page, in a card,
  a dialog and a pane alike, 4 px between rows — the list is a component with its own shape.
- **Elevation** — surfaces differ by tone, not shadow. Shadows `--tb-elevation-1..3` only on
  floating elements: bottom sheet (1), FAB, menus, dropdowns, floating toolbars (2), dialogs and the
  date and time pickers (3).
- **State layers** — `--tb-state-hover`, `--tb-state-*`, `--tb-state-disabled*` (M3 values). Hover
  only on things that act (§10). Ripple is on. Custom controls use `color-mix` with `--tb-state-*`,
  never `filter` or a literal opacity.
- **Motion** — M3E springs, precomputed as `linear()` with a duration
  (`transition: border-radius var(--tb-spring-fast-spatial)`); curves are sampled until within
  0.001 of 1, never the cubic-bezier fallback.
  - Spatial (overshoot; position, size, shape): `--tb-spring-{fast,default,slow}-spatial`; effects
    (no overshoot; colour, opacity): `--tb-spring-{fast,default,slow}-effects`.
  - `--tb-spring-standard-fast-spatial` (standard scheme, 0.9 / 1400, barely overshoots) only for
    turns that must not bounce (the split-button chevron, picker arrows and hands, the pane handle)
    and for leaving overlays.
  - Overlays (`styles/_motion.scss` «Overlays on M3E springs») replace PrimeNG's cubic-bezier and
    take no scale. Dialogs and confirmations: the scrim fades in first, 80 ms later the container
    opens downwards from its top edge (a clip with its corners) on the standard fast spring with
    fast effects, the content fades in 70 ms after it on default effects; it closes at once with
    the scrim, fading while it collapses by a quarter towards its top edge (fast effects), its scrim
    fading on default effects and going last — PrimeNG replays a dialog's leave if its scrim ends
    first. On compact the full-screen dialog (`tb-d--full`) instead enters from the bottom edge
    and leaves down, no fade (M3 enter/exit beyond screen bounds, with the sheet's pair: emphasized
    decelerate 400 ms in, emphasized accelerate 200 ms out; *ours*: applying it to this dialog);
    a confirmation over it keeps the dialog motion.
    A picker (`tb-time-picker`, `tb-date-field`) keeps its content mounted until the dialog's
    `gone` output, or the window shrinks in the first frame of the leave. Menus and dropdowns: a
    clip with the surface's corners opens from the anchored edge (down under the field or up above
    it) on the standard fast spring with fast effects, the rows fade in from the anchor 30 ms apart
    (the fourth and later together); they close the same way back, the fade quicker. The snackbar
    opens upwards from its bottom edge on the standard fast spring, its text fades in 50 ms later;
    it leaves with a fade while its line closes. The clip leaves room for the shadow
    (`--tb-motion-room`). Side sheets slide in on default spatial; the bottom sheet enters on the
    standard fast spring (an overshoot would lift it off the edge); the scrim fades on default
    effects (in) and fast effects (out); FAB menu items enter 30 ms apart; a flexible pane that
    appears after the page enters on default spatial, panes of a new page don't. With less motion
    overlays only fade.
  - Coplanar panes: the docked notifications pane and a fixed or sheet `tb-pane` that appears or
    leaves beside others open by growing their room from 0 and close by shrinking it, so the
    neighbours resize instead of jumping; the content keeps its width, moves with the leading edge
    and is clipped at the trailing one (`tb-motion-dock-in/out` animate the trailing margin), on
    `--tb-spring-coplanar-spatial` (770 ms, critically damped 1 / 130, no overshoot); the content
    fades in on fast effects.
  - List rows (`shared/ui/list-row.ts`, `li[tbListRow]`): a new row opens its height on the
    standard fast spring and fades in on default effects; a leaving row fades out on fast effects
    and, from 70 ms, closes its height (measured into `--tb-motion-height`). The rows of a list's
    first render stand still, and so does a list whose rows are all replaced in one update: with no
    row staying and more than one changing, the rows swap at once. The 2 px gap of `.tb-list` goes
    with the row.
  - Global search (`core/search/global-search-view.ts`, M3 container transform): the docked search
    view is one container with the 56 px bar as its header, as wide as the bar. It opens from the
    bar's pill: a clip grows down to the whole container (corners from half the bar's height to
    28 px) on the standard fast spring, the bar row never moves, the results fade in on default
    effects 50 ms later; closing runs back, the results fading out on fast effects. On compact the
    full-screen view grows out of the top app bar's search icon (`--tb-search-from`; the top edge
    after Ctrl K) on default spatial, its content fading in after 100 ms, and shrinks back on the
    standard fast spring. Reduced motion: the container fades, nothing grows.
  - The navigation rail springs its width between 96 and 280 px on default spatial when the window
    crosses 1600 px (a page never collapses it); the page and the top strip follow, the labels fade
    in on fast effects (an item's own layout switches at once).
  - PrimeNG controls change colour, outline and shadow on fast effects: the preset's semantic
    `transitionDuration` is `var(--tb-spring-fast-effects)`. The radio dot and the check mark (from
    0.4) grow on fast spatial; the one tab indicator of a bar slides to the chosen tab and takes its
    width on slow spatial, the trailing edge 50 ms after the leading one, while a first placement
    and a resize jump; inline messages (`p-message`) open their line on the standard fast spring
    and fade in on default effects, they leave like the snackbar; a progress bar's value moves on
    the standard fast spring.
  - Pages (view transitions of the router, `core/routing/page-transitions.ts`, ADR-0066) follow the
    M3 transition patterns on the legacy easing and duration tokens
    (`--tb-easing-{standard-accelerate,standard-decelerate,emphasized-decelerate}`,
    `--tb-duration-{short1,short2,short4,medium4}`). Only the content moves, the bars and the rail
    stay. The old page fades out, then the new one fades in — no cross-fade: top level, the detail
    pane and reduced motion short 1 + short 2, forward and backward short 2 + short 4. Top level
    (pages of equal depth, a phone too): only the fades. Forward and backward (deeper into a
    section and back): both pages also slide 30 dp together (medium 4, emphasized decelerate),
    clipped to the frame of the panes (nothing slides over the rail or into the margins; a single
    pane's surface stays, only its content moves). One route with other segments (a list and its
    detail): on one pane deeper or back by the depth of the address, an item of equal depth fades
    through; beside the list only the detail pane fades (`detail`), the list stays; a side sheet is
    not a detail. The same holds for the detail column of a list inside one pane
    (`data-tb-detail`, Settings) and for one page on two routes (`help` → `help/:topic`): every
    choice fades the detail only; on compact they stay deeper or back. Reduced motion keeps only the
    fades. The bars show only their live new state: one indicator, growing from its middle. Nothing
    moves on the first load and when only the query changes — except a page that marks its detail's
    query `data-tb-detail-params` (Materials: `course`, `tab`): that change fades the detail. The
    pointer does not hit the page during a transition, so the hover layer of the rail and of
    `tb-nav-menu` waits it out (`transition-delay`). Browsers without view transitions swap the
    page. The parts get their `view-transition-name` only while `<html data-tb-page>` is set: a
    named element is a stacking context, and a sheet inside the content sank under its scrim.
  - No transition or animation is timed by hand (`200ms`, `ease`, `cubic-bezier`): only the spring
    tokens and, for pages, the easing and duration tokens; loops (`infinite`) are the exception.
    `design-rules.spec.ts` checks it outside `core/theme/` and `_tokens.scss`.
  - `prefers-reduced-motion: reduce` disables transitions and animations (the loading indicator
    holds its SoftBurst shape); pages keep a short fade.
- **Frame sizes** in **px**, so a large font grows text, not frames: content up to
  `--tb-content-max` (1440 px); short pages (not found) `--tb-content-narrow` (56 rem); form fields
  `tb-form--narrow` (26 rem); top strip 80 px (compact top app bar 64 px), bottom bar 64 px, rail
  96 / 280 px.

## 2. Colour

Gallery: `/gallery/colour` — every role in both themes, severities, the colours of students.

- **List leads by meaning** — payment success, waiting review warning, overdue error, AI tertiary,
  lesson secondary: §10.
- **Only roles `--p-md-*`** in styles. Never `--p-surface-N`, `--p-<colour>-N` palettes, Aura tokens
  (`--p-primary-color`, `--p-text-*`, `--p-content-*`, `--p-highlight-*`) or opacity for dimming:
  muted text is on-surface-variant; 38 % only for disabled controls.
- **Scheme from the portal colour** (seed, ADR-0034): a preset palette or a custom `#rrggbb` →
  shades 50–950 (PrimeNG primary palette, `updatePrimaryPalette`, `palette()`); shade 500 seeds the
  M3 dynamic scheme of `@material/material-color-utilities` — **Fidelity** (default), Tonal Spot,
  Vibrant, Expressive, Neutral, Monochrome, Content, Rainbow or Fruit Salad (MCU spec 2025 for
  Neutral, Tonal Spot, Vibrant, Expressive; 2021 for the rest). All roles of both themes and the
  neutral palette (tones 99…10 as shades 0–950) come from it (`color-engine.ts`) and are pushed via
  `updatePreset`; no `oklch(from …)` in CSS. **Computed once:** the roles of the default appearance
  and of the label colours are generated constants (`generated-colors.ts`, `npm run colors`); any
  other appearance is computed the first time on a device (the library via `import()`) and kept as
  the device setting `tb.scheme`, keyed by the seed, scheme, contrast and the engine's stamp; the
  settings preview loads the library with their screen. Applied on load and when colour, scheme or
  contrast is saved. Contrast Reduced / Standard / Increased / Maximum = MCU −1 / 0 / 0.5 / 1;
  Standard is the default; numbers never appear in the UI.
- **Contrast is guaranteed by tone** (ADR-0023), also at Reduced, after MCU: primary, error,
  success, warning ≥ 4.5:1 against their on-colour, page, card and list tiles; secondary, tertiary,
  on-surface-variant ≥ 4.5:1 on every surface; every on-*-container ≥ 4.5:1 on its container;
  inverse-primary on inverse-surface. A role short of it is moved along its hue (`readable`). Text
  ≥ 4.5:1, outlines and focus rings ≥ 3:1. All preset palettes and sample colours are tested in
  both themes. The custom-colour check reports darkening and warns when primary is close to error
  (OKLab ΔE×100 < 12).
- **Custom roles:** success and warning are M3 custom colours (`customColor`): Aura green 500 /
  amber 500 harmonized with the seed, tones 40 / 100 / 90 / 10 (dark 80 / 20 / 30 / 90). Error is
  the M3 error palette. No info role — info uses tertiary.
- **Amounts (our decision).** Plus (payment, credit) — `tb-positive` (success); minus (a lesson
  charge) — plain on-surface; error (`tb-negative`) only for a debt: a negative balance, the
  «Должники» amounts, the «Долг» figure. A charge is not an error; every ledger and list follows it. Billing KPIs: «Поступило» — success,
  «Авансы» — tertiary. The balance bar of the student's «Оплачено» card turns warning when the
  advance covers one lesson or less.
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

  A status grid (the homework journal) uses the same roles as 48 dp button cells: success, warning
  and error containers; a waiting cell is surface-container with on-surface-variant; an empty cell
  has no fill and a dashed outline-variant.
- **Messages and badges:** `p-message` — role container, no border or shadow, Body Medium. Tags of
  one object (status + «Просрочено») go in a wrapping row, never a column. `p-badge` — error by
  default, `warn`, calm counter `secondary`; a badge on an icon has no outline and sits inside the
  40 px button (M3 placement). The M3 large badge `tb-nav-badge` («999+» at most) counts things to
  do on a navigation item.
- **Surfaces:** window and navigation — surface-container; page content — `surface`, in panes
  (dark: panes surface-container-low); cards, menus, dropdowns — surface-container-lowest (light) /
  surface-container (dark), `--tb-card` in component styles; list tile `--tb-list-item` —
  surface-container (light) / surface-container-high (dark). **Dialogs** (ADR-0044) —
  surface-container-high in both themes: inside a dialog `--tb-card` is the dialog's colour and list
  tiles are surface-container-lowest (`color-scheme.spec.ts`); surface-container-highest is used
  only by fields. The top bar keeps its tone when the page scrolls. Scrim 32 % in both themes.
- **Colours of students and groups** (`core/theme/label-colors.ts`): M3 static colours —
  fourteen reference colours set in HCT (hues about 25° apart, chroma 36–72 — a fifth softer than
  Tailwind 500; tones 34–87 part the close neighbours), each giving `label-<c>`,
  `on-label-<c>`, `label-<c>-container`, `on-label-<c>-container` of both themes from its Fidelity
  scheme, plus its surface containers lowest / low / high and on-surface(-variant)
  (`--p-md-label-<c>-surface-*`). Not harmonized with
  the portal colour; on-roles moved along the hue to 4.5:1; containers at least ΔE×100 10 apart and
  the colour role 3:1 on list and dialog surfaces (`label-colors.spec.ts`). `data-tb-label="<c>"`
  (or `tb-label--<c>`) brings `--tb-label`, `--tb-label-container`, `--tb-on-label-container`
  and the calm `--tb-label-surface` (surface container high) / `--tb-on-label-surface`.
  Teacher only, looked up by id (`TeacherColors`): avatars and group icons take the label container
  and its on-role, a photo keeps its image with a 2 px colour ring; chips of member multiselects
  take the container (`tbChipColors`); rows keep the neutral surface. Dialogs pick the colour in a
  select «Цвет» with a 20 px swatch («Без цвета» — an outlined empty circle). Calendar events (our
  decision, not in M3: M3 has no calendar event) never take the saturated container — ten of them
  side by side read as a rainbow and hide the status: a planned lesson takes `--tb-label-surface`,
  every lesson card a 4 dp stripe of `--tb-label`, a month row a dot of it; details in
  [`screens/schedule.md`](screens/schedule.md).
- **System bars** (`core/theme/system-bars.ts`): `<meta name="theme-color">` carries the top bar's
  colour for the status bar — light surface-container, dark surface (on a phone page of panes:
  `surface`). The manifest's `theme_color` and `background_color` are the bottom bar's
  surface-container of the current theme: the installed app paints the navigation bar with
  `theme_color` and rereads it only when it updates the app, so a theme change reaches it later.
  The meta tag cannot colour the Android gesture bar apart, so the app is **edge-to-edge**:
  `viewport-fit=cover` lets Chrome 135+ on Android draw the page under the gesture bar, the bottom
  bar's surface-container fills that area. Everything fixed at the bottom adds
  `env(safe-area-inset-bottom)`, the shell adds the left and right insets (landscape cutout).
- **Themes:** «Светлая», «Тёмная», «Как в системе», stored on the device; a class on `<html>`.
  Chosen in «Мой аккаунт» → «Оформление» as a connected button group with `light_mode` /
  `dark_mode` / `brightness_auto`.

## 3. Typography

Gallery: `/gallery/typography` — every role with its value and tracking, Markdown.

- Google Sans variable (400–700) with its grade axis, bundled from
  `@fontsource-variable/google-sans/grad.css` (no CDN); dark theme: text grade −25 like the icons
  (ADR-0070); no optical-size axis. Monospace `var(--tb-font-mono)`.
- Roles with the shorthand `font: var(--tb-type-<role>)` plus, in the same rule,
  `letter-spacing: var(--tb-tracking-<role>)` — every role, emphasized ones too
  (`--tb-tracking-<role>-emphasized`; values M3, in rem). The `font` shorthand resets no tracking,
  so a role without the pair inherits its parent's. The pair is written out, not a SCSS mixin, so
  the same form works in `.scss` and in component `styles` strings; `scripts/tracking.mjs`
  (`npm run lint`) fails on a role without its tracking, a deliberate other value takes
  `/* tracking-ok: reason */` in the rule. Page text is Body Large (`:root`). No caps overlines: a
  small label is Label M/L, on-surface-variant, sentence case. Money and figures (`.tb-amount`,
  `.tb-figure__value`) take `tabular-nums` from one rule in `_home.scss`.
- Page title — Headline Medium emphasized (phone: Headline Small emphasized); card and pane section
  title — Title Large emphasized (on a pane Title Medium emphasized, §7); dialog title — Headline
  Small emphasized; subtitles — Title Medium; field labels, buttons, menu items, options — Label
  Large; tooltip, `small`, details — Body Small.
- **Emphasized roles** (M3E, ADR-0044) — `--tb-type-<role>-emphasized`: same size and line,
  heavier. Display S, Headline M/S, Title L — 500; Title M/S, Label L/M — Bold 700 (Headline L and
  Label S have no emphasized token: nothing uses them, `scripts/tokens.mjs`). Weights are 400 and
  500, and 700 only through those tokens (never a bare `font-weight: 600/700`; the preset's tag is
  the one 600). Emphasized marks the exception (titles, the hero time, the active navigation label,
  selected items).
- Wrap between words (`overflow-wrap: break-word`); `anywhere` only for codes, URLs, paths, env
  names and table cells. Empty-state titles have no trailing full stop.
- Dates, plurals and numbers — glossary (`CountPipe`, non-breaking space between number and unit).

## 4. Icons

Gallery: `/gallery/icons`.

Material Symbols Rounded (ADR-0046), weight 400, outlined (`'FILL' 0`); filled (`tb-i--filled`) only
for the active navigation item and checked states.

- **Markup:** `<i class="tb-i tb-i-<name>" aria-hidden="true"></i>`; `icon="tb-i tb-i-<name>"` on
  `p-button`; `icon="tb-i-<name>"` on `tb-empty-state`. The class names the symbol
  (`tb-i-calendar_month`) and is always written whole: `npm run icons` finds the classes in `src/`
  and builds the subset font `core/theme/symbols.woff2` with the map `core/theme/icons.scss`. In
  generated content — `@include icon-font; @include glyph('tb-i-<name>')`.
- **Sizes:** 24 px (lists, navigation, icon buttons), 20 px in labelled buttons, 18 px in chips;
  `--tb-icon-opsz` follows the size. Dark theme: grade −25 (ADR-0070).
- A glyph is a private code point with an empty alternative text: nothing shows before the font
  loads and screen readers skip it; the meaning is in the label or the tooltip.
- **PrimeNG's own icons** are SVG components: `npm run icons` also writes our symbols as masks
  (`core/theme/prime-icons.scss`, map `PRIME` in the script) and `styles/_icons.scss` masks the box
  (select arrows, «×», date picker, number steps, checkbox, paginator, sorting, toast and message,
  busy, filters). 24 px; 20 in number steps, 18 in the checkbox and the sort mark. A new component
  showing another PrimeNG icon adds it to `PRIME`.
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

M3 breakpoints (600 / 840 / 1200 / 1600 px, ADR-0048) as em ranges, the same in CSS and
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

- **Regions:** the window and the navigation (rail, top bar, bottom bar) are surface-container;
  page content lives on `surface` in panes, at every width.
- **Rail** (`side-nav.ts`, M3E navigation rail): brand · «Создать» (teacher) · destinations ·
  spacer · bottom group (teacher «Настройки», everyone «Справка», «Аккаунт»). From medium it runs
  the full window height (sticky, `z-index` 1001 so the «Создать» list paints over the page); its
  brand stands in the row of the top strip, which starts where the rail ends (`--tb-rail-width`).
  - Brand: the portal logo (`tb-portal-logo round`) and name, plain text, not a link; expanded rail
    28 px logo + name in Title Large emphasized (a name over 14 characters: Title Medium
    emphasized, two lines at most, the full name in `title`); collapsed rail the 40 px logo, name
    `tb-sr-only`.
  - Items: the pill indicator in secondary-container moves on `--tb-spring-fast-spatial`; the
    active icon is filled (`'FILL' 1` on `--tb-spring-fast-effects`), the active label Label Medium
    emphasized. Labels are never truncated: a larger font wraps them with hyphens.
- **«Создать»** (`core/layout/create-menu.ts`, ADR-0048): the teacher's one create action, under the
  brand (none for student and admin, none in the rail on compact). Small extended FAB in the
  expanded rail, FAB in the collapsed rail; elevation 0 inside the rail, primary-container; 16 px to
  the destinations. It opens `tb-fab-menu` (§7) with seven items — Занятие, Задание, Оплата,
  Ученик, Доска, Учебник, Сообщение — the current section's item first. *Against M3:* seven items
  (M3: up to six — «Доска» and «Учебник» are two kinds of one section) and one global entry point
  on a rail. An item opens `/teacher/<section>?create=<kind>`; the section opens its form via
  `openOnCreate()` (`core/routing/create-param.ts`) and drops the parameter with `replaceUrl`.
  «Сообщение» is a `button` item that opens the broadcast dialog over the current page
  (`NewMessageState`, `NEW_MESSAGE_DIALOG`, focus back on the FAB). From 600 px it is the screen's
  only FAB: a section renders its `tb-page-fab` only on compact. Actions «Создать» does not make
  keep their header button at every width.
- **Bottom bar** (compact, M3E flexible navigation bar): five destinations of the role (`BAR_ITEMS`
  in `shell.ts`), no «Ещё»; no top border; indicator and active item as the rail. Its background
  extends under the gesture bar: the content keeps 64 px, `padding-bottom:
  env(safe-area-inset-bottom)` grows the bar (§2 «System bars»). The other destinations and the
  rail's bottom group are in the **modal expanded rail** under ☰: `p-drawer` + `tbModalDrawer` on
  the start edge, scrim 32 %, closed by Esc, the scrim, a destination or its `menu_open` button
  «Закрыть»; focus back to ☰; 280 px wide; items as wide as their label, ≥ 64 px
  (`minmax(64px, auto)`). Destinations per role: [`screens.md`](screens.md#frame-by-role).
- **Top bar** (sticky, no divider): from medium the **top strip** — 80 px (*ours*), the global
  search in the middle (teacher), the bell at the end; on compact the M3 small top app bar: ☰
  («Разделы», `aria-haspopup="dialog"`), the section title in Title Large on one line (not a
  heading: the h1 stays in `tb-page-header`), search icon (teacher), the page's own icon actions
  (the bell is never replaced), bell. There is no user button: the account is a navigation item.
- **«Аккаунт»** — the last item of the rail's bottom group and of the ☰ drawer, for every role: a
  24 px `tb-avatar` (photo or initials) in place of the icon, the user's name as the label (two
  lines at most in the 96 px rail, never hyphenated; «Аккаунт» while the name is unknown),
  accessible name «Аккаунт: <имя>». It leads to `<area>/account`; active as any item
  (`NavItem.account`). Theme, language and «Выйти» live in «Мой аккаунт» («Оформление»).
- **Global search** (`core/search/global-search-view.ts`, teacher): in the top strip the M3 docked
  search bar (`tb-search-field`, §9, with the hint chip «Ctrl K» / «⌘ K») and under it the search
  view — a surface-container dropdown, 28 px corners, results grouped «Ученики · Группы · Задания ·
  Доски · Учебники» (up to 5 each, «Ещё N»); states: hint, loading, no results, group failed. ARIA
  combobox + listbox (`aria-activedescendant`); ↑ ↓, Enter, Esc. **Ctrl K / ⌘ K** focuses the bar.
  Compact: the top bar's search icon opens a full-screen search view with «back»; focus returns to
  the icon.
- **Tabs** `tb-tabs` (M3 primary tabs, every tab bar): one indicator per bar (`::after` of the tab
  list, placed under the active `tb-tab-label` by `shared/ui/tab-indicator.ts`) as wide as the
  label; an optional 20 dp icon before the label. Tabs keep the width of their label from the start
  edge and scroll; `tb-tabs--fixed` — two or three short labels that share the width (the bell's
  «Входящие · Отправленные», the editor on a phone). The state layer and the ripple are clipped to
  the tab's pill shape (*ours*: M3 gives tabs no shape); hover only where a pointer hovers, focus
  only on `:focus-visible`. The tab is in the address (`?tab=`), the default one left out.
- **Card tab row** `.tb-tabs__bar` (the student's and the group's card, 488.11a; `_sheets.scss`):
  the tab list and, at its end, the card's save actions `tb-card-save-actions` (`CardSave`, the
  profile binds its form). It sticks to the top of the scrolling pane (single pane: under the top
  bar) with the 1 dp divider under the whole row. While Профиль differs from the saved data the row
  shows «Отмена» (text) · «Сохранить» (filled), the confirming one at the trailing edge (**M3**: the
  full-screen dialog's Save in its header, confirm closest to the edge), and the tab carries a
  6 dp dot (**M3** small badge size; primary, not error, is *ours*); without changes the pair is
  hidden (*ours*: no disabled pair on every visit). Compact keeps the same row (*ours*: the pane
  header scrolls away in a single pane, the sticky row does not).

## 7. Panes and page anatomy

Gallery: `/gallery/frame`.

- **Panes** (`shared/ui/panes.ts`, M3 canonical layouts): `tb-panes` holds `tb-pane`s of kind
  `fixed` (360 dp on expanded, 412 dp from large), `flexible` (the rest, at least one) or `sheet`
  (standard side sheet ≤ 400 dp). Every pane, side sheets too, is one tone with the same lists. A
  pane is a `surface` sheet with 28 dp corners, 24 dp inner padding (16 on compact); M3 spacers and
  margins between and around panes. From expanded panes stand side by side and each scrolls on its
  own; below they follow one another and the window scrolls: a new page (path or detail query) opens
  at the top, «Back» returns to the place, a tab or a filter in the query keeps it
  (`core/routing/page-scroll.ts`). Focus order = template order = visual order; `label` makes a
  pane a named region. The shell drops its content padding for a page of panes.
- **Drag handle** (`shared/ui/pane-handle.ts`, M3 drag handle): `tb-pane kind="fixed"` or
  `kind="sheet"` with `resizeKey="<page>"` gets a handle in the spacer on its flexible side while
  the panes stand side by side (none in `single`); a resizable sheet drops its 400 dp cap (360 dp
  up to half the panes, as a fixed pane). The docked notifications sheet (extra-large) has the same
  handle in the page's trailing margin; the page beside it gives way (`beside`). The morph runs on
  `--tb-spring-standard-fast-spatial`; no tooltip; hit zone the 24 dp spacer plus 8 dp over each
  pane. Limits: from 360 dp, the flexible pane keeps 360 dp, at most 50 % of the panes; CSS
  `clamp()` keeps them on window resize, the stored width stays. A drag writes `--tb-pane-width`
  once a frame (pointer capture, no change detection), the panes drop their motion, the page gets
  `col-resize`; a drop within 24 dp snaps to 360 dp, 412 dp or the centred split on
  `--tb-spring-default-spatial`. Double click or Enter: default width ↔ last custom one; ←/→ 16 dp
  (mirrored in RTL), Home/End to the limits; `role="separator"` with `aria-valuenow/min/max` in px.
  The width is kept in `localStorage` under `tb.pane-width.<userId>.<resizeKey>`.
- **List-detail:** `injectListDetail(() => routeHasDetail)` — from expanded both panes; on compact
  and medium the list or the detail by the route, the detail with «back» (`tb-page-header [back]`).
  `tb-panes medium="two"` with `injectListDetail(open, 'two')` keeps both panes on medium at 50 %
  (Settings only).
- **Pane scrolling:** a pane is a clipped rounded shell (`overflow: clip`) with `tb-pane__scroll`
  inside, so the bar never sticks out past a corner; the bar is thin, its track keeps 16 px from
  the corners, the thumb a rounded outline-variant bar (Firefox `scrollbar-width: thin`); dialogs,
  sheets and the search results the same. **Persistent heading** `[tbPaneHeader]` /
  `<ng-template tbPaneHeader>` (`PaneHeader`, registers with the enclosing `Pane`): the title,
  search, filters and save actions stay above the scroll with a fixed 16 px gap; no nested scroll
  list; without a pane it renders in place; compact keeps the window's scroll.
- **Phone page of panes:** the pane has no surface and corners, the window and the top bar take
  `surface` (`SystemBars` the same), the pane's own 16 px are the side room; the bottom bar keeps
  surface-container. The gap under the top bar is one `--tb-top-gap`, 8 px: the pane header and
  scroll area (`shared/ui/panes.ts`), a pane header that takes no room (`styles/_phone.scss`) and
  the shell content (`core/layout/shell.scss`) take it on top, 16 px at the sides and the bottom.
  From medium a page without panes takes the same 8 px; the pane sheets stand flush under the top
  strip. On a phone a card stands on the 16 px margin with 16 px inside, a card with a list or
  search too.
- **Page rhythm** (ADR-0068): one value per place.

  | Place | Value | Token |
  |---|---|---|
  | Screen margin | 16 px compact, 24 px wider | `--tb-margin` |
  | Section → section (page and pane) | 24 px | `--tb-gap-section` |
  | Page header → first content (the parent's gap) | 16 px | `--tb-gap-header` |
  | Section title → its content, block → block in a section | 12 px | `--tb-gap-title` |
  | Under the top bar | 8 px | `--tb-top-gap` |
  | Inside a card surface (section card, setup and portal cards, preset card) | 20 px; 16 px compact | `--tb-surface-padding` |
  | A hint under a field or a list (indent from the card edge) | 20 px | `--tb-hint-indent` |
  | Inside an element (title and supporting lines) | 2–4 px | `--tb-space-half`, `--tb-space-1` |

- **One column inside a pane** (ADR-0021, ADR-0048): a pane is never narrower than 360 dp; inside
  it sections are stacked (`tb-stack`, or `tb-pane--stack` on the pane itself; 24 px apart) by
  importance (what needs action first); running text at most 66 ch; no card grids except the feeds
  named in [`screens.md`](screens.md), with a fixed column order that is also the reading order.
  Columns only inside one row of data (name — value, table columns, row buttons, filter fields).
- **Settings grid** `tb-settings-grid`: every section of Settings (teacher and administrator,
  «Аккаунт» too) lays its cards in CSS columns: two while each gets 360 dp, else one; the cards flow
  down and the browser balances the columns; 24 px between cards and columns. A card never splits;
  cards that belong together go in one `tb-stack`.
- **No wrapping cards in a pane:** inside `tb-pane` a `p-card` has no surface, corner or padding —
  the section title stands on the pane (Title Medium emphasized), its rows or blocks (`tb-list`,
  `tb-figures`) lie under it, 12 px apart; the list group's outer corner is 16 px. The one container
  left is the filled `tb-hero`. *Exception* `tb-section-card` (the assignment editor): an M3
  outlined card — surface-container-lowest, 20 dp corners, 20 dp inside, the title (Title Medium
  emphasized, one style for `.p-card-title`, `tb-subtitle` and the field label that titles the card
  — «Кому», «Задание»; a sub-title such as «Срок» stays Label Large) 12 px under the top; the
  cards of a form stand 16 px apart.
- **Header** `tb-page-header`: «Назад» icon button on nested pages (tooltip = destination); h1; «?»
  help if the section has an article; a detail line; actions on the title line (56 px), the main one
  last. On a phone a section page hides its title (kept for screen readers; the top bar names the
  section) and «?»; nested pages keep «Назад» + title on one line; actions go under it, equal width.
  A title the teacher types (the assignment editor, `tb-page-header--one-line`) stays on one line
  cut with «…», the actions on its right at every width (a phone: «?» under ☰).
- **Sections** — a titled block (`p-card` h2, Title Large; Title Medium emphasized on a pane);
  section actions tonal in the title row (`tb-card-title__actions`). A section holding the page's
  only list gets a hidden `h2.tb-sr-only`. `tb-fold-card` exists but no page uses it.
- **Main action** — one per page: on compact the extended FAB `tb-page-fab` (primary-container,
  always visible); from 600 px «Создать» or, when «Создать» does not make it, the last header
  action, filled. FAB only for create / record.
- **FAB menu** `tb-fab-menu` (M3E FAB menu): the FAB «+» opens up to six items and turns into the
  round «Закрыть» (primary, at every width; the full corner is 28 px, not 999 px, so the
  overshooting spring never dips to sharp corners). Pressed, the FAB shrinks to 96 % on
  `--tb-spring-fast-spatial`; the icon turns 90°; items enter one after another and leave on an
  effects spring. Esc, a tap outside, focus leaving or an item close it; focus goes to the first
  item and back; ↓ ↑ Home End move. In the rail (`variant` `rail` / `extended`) the list opens 8 px
  under the FAB, start-aligned.
- **Key figures** `tb-figures`: one tonal block (`--tb-list-item`, corner 16), two columns, each a
  `tb-figure__label` (Label Small, sentence case) over `tb-figure__value` (Headline Small);
  `tb-figure--wide` spans both. Ours (not in M3): the card's title is indented by the block's 16 px
  padding, so it starts where the figures' text does. Name — value pairs: `tb-stats` / `tb-stat`
  (name left, number right, details below). Ours: a « · » separator stays inside one text node of one
  flex item (never a span of its own beside the text in a `tb-list__title`, whose flex gap would make
  it 8 px on one side only); a lesson card of the calendar has 8 px at the sides, 4 px above and below
  and 4 px of air to its column.
- **Hero** `tb-hero` — the filled primary-container card of the nearest lesson, the portal's one
  hero moment, one for both home pages (488.7: global classes `tb-hero__*` in `styles/_home.scss`,
  each page its own content); it carries only on-primary-container (links underlined). Layout:
  [`screens.md`](screens.md#nearest-lesson-hero).
- **Answer panel** (student task): an outlined container (corner 16, outline-variant, `--tb-card`),
  «Мой ответ» title, a text field, the attachment rows, assist chips «Фото тетради» / «Файл» and the
  filled «Сдать» at the end. On compact it is the phone bottom action bar, the field shrinks to two
  rows.
- **Phone bottom action bar** `.tb-bottom-actions` (the compact assignment page and the student
  answer panel): sticky at the bottom, surface-container-low, 28 dp top corners, 12 / 16 px inside,
  40 dp buttons; one button fills the row.
- **Forms on a page** — buttons in `tb-form-actions` bottom right, full width on a phone; a form
  keeps a readable width (`tb-form--narrow`) unless it is a review or editor form.
- **Toolbar above a list** `tb-toolbar`: search first, filters and period after; it wraps.
- **Print** (`styles/_print.scss`): the shell hides its app bar, rail, bottom bar and sheets,
  `tb-panes` / `tb-pane` flow at full height without their corners and surface; a page marks
  screen-only parts `tb-no-print` (fields, buttons, editors) and paper-only ones `tb-print-only` (a
  heading, rendered Markdown); print takes the light system colours `Canvas` / `CanvasText` and
  keeps a `p-card` whole.

## Part C — Components

## 8. Buttons

Gallery: `/gallery/buttons`.

Variant = **weight**, colour = **one accent** (ADR-0045): filled is primary (the portal colour),
tonal is neutral secondary, red only destroys; green and amber are statuses, never buttons. M3E
small buttons: 40 px pill (icon button 40×40, 48 px target), Label Large, 20 px icon (icon buttons
24 px), shape morphs while pressed. Never `size="small"` (32 px is `tb-button-xs`), `success`,
`warn`, `info`, `help`, `contrast`. Outlined only as `variant="outlined"`, for the secondary action
beside a page's filled main action («Изменить» next to «Проверить N работ») and for «Сегодня» of
the calendar; never a second outlined button in the same bar.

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
- **Size XS** `tb-button-xs` (M3E extra small, 32 px; the 48 px target is an invisible `::before`):
  only a text button on a status line inside a row — «Позвать» of the teacher's Today.
- **Size M** `tb-button-m` (ADR-0045, M3E medium, 56 px; Title Medium label — *ours*); split
  `tb-split--m` (trailing 56 px, 26 px chevron, inner corners 4 px, 12 px pressed). Only in the
  hero.
- **Connected button group** `tb-button-group--connected`, `p-selectbutton`, `tb-segment-group` —
  **toggles only** (a value, a view, a filter), M3E connected group: unselected tonal
  (secondary-container), selected primary and fully round; no outline. `tb-segment-group`
  (`@shared/ui/segment-group`) is the list-view variant: `role="group"` with a name, `aria-pressed`,
  a count after the label, takes the whole width. Examples: «Итог» of a lesson, a member's
  attendance, «На проверку · Активные · Готовые», «Ученик · Группа», «Согласовать | Отклонить».
  **Outlined variant** (`tb-segment-group [outlined]`, M3 segmented buttons, and the calendar views
  `tb-fc-segments` restyled to it; the homework list's «Списком · По ученикам» and «Активные ·
  Черновики · Готовые», «Доски · Учебники» of Materials, «Неделя · Месяц · Список» of the calendar):
  the chosen button secondary-container with a leading check that replaces its own icon
  (`[checkmark]="false"` leaves it to the colour — the filter «Активные · Черновики · Готовые»). A
  screen takes one variant for all its groups; the other screens keep the tonal one.
- **Standard button group** `tb-button-group` (M3E button group) — actions side by side; a pressed
  button morphs its shape; the neighbours' width change is not done (*ours*). Never a primary button
  in a connected group: it reads as «already selected». A dialog footer keeps its own 8 dp (§11). A
  decision pair of actions («Вернуть на доработку | Принять», «Проведено | Пропуск» under a past
  lesson, the student's «Перенести | Отменить» on a phone) is a standard group, not a connected one;
  `tb-button-group--fill` spreads it across its surface in equal parts with 16 px sides.
- **Split button** `tb-split` (M3E small split button; «Начать урок» | «Открыть в браузере»): inner
  corners 4 px (8 px pressed); while its menu is open the trailing part is round and the chevron
  turns 180° on the standard fast spring. The arrow has only an `aria-label`, no tooltip.
- **Stepper** `p-inputnumber.tb-stepper` (the points of a question; M3 publishes none): «− N +» in
  one 40 dp pill with a 1 dp outline, 40 dp icon buttons, the value Title Medium emphasized; the
  field stays a spinbutton (↑ / ↓ change it).
- **Drag handle** `.tb-drag-handle` (rows that reorder: quiz questions, options): a 40 dp icon
  button with `drag_indicator` that CDK drag-drop uses as the handle; ↑ / ↓ on it move the row and
  keep the focus there, so dragging is never the only way.
- **Icon buttons:** tooltip = accessible name, with row context («Отменить занятие: Анна, 14:00»);
  help «?» names the article («Справка: Портал»); menu buttons have `aria-haspopup` +
  `aria-expanded` (`tbAttributes`).
- **Tooltip** = M3 plain tooltip. Placed centred **below** the element and flipped above by
  PrimeNG when there is no room, never to the side, kept inside the window; max width 240 px. The
  default is set once in `@shared/ui/tooltip-defaults` (applied in `app.config.ts`), so `pTooltip`
  needs nothing extra. Shown on hover and focus, on a phone by long press.

## 9. Fields

Gallery: `/gallery/fields` (chips: `fields/chips.ts`).

- **M3 filled text field, 56 px, is the only field style** (ADR-0050) for every control of a
  `.tb-field`: native `input` / `textarea` (`pInputText`, `pTextarea`), `p-select`, `p-multiselect`,
  `p-datepicker`, `p-inputnumber`, `p-password`, `p-autocomplete`, `tb-member-picker`. The rules are
  the global `.tb-field` block of `styles/_fields.scss`; no feature picks a variant. Not
  `.tb-field`, so not filled: the search field, `p-selectbutton`, chips, checkboxes, toolbar
  controls outside forms.
- **Markup:** the `label` first, then the control (or a `tb-copy-row` / `tb-inline` row whose first
  child is the control), then the optional supporting text `small.tb-hint`. Every field has a
  visible label (filters too); a field with its own header (`tb-field__header`) keeps the label
  above.
- *Ours:* the active indicator is on-surface (*against M3*: on-surface-variant is too weak on a
  dialog) and drawn as an inset shadow so nothing shifts; the fill differs from dialog, card or pane
  by only 1.05–1.4:1, so the indicator (11–17:1) tells the field apart; the placeholder shows only
  while the label is small; "populated" comes from PrimeNG state classes (`p-filled`,
  `p-inputwrapper-filled`, a select label that is not `p-placeholder`); a native control shows the
  24 px error icon at its end when `aria-invalid` / `p-invalid`, a composite one keeps its arrow; a
  textarea's label has the fill, so scrolled text never runs under it; PrimeNG form tokens are
  overridden on `.tb-field`, the global `inputVariant: 'filled'` is not used (it would also fill
  search and toolbar controls).
- **Required:** `*` after the label + `aria-required` (`tb-field--required`); optional unmarked.
- **Errors:** `<form tbFieldErrors>` (`shared/ui/field-errors.ts`) shows the text under the field
  (Body Small, error, replacing the hint), sets `aria-invalid` / `aria-describedby`, maps server
  codes (`login.taken`) to their field; a submit with errors shows all and focuses the first.
- **Search field** `tb-search-field` (`@shared/ui`, a form control) — the M3 docked search bar,
  focus shown by the state layer; «×» «Очистить поиск» while there is text (Esc clears); the
  browser's own clear button is hidden; it takes the full width of its pane or card and «×» never
  resizes it. A dropdown filter is the same pill, 48 px, named «Поиск».
- **Copy field** `tb-copy-field` (`@shared/ui`) — a read-only field (a link, an address, a code with
  `mono`) with a round 40 px «Копировать» icon button centred on the field; a snackbar confirms the
  copy.
- **Markdown field** `tb-markdown-field` (`@shared/ui`; the assignment text, the lesson plan) — the
  label with the connected «Текст · Просмотр» (`p-selectbutton`) beside it, the text area or the
  preview (`tb-markdown`), the hint ending with what Markdown can do; the preview keeps the height
  of the text area, so switching never moves the page. Its own `tbFieldErrors` shows the errors of
  its control.
- **Typed entry** (dates and times, ADR-0067): every date and time field takes typing; the parser
  (`shared/dates`) accepts dots, slashes, dashes and spaces, a leading 0 or none, a 2- or 4-digit
  year; times «14:30», «1430», «14.30», «14 30», «9» → 09:00. No input masks; the value is formatted
  only on Enter or leaving the field, unparsed text stays and gets a field error. The trailing icon
  button is the only way into the picker and a separate tab stop. The format («ДД.ММ.ГГГГ»,
  «ЧЧ:ММ») is the placeholder, shown while the label is small; no clear button.
- **Date** `tb-date-field` (`@shared/ui`, value `Date`, `minDate` / `maxDate`, a month mode) — the
  filled field with a trailing `calendar_month` icon button «Выбрать дату» that opens the **M3 modal
  date picker** on every window size (*against M3*, which docks it from medium: one picker pattern
  for date and time, ADR-0067): `tb-dialog kind="alert"`, 360 dp, the motion of dialogs (§1); the
  scrim, Esc or «Отмена» close without change, «ОК» keeps the picked date (picking a day or a month
  only marks it). The month or year list replaces the grid.
  - *Ours* (M3 publishes no measurements): 12 dp around the day grid, 24 dp to the supporting text,
    the headline and the actions; on a phone narrower than 376 px the dialog keeps 8 px from the
    window edges and the 7 grid columns share the width; no edit icon — typing stays in the field;
    type — supporting text Label Medium, the picked date Headline Large, menu buttons and list items
    Label Large, weekdays and days Body Large. Rows 48 dp: header ‹ month ▾ › ‹ year ▾ › (the month
    short, «сент.»), weekdays, days in 48 dp cells; a divider under the header while a list is open.
    Lists: the 12 months, the years from `minDate` (or this year − 10) to `maxDate` (or + 10),
    opened at the selected one; the selected item and a pressed menu button are primary /
    on-primary. The picker body is a group named by the field's label. The day grid is PrimeNG
    `p-datepicker [inline]` with its header hidden; our header shows a month through `defaultDate`,
    paging in the grid comes back through `onMonthChange`. The month mode (monthly report) has no
    grid: the year header and the month list. The list ↔ grid swap fades on fast effects.
  - **Keyboard** (M3): arrows a day, Page Up/Down a month, Shift+Page Up/Down a year, Home/End,
    Shift+M / Shift+Y open the month and year lists, Enter picks, Esc closes; focus returns to the
    icon button. The previous / next tooltips name their keys («Следующий месяц (Page Down)»).
  - **Screen readers:** `role="grid"`, weekdays as column headers (full name in `abbr`); each day
    named by its full date («понедельник, 17 августа 2026 г.»); the menu buttons say what they
    choose and the current value, with `aria-expanded`.
- **Time** `tb-time-field` (`@shared/ui`, value `HH:mm`, input `step` 5 or 15) — the filled field
  with a trailing `schedule` icon button «Выбрать время» that opens `tb-time-picker`, the **M3 modal
  time picker**, 24-hour (dial and input views; hours 0–11 on the outer ring, 12–23 on the inner;
  screen readers hear «9 часов из 24» / «30 минут из 60»; inputs named «Час», «Минута»).
  - *Ours:* horizontal layout below 560 px of window height, input view only below 400 px — the
    picker never scrolls; digits Display Small (the scale has no Display L/M), headline Label
    Medium, dial labels Body Large, input labels Body Small; the dial view opens by default (the
    field already takes typing), the last view chosen is remembered for the session; after an hour
    is picked the dial turns to minutes; minutes show every 5, the dial snaps to the field's step,
    typed minutes are kept as typed. Keyboard: the dial is one tab stop, arrows move by an hour or
    the step, Enter confirms the hour, then the time; Esc cancels. The numbers swap and the
    selector colours change on fast effects.
- **Date and time** `tb-date-time-field` (`@shared/ui`, value `Date`, inputs `label`, `minDate`,
  `step`; M3 has no combined picker, ADR-0067): two fields in one row — date, then time («Время»,
  id `<inputId>-time`) —, each with its own label, 3fr / 2fr with a 16 dp gap, never stacked; its
  one error (a wrong text, too early) goes under the row; `minDate` stays (today: no time before
  now, rounded up to the step); the row joins the two into one moment and splits it back in the
  zone the screen already works in (`shared/dates/date-time`, `shared.time` rules).
- **Password** — `tb-password-toggle`, a 40×40 icon button inside the field, «Показать пароль» /
  «Скрыть пароль», `aria-pressed`.
- A 40 px button next to a 56 px field is centred on it (`tb-copy-row`).
- **Textarea** resizes only vertically and never wider than its field.
- **Autosave** (settings and «Мой аккаунт»): a field or switch saves on change (leaving a text
  field, Enter, a switch or select at once) and answers with a short snackbar (the page says
  «Изменения сохраняются сразу» once); such a page has no «Сохранить» and no «Отменить изменения?»
  guard. The one exception is a group whose change is visible to everyone and needs a look first
  («Портал»): it keeps a draft and, while the draft differs from the saved state, a save row
  «Отменить» / «Сохранить» under the colour choice (no floating bar). Groups are outlined
  `.p-card.tb-section-card` cards.
- **Save row** `.tb-save-row` (`styles/_panes.scss`; *ours*, **M3** publishes no such row; **M3**
  allows a selection that waits for «Сохранить» on a page that has to be saved): a form that waits
  for «Сохранить» shows the row only while it differs from the saved state — `.tb-save-row__text`
  with what is unsaved (or the error of the failed save), then «Отмена» (text) and the filled
  «Сохранить». It sits on «Портал» under the colour choice; the student's and the group's Профиль
  save from the card tab row instead (488.11a, «Card tab row»). Such a form registers
  `guardUnsaved`, and its page asks «Отменить изменения?» before it is left (`canLeave`, and
  before another tab of the card).
- **Profile sections** (`.tb-profile`, `_panes.scss`; 488.11a): every card of a card's Профиль —
  its own and those of other features in it (price, parents, video meeting) — is the settings
  section card (`tb-section-card--flow`: outlined, Title Medium emphasized headline, 12 px between
  blocks; no card on compact), all in one `.tb-settings-grid`, so the two columns balance; the
  error of a failed save stands over the grid. *Ours*: **M3** publishes no form layout.
- **Member field** `tb-member-picker` (`identity/parts`): a grouped multiselect with one search,
  Students / Groups sections, removable typed chips and clearing; both kinds in one dropdown, the
  type before the chip label, an optional limit. Callers wrap it in `.tb-field` with a label for
  its `inputId` and use a reactive control. Unavailable options cannot be newly chosen; prefilled
  unavailable or missing ids stay visible (missing names fall back to ids) and removable. It stores
  `{ kind, id }`; the caller resolves groups (`memberRecipients` deduplicates against available
  students); an empty group choice never becomes a broadcast to everyone.

## 10. Lists, tables, chips, cards

Gallery: `/gallery/lists`. Rows, chips and cards keep their own M3E / M3 spacing (ADR-0068), not
the page rhythm of §7.

- **Every list of data in a card, pane or dialog is a segmented list** `ul.tb-list` (M3E list; CSS
  subgrid: lead, text and trail columns shared by all rows, so buttons line up): tiles
  `--tb-list-item`, 2 px gap, inner corners 4 px, outer `--tb-list-outer` (§1; a single tile has it
  on all corners), height ≥ 56 px, M3E list paddings (the settings rows `tb-tile` and the phone rows
  of `tb-cards` the same). No custom row markup for data. Lists that read as one (the editor's
  textbooks and files) sit in `tb-list-group`: 2 px apart, the outer corners only on the first row
  of the group and the last.
  - `tb-list__lead` — 40 px secondary-container circle: people `tb-avatar` (`@shared/ui/avatar`:
    photo cut to a circle, otherwise initials; `size` 1.5rem only in a chip, 2rem in a dense journal
    row, 40 px by default; the account photo is a picture, not an avatar), an icon for things. A
    list whose icon only decorates takes `tb-list--no-phone-lead` (on a phone the icon goes); lists
    of people keep avatars; `tb-list--no-lead` has no icon at all. Our decision: the icon takes
    its container by meaning — `tb-list__lead--success` payment, `--warning` waiting for review,
    `--error` overdue, `--tertiary` AI; a lesson and a neutral row keep the secondary one. A student
    or group colour (`data-tb-label`) wins. An overdue assignment shows a «Просрочено» danger tag in
    place of «Выдано».
  - `tb-list__text` — `tb-list__title` (Body Large) + `tb-list__supporting` (Body Medium,
    on-surface-variant). The list panes of «Ученики» and «Задания» and the editor's «Материалы» take
    `tb-list--clamp`: at most two lines of each, cut with an ellipsis, the full text in the detail
    beside.
  - `tb-list__trail` — an amount (Title Medium, `tb-list__trail--amount`), a status or ≤ 3 actions;
    `tb-list__trail--icons` keeps a status and icon buttons on the right on a phone. Rows share the
    trailing column; a list whose rows differ much in it (the students: a debt, a tag or nothing)
    takes `tb-list--own-trail`: each row has its own columns, and a row without `tb-list__trail`
    gives the width to the text.
  - **One place for row buttons** (`$row-buttons` in `styles/_lists.scss`; any button: `p-button`
    or a link `a[pButton]`): on the right of a wide list; in a narrow one (the list < 26 rem — a
    phone, a narrow card such as the queue of Today) under the text, from the title's start to the
    tile's end, the lead keeping its column; buttons keep their own width, the first one at the
    title. *Ours* (M3 has no stacked list item): 12 px between the text and the buttons
    (ItemBetweenSpace), the tile's 10 / 16 px paddings. `tb-list__trail--inline` keeps one button
    beside the text; an amount goes under the text while its icon button stays on the right. No
    screen places row buttons its own way.
- **Row interaction:** only rows that open or select as a whole have the hover state layer
  (`tb-list__link` — a title link whose `::before` covers the row, `tb-list__stretched` — a button
  over the row, `tb-list__item--link`); their extra controls (`⋮`) stay above it; static rows have
  none. The row of the open detail is `tb-list__item--current`: secondary-container, title weight
  500, also over a student's colour.
- **Swipe** `tbSwipe` (`@shared/ui/swipe`, phone): follows the finger and fades, ≥ 30 % of the width
  acts, otherwise it comes back; vertical moves stay the scroll.
- **Tables** — `p-table styleClass="tb-cards"`: rows are the same tiles (no cell lines, 2 px gaps);
  on a phone each row becomes a card «column: value» (`data-label`); main column `tb-col-main`,
  amounts `tb-amount`; row typing `tbRowType`.
- **Tags** `p-tag` — one shape on every width: 24 dp, 8 dp corners, 12 / 600, no wrapping, colour
  by §2, a 16 px icon.
- Not data lists — wizard steps, help items, checklists, bot capabilities, files before upload —
  are plain text lists.
- **Filter chips** `tb-filter-chips` (`@shared/ui/filter-chips`, M3 filter chips): single-select,
  `role="group"` with a name, each chip a button with `aria-pressed`. The set wraps, 8 dp gaps, a
  48 dp target, a count after the label (Label Large emphasized) when not zero. A long set
  (`[oneRow]="true"`, the students of the schedule): one row, the chips that do not fit are measured
  (`ResizeObserver`) and go to a «Ещё N» chip (trailing drop-down arrow, at least 88 dp wide) that
  opens a menu of them; the first chip and the chosen one always stay in the row. **Menu chip**
  (`[menu]`, M3 dropdown filter chip; «Кому: все ▾» of the homework list on a phone): a second
  filter after the set, a trailing arrow and no check; it opens a `p-menu`, and while a choice is in
  force it is selected and names it («Кому: Анна»). `[scrollable]` (a phone): one row that scrolls
  sideways without a visible scrollbar (touch and keyboard still scroll, the focus ring has 6 px of
  room), the chips keep their width.
- **Outlined select** (the «Кому» of the homework list): M3 outlined field shrunk to 40 dp (*ours*)
  to stand beside the segmented buttons — 8 dp corners, a leading 18 dp person icon, «Кому: все ▾».
- **Assist chips** `tb-assist-chip` (`@shared/ui/assist-chip`, M3 assist chip: a smart, optional
  action next to a field — «Файл», «Учебник», «Видео» under a text): a leading primary icon
  (`icon="attach_file"`), a 48 dp target. `[dashed]="true"` — the chip that adds a missing entity
  («Ученик или группа», «+ План» / «+ ДЗ» of the lesson card; dashed border); `[menu]="true"` — it
  opens the host's menu (`aria-haspopup="menu"`), `ariaLabel` names a short label («Добавить
  план»). Not an outlined button (§8): it needs no filled action beside it.
- **Input chips** `tb-input-chip` (`@shared/ui/input-chip`, M3 input chip: a chosen entity the user
  can remove): a leading 24 dp `tb-avatar` or 18 dp icon (`<… lead>`), the label, a trailing «×»
  named «Убрать: <name>». With a dashed assist chip at the end it is the «Кому» field of the
  assignment editor: `tb-member-picker` `[bare]` keeps the data and the panel (`open()`), the chips
  are the field. `[readonly]="true"` drops the «×» (the students an assignment is already given
  to). `[menu]="true"` makes the label a button (`aria-haspopup="menu"`) that opens the host's menu:
  the AI context chips «Учитываю об учениках» (`ai/student-context.ts`) pick one value of a tag that
  differs across recipients that way. Such a mixed chip is in the warning tone — warning-container
  fill, warning border, on-warning-container label and icon; otherwise the 18 dp `sell` icon is
  primary. On a phone sheet the chips keep one scrolling row.
- **Section list** `tb-section-nav` (`@shared/ui/section-nav`, the contents of a long page, e.g. the
  assignment editor from expanded): a one-line list in the M3 navigation-drawer manner — 48 dp items
  (*ours*: lowered for an in-page list), full corners, a leading 20 dp icon, Label Large; the
  section in view is secondary-container and Label Large emphasized (`aria-current="location"`); a
  click scrolls to the section. About 200 dp wide and sticky; hidden below expanded and while a
  supporting pane is open. Optional actions under the drawer's divider and headline: buttons of the
  same shape with a primary icon (`[actions]`, `(pressed)`; the editor's «Добавить: Видео, Доску»).
- **Navigation menu of a pane** `nav.tb-nav-menu` (`styles/_nav-menu.scss`, the list pane of
  «Материалы»): the destinations of the M3 navigation drawer inside a pane, not a segmented list —
  one surface with 16 px corners and 12 / 8 px inside, no tile or divider per row.
  `li.tb-nav-menu__item`: a 48 px pill (56 px and Body Large on the list screen of a phone,
  `tb-nav-menu--touch`), the 24 dp icon, the label in Label Large, the count at the end in Label
  Medium, on-surface-variant; its `tb-nav-menu__link` covers the item, buttons in it lie over the
  link. The chosen item (`--current`, `aria-current` on the link) has the rail's pill indicator —
  the `nav-indicator` mixin (`styles/_mixins.scss`, shared with `side-nav.scss`): springing out from
  its middle, Label Large emphasized, the filled icon; the 3 px secondary focus ring. Groups: a
  headline (`tb-nav-menu__headline`, Label Small, on-surface-variant — *against M3* Title Small) and
  `hr.tb-nav-menu__divider` (12 px from the sides). `--action` — an item that acts («+ Новый курс»):
  primary. `tb-nav-menu__more` — «⋮» shown on the chosen item, on hover (where a pointer hovers) and
  on focus within; always in `tb-nav-menu--touch`.
- **Material card** `tb-material-card` (`@shared/ui`): corner 20, surface-container-low, a preview
  on top (8:5; fetched as a blob by `tb-blob-image`, the kind icon while there is none; an external
  board shows a tonal tile with the service tag), the title (Title Medium) and «кому · дата» under
  it, «⋮» at the end only when it has an actions label. The title link covers the card. Grid
  `tb-material-grid`: 2 shrinkable columns on compact, auto-fill from medium with 192–240 px tracks;
  12 px gaps on a phone, 16 px wider; cards cap at 240 px (15 rem) even when sparse.

## 11. Dialogs, sheets, menus

Gallery: `/gallery/dialogs`; their motion — `/gallery/motion`.

**One dialog model** (ADR-0050). The author picks the **kind** by content; the window width only
changes the container; content and markup are the same at every width. Every dialog goes through
`<tb-dialog>` (`shared/ui/dialog`); no feature sets `p-dialog` attributes, widths or phone rules.

| Kind | For | Compact (< 600 dp) | Medium and wider |
|---|---|---|---|
| `alert` | confirmations, one decision, ≤ 1 field (password, link, language) | basic dialog | basic dialog |
| `form` | ≥ 2 fields, wizards, pickers | full-screen dialog | basic dialog |
| `sheet` | an object and its actions (lesson, link code, backups) | modal bottom sheet | basic dialog |
| `screen` | a focused task over the page (the student's test) | full-screen dialog | a pane in the frame: the rail and the top strip stay (*ours*) |

- **API:** `kind` (required); `width` `normal | wide`; `[(visible)]`, `headline`, `confirmLabel` /
  `confirmSeverity`, `cancelLabel` (default «Отмена», `null` = none), `pending`, `error`, `dirty`,
  `closable`; `formId` ties the confirm button to the `<form id>` in the content (Enter submits),
  without it `(confirm)` fires. Slots: `<ng-template tbDialogHeaderActions>` (✎, ⋮),
  `<ng-template tbDialogFooter>` (a custom footer, rare). `dialogSubmit({ visible, form, failed,
  request, done })` returns `pending`, `error`, `dirty` and `run()`: reset on open, `revealErrors`,
  one request at a time, close on success. `<tb-dialog-confirm-step>` is the inline question.
- **Built when first opened:** content projected into `<tb-dialog>` is built with its host even
  while hidden, so a dialog wraps it in `@if (built())`, `built = openedOnce(this.visible)`
  (`shared/ui/dialog/opened-once.ts`): a page's hidden forms don't slow its render.
- **Basic dialog** (M3): `normal` 32 rem, `wide` 40 rem (= 560 dp), `alert` 32 rem (a confirmation
  ≤ 35 rem); never closer than 1 rem to the screen edge; with scrolling content the headline and
  buttons stay pinned.
- **AI actions** («Написать с ИИ», «Сгенерировать», the «Черновик ИИ» badge) take the tertiary
  roles: the filled ones are on-tertiary-container with tertiary-container text (the theme has no
  `on-tertiary`, and `tertiary` itself is tuned as a text colour), the badge and the unpressed
  toggle tertiary-container. One filled primary action per surface still holds: in the editor it is
  «Выдать», so the draft's «Вставить в задание» is tonal and «Ещё вариант» a text button; tertiary
  «Сгенерировать» is the pane's own action, not a second primary one. An AI action beside other
  actions («С ИИ», «Составить с ИИ») is a tonal tertiary button `p-button.tb-button-ai`
  (tertiary-container); the action of a tertiary note («Создать копию для правок») is the filled
  `p-button.tb-button-tertiary`.
- **Full-screen dialog** (`form` and `screen` on compact, M3; from medium `screen` is a pane in the
  frame — the test is a task of its own the page waits behind; `closeLabel` names «✕» when it says
  more than «Закрыть»): «✕» first and the only navigation, the headline (one line, truncated), the
  confirming button at the end with a clear verb («Создать», «Отправить», not «Готово»), never
  disabled for invalid fields. Field errors inline. *Against M3* (0 dp corners and a text button):
  28 dp top corners and the notifications sheet's inset (8 px + `safe-area-inset-top`, transparent
  scrim, so the page shows above it); the confirming button is **filled**, small (40 dp). Under the
  rounded corners the header is padded by inner = outer − padding: «✕» 8 px from the top and the
  start, the confirming button 12 px from the top and the end, 16 px down to the content. No swipe
  to close (a form may hold unsaved data): «✕», Esc and «Отменить изменения?».
- **Bottom sheet** (`sheet`, M3 modal bottom sheet): compact only (*against M3*, which allows
  medium); height by content up to 50 % of the screen, then scrolling; no swipe — Esc, the scrim and
  an action inside close it; no «✕».
- **Footer:** at most **two** actions — dismiss («Отмена», neutral text) and confirm, the confirm
  one last; a dialog that only informs has one, «Закрыть». Extra and dangerous actions («Сбросить»,
  «Удалить…», «Снять отметку») go to «⋮» in the header (`tb-menu-item--danger`); at most **one red
  button** — the confirmation of a dangerous action.
- **Closing:** from medium `alert` and `form` have no «✕» (exit «Отмена», Esc); `sheet` keeps «✕».
  The scrim closes `alert` and `sheet`, never a `form`. Stages that must not be interrupted
  (restart) set `[closable]="false"`.
- **Dirty form:** closing a `form` with changes asks «Отменить изменения?» (Esc = «Отмена»): on
  compact a basic dialog over the full-screen one (the only dialog over a dialog; the discard button
  red); from medium and inside `alert` / `sheet` the inline `<tb-dialog-confirm-step>` — its text
  and two buttons replace the footer.
- **Inline form not saved** (settings cards): a card with a form calls `guardUnsaved(() => dirty)`
  (`core/routing/unsaved-changes.ts`); the page (`SettingsPage.canLeave` + `canLeaveGuard`) asks the
  shared `Confirm` «Отменить изменения?» on a route or category change, the browser's
  `beforeunload` prompt stops a reload.
- **Initial focus:** `form` — the first field; `alert` and `sheet` — the headline
  (`tabindex="-1"`), so Enter never confirms a dangerous action. Focus returns to the opener.
- **Errors:** a server error of a `form` stands above the form (the dialog scrolls to it); in an
  `alert` under the text; a failed action in a `sheet` — an error snackbar, the card stays clean.
- **Confirmations:** `Confirm` (`@shared/ui/confirm`) over the one `<p-confirmdialog>` in `app.ts`:
  `confirm.danger({ header, message, acceptLabel, icon? })` — filled red; `confirm.safe(…)` — filled
  primary; both return `Promise<boolean>` with the fixed neutral «Отмена». Features declare no
  `ConfirmationService` and no host. Inside a dialog use `<tb-dialog-confirm-step>`. The header is a
  clear statement, never «Вы уверены?».
- **Single choice:** a `tb-list` with `p-radiobutton` in the lead and a `label` covering the tile
  (hover state layer); the checked tile secondary-container / on-secondary-container; the default
  option is checked, so the action is never disabled; a note the choice needs goes above the list. A
  choice of two with one verdict is a connected group (§8) and one submit button whose label
  follows the choice.
- **Side sheets.** Modal `tb-side-sheet` (help; the bell below extra-large as
  `tb-side-sheet--narrow`): a right drawer with `tbModalDrawer` (`role="dialog"`, `aria-modal`,
  named by its title, focus trap, Esc, scroll lock, focus back), surface-container-low, scrim 32 %;
  help 42 rem wide, 1 rem from the window edges, large corners; header «←» (only when there is a way
  back), the headline (Title Large) and «×»; on a phone the whole screen. Standard (non-modal) side
  sheet — `tb-pane kind="sheet"` (§7), e.g. the bell on extra-large and the review sheet.
- **Wizard steps** `tb-steps` (`@shared/ui/steps`; M3 publishes no stepper): a vertical list of rows
  in the navigation-rail manner — 56 dp, full corners, Label Large, a 28 dp numbered circle (1 dp
  outline); a step behind is a primary circle with a check, the current row is secondary-container
  with an on-secondary-container circle (`aria-current="step"`). The setup wizard shows rows only;
  `[selectable]` makes them buttons (`(selected)`, a step that can't open yet is `disabled`) and an
  `ng-template` inside is the body of the current step under its row, behind a 1 dp
  outline-variant rule (the bot wizard).
- **Menus and dropdowns** (M3 menu): items are tiles with 2 px gap — 4 px corners, 12 px on the
  outer side of the first and last item and of the selected one; items next to a separator get the
  outer 12 px too, so each group reads as one segment; selected item secondary-container with a
  check at its end (`menuitemradio` + `aria-checked`); destructive item red. Overlays inside panes
  append to `body`, so the pane does not clip them.

## 12. States and feedback

Gallery: `/gallery/states`.

- **Loading states:** every section that loads data has three states via `LoadState`
  (`shared/ui/load-state.ts`, `track()`) and `tb-load-state`:
  - loading — `tb-loading-indicator` (M3E contained loading indicator, the seven-shape morph),
    centred in the section's place. It waits 200 ms and appears on the next animation frame;
    completion or destruction cancels the delay and animation; content appears at once. Min height,
    «Загрузка…» `role="status"`; the visible indicator has one labelled `progressbar` and a
    decorative SVG;
  - loading a list section — `[skeleton]="true"` (ADR-0066): three `.tb-list` rows (two when
    `compact`) with a lead circle and two text bars in surface-container-highest; a lighter diagonal
    band (a mask over the whole list, 1.6 s linear loop) runs from top left to bottom right; the
    content fades in over the rows on default effects while they fade out. Reduced motion: the
    skeleton is static. Only list sections; the rest keep the indicator;
  - error — icon, «Не удалось загрузить …», the error with its code, «Повторить»;
  - ready — data or the empty state (only after a successful load; a bad link is an error).
- **Wavy progress** `tb-wavy-progress` (`@shared/ui/wavy-progress`, M3E linear wavy indicator;
  PrimeNG has only the flat bar): determinate, a `progressbar` with `aria-valuenow` 0–100 and a
  name; round ends ride the wave (a dash of an SVG path). The wave drifts one wavelength in 2 s
  toward the end (*ours*); reduced motion stops it. On a hero the wave and the stop take
  on-primary-container and the track that colour at 38 % (`--tb-wavy-active`, `--tb-wavy-track`:
  primary is about 1.3:1 there). Only the elapsed time of a running lesson on both heroes; other
  progress keeps `p-progressbar`.
- Load requests are quiet (`quietContext()` / `SKIP_ERROR_TOAST`): the error shows in the section.
- **Empty state** — only `tb-empty-state`: icon, what is empty, what will appear, a first-action
  button (omitted if the same action is the FAB or a section button); `compact` for home widgets and
  the calendar.
- **Board capacity hint:** a persistent `p-message` with `severity="warn"` below the editor header
  at 80 % of the scene limit. It occupies layout space, never covers the canvas or takes focus.
- **Snackbar** (`core/snackbar`): bottom centre, inverse-surface, above the bottom bar and FAB on a
  phone; never takes focus; success / info `role="status"`, error `role="alert"`; 5 s, error 8 s,
  paused on hover / focus; «Закрыть» 40×40; an identical message is not repeated while visible. A
  result that can be taken back (`Snackbar.undoable`, e.g. «Отмечено: пропуск») has a text button
  «Отменить» before «Закрыть» (inverse-primary, Label Large) and stays 6 s. A new version of the
  installed app (`Snackbar.action`, «Доступна новая версия» + «Обновить», `core/pwa`) is the same
  snackbar with its own button label that stays until closed. Actions toast their result only if it
  is not visible in place.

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
- **A new page** whose focus was lost (the clicked «Войти» left with its page) puts it on its
  `<main>` without scrolling and without a ring (`core/routing/page-focus.ts`); a focus the page or
  the user keeps stays. PrimeNG 21 marks every `p-button` `autofocus`, so without it the browser
  focuses the first button and scrolls to it.
- «×» of dialogs, sheets and toasts — a 40×40 button «Закрыть». PrimeNG and FullCalendar service
  labels in Russian. Progress bars — `tbProgressLabel`.
- Links inside text are underlined; navigation, button-links, row title links (`tb-link`) and menu
  items are not.
- Media queries in `em` ranges (§5).
- E2E runs axe (no critical / serious) on the main screens and checks button height (40 px), the
  number of filled buttons per page (outlined ones are not filled), no red «Отмена», no
  `size="small"` / `success` / `warn` / `info` buttons, red buttons only for danger confirmations
  and deletion.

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
- Numbers, money and dates use the language's locale (`locale()`: `ru-RU`, `en-GB`); `Intl` gives
  the month and weekday forms. Money goes through `formatMoney` / `| money`, a negative amount
  with the real minus «−9 000 ₽», never a hyphen.
- **Dates — one style** (`shared/dates/day-label.ts`; our decision, M3 publishes no date format):
  - a day in a list, a card or a status line — `dayLabel`: «сегодня», «завтра», «вчера», else
    «пт, 4 дек.» / «Fri 4 Dec»; a moment — `dayTime`: «сегодня, 14:36», «пт, 4 дек., 18:00»;
  - a period (a week, a report) — `dateRange`: «30 нояб. – 6 дек.», «1–7 дек.»;
  - the year shows only when it is not the current one: «5 дек. 2025 г.»,
    «28 дек. 2026 г. – 3 янв. 2027 г.»;
  - records keep the fixed `dd.MM.yyyy` (`HH:mm`): the ledger, receipts, the monthly report, board
    backups and the administrator's journals — a row there is read as a document, next to others;
  - a month — `monthLabel` («сентябрь 2026 г.»); a date field shows `formatDate` (`17.08.2026`).
  The browser's time zone, as the rest of the interface; no `DatePipe` or own `Intl` formatter in
  a feature for these.
- **Server texts** ([ADR-0036](adr/0036-server-texts-in-the-users-language.md)): every `/api`
  request carries `Accept-Language` (`core/i18n/language.interceptor.ts`); a language chosen on the
  device is saved to the account after sign-in, and notifications, bot messages and calendars use
  it.

## 15. Portal branding

- **Appearance** — the source colour, the scheme and the named contrast (§2), stored in `platform`
  settings and applied at start; the settings screen is in
  [`screens.md`](screens.md#settings-teacher).
- **Base colours** (`core/theme/appearance.ts`) — the original indigo and screen approximations of
  Pantone Colours of the Year: Classic Blue (2020), Very Peri (2022), Emerald (2013), Viva Magenta
  (2023), Peach Fuzz (2024), Mocha Mousse (2025), Illuminating (2021), Cloud Dancer (2026) — not
  exact reproductions or a ranking.
- **Custom colour** — the PrimeNG picker as a popup from its swatch (appended to `body`), with a
  labelled HEX input beside it.
- **Logo** — PNG, JPEG, WebP or SVG ≤ 1 MB in `platform` storage (backed up, removed by full reset),
  served without login at `/api/public/portal/logo`, SVG with `Content-Security-Policy: sandbox`. In
  the rail and its preview it is cut to a circle (`object-fit: cover`); on the sign-in page it keeps
  its shape.
- **Browser icon** — `favicon.svg` (graduation cap on indigo, rounded square) with `favicon.ico`
  (16/32/48) and `apple-touch-icon.png` (180 px); the portal logo, when set, replaces them.
