# How the game fits together

Tic Tac Random is a static application. `index.html` loads classic scripts in dependency order, so the downloaded folder works through a `file://` URL. There are no runtime packages, external fonts, analytics or remote game services.

## Game rules

`src/game/rules.js` owns the board and legal moves. A move returns a new frozen state; rejected input returns the existing state. X starts every ordinary round. The computer can take either mark.

| Rule | Resolution |
| --- | --- |
| Classic | Three equal marks in a line win. A full board without a line draws. |
| Blocked | One seeded corner cannot be used. The remaining squares follow Classic rules. |
| Misère | The player who completes a line loses. |
| Orbit | Resolve the placed mark first. If the round continues after O, rotate the eight outside squares one position clockwise. Resolve lines again: one side wins, simultaneous X and O lines draw. The center stays put. |

The Random mode chooses a rule before the round. Consecutive Random rounds do not repeat the same rule. A rule stays fixed for the entire round; the interface announces it before the first move.

`src/game/ai.js` uses the same legal-move function as the interface. Easy selects a free square at random. Smart checks tactical continuations. Expert searches to the end and memoizes positions. No search branch writes into the live board. Solver outcomes are displayed as win/draw/loss advice, not a purported probability.

`src/game/puzzles.js` selects a deterministic Classic position from the UTC day. Each candidate must be reachable through legal play and have one winning first move against optimal replies. Rotation/reflection of a position does not change that requirement. A finite puzzle collection can repeat; the day identifier makes the selected challenge reproducible.

## Interface and asynchronous work

`src/main.js` owns the current round, the move list and its replayed positions. UI rendering reads that state. It does not choose winners independently. The progress indicator reads the same move count and legal board capacity. Language changes refresh the translated static copy only when the locale changes, while theme changes update preference controls without rebuilding the board or history. The four locale dictionaries are local and share the same interpolation keys.

The computer's short thinking delay has a revision token. Starting a round, undoing, hiding the page or opening a dialog cancels the pending callback. A stale response cannot place a mark in a replacement round. Closing a dialog or returning to the page schedules a response only if the computer still has the turn.

The board uses native buttons with readable coordinate labels, a roving tab stop, arrow-key navigation, Enter/Space activation and number shortcuts. Occupied squares stay keyboard-readable. Dialogs use the browser's modal focus behavior. Motion follows `prefers-reduced-motion`.

## Persistence

`src/storage.js` validates the `ttr.profile.v1` value before use. A session stores its setup and move indices, not a trusted copy of the finished board. Startup reconstructs the initial state and replays every move; a move that fails validation discards the session.

Completed rounds have an ID. The recent-ID set prevents reloads from recording the same result twice. Ordinary computer results, local rounds and daily attempts are counted separately. A daily hint or undo marks that attempt as assisted; a later unassisted win remains the best result.

Saving merges newer progress from storage before writing preferences and the current session. This protects ordinary stale-tab saves but is not a transactional multi-user database. Sessions follow the most recent writer. There is no online leaderboard or account synchronization.

JSON backups carry progress, not the current board or browser preferences. Imports validate the complete file before merging. Existing stronger daily results and larger counters survive import. Browser data can be cleared or denied; the game reports unavailable persistence and continues in memory.

## Offline releases

`src/pwa/build.mjs` calculates SHA-256 for the exact bytes of all runtime resources. It stamps dependency URLs in the HTML and icon URLs in the manifest, then generates `sw.js` and `src/pwa/release.json`. Documentation and test code are excluded from the gameplay cache.

The service worker accepts a release only after every resource downloads and passes its hash check. A failed candidate leaves the old complete cache intact. Cache names are scoped to this application's installation path. Open clients retain their release while they need it.

The client offers updates when ready. An unfinished round with at least one move blocks a reload. Applying an update does not erase `localStorage`.

After changing any runtime file:

```sh
node src/pwa/build.mjs
node src/pwa/build.mjs --check
node --test src/tests/*.test.mjs
```

Commit the generated files with the source change. `.gitattributes` keeps text line endings stable across platforms, because line endings are part of the content hash.

## Verification

Node tests cover rules, search, puzzles, persistence, release hashes and worker lifecycle behavior. Browser tests live in `src/tests/browser`, with their own development-only dependency and lockfile. They exercise real DOM interaction, file URLs, resumed games, mobile layout and offline launches. Running those tests does not establish installation behavior on every physical device.

The CI workflow runs both suites before an optional Pages deployment. Pages must be enabled with **GitHub Actions** as its publishing source. A disabled or branch-based Pages configuration is reported explicitly and skips the custom deployment.
