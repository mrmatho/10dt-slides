# PowerPoint export

Converts this repo's Slidev lessons (`slides.md` + `pages/`) into one PowerPoint deck per topic, saved in `PPT/`.

- **`ppt.config.js`**: everything specific to this repo: which pages go in which deck, deck file names,
  section names, and the style profile (colours from `styles.css`, the footer from `global-bottom.vue`, etc.).
- **`lib/`, `build.js`**: the converter. These files are identical in every slide repo
  (7dt-slides, 9dt-slides, 10dt-slides, game-slides), so a fix in one can be copied to the others.

Page order and `hide:` come from `slides.md`, and its headmatter `defaults:` (layout, zoom, transition) are applied.
Slides written directly in `slides.md` go in with the lesson that follows them. The first deck opens with the
course's welcome slide; the other decks get a title slide. Each title slide lists that deck's contents.

## Regenerate

```sh
cd PPT/build
npm install          # first time only (the repo root also needs its own install, for @slidev/parser, shiki and mermaid)
node build.js        # all decks
node build.js 2 4    # only decks 2 and 4
```

Close a deck in PowerPoint before rebuilding it (an open file can't be overwritten).
Requirements: Node 18+, a Chromium/Chrome/Edge install (used to measure fonts and render Mermaid diagrams; set
`CHROMIUM_PATH` if it isn't found automatically) and, optionally, `ffmpeg` for video poster frames.

## How the Slidev features map to PowerPoint

- **Layouts**: `cover`, `intro`, `center`, `default`, `statement`, `section`, `fact`, `quote`, `full`, `image`,
  `image-left`, `image-right`, `two-cols`, `two-cols-header` and the custom `li` layout are recreated with the Slidev
  default theme's sizes plus the repo's styles. `zoom:` scales content, and slides that would overflow are shrunk to
  fit (as you'd adjust `zoom` by hand).
- **`v-click` / `v-clicks`** become PowerPoint *Appear* animations, one click per step (`depth="2"` makes sub-points
  appear separately too).
- **Mermaid** diagrams are rendered to images. **Code blocks** keep Shiki syntax colours (`vitesse-light`), with line
  numbers if `lineNumbers: true` is set in the headmatter.
- **YouTube** embeds become PowerPoint online videos (they need internet access when presenting). Local videos are
  embedded.
- Each slide's first heading is a real title, so the outline view, navigation and accessibility checker work.
- Fonts: Segoe UI (Semibold for decks with semibold headings), Consolas for code, Georgia for serif notes.
- Not carried across: `v-mark` animations (shown as static highlights), line-highlight steps in code blocks, and
  an inline `<img>` inside a sentence (shown as `[alt text]`).

## QA helpers (Windows + PowerPoint)

```powershell
./qa.ps1 -Deck "..\<deck>.pptx" -Out C:\temp\qa   # PNG per slide + text-overflow report
python montage.py C:\temp\qa                      # contact sheets of the PNGs
```
