/* Hive rules and scoring for MinnieMax, shared by the page and the tests.
 *
 * A state is { e, p, last, w }:
 *   e     the extra pieces in play, any of "m" (Mosquito), "l" (Ladybug) and "p" (Pillbug), such as "mlp"
 *   p     where each of the 28 pieces is, white's 14 and then black's, in the order of PIECES:
 *         -1 in hand (or not in this game), or its space plus 1024 for each piece under it
 *   last  the piece that moved last, or -1. It can't move on the next turn, nor be moved by a Pillbug.
 *   w     "w" or "b" for the winner, "d" for a draw, "" while the game goes on
 * Player 1 plays white. A move is piece * 1024 + the space it goes to, or PASS when a player can't move.
 *
 * Hive has no board, so the spaces are 32 × 32 hexes that wrap around at the edges. 28 pieces in one
 * hive can never reach around it, so it's as good as endless. Space q + r * 32 touches the ones at
 * DIRECTIONS, in order around it.
 *
 * What's worked out from the pieces (the height and top piece of each space, and which pieces hold the
 * hive together) is kept beside the state: see boardOf and pinned.
 */
(function (root) {
  "use strict";

  const SIDE = 32, SPACES = SIDE * SIDE, MIDDLE = 16 * SIDE + 16;
  const PASS = -1;
  const WIN = 100000;
  const DIRECTIONS = [[1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1]];

  const PIECES = "QSSBBGGGAAAMLP"; // one side's pieces
  const EACH = PIECES.length;
  const NAMES = { Q: "Queen Bee", S: "Spider", B: "Beetle", G: "Grasshopper", A: "Ant", M: "Mosquito", L: "Ladybug", P: "Pillbug" };
  const TYPES = [...new Set(PIECES)];
  const EXTRAS = "mlp";

  const symbolOf = (player) => (player === 1 ? "w" : "b");
  const other = (player) => (player === 1 ? 2 : 1);
  const typeOf = (i) => PIECES[i % EACH];
  const ownerOf = (i) => (i < EACH ? 1 : 2);
  const spaceOf = (at) => at & (SPACES - 1);
  const levelOf = (at) => at >> 10;

  // Each space's six neighbors, in order around it.
  const NEXT = new Int16Array(SPACES * 6);
  for (let s = 0; s < SPACES; s++) DIRECTIONS.forEach(([dq, dr], k) => {
    NEXT[s * 6 + k] = (((s >> 5) + dr + SIDE) % SIDE) * SIDE + (((s & 31) + dq + SIDE) % SIDE);
  });
  const neighbors = (s) => Array.from(NEXT.subarray(s * 6, s * 6 + 6));

  /** Is this piece part of the game? Extras only when they're chosen. */
  const inGame = (state, i) => !EXTRAS.includes(typeOf(i).toLowerCase()) || state.e.includes(typeOf(i).toLowerCase());

  function initialState(e = "") {
    return { e: [...EXTRAS].filter((x) => e.includes(x)).join(""), p: Array(EACH * 2).fill(-1), last: -1, w: "" };
  }

  /* ---------- what's where ---------- */

  const BOARD = Symbol("board"), PINNED = Symbol("pinned");
  const remember = (state, name, value) => (Object.defineProperty(state, name, { value }), value);

  /** { height, top }: how many pieces are on each space, and the one on top (-1 for none). */
  function boardOf(state) {
    if (state[BOARD]) return state[BOARD];
    const height = new Int8Array(SPACES), top = new Int8Array(SPACES).fill(-1);
    state.p.forEach((at, i) => {
      if (at < 0) return;
      const s = spaceOf(at), h = levelOf(at) + 1;
      if (h > height[s]) { height[s] = h; top[s] = i; }
    });
    return remember(state, BOARD, { height, top });
  }

  const seen = new Int32Array(SPACES), low = new Int32Array(SPACES);

  /** The spaces whose only piece can't leave without splitting the hive: a set, found in one walk over it. */
  function pinned(state) {
    if (state[PINNED]) return state[PINNED];
    const { height } = boardOf(state), out = new Set();
    seen.fill(0);
    let count = 0;
    const walk = (s, from) => {
      seen[s] = low[s] = ++count;
      let branches = 0;
      for (let k = s * 6; k < s * 6 + 6; k++) {
        const t = NEXT[k];
        if (!height[t] || t === from) continue;
        if (seen[t]) { if (seen[t] < low[s]) low[s] = seen[t]; continue; }
        branches++;
        walk(t, s);
        if (low[t] < low[s]) low[s] = low[t];
        if (from >= 0 && low[t] >= seen[s]) out.add(s);
      }
      if (from < 0 && branches > 1) out.add(s);
    };
    const first = state.p.find((at) => at >= 0);
    if (first !== undefined) walk(spaceOf(first), -1);
    return remember(state, PINNED, out);
  }

  /** Can this piece be lifted: in play, on top, not the last to move, and not holding the hive together? */
  function isFree(state, i) {
    const at = state.p[i];
    if (at < 0 || i === state.last) return false;
    const s = spaceOf(at), { height, top } = boardOf(state);
    return top[s] === i && (height[s] > 1 || !pinned(state).has(s));
  }

  /* ---------- how pieces move ---------- */

  /**
   * May a piece step from space s in direction k, starting at height a and landing at height b?
   * Two stacks beside the step that are both higher than it make a gate it can't fit through, and on
   * the ground it has to keep touching the hive. (The piece itself must already be off the board.)
   */
  function canStep(height, s, k, a, b) {
    const left = height[NEXT[s * 6 + ((k + 5) % 6)]], right = height[NEXT[s * 6 + ((k + 1) % 6)]], high = a > b ? a : b;
    if (left > high && right > high) return false;
    return high > 0 || left > 0 || right > 0;
  }

  /** The empty spaces one slide along the ground from s. */
  function slides(height, s, visit) {
    for (let k = 0; k < 6; k++) {
      const t = NEXT[s * 6 + k];
      if (!height[t] && canStep(height, s, k, 0, 0)) visit(t);
    }
  }

  const WAYS = {
    Q: (height, s, add) => slides(height, s, add),
    P: (height, s, add) => slides(height, s, add),
    A(height, s, add) {
      const been = new Set([s]), list = [s];
      for (let q = 0; q < list.length; q++) slides(height, list[q], (t) => {
        if (!been.has(t)) { been.add(t); list.push(t); add(t); }
      });
    },
    S(height, s, add) {
      slides(height, s, (a) => slides(height, a, (b) => {
        if (b !== s) slides(height, b, (c) => { if (c !== a && c !== s) add(c); });
      }));
    },
    G(height, s, add) {
      for (let k = 0; k < 6; k++) {
        let t = NEXT[s * 6 + k];
        if (!height[t]) continue;
        while (height[t]) t = NEXT[t * 6 + k];
        add(t);
      }
    },
    // The height at s is of what's under the beetle, as it's been lifted off.
    B(height, s, add) {
      for (let k = 0; k < 6; k++) {
        const t = NEXT[s * 6 + k];
        if (canStep(height, s, k, height[s], height[t])) add(t);
      }
    },
    L(height, s, add) {
      for (let i = 0; i < 6; i++) {
        const a = NEXT[s * 6 + i];
        if (!height[a] || !canStep(height, s, i, 0, height[a])) continue;
        for (let j = 0; j < 6; j++) {
          const b = NEXT[a * 6 + j];
          if (b === s || !height[b] || !canStep(height, a, j, height[a], height[b])) continue;
          for (let k = 0; k < 6; k++) {
            const c = NEXT[b * 6 + k];
            if (c !== s && !height[c] && canStep(height, b, k, height[b], 0)) add(c);
          }
        }
      }
    },
  };

  /** The kinds of piece this one moves as: its own, or for a Mosquito on the ground, those it touches. */
  function movesAs(state, i) {
    const type = typeOf(i);
    if (type !== "M") return type;
    const at = state.p[i], { height, top } = boardOf(state);
    if (levelOf(at) > 0) return "B";
    let out = "";
    for (const t of neighbors(at)) if (height[t]) {
      const near = typeOf(top[t]);
      if (near !== "M" && !out.includes(near)) out += near;
    }
    return out;
  }

  /** Every place one piece can go by itself, as a set of spaces. */
  function reachOf(state, i) {
    const out = new Set();
    if (!isFree(state, i)) return out;
    const s = spaceOf(state.p[i]), { height } = boardOf(state);
    height[s]--; // lift it off
    for (const type of movesAs(state, i).replace("M", "")) WAYS[type](height, s, (t) => out.add(t));
    height[s]++;
    out.delete(s);
    return out;
  }

  /** The moves a Pillbug (or a Mosquito beside one) makes with other pieces: over itself, from one side to another. */
  function tosses(state, i, add) {
    const at = state.p[i];
    if (at < 0 || i === state.last || levelOf(at) > 0) return;
    const { height, top } = boardOf(state);
    if (top[at] !== i || !movesAs(state, i).includes("P")) return;
    const spots = [];
    for (let k = 0; k < 6; k++) {
      const t = NEXT[at * 6 + k];
      if (!height[t] && canStep(height, at, k, 1, 0)) spots.push(t);
    }
    if (!spots.length) return;
    for (let k = 0; k < 6; k++) {
      const s = NEXT[at * 6 + k], j = top[s];
      if (height[s] !== 1 || !isFree(state, j)) continue;
      // Up onto the Pillbug, seen from there: the same two spaces are beside the step.
      if (canStep(height, at, k, 1, 0)) for (const t of spots) add(j, t);
    }
  }

  /** The spaces where a player may put a new piece. */
  function placesFor(state, player) {
    const { height, top } = boardOf(state), out = new Set();
    const mine = state.p.some((at, i) => at >= 0 && ownerOf(i) === player);
    if (state.p.every((at) => at < 0)) return new Set([MIDDLE]);
    for (const at of state.p) {
      if (at < 0) continue;
      for (const t of neighbors(spaceOf(at))) {
        if (height[t] || out.has(t)) continue;
        // Touching your own color and not the other's, but for your first piece.
        const near = neighbors(t).filter((u) => height[u]).map((u) => ownerOf(top[u]));
        if (mine ? near.every((who) => who === player) : true) out.add(t);
      }
    }
    return out;
  }

  /** The pieces a player may put in now: the first of each kind in hand. The queen comes second to fourth. */
  function handOf(state, player) {
    const from = player === 1 ? 0 : EACH, kinds = new Map();
    let placed = 0;
    for (let i = from; i < from + EACH; i++) {
      if (state.p[i] >= 0) placed++;
      else if (inGame(state, i) && !kinds.has(typeOf(i))) kinds.set(typeOf(i), i);
    }
    if (kinds.has("Q")) {
      if (placed === 0) kinds.delete("Q");
      if (placed === 3) return [kinds.get("Q")];
    }
    return [...kinds.values()];
  }

  const queenOf = (state, player) => state.p[player === 1 ? 0 : EACH];

  /** Every legal move, or [PASS] when there are none. */
  function allMoves(state, player) {
    if (state.w) return [];
    const out = new Set(), hand = handOf(state, player);
    if (hand.length) for (const t of placesFor(state, player)) for (const i of hand) out.add(i * SPACES + t);
    if (queenOf(state, player) >= 0) {
      const from = player === 1 ? 0 : EACH;
      for (let i = from; i < from + EACH; i++) {
        if (state.p[i] < 0) continue;
        for (const t of reachOf(state, i)) out.add(i * SPACES + t);
        if (typeOf(i) === "P" || typeOf(i) === "M") tosses(state, i, (j, t) => out.add(j * SPACES + t));
      }
    }
    return out.size ? [...out] : [PASS];
  }

  const isLegal = (state, player, move) => allMoves(state, player).includes(move);

  /** How many of the six spaces around a player's queen are full. */
  function around(state, player) {
    const at = queenOf(state, player);
    if (at < 0) return 0;
    const { height } = boardOf(state), s = spaceOf(at);
    let n = 0;
    for (let k = s * 6; k < s * 6 + 6; k++) if (height[NEXT[k]]) n++;
    return n;
  }

  function winnerOf(state) {
    const white = around(state, 1) === 6, black = around(state, 2) === 6;
    return white && black ? "d" : white ? "b" : black ? "w" : "";
  }

  function getNextState(state, player, move) {
    if (state.w) return { state, player };
    if (move === PASS) return { state: { e: state.e, p: state.p, last: -1, w: "" }, player: other(player) };
    const i = move >> 10, to = move & (SPACES - 1), was = boardOf(state), from = state.p[i];
    const height = was.height.slice(), top = was.top.slice(), p = state.p.slice();
    if (from >= 0) {
      const s = spaceOf(from);
      height[s]--;
      top[s] = height[s] ? p.findIndex((at) => at === s + (height[s] - 1) * SPACES) : -1;
    }
    p[i] = to + height[to] * SPACES;
    height[to]++;
    top[to] = i;
    const next = { e: state.e, p, last: i, w: "" };
    remember(next, BOARD, { height, top });
    next.w = winnerOf(next);
    return { state: next, player: other(player) };
  }

  const isOver = (state) => !!state.w;

  /* ---------- what MinnieMax looks at ---------- */

  const MOST = 24; // moves to look at each turn: fewer lost more games, though they let it see further ahead
  const RING = [0, 12, 24, 48, 84, 132, 240];                          // what each space filled around a queen costs
  const FREE = { Q: 4, S: 3, B: 8, G: 4, A: 10, M: 8, L: 7, P: 5 };    // what a piece that can move is worth
  const IN_HAND = 0.3;                                                 // a piece in hand, as a part of that
  const COVERED = 25;                                                  // the other side's beetle sitting on a queen
  const PLACED = { A: 3, M: 2.5, B: 2, Q: 2, L: 2, P: 2, G: 1, S: 1 }; // which pieces to try putting in first

  /** How good a move looks at a glance: closing in on the other queen, getting out from around your own. */
  function promise(state, player, move) {
    const i = move >> 10, to = move & (SPACES - 1), from = state.p[i], { height, top } = boardOf(state);
    const touches = (at, s) => { for (let k = 0; k < 6; k++) if (NEXT[at * 6 + k] === s) return true; return false; };
    const theirs = queenOf(state, other(player)), mine = queenOf(state, player), left = from >= 0 && from < SPACES;
    let v = from < 0 ? PLACED[typeOf(i)] : typeOf(i) === "Q" ? 1 : 0;
    if (theirs >= 0) {
      const q = spaceOf(theirs);
      if (touches(q, to)) v += height[to] ? 6 : 10;
      else if (from < 0 && neighbors(to).some((s) => touches(q, s))) v += 2;
      if (left && touches(q, from)) v -= 10;
      if (to === q) v += 9;
    }
    if (mine >= 0) {
      const q = spaceOf(mine);
      if (!height[to] && touches(q, to)) v -= 6;
      if (left && touches(q, from)) v += 7;
      if (to === q) v -= 3;
    }
    // Next to one piece only, and that one the other side's: it's held in place.
    const near = neighbors(to).filter((s) => height[s] && s !== from);
    if (from >= 0 && near.length === 1 && ownerOf(top[near[0]]) !== player) v += 3.5;
    return v;
  }

  /** The most promising moves, best first: all of them while the player's own queen is nearly surrounded. */
  function getMoves(state, player) {
    const all = allMoves(state, player);
    if (all.length < 2) return all;
    const ranked = all.map((m) => [promise(state, player, m), m]).sort((a, b) => b[0] - a[0] || a[1] - b[1]).map(([, m]) => m);
    return around(state, player) > 4 ? ranked : ranked.slice(0, MOST);
  }

  /** Can the piece on top of this space get anywhere? A quick look, without finding where. */
  function canLeave(state, i) {
    const at = state.p[i], s = spaceOf(at), { height } = boardOf(state);
    if (height[s] === 1 && pinned(state).has(s)) return false;
    if (at >= SPACES || "BGL".includes(typeOf(i))) return true;
    for (let k = 0; k < 6; k++) {
      const left = height[NEXT[s * 6 + ((k + 5) % 6)]], right = height[NEXT[s * 6 + ((k + 1) % 6)]];
      if (!height[NEXT[s * 6 + k]] && !left !== !right) return true;
    }
    return false;
  }

  /** What a position is worth to a player: pieces that can move, less what's around their queen. MinnieMax takes the other side's away. */
  function getStateScore(state, player, movesRemaining = 0) {
    if (state.w) return state.w === symbolOf(player) ? WIN + movesRemaining : 0;
    const { top } = boardOf(state), from = player === 1 ? 0 : EACH;
    let v = -RING[around(state, player)];
    for (let i = from; i < from + EACH; i++) {
      const at = state.p[i];
      if (at < 0) { if (inGame(state, i)) v += FREE[typeOf(i)] * IN_HAND; }
      else if (top[spaceOf(at)] === i && canLeave(state, i)) v += FREE[typeOf(i)];
    }
    const q = queenOf(state, player);
    if (q >= 0 && top[spaceOf(q)] !== from && ownerOf(top[spaceOf(q)]) !== player) v -= COVERED;
    return v;
  }

  const outcome = (score) => (score >= WIN ? "win" : score <= -WIN ? "lose" : "even");

  /** A name for a position: two pieces of a kind trading places is the same one. */
  function keyOf(state) {
    let out = state.e + state.last;
    for (let i = 0; i < state.p.length; ) {
      let j = i + 1;
      while (j < state.p.length && j % EACH && typeOf(j) === typeOf(i)) j++;
      out += "," + (j - i === 1 ? state.p[i] : state.p.slice(i, j).sort((a, b) => a - b).join());
      i = j;
    }
    return out;
  }

  /* ---------- showing a move ---------- */

  /** The spaces a piece passes over on the way, from where it was to where it goes: [to] for a new piece. */
  function pathOf(state, player, move) {
    const i = move >> 10, to = move & (SPACES - 1), at = state.p[i];
    if (move === PASS) return [];
    if (at < 0) return [to];
    const s = spaceOf(at), touching = (a, b) => neighbors(a).includes(b);
    const { height } = boardOf(state);
    if (ownerOf(i) !== player || !reachOf(state, i).has(to)) {
      // A Pillbug's doing: over the one that touches both.
      const by = state.p.findIndex((p, j) => { let yes = false; if (p >= 0) tosses(state, j, (k, t) => { if (k === i && t === to) yes = true; }); return yes; });
      return by < 0 ? [s, to] : [s, spaceOf(state.p[by]), to];
    }
    height[s]--;
    let best = null;
    const offer = (path) => { if (path && (!best || path.length < best.length)) best = path; };
    for (const type of movesAs(state, i)) {
      if (type === "G") { const straight = new Set(); WAYS.G(height, s, (t) => straight.add(t)); if (straight.has(to)) offer([s, to]); }
      else if (type === "S") {
        slides(height, s, (a) => slides(height, a, (b) => { if (b !== s) slides(height, b, (c) => { if (c === to && c !== a) offer([s, a, b, c]); }); }));
      } else if (type === "L") {
        const goes = new Set();
        WAYS.L(height, s, (t) => goes.add(t));
        if (goes.has(to)) for (const a of neighbors(s)) if (height[a]) for (const b of neighbors(a)) if (height[b] && b !== s && touching(b, to)) offer([s, a, b, to]);
      } else if (type === "A") {
        const from = new Map([[s, -1]]), list = [s];
        for (let q = 0; q < list.length && !from.has(to); q++) slides(height, list[q], (t) => { if (!from.has(t)) { from.set(t, list[q]); list.push(t); } });
        if (from.has(to)) { const path = []; for (let t = to; t !== -1; t = from.get(t)) path.unshift(t); offer(path); }
      } else if (type !== "M") { const goes = new Set(); WAYS[type](height, s, (t) => goes.add(t)); if (goes.has(to)) offer([s, to]); }
    }
    height[s]++;
    return best || [s, to];
  }

  /** The move between the last two steps: { move, from }, with from -1 for a new piece. Nothing for a pass, or when they aren't one move apart. */
  function lastMove(history) {
    const [before, now] = history.length > 1 ? history.slice(-2) : [];
    if (!before || before.state.e !== now.state.e || now.state.last < 0) return null;
    const i = now.state.last, a = before.state.p, b = now.state.p;
    return a[i] !== b[i] && b.every((at, k) => k === i || at === a[k]) ? { move: i * SPACES + spaceOf(b[i]), from: a[i] } : null;
  }

  /* ---------- setting up a hive by hand ---------- */

  /** What's wrong with a hive set by hand: "" if nothing is, "split", or "under" for a piece on top that can't climb. */
  function problemWith(state) {
    const { height } = boardOf({ p: state.p }), spaces = [...new Set(state.p.filter((at) => at >= 0).map(spaceOf))];
    if (state.p.some((at, i) => at >= SPACES && !"BM".includes(typeOf(i)))) return "under";
    if (!spaces.length) return "";
    const been = new Set([spaces[0]]), list = [spaces[0]];
    for (const s of list) for (const t of neighbors(s)) if (height[t] && !been.has(t)) { been.add(t); list.push(t); }
    return been.size === spaces.length ? "" : "split";
  }

  /** The state for it, with the winner worked out and nothing just moved. */
  function stateFor(p, e) {
    const state = { ...initialState(e), p: p.slice() };
    state.w = winnerOf(state);
    return state;
  }

  /** Is a saved state one this version understands? */
  function isValid(state) {
    if (!state || typeof state.e !== "string" || state.e !== initialState(state.e).e || !["", "w", "b", "d"].includes(state.w)) return false;
    if (!Array.isArray(state.p) || state.p.length !== EACH * 2 || !Number.isInteger(state.last) || state.last < -1 || state.last >= EACH * 2) return false;
    const taken = new Set(state.p.filter((at) => at !== -1));
    if (!state.p.every((at, i) => at === -1 || (Number.isInteger(at) && at >= 0 && at < SPACES * 8 && inGame(state, i)))) return false;
    if (taken.size !== state.p.filter((at) => at !== -1).length) return false;
    return [...taken].every((at) => at < SPACES || taken.has(at - SPACES)) && !problemWith(state);
  }

  const api = { SIDE, SPACES, MIDDLE, PASS, WIN, DIRECTIONS, PIECES, EACH, NAMES, TYPES, EXTRAS, symbolOf, other, typeOf, ownerOf, spaceOf, levelOf, neighbors, inGame, initialState, boardOf, pinned, isFree, reachOf, movesAs, tosses, placesFor, handOf, queenOf, allMoves, isLegal, around, winnerOf, getNextState, isOver, getMoves, getStateScore, canLeave, outcome, keyOf, pathOf, lastMove, problemWith, stateFor, isValid };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.Hive = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
