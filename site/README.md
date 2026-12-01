# Presentation site

Static pages for GitHub Pages: `index.html` (Russian, default), `en/index.html` (English) and one
`site.css`; no framework, no build step, nothing loaded from other hosts. JavaScript only on the
settings generator `install.html` / `en/install.html` (`install.js`, an ES module): it makes the
teacher password, backup key and LiveKit secret with `crypto.getRandomValues` and builds a VPS
user-data script for `scripts/install.sh` or a `.env`; nothing leaves the browser. Its `build()`
is tested by `scripts/site-install.test.mjs` (`verify.sh docs`), the texts live in the two pages. Colours
are the portal's default scheme (`frontend/src/app/core/theme/generated-colors.ts`), light and
dark by `prefers-color-scheme`. `cookie.svg` is the decorative M3-style shape (12 scallops,
radius `50·(1 − a)(1 + a·cos 12θ)`, a = 0.07), used as a CSS mask. The font is the portal's
Google Sans (`fonts/`, OFL — `fonts/OFL.txt`; the weight-axis files of
`@fontsource-variable/google-sans`, latin and cyrillic, ≈52 KB); `favicon.svg` is the portal's
glyph (favicon and, as a mask, the logo in the header). Open Graph image URLs are absolute, for
the Pages address of 477.8. Preview through any static server from `site/` (e.g. `python -m
http.server -d site`): a `file://` page may not load images.

Screenshots live in `screens/` only — the root `README.md` links them from here too, and
`scripts/readme-screenshots.mjs` writes them here; the English page uses `screens/en/`, taken
with `DEMO_LANG=en DEMO_CAPTURE_ONLY=1` after the Russian run (the demo data stays Russian).
The folder is self-contained, so the Pages workflow (477.8) uploads `site/` as it is.
