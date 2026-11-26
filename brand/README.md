# Brand assets

`OpenAssess.svg` is the source of truth. Everything in `icons/` is generated
from it, so change the SVG and regenerate rather than editing a PNG.

The artwork is a clipboard with three answer choices and a checkmark, in the
suite's orange on the shared navy tile. The tile's outer corners are
transparent, so every PNG here has an alpha channel and none of them should be
flattened onto white.

## What is here

| File | Used for |
| --- | --- |
| `OpenAssess.svg` | The editable original, 1024 square |
| `icons/icon.png` | 1024 square, the source Tauri regenerates from |
| `icons/icon.ico` | Windows, with 16, 24, 32, 48, 64, 128 and 256 inside one file |
| `icons/32x32.png`, `icons/128x128.png`, `icons/128x128@2x.png` | The names Tauri looks for |
| `icons/16x16.png` … `icons/512x512.png` | Everything else, for documentation and the website |

## When the Tauri shell arrives in phase 3

Copy `icons/` to `src-tauri/icons/` and point `tauri.conf.json` at it:

```json
"bundle": {
  "icon": ["icons/32x32.png", "icons/128x128.png", "icons/128x128@2x.png", "icons/icon.ico"]
}
```

A macOS `.icns` is not here because nothing in this repository can build one
yet. `npx tauri icon brand/icons/icon.png` regenerates the whole set, including
the `.icns`, from the 1024 source, and that is the easier path once the shell
exists.

## Regenerating

```
node tools/brand/render-icons.mjs
```

This draws every PNG here and `icon.ico` from the SVG with the Chrome or Edge
on the machine (`OPENASSESS_BROWSER` names another browser), and writes nothing
unless every size checks out as the icon: transparent outer corners, the navy
tile across nearly all of it, and the orange of the mark. `--check` draws and
checks without writing. Every size is drawn from the vector at its own size,
except 16 px, which is reduced from the 256 px drawing by halving, so that the
clipboard and the tick blur evenly instead of keeping whichever thin strokes
happen to land on a pixel. The `.ico` holds 16, 24, 32, 48, 64 and 128 as
32-bit bitmaps and 256 as the same PNG as `256x256.png`.

Then open the files and look at them, on a dark background as well as a light
one. From 27 October to 25 November 2026 every PNG here, and every frame of the
`.ico`, was a browser's broken-picture box: a transparent square with a grey
border and the small torn-page glyph at the top left. A browser draws that for
an `<img>` whose file failed to load, and it was saved as though it were the
picture. Any viewer that shows transparency as white showed an empty square.
How the set was first made is not on record, but the files show this failure. The old
note here said that a browser drawing the SVG straight to 16 px gave an empty
image; with the file failing to load, every size was empty, and at 16 px the
glyph has no room, so that was most likely the same fault. The script hands the
browser the SVG's own text, so there is no path for it to miss, and stops if
the picture does not decode. The Tauri shell's icons in
`packages/app/shell/src-tauri/icons/` were made separately and were always
right.

Below 24 px the three answer rows merge into a block. The clipboard and
checkmark silhouette still reads, which is what matters in a taskbar, but it is
worth knowing before anyone tries to add detail to the artwork.

## A note on the name

The SVG's embedded title and description say "OpenStage Assess", which is how
the file arrived and how the tool gets talked about. The product name settled
for the repository, the package and the file extension is OpenAssess. Both
spellings are deliberate as far as this folder is concerned; if they should be
made consistent, the two lines to change are `<title>` and `<desc>` in the SVG.
