"use strict";
/* Node tests for hive.js, the Hive rules: npm test. The count of every possible game a few turns long is checked
   against the table other Hive programs use: https://github.com/jonthysell/Mzinga/wiki/Perft */
const H = require("../hive.js");
const { check, eq, section, done } = require("./check.js").suite();

const seeded = (s) => () => ((s = (Math.imul(s, 1664525) + 1013904223) | 0) >>> 0) / 4294967296;
const pick = (list, rng) => list[Math.floor(rng() * list.length)];
const at = (q, r, level = 0) => (16 + r) * 32 + 16 + q + level * 1024;
const index = (name) => (name[0] === "w" ? 0 : 14) + H.PIECES.indexOf(name[1]) + (name[2] ? +name[2] - 1 : 0);
/** A hive from { wQ: [q, r], bB1: [q, r, level] }. */
const hive = (pieces, e = "mlp") => {
  const p = Array(28).fill(-1);
  for (const [name, where] of Object.entries(pieces)) p[index(name)] = at(...where);
  return H.stateFor(p, e);
};
const goes = (state, name) => [...H.reachOf(state, index(name))].map((s) => `${(s & 31) - 16},${(s >> 5) - 16}`).sort();
const spots = (...list) => list.map((x) => x.join()).sort();

section("Counting every game", () => {
  const count = (state, player, depth) => {
    if (state.w) return 0;
    const moves = H.allMoves(state, player);
    if (depth === 1) return moves.length;
    return moves.reduce((n, m) => { const next = H.getNextState(state, player, m); return n + count(next.state, next.player, depth - 1); }, 0);
  };
  const table = { "": [4, 96, 1440, 21600, 516240], m: [5, 150, 2610, 45414, 1252800], l: [5, 150, 2610, 45414, 1252800], p: [5, 150, 2610, 45414, 1255932], mlp: [7, 294, 6678, 151686] };
  for (const [e, want] of Object.entries(table)) {
    eq(`${want.length} turns, ${e ? `with ${e}` : "the basic pieces"}`, want.map((_, k) => count(H.initialState(e), 1, k + 1)), want);
  }
});

section("Putting pieces in", () => {
  const start = H.initialState();
  const kinds = (state, player) => H.handOf(state, player).map((i) => H.typeOf(i)).join("");
  eq("any but the queen first", kinds(start, 1), "SBGA");
  eq("the queen from the second", kinds(hive({ wS1: [0, 0], bS1: [1, 0] }, ""), 1), "QSBGA");
  eq("and by the fourth", kinds(hive({ wS1: [0, 0], wS2: [-1, 0], wA1: [-2, 0], bS1: [1, 0] }, ""), 1), "Q");
  eq("extras only when they're in the game", kinds(H.initialState("ml"), 2), "SBGAML");
  eq("beside your own color, away from the other", H.placesFor(hive({ wS1: [0, 0], bS1: [1, 0] }), 1).size, 3);
  eq("a beetle on top counts as its own color", H.placesFor(hive({ wS1: [0, 0], bS1: [1, 0], bB1: [0, 0, 1] }), 1).size, 0);
  check("nothing moves before its queen is in", H.allMoves(hive({ wS1: [0, 0], bS1: [1, 0] }), 1).every((m) => H.typeOf(m >> 10) !== "S" || m >> 10 !== index("wS1")));
});

section("How each piece moves", () => {
  const row = { wQ: [0, 0], bQ: [1, 0], bA1: [2, 0] };
  eq("the queen goes one space", goes(hive(row), "wQ"), spots([1, -1], [0, 1]));
  eq("an ant goes anywhere around", goes(hive({ ...row, wA1: [-1, 0] }), "wA1").length, 9);
  eq("a spider goes exactly three", goes(hive({ ...row, wS1: [-1, 0] }), "wS1"), spots([2, -1], [1, 1]));
  eq("a grasshopper jumps the row", goes(hive({ ...row, wG1: [-1, 0] }), "wG1"), spots([3, 0]));
  eq("a beetle climbs", goes(hive({ ...row, wB1: [-1, 0] }), "wB1"), spots([0, 0], [0, -1], [-1, 1]));
  eq("a ladybug goes two over the top and down", goes(hive({ ...row, wL: [-1, 0] }), "wL"), spots([1, -1], [2, -1], [0, 1], [1, 1]));
  eq("a mosquito moves as what it touches", goes(hive({ ...row, bA1: [2, 0], wG1: [-1, 0], wM: [-2, 0] }), "wM"), spots([3, 0]));
  eq("but not as another mosquito", goes(hive({ wQ: [0, 0], bM: [1, 0], wM: [2, 0] }), "wM"), []);
  eq("on top, a mosquito is a beetle", goes(hive({ wQ: [0, 0], bQ: [1, 0], wM: [0, 0, 1] }), "wM").length, 6);
  eq("nothing under another piece moves", goes(hive({ ...row, bB1: [0, 0, 1] }), "wQ"), []);
  eq("nor one that holds the hive together", goes(hive(row), "bQ"), []);
  // A ring with one gap: the way in is too narrow to slide through, and fine for a grasshopper.
  const ring = { wQ: [1, 0], bQ: [0, -1], bA1: [-1, 0], bA2: [-1, 1], bA3: [0, 1], bS1: [2, -1] };
  check("a slide can't squeeze through a gap", !goes(hive({ ...ring, wA1: [3, -1] }), "wA1").includes("0,0"));
});

section("The Pillbug", () => {
  const base = { wP: [0, 0], wQ: [1, 0], bQ: [-1, 0], bA1: [-1, 1] };
  const tossed = (state) => { const out = []; H.tosses(state, index("wP"), (i) => out.push(i)); return new Set(out); };
  check("moves a piece beside it, of either color", tossed(hive(base)).has(index("wQ")) && tossed(hive(base)).has(index("bQ")));
  const just = hive(base);
  just.last = index("bQ");
  check("but not the one that just moved", !tossed(just).has(index("bQ")));
  just.last = index("wP");
  eq("and not right after it was moved", tossed(just).size, 0);
  check("nor a stack", !tossed(hive({ ...base, bB1: [-1, 0, 1] })).has(index("bB1")));
  const next = H.getNextState(hive(base), 1, index("bQ") * 1024 + at(0, -1));
  check("what it moved can't move next turn", !H.isFree(next.state, index("bQ")));
  eq("the move is shown going over it", H.pathOf(hive(base), 1, index("bQ") * 1024 + at(0, -1)), [at(-1, 0), at(0, 0), at(0, -1)]);
});

section("Winning", () => {
  const full = { bQ: [0, 0], wA1: [1, 0], wA2: [1, -1], wS1: [0, -1], bS1: [-1, 0], wQ: [-2, 1], bA1: [-1, 1] };
  const near = hive({ ...full, wA3: [2, 0] });
  eq("one space left around the black queen", [near.w, H.around(near, 2)], ["", 5]);
  const won = H.getNextState(near, 1, index("wA3") * 1024 + at(0, 1)).state;
  eq("filling it wins", [won.w, H.isOver(won), H.getStateScore(won, 1) >= H.WIN], ["w", true, true]);
  const both = hive({ bQ: [0, 0], wQ: [1, 0], wA1: [1, -1], wS1: [0, -1], bS1: [-1, 0], bA1: [-1, 1], bA2: [0, 1], wA2: [2, -1], wA3: [2, 0], bA3: [1, 1] });
  eq("both queens at once is a draw", both.w, "d");
});

section("Random games", () => {
  const rng = seeded(8), bad = { split: 0, valid: 0, last: 0, path: 0, pinned: 0, moves: 0, key: 0 };
  let steps = 0, wins = 0, missed = 0, passes = 0;
  /** Would the hive fall apart without this space? By walking over what's left. */
  const splits = (state, s) => {
    const p = state.p.map((x) => (x === s ? -1 : x));
    return H.problemWith({ p }) === "split";
  };
  for (let g = 0; g < 60; g++) {
    let state = H.initialState(["", "m", "l", "p", "mlp"][g % 5]), player = 1;
    for (let k = 0; k < 90 && !state.w; k++) {
      const moves = H.allMoves(state, player), shown = H.getMoves(state, player);
      if (shown.some((m) => !moves.includes(m)) || !shown.length) bad.moves++;
      const winning = moves.filter((m) => H.getNextState(state, player, m).state.w === H.symbolOf(player));
      if (winning.length) { wins++; if (!shown.some((m) => winning.includes(m))) missed++; }
      const move = pick(rng() < 0.6 ? shown.slice(0, 6) : moves, rng), before = { state, player };
      const now = H.getNextState(state, player, move), last = H.lastMove([before, now]);
      if (move === H.PASS) { passes++; if (last) bad.last++; }
      else {
        if (!last || last.move !== move || last.from !== state.p[move >> 10]) bad.last++;
        const path = H.pathOf(state, player, move);
        if (path[path.length - 1] !== (move & 1023) || (state.p[move >> 10] >= 0 && path[0] !== (state.p[move >> 10] & 1023))) bad.path++;
        if (path.length > 2 && path.some((s, i) => i && !H.neighbors(s).includes(path[i - 1]))) bad.path++;
      }
      state = now.state;
      player = now.player;
      steps++;
      if (H.problemWith(state)) bad.split++;
      const saved = JSON.parse(JSON.stringify(state));
      if (!H.isValid(saved)) bad.valid++;
      const { height } = H.boardOf(saved);
      for (const x of state.p) if (x >= 0 && x < 1024 && height[x] === 1 && splits(state, x) !== H.pinned(state).has(x)) bad.pinned++;
      if (H.keyOf(saved) !== H.keyOf(state)) bad.key++;
    }
  }
  check(`played enough (${steps} turns, ${wins} chances to win, ${passes} passes)`, steps > 2500 && wins > 20);
  eq("the hive holds, saves load, and last moves, paths, pinned pieces and moves are right", bad, { split: 0, valid: 0, last: 0, path: 0, pinned: 0, moves: 0, key: 0 });
  eq("MinnieMax is always shown a win when there is one", missed, 0);
});

section("Saves and hives set by hand", () => {
  eq("nonsense isn't valid", [null, {}, { ...H.initialState(), e: "x" }, { ...H.initialState(), p: [1] }, { ...H.initialState(), last: 99 }].map(H.isValid), Array(5).fill(false));
  eq("two pieces can't share a place", H.isValid({ ...H.initialState(), p: H.initialState().p.map((x, i) => (i < 3 ? 500 : x)) }), false);
  eq("a split hive is spotted", H.problemWith(hive({ wQ: [0, 0], bQ: [3, 0] })), "split");
  eq("and an ant on top", H.problemWith(hive({ wQ: [0, 0], bA1: [0, 0, 1] })), "under");
  const a = hive({ wQ: [0, 0], wA1: [1, 0], wA2: [2, 0] }), b = hive({ wQ: [0, 0], wA2: [1, 0], wA1: [2, 0] });
  eq("two ants trading places is the same position", H.keyOf(a), H.keyOf(b));
  eq("no last move after an edit", H.lastMove([{ state: a, player: 1 }, { state: b, player: 2 }]), null);
});

section("Four pieces down and no queen, by hand", () => {
  const p = H.initialState().p.slice(), spots = [...p.keys()].filter((i) => i > 0 && i < 6);
  let state = H.initialState(), player = 1;
  while (state.p.slice(1, p.length / 2).filter((at) => at >= 0).length < 3) ({ state, player } = H.getNextState(state, player, H.allMoves(state, player).find((m) => state.p[m >> 10] < 0 && H.typeOf(m >> 10) !== "Q")));
  const extra = spots.find((i) => state.p[i] < 0), at = H.placesFor(state, 1)[0], four = H.stateFor(state.p.map((x, i) => (i === extra ? at : x)), state.e);
  check("it has to be the queen", H.allMoves(four, 1).every((m) => m >> 10 === 0));
});

/* ---------- MinnieMax on its own: the app's search, with no page ---------- */
const MinnieMax = require("minnie-max");
const timer = global.setTimeout;
global.setTimeout = (fn, ms, ...args) => (ms ? timer(fn, ms, ...args) : setImmediate(fn, ...args));
const search = (state, player, movesAhead) =>
  new MinnieMax({
    getMoves: (a) => H.getMoves(a.state, a.player),
    getNextState: (a) => H.getNextState(a.state, a.player, a.move),
    getStateScore: (a) => H.getStateScore(a.state, a.player, a.movesRemaining),
    isGameOver: (a) => H.isOver(a.state),
    getStateKey: (a) => H.keyOf(a.state) + a.player,
    maxMovesAhead: movesAhead, efforts: { medium: Infinity },
  }).getScoredMoves(state, player);

/** The value of a position, trying everything it's shown. */
function plain(state, player, me, depth) {
  if (H.isOver(state) || depth === 0) return H.getStateScore(state, me, depth) - H.getStateScore(state, H.other(me), depth);
  const values = H.getMoves(state, player).map((m) => H.getNextState(state, player, m)).map((s) => plain(s.state, s.player, me, depth - 1));
  return player === me ? Math.max(...values) : Math.min(...values);
}

section("MinnieMax", async () => {
  const rng = seeded(4);
  let wrong = 0, tried = 0;
  for (let g = 0; g < 24; g++) {
    let state = H.initialState(g % 2 ? "mlp" : ""), player = 1;
    for (let k = 0; k < 6 + g * 2 && !state.w; k++) ({ state, player } = H.getNextState(state, player, pick(H.getMoves(state, player), rng)));
    if (state.w) continue;
    tried++;
    const mine = (await search(state, player, 2))[0].score, real = plain(state, player, player, 2);
    if (H.outcome(real) === "even" ? Math.abs(mine - real) > 1e-6 : H.outcome(mine) !== H.outcome(real)) wrong++;
  }
  eq(`scores ${tried} hives as a plain search does`, wrong, 0);
  const near = hive({ bQ: [0, 0], wA1: [1, 0], wA2: [1, -1], wS1: [0, -1], bS1: [-1, 0], wQ: [-2, 1], bA1: [-1, 1], wA3: [2, 0] });
  const best = (await search(near, 1, 2))[0];
  eq("takes a win", H.getNextState(near, 1, best.move).state.w, "w");
}).then(() => done());
