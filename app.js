const H = window.Hive;
const STORAGE_KEY = "hive";
const COLORS = { 1: "White", 2: "Black" };
const HEX = 40, ROW = 34.7; // a piece's width, and the distance from one row to the next
const LIFT = 5;             // how much higher each piece in a stack is drawn

const $ = (id) => document.getElementById(id);
const hiveEl = $("hive"), viewEl = $("view"), statusEl = $("status"), hintEl = $("hint"), extrasEl = $("extras");
const handEls = { 1: $("hand1"), 2: $("hand2") }, undoEl = document.getElementById("undo"), passEl = $("pass");
const turnEl = $("switch-turn"), editEl = $("edit"), clearEl = $("clear");

let scores = null;       // every move with its score, best first, for the position shown
let picked = -1;         // the piece picked up, or -1
const bugs = [];         // an element for each of the 28 pieces, always the same one
const chips = [];        // a button for each kind in each hand
const spaces = new Map(); // a button for each space shown
let where = new Map();   // each space's place in the view, as { x, y }
let view = null;         // how the view is scaled and moved, as { k, x, y }

/* ---------- the pieces' pictures ---------- */

const PICTURES = {
  Q: '<path class="legs" d="M-3-3l-6-4M3-3l6-4M-4 5l-5 4M4 5l5 4"/><ellipse class="wing" cx="-6" cy="0" rx="5" ry="3" transform="rotate(25 -6 0)"/><ellipse class="wing" cx="6" cy="0" rx="5" ry="3" transform="rotate(-25 6 0)"/><ellipse class="Q" cy="3" rx="4.6" ry="7"/><circle class="Q" cy="-6.5" r="3.2"/><path class="lines" d="M-4.2 1h8.4M-4.4 4.5h8.8M-3 8h6"/>',
  S: '<path class="legs" d="M-3-2l-5-5-1.500-4M3-2l5-5 1.500-4M-4 0l-7-2-1 3M4 0l7-2 1 3M-4 3l-7 1v4M4 3l7 1v4M-3 5l-4 4 0 3M3 5l4 4 0 3"/><circle class="S" cy="3.500" r="5.200"/><circle class="S" cy="-4" r="3.200"/>',
  B: '<path class="legs" d="M-5-2l-5-4M5-2l5-4M-6 2h-5.500M6 2h5.500M-5 6l-5 4M5 6l5 4M-2-8l-3-4M2-8l3-4"/><ellipse class="B" cy="2" rx="6.800" ry="8"/><path class="B" d="M-4.500-5a4.500 4 0 0 1 9 0z"/><path class="lines" d="M0-4v14M-5.500-4h11"/>',
  G: '<path class="legs" d="M-3 2l-7-8-2 13M3 2l7-8 2 13M-2-5l-5-5M2-5l5-5"/><ellipse class="G" cy="2" rx="3.600" ry="9"/><circle class="G" cy="-7.500" r="3.400"/>',
  A: '<path class="legs" d="M-2-1l-7-5M2-1l7-5M-2 0h-8M2 0h8M-2 1l-7 6M2 1l7 6M-1-9l-3-3M1-9l3-3"/><circle class="A" cy="-6.500" r="3.200"/><circle class="A" r="2.700"/><ellipse class="A" cy="6.500" rx="3.900" ry="4.800"/>',
  M: '<path class="legs" d="M0-7v-5M-2 0l-8-7M2 0l8-7M-2 3l-8 6M2 3l8 6"/><ellipse class="wing" cx="-5" cy="3" rx="6" ry="2.300" transform="rotate(-35 -5 3)"/><ellipse class="wing" cx="5" cy="3" rx="6" ry="2.300" transform="rotate(35 5 3)"/><ellipse class="M" cy="3" rx="2.500" ry="8"/><circle class="M" cy="-6" r="2.800"/>',
  L: '<path class="legs" d="M-5-2l-5-3M5-2l5-3M-6 3h-5M6 3h5M-5 7l-4 3M5 7l4 3"/><circle class="mark" cy="-6" r="3.800"/><circle class="L" cy="2" r="7.500"/><path class="lines" d="M0-5v14"/><g class="mark"><circle cx="-3.500" cy="0" r="1.500"/><circle cx="3.500" cy="0" r="1.500"/><circle cx="-3" cy="5" r="1.400"/><circle cx="3" cy="5" r="1.400"/></g>',
  P: '<path class="legs" d="M-5-4l-5-2M5-4l5-2M-6 0h-5M6 0h5M-6 4l-5 2M6 4l5 2M-2-9l-3-3M2-9l3-3"/><rect class="P" x="-6" y="-9.500" width="12" height="19" rx="6"/><path class="lines" d="M-5.500-4.500h11M-6-1h12M-6 2.500h12M-5.500 6h11"/>',
};
const face = (type) => `<i></i><svg viewBox="-12 -12 24 24" aria-hidden="true">${PICTURES[type]}</svg>`;

/* ---------- the position ---------- */

const current = (minnie) => {
  const { state, player } = minnie.getState();
  return { state, player: player === 2 ? 2 : 1 };
};

/** What's on the page: the game, or the hive being edited. */
const shown = (minnie) => (minnie.editing ? { state: H.stateFor(minnie.editing.state.p, minnie.editing.state.e), player: minnie.editing.player } : current(minnie));

/** Is the board being edited still the way it was? Then Done just goes back to the game, even one that's over. */
const asItWas = (minnie) => JSON.stringify(minnie.editing.state) === JSON.stringify(current(minnie).state);
/** Is this one of the steps already played? MinnieMax asks for its moves to count how often a position has come up, so it needs all of them. */
const isPast = (minnie, state) => minnie.history.some((step, i) => step.state === state && i < minnie.history.length - 1);

const nameOf = (i) => `${COLORS[H.ownerOf(i)]} ${H.NAMES[H.typeOf(i)]}`;
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** New Game starts with the extra pieces being played. */
function matchVariant(minnie) {
  const { e } = current(minnie).state;
  if (minnie.initialState.e !== e) minnie.initialState = H.initialState(e);
}

/* ---------- building the page ---------- */

function build() {
  for (let i = 0; i < H.EACH * 2; i++) {
    const el = document.createElement("div");
    el.className = "bug";
    el.hidden = true;
    el.setAttribute("aria-hidden", "true");
    el.innerHTML = `${face(H.typeOf(i))}<b hidden></b>`;
    viewEl.append((bugs[i] = el));
  }
  for (const player of [1, 2]) for (const type of H.TYPES) {
    const el = document.createElement("button");
    el.type = "button";
    el.className = `ps-plain chip ${player === 1 ? "white" : "black"}`;
    el.innerHTML = `${face(type)}<small aria-hidden="true"></small>`;
    el.dataset.player = player;
    el.dataset.type = type;
    handEls[player].append(el);
    chips.push(el);
  }
  const ghost = document.createElement("div");
  ghost.id = "ghost";
  ghost.hidden = true;
  ghost.setAttribute("aria-hidden", "true");
  viewEl.append(ghost);
}

/* ---------- drawing ---------- */

/**
 * Where each space goes in the view, walking out from one piece. That piece keeps its place from the
 * last drawing (or as near the middle as it can), as the spaces themselves wrap around.
 */
function lay(list) {
  const next = new Map();
  if (!list.length) return next;
  const start = list.find((s) => where.has(s)) ?? list[0], all = new Set(list);
  next.set(start, where.get(start) ?? { x: ((start & 31) - 16 + ((start >> 5) - 16) / 2) * HEX, y: ((start >> 5) - 16) * ROW });
  for (const s of next.keys()) H.neighbors(s).forEach((t, k) => {
    if (!all.has(t) || next.has(t)) return;
    const [dq, dr] = H.DIRECTIONS[k], { x, y } = next.get(s);
    next.set(t, { x: x + (dq + dr / 2) * HEX, y: y + dr * ROW });
  });
  // A piece that's apart from the rest, while editing.
  for (const s of list) if (!next.has(s)) next.set(s, where.get(s) ?? { x: ((s & 31) - 16 + ((s >> 5) - 16) / 2) * HEX, y: ((s >> 5) - 16) * ROW });
  return next;
}

const place = (el, { x, y }, lift = 0) => { el.style.left = `${x}px`; el.style.top = `${y - lift * LIFT}px`; };
const css = ({ k, x, y }) => `translate(${x}px, ${y}px) scale(${k})`;

function render(minnie) {
  const { state, player } = shown(minnie), editing = !!minnie.editing, drawn = !editing && minnie.isDrawByRepetition(); // the same position came up a third time
  const over = !editing && (H.isOver(state) || drawn), aiTurn = minnie.isAiTurn(); // MinnieMax is choosing its own move
  const live = !editing && !over && !aiTurn, { height, top } = H.boardOf(state);
  const moves = live ? H.allMoves(state, player) : [], mustPass = live && moves[0] === H.PASS;
  const best = live && scores && scores[0].move !== H.PASS ? scores[0].move : -1;
  const bestPiece = best < 0 ? -1 : best >> 10, showGhost = best >= 0 && (picked < 0 || picked === bestPiece);
  const last = editing ? null : H.lastMove(minnie.history), lastPiece = last ? last.move >> 10 : -1;
  const targets = new Set(picked >= 0 && live ? moves.filter((m) => m >> 10 === picked).map((m) => m & 1023) : []);
  const movable = new Set(mustPass ? [] : moves.map((m) => m >> 10));

  // The spaces: under each piece, and all the empty ones around them.
  const taken = [...new Set(state.p.filter((at) => at >= 0).map(H.spaceOf))];
  const list = taken.length ? [...new Set([...taken, ...taken.flatMap(H.neighbors)])] : [H.MIDDLE];
  where = lay(list);
  fit([...where.values()]);

  for (const [s, el] of spaces) if (!where.has(s)) { el.remove(); spaces.delete(s); }
  for (const s of list) {
    let el = spaces.get(s);
    if (!el) {
      el = document.createElement("button");
      el.type = "button";
      el.dataset.s = s;
      spaces.set(s, el);
      viewEl.append(el);
    }
    const i = top[s], target = targets.has(s), lift = i < 0 ? 0 : height[s] - 1;
    place(el, where.get(s), lift);
    const open = editing ? i < 0 : target && i < 0;
    el.className = `ps-plain space${i >= 0 ? " over" : ""}${target ? " target" : ""}${editing && open ? " open" : ""}`;
    el.disabled = !(editing || target || (i >= 0 && movable.has(i)));
    let label = i < 0 ? "Empty space" : nameOf(i);
    if (i >= 0 && height[s] > 1) label += `, on top of ${plural(height[s] - 1, "piece")}`;
    if (i >= 0 && i === picked) label += ", picked up";
    if (target) label += `: move the ${nameOf(picked)} here`;
    if (i >= 0 && i === lastPiece) label += ", moved last";
    if (i >= 0 && i === bestPiece) label += ", best move: this piece";
    if (showGhost && (best & 1023) === s) label += ", best move: here";
    if (el.getAttribute("aria-label") !== label) el.setAttribute("aria-label", label);
  }

  const won = over && !drawn && state.w !== "d" ? (state.w === "w" ? 1 : 2) : 0;
  bugs.forEach((el, i) => {
    const at = state.p[i];
    el.hidden = at < 0;
    if (at < 0) return;
    const s = H.spaceOf(at), level = H.levelOf(at), on = top[s] === i;
    place(el, where.get(s), level);
    el.style.zIndex = 2 + level;
    const color = H.ownerOf(i) === 1 ? "white" : "black";
    el.className = `bug ${color}${i === picked ? " picked" : i === bestPiece && showGhost ? " best" : i === lastPiece ? " last" : ""}`;
    const count = el.lastElementChild;
    count.hidden = !on || level === 0;
    count.textContent = level + 1;
  });

  const ghost = $("ghost");
  ghost.hidden = !showGhost;
  if (showGhost) {
    const s = best & 1023;
    ghost.className = `bug ghost best ${H.ownerOf(bestPiece) === 1 ? "white" : "black"}`;
    ghost.innerHTML = face(H.typeOf(bestPiece));
    place(ghost, where.get(s), height[s]);
  }

  for (const el of chips) {
    const who = +el.dataset.player, from = who === 1 ? 0 : H.EACH;
    const left = state.p.flatMap((at, i) => (at < 0 && i >= from && i < from + H.EACH && H.typeOf(i) === el.dataset.type && H.inGame(state, i) ? [i] : []));
    const i = left[0] ?? -1, isBest = i >= 0 && i === bestPiece && showGhost;
    el.hidden = !left.length;
    el.dataset.i = i;
    el.disabled = !(editing || movable.has(i));
    el.classList.toggle("picked", i >= 0 && picked === i);
    el.classList.toggle("best", isBest && picked !== i);
    el.lastElementChild.textContent = left.length;
    el.lastElementChild.hidden = left.length < 2;
    if (i >= 0) el.setAttribute("aria-label", `${nameOf(i)}, ${left.length} in hand${picked === i ? ", picked up" : ""}${isBest ? ", best move: put this in" : ""}`);
  }
  hiveEl.classList.toggle("editing", editing);

  statusEl.classList.toggle("is-over", over);
  if (drawn) statusEl.textContent = "A draw: the same position came up three times.";
  else if (over) statusEl.textContent = won ? `${COLORS[won]} wins!` : "A draw";
  else statusEl.innerHTML = `<span class="ps-dot ${player === 1 ? "dot-white" : "dot-black"}"></span>${COLORS[player]} to move`;
  hintEl.textContent = hintText(minnie, state, player, { over, drawn, aiTurn, mustPass, targets });
  passEl.hidden = !mustPass;
  undoEl.disabled = !minnie.canUndo();
  turnEl.textContent = `${COLORS[H.other(player)]}'s turn instead`;
  turnEl.disabled = aiTurn || over;
  editEl.textContent = editing ? "Done" : "Edit board";
  editEl.disabled = editing ? !asItWas(minnie) && !!H.problemWith(state) : aiTurn;
  editEl.classList.toggle("ps-btn--primary", editing);
  clearEl.hidden = !editing;
  extrasEl.querySelectorAll("input").forEach((el) => { el.checked = state.e.includes(el.dataset.e); el.disabled = editing; });
}

/** Scale and move the view so everything fits in the window, no bigger than a comfortable size. */
function fit(points) {
  const xs = points.map((p) => p.x), ys = points.map((p) => p.y);
  const left = Math.min(...xs) - 23, right = Math.max(...xs) + 23, up = Math.min(...ys) - 32, down = Math.max(...ys) + 26;
  const w = hiveEl.clientWidth, h = hiveEl.clientHeight, k = Math.min(1.35, w / (right - left), h / (down - up));
  view = { k, x: w / 2 - ((left + right) / 2) * k, y: h / 2 - ((up + down) / 2) * k };
  viewEl.style.transform = css(view);
}

function hintText(minnie, state, player, { over, drawn, aiTurn, mustPass, targets }) {
  if (minnie.editing) {
    const wrong = !asItWas(minnie) && H.problemWith(state);
    if (wrong === "split") return "The hive is in two parts. Join them up to finish.";
    if (wrong === "under") return "Only a Beetle or a Mosquito can be on top of another piece.";
    if (picked >= 0) return `Tap where the ${nameOf(picked)} goes. On top of another piece is fine for a Beetle.`;
    return "Tap a piece in either hand, then where it goes. Tap a piece in the hive to take it out.";
  }
  if (drawn) return "Undo a move, edit the board or start a new game.";
  if (over) return state.w === "d" ? "Both queens are surrounded." : `${COLORS[state.w === "w" ? 2 : 1]}'s queen is surrounded.`;
  if (aiTurn) return `MinnieMax is choosing ${COLORS[player]}'s move…`;
  if (mustPass) return `${COLORS[player]} can't put in or move a piece, so it's a pass.`;
  if (picked >= 0) return targets.size ? `Tap where the ${nameOf(picked)} goes, or tap it again to put it down.` : "That one can't go anywhere.";
  if (!scores) return "Thinking…";
  const { move, depth } = scores[0], i = move >> 10, kind = H.NAMES[H.typeOf(i)], whose = H.ownerOf(i) === player ? "the" : `${COLORS[H.other(player)]}'s`;
  const what = state.p[i] < 0 ? `put in ${/^[AEIOU]/.test(kind) ? "an" : H.typeOf(i) === "Q" ? "the" : "a"} ${kind}` : `move ${whose} ringed ${kind}`;
  // MinnieMax isn't shown every move, so a win further off than this one is only likely.
  const { outcome, moves } = MinnieMax.readScore(scores[0], H.WIN), mine = Math.ceil(moves / 2);
  if (outcome === "win") return moves === 1 ? `Best move: ${what}. That wins!` : `Best move: ${what}. ${COLORS[player]} should win ${mine === 1 ? "from here" : `in ${mine} moves`}.`;
  if (outcome === "lose") return `Best try: ${what}. ${COLORS[H.other(player)]} should win from here.`;
  return `Best move, looking ${plural(depth, "move")} ahead: ${what}.`;
}

/* ---------- showing a move happen ---------- */

/** How many times normal speed to play: the switch in the header (speed.js, shared by all the apps). */
const rate = () => window.AnimationSpeed?.rate() ?? 1;
let seen = null;   // the last step drawn, so only a new move is animated
let moving = [];   // the animations running now

function run(el, frames, options) {
  const a = el.animate(frames, { fill: "backwards", ...options });
  a.playbackRate = rate();
  moving.push(a);
  return a;
}

/** Stop what's playing: the hive is up to date already, so it's just drawn as it is. */
function stopMoving() {
  moving.forEach((a) => a.cancel());
  moving = [];
}

/** A chip's place, in the view's own measure. */
function chipPlace(i) {
  const el = chips.find((c) => +c.dataset.player === H.ownerOf(i) && c.dataset.type === H.typeOf(i));
  const mine = H.ownerOf(i) === 1 ? hiveEl.clientHeight + 24 : -24, box = hiveEl.getBoundingClientRect();
  const zoom = box.width / hiveEl.offsetWidth; // Playset makes everything bigger on a big screen
  const at = el.hidden ? null : el.getBoundingClientRect();
  const x = at ? (at.left + at.width / 2 - box.left) / zoom : hiveEl.clientWidth / 2;
  return { x: (x - view.x) / view.k, y: (mine - view.y) / view.k };
}

/**
 * Show the last move: a piece crawls along the way it went (or over the top), and a new one slides in
 * from its hand. If the hive needs more room, the view glides to its new place meanwhile.
 */
function animate(minnie, before, oldView) {
  const last = H.lastMove(minnie.history);
  if (oldView && css(oldView) !== css(view)) run(viewEl, [{ transform: css(oldView) }, { transform: css(view) }], { duration: 300, easing: "ease-in-out" });
  if (!last) return; // a pass, a new game, or a hive that was edited
  const i = last.move >> 10, el = bugs[i], to = last.move & 1023, now = minnie.getState().state, end = where.get(to), level = H.levelOf(now.p[i]);
  const { height } = H.boardOf(before.state);
  const path = H.pathOf(before.state, before.player, last.move);
  let points, time;
  if (last.from < 0) {
    points = [chipPlace(i), end].map(({ x, y }, k) => ({ x, y: k ? y - level * LIFT : y }));
    time = 380;
  } else {
    // Every space on the way still touches the hive, so it's in the view or right beside it.
    let at = null;
    const spot = (s) => {
      if (where.has(s)) return where.get(s);
      const k = at ? H.neighbors(at.s).indexOf(s) : -1;
      if (k < 0) return end;
      const [dq, dr] = H.DIRECTIONS[k];
      return { x: at.x + (dq + dr / 2) * HEX, y: at.y + dr * ROW };
    };
    // Backward from where it is now, as that's always in the view.
    points = [];
    for (const s of [...path].reverse()) {
      const { x, y } = spot(s), on = s === to ? level : s === path[0] ? H.levelOf(last.from) : height[s];
      points.unshift({ x, y: y - on * LIFT });
      at = { s, x, y };
    }
    time = Math.min(1000, 170 + 150 * (path.length - 1));
    if (path.length === 2) {
      // A long jump goes up and over.
      const [a, b] = points, far = Math.hypot(b.x - a.x, b.y - a.y);
      if (far > HEX * 1.5) { points = [a, { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 - 18, big: 1.25 }, b]; time = 480; }
    }
  }
  const goal = points[points.length - 1];
  run(el, points.map(({ x, y, big }) => ({ transform: `translate(${x - goal.x}px, ${y - goal.y}px) scale(${big ?? 1})`, zIndex: 35 })), { duration: time, easing: points.length > 3 ? "linear" : "ease-in-out" });
  minnie.minMoveTime = (time + 350) / rate(); // MinnieMax's next move waits for this one to play out
}

/* ---------- thinking ---------- */

function think(minnie) {
  scores = null;
  picked = -1;
  render(minnie);
  minnie.getSuggestions().then((moves) => {
    if (!moves) return; // nothing to show, or the hive has changed since
    scores = moves;
    render(minnie);
  });
}

/** Something changed: draw it, think about it, and show how it happened if it's a new step. */
function changed(minnie) {
  const { history } = minnie, now = history[history.length - 1], before = history[history.length - 2];
  const isNew = !!before && before === seen, oldView = view;
  if (now !== seen) {
    seen = now;
    stopMoving();
  }
  matchVariant(minnie);
  think(minnie);
  if (isNew && !matchMedia("(prefers-reduced-motion: reduce)").matches) animate(minnie, before, oldView);
}

/* ---------- moves and tools ---------- */

function play(minnie, move) {
  if (minnie.editing || minnie.isAiTurn() || minnie.isDrawByRepetition()) return false;
  const { state, player } = current(minnie);
  if (!H.isLegal(state, player, move)) return false;
  const next = H.getNextState(state, player, move);
  minnie.pushState(next.state, next.player); // onChange thinks about the new hive
  return true;
}

function pickUp(minnie, i) {
  picked = picked === i ? -1 : i;
  render(minnie);
}

function tapSpace(minnie, s) {
  const { state } = shown(minnie), { height, top } = H.boardOf(state), i = top[s];
  if (minnie.editing) {
    const { p } = minnie.editing.state;
    if (picked >= 0) p[picked] = s + height[s] * H.SPACES;
    else if (i >= 0) p[i] = -1;
    picked = -1;
    return render(minnie);
  }
  if (picked >= 0 && play(minnie, picked * H.SPACES + s)) return;
  if (i >= 0) pickUp(minnie, i);
}

/** Keep the edited hive as a new step, so Undo brings back the old one. */
function stopEditing(minnie) {
  const { p, e } = minnie.editing.state;
  const { state, player } = current(minnie);
  if (asItWas(minnie) && (H.isOver(state) || player === minnie.editing.player)) minnie.cancelEditing(); // left alone: keep which piece moved last
  else if (!H.problemWith({ p })) minnie.stopEditing(H.stateFor(p, e));
}

build();

new MinnieMax({
  el: document.querySelector(".minniemax"),
  localStorageKey: STORAGE_KEY,
  forceHighlight: "This trainer is for finding good moves. It isn't a replacement for Hive, so the best move always shows. To play without it, get the real game.",
  initialState: H.initialState(),
  getMoves: ({ minnie, state, player }) => (isPast(minnie, state) ? H.allMoves : H.getMoves)(state, player),
  getNextState: ({ state, player, move }) => H.getNextState(state, player, move),
  getStateScore: ({ state, player, movesRemaining }) => H.getStateScore(state, player, movesRemaining),
  isGameOver: ({ state }) => H.isOver(state),
  getStateKey: ({ state, player }) => H.keyOf(state) + player,
  isValidState: ({ state }) => H.isValid(state),
  onChange: ({ minnie }) => changed(minnie),
  onReady: ({ minnie }) => {
    seen = minnie.getState();
    viewEl.addEventListener("click", (e) => {
      const el = e.target.closest(".space");
      if (el) tapSpace(minnie, +el.dataset.s);
    });
    for (const player of [1, 2]) handEls[player].addEventListener("click", (e) => {
      const el = e.target.closest(".chip");
      if (el) pickUp(minnie, +el.dataset.i);
    });
    extrasEl.addEventListener("change", () => {
      const e = [...extrasEl.querySelectorAll("input:checked")].map((el) => el.dataset.e).join("");
      minnie.pushState(H.initialState(e), 1); // a new game, as a step so Undo brings the old one back
    });
    addEventListener("resize", () => fit([...where.values()]));
    passEl.addEventListener("click", () => play(minnie, H.PASS));
    undoEl.addEventListener("click", () => minnie.undo());
    // The piece that moved last is only held still for the side whose turn comes next.
    turnEl.addEventListener("click", () => (minnie.editing ? minnie.switchTurn() : minnie.switchTurn({ ...current(minnie).state, last: -1 })));
    editEl.addEventListener("click", stopMoving);
    editEl.addEventListener("click", () => (minnie.editing ? stopEditing(minnie) : minnie.startEditing()));
    clearEl.addEventListener("click", () => {
      if (!minnie.editing) return;
      minnie.editing.state.p.fill(-1);
      picked = -1;
      render(minnie);
    });
    window.HiveApp = {
      minnie, play,
      get scores() { return scores; },
      get editing() { return !!minnie.editing; },
      get picked() { return picked; },
    };
  },
});
