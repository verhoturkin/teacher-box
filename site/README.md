# Presentation site

Static pages for GitHub Pages: `index.html` (Russian, default), `en/index.html` (English) and one
`site.css`; no framework, no build step, no JavaScript, nothing loaded from other hosts. Colours
are the portal's default scheme (`frontend/src/app/core/theme/generated-colors.ts`), light and
dark by `prefers-color-scheme`. Open `index.html` in a browser to preview.

Screenshots live in `screens/` only — the root `README.md` links them from here too, and
`scripts/readme-screenshots.mjs` writes them here. The folder is self-contained, so the Pages
workflow (477.8) uploads `site/` as it is.
