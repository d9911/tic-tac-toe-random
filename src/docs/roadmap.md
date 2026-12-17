# Next changes worth testing

The current release is a complete local board game. These are future changes, not present features.

## Share a round

Encode the rule and seed in a short URL. Opening that URL must reproduce the same blocked corner and setup without overwriting the player's saved round until they choose to start it. Invalid and future-version links must show an explanation.

## Review a finished game

Step through a completed move list with the board and rule effects reconstructed at each step. An optional solver explanation can show the first move that changed a forced win to a draw or loss. Reviewing a game must not count it again or alter the saved result.

## More daily positions

Expand the verified puzzle pool with forcing moves and defensive draws. Each puzzle must have an explicit objective and independently checked solution. Avoid calling every date a unique puzzle when positions can repeat.

## Match series

Add a local best-of-five match with alternating X/O assignments and a visible score. Random rules must be announced before each round, and rematches must not silently change who owns each mark.

## Device checks

Check installed standalone behavior on physical Android and iOS devices, including interrupted first downloads, a full browser restart without network access, and an update while another window has an unfinished round. Keep test outcomes distinct from desktop emulation.

## Implemented in this fork

- Complete Spanish UI alongside English (default), Russian and Korean, with persisted preferences and translation parity checks.
- Theme changes update only preference controls; translated static copy is rewritten only when the locale changes.
- Tactile controls, a move progress indicator, larger mobile text and improved narrow-screen layout, with reduced-motion support.
- Accessible sound label on compact layouts and a refreshed four-language README.
- Regenerated content hashes for the complete offline release. Physical device installation checks remain open.
