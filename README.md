# Chess Clock & Chess960

A small, dependency-free static web app with three utilities for the chess table:

1. **Chess clock**: a two-player clock designed for a phone lying between the players.
   The top half is rotated to face the opponent.
   - Tap **your own side** after moving to start your opponent's clock.
     Before the game starts, tapping a side starts the *other* player's clock.
   - Fischer increment, simple (US) delay, Bronstein delay, byo-yomi (main time, then
     a number of fixed-length periods) and hourglass (time you use goes to your opponent).
   - Presets from 1+0 to 90+30, plus byo-yomi and hourglass presets, or a custom time.
   - Handicap games: an optional different starting time for each player.
   - Multi-stage time controls for classical games, e.g. 90 minutes for 40 moves, then
     30 more (with increment or delay throughout). Each side shows how many moves remain
     until its next time control.
     Settings are saved in `localStorage`.
   - Move counters, tenths of a second under 10 s, a sound and vibration on flag fall,
     pause/resume, full screen, and the Screen Wake Lock API to keep the display on.
   - Keyboard: <kbd>Space</kbd>/<kbd>Enter</kbd> switch, <kbd>P</kbd> pause, <kbd>R</kbd> reset.
2. **Chess960 generator**: a random (CSPRNG) or chosen Fischer Random starting position,
   numbered 0–959 using the standard Scharnagl numbering (518 = classical).
   It shows the back-rank letters and the X-FEN, and has a shareable link (`#960/<n>`).

3. **Random numbers**: whole numbers in any range (one or up to 100 at a time, optionally
   with no repeats), plus quick coin flip, d6, d20 and 1–100 buttons, and a history of
   recent results. It uses the platform CSPRNG with rejection sampling, so results are unbiased.

The theme follows the system's light or dark setting by default. The button at the top right
switches between automatic, light and dark, and the choice is remembered.

Everything is plain HTML, CSS and JavaScript in [`site/`](site/). There is no build step and no external libraries.

## Install and offline use

The site is an installable web app. A service worker ([`site/sw.js`](site/sw.js)) keeps a copy of
every file, so after the first visit it works offline and in airplane mode. Settings are kept
in `localStorage`.

- **Firefox for Android:** open the site, then menu (⋮) → **Add app to Home screen**.
- **Chrome / Edge:** use the **Install app** link at the bottom of the page, or the browser menu.
- **Safari on iOS:** Share → **Add to Home Screen**.

Updates download in the background: after a new deploy, the first launch still shows the
previous version and the next launch shows the new one. When you add or rename a file in
`site/`, add it to `FILES` in `sw.js` and bump `CACHE` (a unit test checks the list).

## Run locally

```sh
cd site && python3 -m http.server 8000
# open http://localhost:8000/
```

Opening `site/index.html` directly from disk also works.

## Tests

The Chess960, time-control and random-number logic, and the service worker's file list, have unit tests that use Node's built-in test runner (Node 18+, no packages):

```sh
node --test tests/*.test.js
```

## Deployment

[`.github/workflows/pages.yml`](.github/workflows/pages.yml) runs the tests and then deploys
`site/` to GitHub Pages on every push to `main`. Pull requests only run the tests.

One-time setup: in the repository, go to **Settings → Pages → Build and deployment → Source**
and select **GitHub Actions**.

## License

Copyright (C) 2026 Brian Svoboda

This program is free software: you can redistribute it and/or modify it under the terms of
the GNU General Public License as published by the Free Software Foundation, either version 3
of the License, or (at your option) any later version. See [LICENSE](LICENSE).
