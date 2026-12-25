# Hive Trainer

1. Go here: https://bracketdash.github.io/hive/
2. Playing with the Mosquito, Ladybug or Pillbug? Switch them on. That starts a new game, and undo brings the old one back.
3. See the best move: the piece to move (or put in) has a blue ring, and a faint copy shows where it goes. Tap a piece, in your hand or in the hive, and the places it can go light up; tap one. The piece crawls there the way it really goes, and the one that moved last has a yellow ring. The arrow at the top right switches between normal and fast animations. (If your device is set to reduce motion, pieces just change places.)
4. A number on a stack is how many pieces are in it. The view shrinks to fit as the hive grows.
5. To match a game already in progress, tap Edit board. Tap a piece in either hand, then where it goes (on top of another for a beetle), or tap a piece in the hive to take it out. Then tap Done. Switch whose turn it is at any time and undo moves (on a phone, with the arrow beside whose turn it is).
6. Or play against MinnieMax: the control bar has a row for each player, P1 (white) and P2 (black). Choose Low, Mid or High in one row and MinnieMax plays that side by itself, thinking that hard; Manual, the default, is you. The best move always shows on your turns (*Highlight best move*, under the rows, stays on): this is for finding good moves, not a replacement for the real game. Choose an effort in both rows to watch MinnieMax play itself.

## How it works

The suggestions come from [MinnieMax](https://github.com/bracketdash/minnie-max), which assumes both players play their best. It gets about 1 second to think over a suggestion; when it plays a side, Low, Mid or High gives it about half a second, 1 second or 4.6 seconds.

There can be over a hundred moves in a turn, so MinnieMax only looks at the 24 most promising: closing in on the other queen, getting pieces out from around your own, holding the other side's pieces in place, and bringing in new ones. (When your queen is one space from being surrounded, it looks at them all.) That lets it see about four turns ahead. Since it skips the rest, it says a side *should* win unless it can win with this very move.

Where it stops looking, it judges the hive by how full the spaces around each queen are, and by which pieces are free to move, an ant counting most. Those numbers were settled by having versions of it play each other.

A few things to know:

- The queen can't be a player's first piece, which is the tournament rule. The rules in the box allow it.
- The piece that moved last can't be moved by a Pillbug, and can't move on the next turn if a Pillbug moved it.
- The same position three times is a draw, as it is at tournaments.
- After Edit board it doesn't know which piece moved last, so with a Pillbug in play it may suggest moving one that can't move yet.

## Built with

[MinnieMax](https://bracketdash.github.io/minnie-max/) does the thinking and draws the control bar, and [Playset](https://bracketdash.github.io/playset/) draws the page: its stylesheet, the help window and the light / dark / system switch. All of it loads from jsDelivr, so the folder is just the page, `app.js` (the page's code), `hive.js` (the rules and scoring) and `styles.css`. Open `index.html` straight from disk, or see it live.

Tests: `npm install`, then `npm test`. `tests/hive.test.js` counts every possible game up to five turns long, with and without the extra pieces, and checks the totals against [the table other Hive programs use](https://github.com/jonthysell/Mzinga/wiki/Perft). It also checks each piece's moves, the Pillbug, wins and draws, saves and hives set by hand. It plays random games to check that the hive never splits and that MinnieMax is always shown a win, and checks its search against a plain one. `tests/page.test.js` checks that `index.html` asks for the newest copy of each file. Run `npm run stamp` after changing one, so nobody's browser mixes the new page with an old file it had saved.
