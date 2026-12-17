<div align="center">
  <img src="src/assets/icons/icon-192.png" width="104" height="104" alt="Tic Tac Random logo">

  # Tic Tac Random

  **Three in a row. One little twist.**

  Four rules, three modes, and a fresh challenge every day.

  [English](README.md) · [Русский](src/docs/README.ru.md) · [한국어](src/docs/README.ko.md) · [Español](src/docs/README.es.md)

  [![Play online](https://img.shields.io/badge/Play%20online-GitHub%20Pages-23786b?style=for-the-badge)](https://den9911.github.io/tic-tac-toe-random/)
  [![CI](https://github.com/den9911/tic-tac-toe-random/actions/workflows/pages.yml/badge.svg)](https://github.com/den9911/tic-tac-toe-random/actions/workflows/pages.yml)
  [![MIT](https://img.shields.io/badge/License-MIT-c9513e)](LICENSE)

  ![HTML5](https://img.shields.io/badge/HTML5-E34F26?logo=html5&logoColor=white)
  ![CSS3](https://img.shields.io/badge/CSS3-1572B6?logo=css3&logoColor=white)
  ![JavaScript](https://img.shields.io/badge/JavaScript-F7DF1E?logo=javascript&logoColor=222)
  ![PWA](https://img.shields.io/badge/PWA-23786b?logo=pwa&logoColor=white)
  ![Playwright](https://img.shields.io/badge/Playwright-browser%20tests-2EAD33)

</div>

![Tic Tac Random in the desktop browser](src/docs/images/desktop-en-light.png)

*Screenshots from the preceding release; the new version adds Spanish and refined controls.*

<p align="center">
  <img src="src/docs/images/phone-ru-light.png" width="220" alt="Russian light theme on a phone">
  <img src="src/docs/images/phone-ko-dark.png" width="220" alt="Korean dark theme on a phone">
</p>

## Pick your challenge

| Random | Classic | Daily puzzle |
| --- | --- | --- |
| Draw a rule before each round. | Familiar three in a row. | Find the winning first move. |

- Play against three computer difficulty levels or share a device with a friend.
- Four languages (EN by default, RU, KO, ES), light/dark/system themes, optional sound.
- Install as a PWA, play offline, and export your progress.

## Play

Download the project, extract the whole folder, and open **`index.html`**. Keep `src` beside it. There is no app server, package installation or build step for players.

The interface supports English, Russian, Korean and Spanish; light, dark and system themes; keyboard and touch controls; optional synthesized sound effects. All game assets are local.

## Modes and rules

- **Random** deals one of four rules before each round, without immediately repeating the previous rule.
- **Classic** keeps ordinary tic-tac-toe rules.
- **Daily puzzle** gives everyone the same position for a UTC date. Find the single winning first move, then finish against optimal replies. The finite puzzle collection can repeat.

| Rule card | What changes |
| --- | --- |
| Straight three | A horizontal, vertical or diagonal line wins. |
| Mind the gap | One corner is blocked. Play on the other eight squares. |
| Three is trouble | Completing your own line loses the round. |
| Round we go | A line wins immediately. Otherwise, after O moves, the outside ring shifts one step clockwise. Check lines again; simultaneous X and O lines draw. The center stays put. |

The computer has three levels: random moves, tactical play and a full game-tree search. You can play X or O. Expert play guarantees the best available result; it cannot turn an already lost puzzle position into a win.

Use the arrow keys to explore the board and Enter or Space to place a mark. Number keys **1–9** select the numbered squares. Undo takes back the last human turn and its computer reply while a round is unfinished. In a daily puzzle, hints and undo mark the attempt as assisted.

## Saved games

The current round, preferences, scores and recent results stay in this browser. Reloading reconstructs the board from its legal move sequence. A finished round is counted once. Computer scores, local rounds and daily attempts are separate.

**Save progress** creates a JSON backup for another browser or address. **Restore progress** merges results without reducing better records. Backups contain results and history, not the current board or preferences. Clearing browser data removes local progress; if storage is unavailable, the game explains that results remain only in memory.

## Install and play offline

Open the published HTTPS site and wait for **Ready offline**. Then use **Install game** or the browser's installation menu. The manifest includes desktop, mobile and maskable icons. On iPhone/iPad use Share → Add to Home Screen; in Mac Safari use Add to Dock.

The offline release checks the SHA-256 of every runtime resource before accepting an update. A failed download keeps the last complete release. Updates are offered explicitly and cannot reload an unfinished round with moves already played. Local records are kept outside the resource cache.

Opening the downloaded folder works without a service worker. PWA installation needs HTTPS or localhost. Browser storage can be cleared or evicted, so keep a progress backup for results you want to retain.

## Publish

This fork is published at [den9911/tic-tac-toe-random](https://github.com/den9911/tic-tac-toe-random). The original project is by [d9911](https://github.com/d9911).

Place `index.html`, `sw.js`, `src`, `LICENSE` and the included dotfiles in the repository root. In **Settings → Pages**, choose **GitHub Actions** as the source. Run **Test and deploy Tic Tac Random** from the Actions tab. Later pushes to `main` or `master` run it automatically.

The workflow uses Node.js 24 and runs unit and Chromium tests before publishing. If Pages is disabled or uses branch publishing, verification still runs and custom deployment is explicitly skipped. The deployment job provides the actual site URL when publication succeeds.

[Инструкция по запуску и публикации](src/docs/publish.ru.md)

## Develop

| Code | Responsibility |
| --- | --- |
| `src/game/` | Rules, AI, daily puzzles and audio |
| `src/main.js` | Round orchestration and interface |
| `src/i18n.js` | Four complete UI dictionaries |
| `src/storage.js` | Validated browser persistence and backups |
| `src/styles/` | Responsive, theme-aware design |
| `src/pwa/` | Install, offline cache and verified updates |
| `src/tests/` | Node and real browser checks |


Runtime code lives in `src`; `sw.js` is the generated service-worker entry point at the app's root. The game has no runtime dependencies. Node.js 24 is used for development checks.

```sh
node src/pwa/build.mjs
node src/pwa/build.mjs --check
node --test src/tests/*.test.mjs
```

Regenerate hashes after runtime changes and commit the generated HTML, manifest, worker and release catalog together. `.gitattributes` preserves the line endings used by those hashes.

Real browser tests have a separate, pinned development dependency:

```sh
npm ci --prefix src/tests/browser
npx --prefix src/tests/browser playwright install chromium
npm test --prefix src/tests/browser
```

The suite covers resumed rounds, input, translations, phone layouts, direct file launches and a cold page launch with network disabled. Desktop Chromium checks are not a substitute for installation tests on physical phones.

[Architecture](src/docs/architecture.md) · [Next changes](src/docs/roadmap.md)

## License

[MIT](LICENSE) · Copyright © 2026 d9911.
