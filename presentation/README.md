# Vehicle Scheduling System — demo deck

Offline HTML slides for SE IV Project 4. No build step.

## Open

Double-click `presentation/index.html` or open it from a local file URL in a browser.

## Navigation

| Input | Action |
| --- | --- |
| Right / Down / Space / Page Down | Next slide |
| Left / Up / Page Up | Previous slide |
| Home / End | First / last slide |
| Click left or right half of slide | Previous / next |
| **F** | Toggle fullscreen |
| **N** | Open presenter window (notes, next title, timer) |

The URL hash (`#3`) remembers the current slide on reload.

## Presenter view

Press **N** on the main window. The presenter pane shows speaker notes embedded in each slide, the next slide title, and elapsed time. Advance slides on the main window only; the presenter view follows via `postMessage`.

## Files

- `index.html` — slide markup and diagrams
- `styles.css` — OC Academic tokens and 1920×1080 layout
- `deck.js` — scaling, keyboard, hash, presenter sync
- `vendor/` — vendored Inter and Material Design Icons (no CDN at runtime)
- `preview/slide-NN.png` — screenshot previews at 1920×1080