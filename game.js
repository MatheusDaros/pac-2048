import { sound } from "./audio.js";

const COLS = 15;
const ROWS = 15;
const CELL = 38;
const CANVAS_SIZE = COLS * CELL; // 570
const TUNNEL_ROW = 7;

const MAZE_TEMPLATE = [
  "###############",
  "#......#......#",
  "#.####.#.####.#",
  "#.............#",
  "#.##.#.#.#.##.#",
  "#....#...#....#",
  "####.#===#.####",
  ".....#GGG#.....",
  "####.#####.####",
  "#.............#",
  "#.####.#.####.#",
  "#......P......#",
  "#.##.#####.##.#",
  "#.............#",
  "###############",
];

const DIRS = {
  up: { dx: 0, dy: -1, angle: -Math.PI / 2 },
  down: { dx: 0, dy: 1, angle: Math.PI / 2 },
  left: { dx: -1, dy: 0, angle: Math.PI },
  right: { dx: 1, dy: 0, angle: 0 },
};

const DIR_LIST = [DIRS.up, DIRS.left, DIRS.down, DIRS.right];

// Classic 2048 palette tuned for high-contrast neon dark arcade
const TILE_STYLES = {
  2: { bg: "#eee4da", fg: "#1f2937", glow: "rgba(238,228,218,0.45)" },
  4: { bg: "#ede0c8", fg: "#1f2937", glow: "rgba(237,224,200,0.45)" },
  8: { bg: "#f2b179", fg: "#ffffff", glow: "rgba(242,177,121,0.55)" },
  16: { bg: "#f59563", fg: "#ffffff", glow: "rgba(245,149,99,0.55)" },
  32: { bg: "#f67c5f", fg: "#ffffff", glow: "rgba(246,124,95,0.6)" },
  64: { bg: "#f65e3b", fg: "#ffffff", glow: "rgba(246,94,59,0.65)" },
  128: { bg: "#edcf72", fg: "#1f2937", glow: "rgba(237,207,114,0.7)" },
  256: { bg: "#edcc61", fg: "#1f2937", glow: "rgba(237,204,97,0.75)" },
  512: { bg: "#edc850", fg: "#1f2937", glow: "rgba(237,200,80,0.8)" },
  1024: { bg: "#edc53f", fg: "#111827", glow: "rgba(237,197,63,0.85)" },
  2048: { bg: "#ffd43b", fg: "#111827", glow: "rgba(255,212,59,0.95)" },
};

function getTileStyle(val) {
  return TILE_STYLES[val] || {
    bg: "#c084fc",
    fg: "#ffffff",
    glow: "rgba(192,132,252,0.9)",
  };
}

const BEST_KEY = "pac2048_best_v1";

// DOM references
const canvas = document.getElementById("game-canvas");
const ctx = canvas.getContext("2d");
const scoreEl = document.getElementById("score-val");
const bestEl = document.getElementById("best-val");
const powerBadgeEl = document.getElementById("power-badge");
const livesWrapEl = document.getElementById("lives-wrap");
const shiftBtn = document.getElementById("btn-shift");
const shiftFillEl = document.getElementById("shift-fill");
const frightPillEl = document.getElementById("fright-pill");

const overlayStart = document.getElementById("overlay-start");
const overlayPause = document.getElementById("overlay-pause");
const overlayEnd = document.getElementById("overlay-end");
const endTitleEl = document.getElementById("end-title");
const endSubtitleEl = document.getElementById("end-subtitle");
const endScoreEl = document.getElementById("end-score");
const endPowerEl = document.getElementById("end-power");
const endBestEl = document.getElementById("end-best");
const btnEndless = document.getElementById("btn-endless");

// High-DPI canvas setup
function setupCanvas() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = CANVAS_SIZE * dpr;
  canvas.height = CANVAS_SIZE * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
setupCanvas();
window.addEventListener("resize", setupCanvas);

// Maze helpers
function cellChar(col, row) {
  if (row < 0 || row >= ROWS) return "#";
  const wrappedCol = ((col % COLS) + COLS) % COLS;
  return MAZE_TEMPLATE[row][wrappedCol];
}

function isWalkableForPac(col, row) {
  if (row < 0 || row >= ROWS) return false;
  if (row === TUNNEL_ROW && (col < 0 || col >= COLS)) return true;
  if (col < 0 || col >= COLS) return false;
  const ch = MAZE_TEMPLATE[row][col];
  return ch === "." || ch === "P";
}

function isWalkableForGhost(col, row, allowDoor) {
  if (row < 0 || row >= ROWS) return false;
  if (row === TUNNEL_ROW && (col < 0 || col >= COLS)) return true;
  if (col < 0 || col >= COLS) return false;
  const ch = MAZE_TEMPLATE[row][col];
  if (ch === "." || ch === "P") return true;
  if (allowDoor && (ch === "=" || ch === "G")) return true;
  return false;
}

const WALKABLE_CELLS = [];
for (let r = 0; r < ROWS; r++) {
  for (let c = 0; c < COLS; c++) {
    if (isWalkableForPac(c, r)) {
      WALKABLE_CELLS.push({ col: c, row: r });
    }
  }
}

// Game State
let state = "start"; // 'start' | 'playing' | 'paused' | 'won' | 'gameover'
let endlessMode = false;
let score = 0;
let best = Number(localStorage.getItem(BEST_KEY) || 0);
let lives = 3;
let pacValue = 2;
let maxPacValue = 2;
let frightTimer = 0;
let ghostCombo = 0;
let shiftCooldown = 0;
const SHIFT_COOLDOWN_MAX = 1.4;
let spawnTimer = 0;
let modeTimer = 0;
let scatterMode = false;
let invulnTimer = 0;
let shakeTimer = 0;
let shakeMag = 0;
let nextTileId = 1;
let animTime = 0;

let dots = new Set();
let tiles = [];
let particles = [];
let popups = [];
let slideTrails = [];

const pac = {
  x: 7.5,
  y: 11.5,
  dir: DIRS.left,
  nextDir: DIRS.left,
  facing: DIRS.left,
  speed: 5.7,
  mouthPhase: 0,
  moving: false,
};

let ghosts = [];

function createGhosts() {
  return [
    {
      name: "Blinky",
      color: "#ff3b5c",
      x: 7.5,
      y: 5.5,
      dir: DIRS.left,
      state: "normal",
      releaseTimer: 0,
      scatterTarget: { col: 13, row: 1 },
      homeCol: 7,
      homeRow: 7,
    },
    {
      name: "Pinky",
      color: "#ff77d9",
      x: 7.5,
      y: 7.5,
      dir: DIRS.up,
      state: "house",
      releaseTimer: 2.8,
      scatterTarget: { col: 1, row: 1 },
      homeCol: 7,
      homeRow: 7,
    },
    {
      name: "Inky",
      color: "#22d3ee",
      x: 6.5,
      y: 7.5,
      dir: DIRS.up,
      state: "house",
      releaseTimer: 6.0,
      scatterTarget: { col: 13, row: 13 },
      homeCol: 6,
      homeRow: 7,
    },
    {
      name: "Clyde",
      color: "#fb923c",
      x: 8.5,
      y: 7.5,
      dir: DIRS.up,
      state: "house",
      releaseTimer: 9.5,
      scatterTarget: { col: 1, row: 13 },
      homeCol: 8,
      homeRow: 7,
    },
  ];
}

function resetPositions() {
  pac.x = 7.5;
  pac.y = 11.5;
  pac.dir = DIRS.left;
  pac.nextDir = DIRS.left;
  pac.facing = DIRS.left;
  pac.moving = false;
  ghosts = createGhosts();
  frightTimer = 0;
  ghostCombo = 0;
  invulnTimer = 1.6;
}

function refillDots() {
  dots.clear();
  for (const c of WALKABLE_CELLS) {
    if (c.col === 7 && c.row === 11) continue;
    if (c.row === TUNNEL_ROW && (c.col <= 1 || c.col >= COLS - 2)) continue;
    dots.add(`${c.col},${c.row}`);
  }
}

function tileAt(col, row) {
  return tiles.find((t) => t.col === col && t.row === row) || null;
}

function pickSpawnValue() {
  // Always make sure at least one equal-or-lower useful tile exists
  const equalCount = tiles.filter((t) => t.value === pacValue).length;
  const lowerCount = tiles.filter((t) => t.value < pacValue).length;

  if (pacValue === 2) {
    return Math.random() < 0.88 ? 2 : 4;
  }
  if (pacValue === 4) {
    if (lowerCount < 2 && equalCount === 0) return 2;
    return Math.random() < 0.72 ? 2 : 4;
  }
  if (pacValue === 8) {
    const r = Math.random();
    if (r < 0.48) return 2;
    if (r < 0.85) return 4;
    return 8;
  }
  if (pacValue === 16) {
    const r = Math.random();
    if (r < 0.34) return 2;
    if (r < 0.72) return 4;
    return 8;
  }
  // Higher tiers: scale spawn pool relative to pacValue so merging stays crisp and exciting
  const base = Math.max(2, pacValue / 8);
  const r = Math.random();
  if (r < 0.35) return base;
  if (r < 0.78) return base * 2;
  return base * 4;
}

function spawnTile(forcedValue = null) {
  const pacCol = Math.floor(pac.x);
  const pacRow = Math.floor(pac.y);
  const candidates = WALKABLE_CELLS.filter((c) => {
    if (c.row === TUNNEL_ROW && (c.col === 0 || c.col === COLS - 1)) return false;
    if (tileAt(c.col, c.row)) return false;
    const dist = Math.abs(c.col - pacCol) + Math.abs(c.row - pacRow);
    return dist >= 3;
  });
  if (candidates.length === 0) return null;
  const pick = candidates[Math.floor(Math.random() * candidates.length)];
  const value = forcedValue || pickSpawnValue();
  const tile = {
    id: nextTileId++,
    value,
    col: pick.col,
    row: pick.row,
    rx: pick.col,
    ry: pick.row,
    scale: 0.25,
    mergeFlash: 0,
  };
  tiles.push(tile);
  return tile;
}

function addScore(pts) {
  score += pts;
  if (score > best) {
    best = score;
    localStorage.setItem(BEST_KEY, String(best));
  }
  updateHUD();
}

function addPopup(col, row, text, color = "#ffd43b") {
  popups.push({
    x: (col + 0.5) * CELL,
    y: (row + 0.5) * CELL,
    text,
    color,
    life: 0.95,
    maxLife: 0.95,
  });
}

function emitParticles(col, row, color, count = 14, speed = 130) {
  const cx = (col + 0.5) * CELL;
  const cy = (row + 0.5) * CELL;
  for (let i = 0; i < count; i++) {
    const a = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.4;
    const sp = speed * (0.45 + Math.random() * 0.75);
    particles.push({
      x: cx,
      y: cy,
      vx: Math.cos(a) * sp,
      vy: Math.sin(a) * sp,
      r: 2.5 + Math.random() * 3.5,
      color,
      life: 0.42 + Math.random() * 0.28,
      maxLife: 0.7,
    });
  }
}

function triggerShake(mag = 5, duration = 0.16) {
  shakeMag = Math.max(shakeMag, mag);
  shakeTimer = Math.max(shakeTimer, duration);
}

function updateHUD() {
  scoreEl.textContent = score.toLocaleString("pt-BR");
  bestEl.textContent = best.toLocaleString("pt-BR");
  powerBadgeEl.textContent = String(pacValue);
  const st = getTileStyle(pacValue);
  powerBadgeEl.style.background = st.bg;
  powerBadgeEl.style.color = st.fg;
  powerBadgeEl.style.boxShadow = `0 0 14px ${st.glow}`;

  // Lives
  livesWrapEl.innerHTML = "";
  for (let i = 0; i < 3; i++) {
    const icon = document.createElement("span");
    icon.className = "life-icon" + (i >= lives ? " lost" : "");
    livesWrapEl.appendChild(icon);
  }

  // Shift cooldown bar
  const readyRatio = Math.max(0, Math.min(1, 1 - shiftCooldown / SHIFT_COOLDOWN_MAX));
  shiftFillEl.style.width = `${readyRatio * 100}%`;
  shiftBtn.classList.toggle("ready", shiftCooldown <= 0);

  // Frightened indicator
  frightPillEl.classList.toggle("active", frightTimer > 0);
  if (frightTimer > 0) {
    frightPillEl.textContent = `PODER ${frightTimer.toFixed(1)}s`;
  }
}

function pulsePowerBadge() {
  powerBadgeEl.classList.remove("pop");
  void powerBadgeEl.offsetWidth;
  powerBadgeEl.classList.add("pop");
  setTimeout(() => powerBadgeEl.classList.remove("pop"), 220);
}

function startNewGame() {
  score = 0;
  lives = 3;
  pacValue = 2;
  maxPacValue = 2;
  endlessMode = false;
  shiftCooldown = 0;
  spawnTimer = 0;
  modeTimer = 0;
  scatterMode = false;
  tiles = [];
  particles = [];
  popups = [];
  slideTrails = [];

  refillDots();
  resetPositions();

  // Seed initial tiles: guarantee reachable 2s right away
  spawnTile(2);
  spawnTile(2);
  spawnTile(2);
  spawnTile(4);
  spawnTile(2);
  spawnTile(4);
  spawnTile(2);

  state = "playing";
  overlayStart.classList.add("hidden");
  overlayPause.classList.add("hidden");
  overlayEnd.classList.add("hidden");
  updateHUD();
}

function showEndOverlay(isVictory) {
  endTitleEl.textContent = isVictory ? "VOCÊ CHEGOU A 2048!" : "FIM DE JOGO";
  endTitleEl.style.color = isVictory ? "#ffd43b" : "#ff4d6d";
  endSubtitleEl.textContent = isVictory
    ? "Vitória épica no labirinto! Continue no modo infinito para bater seu recorde."
    : "Os fantasmas te pegaram. Tente fundir blocos mais rápido para ativar o poder!";
  endScoreEl.textContent = score.toLocaleString("pt-BR");
  endPowerEl.textContent = String(maxPacValue);
  endBestEl.textContent = best.toLocaleString("pt-BR");
  btnEndless.classList.toggle("hidden", !isVictory);
  overlayEnd.classList.remove("hidden");
}

function squashGhostsAlongPath(cells, tileColor) {
  for (const g of ghosts) {
    if (g.state === "eaten" || g.state === "house" || g.state === "exiting") continue;
    const gc = Math.floor(g.x);
    const gr = Math.floor(g.y);
    if (cells.some((p) => p.col === gc && p.row === gr)) {
      g.state = "eaten";
      sound.eatGhost();
      addScore(300);
      addPopup(gc, gr, "ATROPELOU! +300", "#38bdf8");
      emitParticles(gc, gr, g.color, 16, 150);
      emitParticles(gc, gr, tileColor, 8, 110);
      triggerShake(4, 0.14);
    }
  }
}

function slideSingleTile(tile, dir, mergedSet = null) {
  let c = tile.col;
  let r = tile.row;
  const path = [{ col: c, row: r }];
  let moved = false;
  let mergedTarget = null;

  for (let step = 0; step < COLS; step++) {
    let nc = c + dir.dx;
    let nr = r + dir.dy;
    if (nr === TUNNEL_ROW) {
      if (nc < 0) nc = COLS - 1;
      else if (nc >= COLS) nc = 0;
    }
    if (!isWalkableForPac(nc, nr)) break;

    const blocker = tileAt(nc, nr);
    if (blocker && blocker !== tile) {
      const canMerge =
        blocker.value === tile.value &&
        (!mergedSet || (!mergedSet.has(blocker.id) && !mergedSet.has(tile.id)));
      if (canMerge) {
        mergedTarget = blocker;
        path.push({ col: nc, row: nr });
        moved = true;
      }
      break;
    }

    c = nc;
    r = nr;
    path.push({ col: c, row: r });
    moved = true;
  }

  if (!moved) {
    return { moved: false, merged: false };
  }

  const style = getTileStyle(tile.value);
  if (path.length >= 2) {
    slideTrails.push({
      fromCol: path[0].col,
      fromRow: path[0].row,
      toCol: path[path.length - 1].col,
      toRow: path[path.length - 1].row,
      color: style.bg,
      life: 0.2,
      maxLife: 0.2,
    });
  }

  squashGhostsAlongPath(path, style.bg);

  if (mergedTarget) {
    // Remove sliding tile, upgrade target
    tiles = tiles.filter((t) => t.id !== tile.id);
    mergedTarget.value *= 2;
    mergedTarget.scale = 1.38;
    mergedTarget.mergeFlash = 0.35;
    if (mergedSet) mergedSet.add(mergedTarget.id);

    const newStyle = getTileStyle(mergedTarget.value);
    sound.tileMerge(mergedTarget.value);
    addScore(mergedTarget.value * 5);
    addPopup(mergedTarget.col, mergedTarget.row, `${mergedTarget.value}!`, newStyle.bg);
    emitParticles(mergedTarget.col, mergedTarget.row, newStyle.bg, 14, 125);
    return { moved: true, merged: true, target: mergedTarget };
  } else {
    tile.col = c;
    tile.row = r;
    return { moved: true, merged: false };
  }
}

function performPacMerge(tile) {
  tiles = tiles.filter((t) => t.id !== tile.id);
  pacValue *= 2;
  if (pacValue > maxPacValue) maxPacValue = pacValue;

  const st = getTileStyle(pacValue);
  const bonus = pacValue * 12;
  addScore(bonus);
  sound.pacMerge(pacValue);
  pulsePowerBadge();
  triggerShake(6, 0.2);
  emitParticles(tile.col, tile.row, st.bg, 22, 175);
  emitParticles(tile.col, tile.row, "#ffd43b", 12, 140);
  addPopup(tile.col, tile.row, `FUSÃO ${pacValue}! +${bonus}`, "#ffd43b");

  // Activate frightened mode on ghosts
  frightTimer = Math.max(frightTimer, 5.5);
  ghostCombo = 0;
  for (const g of ghosts) {
    if (g.state === "normal") {
      g.state = "frightened";
      // Reverse ghost direction for classic Pac-Man feel
      g.dir = { dx: -g.dir.dx, dy: -g.dir.dy };
    }
  }

  // Spawn replacement tiles so the maze stays lively
  if (tiles.length < 7) spawnTile();
  if (tiles.length < 7) spawnTile();

  updateHUD();

  // Check 2048 victory!
  if (pacValue >= 2048 && !endlessMode) {
    state = "won";
    sound.win();
    showEndOverlay(true);
  }
}

function triggerGlobalShift() {
  if (state !== "playing" || shiftCooldown > 0) return;

  const dir = pac.facing || DIRS.right;
  const mergedSet = new Set();

  // Sort tiles in 2048 order (farthest along dir first)
  const ordered = [...tiles].sort((a, b) => {
    if (dir.dx > 0) return b.col - a.col;
    if (dir.dx < 0) return a.col - b.col;
    if (dir.dy > 0) return b.row - a.row;
    return a.row - b.row;
  });

  let anyMoved = false;
  let anyMerged = false;

  for (const tile of ordered) {
    // Skip if already consumed by a merge earlier in this shift
    if (!tiles.includes(tile)) continue;
    const res = slideSingleTile(tile, dir, mergedSet);
    if (res.moved) anyMoved = true;
    if (res.merged) anyMerged = true;
  }

  if (anyMoved) {
    shiftCooldown = SHIFT_COOLDOWN_MAX;
    if (!anyMerged) sound.shift();
    triggerShake(3.5, 0.12);

    // Check if a tile landed directly on Pac-Man with matching value
    const pc = Math.floor(pac.x);
    const pr = Math.floor(pac.y);
    const onPac = tileAt(pc, pr);
    if (onPac && onPac.value === pacValue) {
      performPacMerge(onPac);
    }

    if (tiles.length < 9) spawnTile();
    updateHUD();
  } else {
    // Small feedback when nothing could slide in that direction
    shiftCooldown = 0.25;
    addPopup(Math.floor(pac.x), Math.floor(pac.y), "SEM MOVIMENTO", "#94a3b8");
  }
}

function handlePacCellInteractions() {
  const col = ((Math.floor(pac.x) % COLS) + COLS) % COLS;
  const row = Math.floor(pac.y);

  // Eat classic Pac-dot
  const key = `${col},${row}`;
  if (dots.has(key)) {
    dots.delete(key);
    addScore(10);
    sound.dot();
    if (dots.size === 0) {
      addScore(1000);
      addPopup(col, row, "MAPA LIMPO! +1000", "#4ade80");
      refillDots();
    }
  }

  // Interact with 2048 tile in this cell
  const tile = tileAt(col, row);
  if (!tile) return;

  if (tile.value === pacValue) {
    performPacMerge(tile);
  } else if (tile.value < pacValue) {
    // Kick / slide the smaller tile in Pac-Man's direction!
    const res = slideSingleTile(tile, pac.facing);
    if (res.moved) {
      if (!res.merged) sound.kick();
      // If two smaller tiles just merged into pacValue right in front, great!
    } else {
      // Blocked against a wall: chomp & clear it so corridors never clog
      tiles = tiles.filter((t) => t.id !== tile.id);
      const pts = tile.value * 2;
      addScore(pts);
      sound.dot();
      emitParticles(col, row, getTileStyle(tile.value).bg, 8, 90);
      addPopup(col, row, `+${pts}`, "#cbd5e1");
    }
  }
  // If tile.value > pacValue: Pac-Man passes over it safely (visual locked ring)
}

function updatePac(dt) {
  const step = pac.speed * dt;
  const col = Math.floor(pac.x);
  const row = Math.floor(pac.y);
  const centerX = col + 0.5;
  const centerY = row + 0.5;

  // Immediate reverse is always allowed
  if (
    pac.nextDir &&
    pac.nextDir.dx === -pac.dir.dx &&
    pac.nextDir.dy === -pac.dir.dy
  ) {
    pac.dir = pac.nextDir;
    pac.facing = pac.dir;
  }

  // Turn at cell center when queued direction is open
  if (pac.nextDir && pac.nextDir !== pac.dir) {
    const distToCenter = Math.hypot(pac.x - centerX, pac.y - centerY);
    if (distToCenter <= Math.max(0.18, step * 1.15)) {
      const targetCol = col + pac.nextDir.dx;
      const targetRow = row + pac.nextDir.dy;
      if (isWalkableForPac(targetCol, targetRow)) {
        pac.x = centerX;
        pac.y = centerY;
        pac.dir = pac.nextDir;
        pac.facing = pac.dir;
      }
    }
  }

  // Move forward along pac.dir
  let nx = pac.x + pac.dir.dx * step;
  let ny = pac.y + pac.dir.dy * step;

  // Keep aligned on perpendicular axis
  if (pac.dir.dx !== 0) ny = centerY;
  if (pac.dir.dy !== 0) nx = centerX;

  // Check wall collision ahead of cell center
  const aheadCol = col + pac.dir.dx;
  const aheadRow = row + pac.dir.dy;
  const blockedAhead = !isWalkableForPac(aheadCol, aheadRow);

  if (blockedAhead) {
    if (pac.dir.dx > 0 && nx > centerX) nx = centerX;
    if (pac.dir.dx < 0 && nx < centerX) nx = centerX;
    if (pac.dir.dy > 0 && ny > centerY) ny = centerY;
    if (pac.dir.dy < 0 && ny < centerY) ny = centerY;
  }

  pac.moving = Math.abs(nx - pac.x) > 0.0005 || Math.abs(ny - pac.y) > 0.0005;
  pac.x = nx;
  pac.y = ny;

  // Tunnel wrap
  if (pac.x < 0) pac.x += COLS;
  if (pac.x >= COLS) pac.x -= COLS;

  if (pac.moving) {
    pac.mouthPhase += dt * 15;
  }

  handlePacCellInteractions();
}

function getGhostTarget(g) {
  if (g.state === "eaten") {
    return { col: 7, row: 7 };
  }
  if (scatterMode && g.state === "normal") {
    return g.scatterTarget;
  }
  const pc = Math.floor(pac.x);
  const pr = Math.floor(pac.y);
  if (g.name === "Blinky") {
    return { col: pc, row: pr };
  }
  if (g.name === "Pinky") {
    return {
      col: pc + pac.facing.dx * 3,
      row: pr + pac.facing.dy * 3,
    };
  }
  if (g.name === "Inky") {
    return {
      col: pc - pac.facing.dx * 2,
      row: pr + pac.facing.dy * 2,
    };
  }
  // Clyde: chases when far, scatters when close
  const dist = Math.hypot(g.x - pac.x, g.y - pac.y);
  return dist > 5 ? { col: pc, row: pr } : g.scatterTarget;
}

function updateGhosts(dt) {
  const pacTierBoost = Math.min(0.8, Math.log2(pacValue) * 0.07);

  for (const g of ghosts) {
    if (g.state === "house") {
      g.releaseTimer -= dt;
      // Gentle bobbing inside ghost house
      g.y = g.homeRow + 0.5 + Math.sin(animTime * 5 + g.homeCol) * 0.12;
      if (g.releaseTimer <= 0) {
        g.state = "exiting";
      }
      continue;
    }

    if (g.state === "exiting") {
      // Move to center col 7.5, then up to row 5.5
      const speed = 3.8 * dt;
      if (Math.abs(g.x - 7.5) > 0.06) {
        g.x += Math.sign(7.5 - g.x) * Math.min(speed, Math.abs(7.5 - g.x));
      } else {
        g.x = 7.5;
        g.y -= speed;
        if (g.y <= 5.5) {
          g.y = 5.5;
          g.dir = Math.random() < 0.5 ? DIRS.left : DIRS.right;
          g.state = frightTimer > 0 ? "frightened" : "normal";
        }
      }
      continue;
    }

    const baseSpeed =
      g.state === "eaten"
        ? 8.5
        : g.state === "frightened"
        ? 2.85
        : 4.15 + pacTierBoost;
    const step = baseSpeed * dt;
    const allowDoor = g.state === "eaten";

    const col = Math.floor(g.x);
    const row = Math.floor(g.y);
    const centerX = col + 0.5;
    const centerY = row + 0.5;

    // Eaten ghost reached home
    if (g.state === "eaten" && Math.hypot(g.x - 7.5, g.y - 7.5) < 0.35) {
      g.x = 7.5;
      g.y = 7.5;
      g.state = "exiting";
      continue;
    }

    // Check if crossing cell center -> pick next direction
    const prevDist = Math.hypot(g.x - centerX, g.y - centerY);
    let nx = g.x + g.dir.dx * step;
    let ny = g.y + g.dir.dy * step;
    const newDist = Math.hypot(nx - centerX, ny - centerY);

    const passedCenter =
      (prevDist <= 0.12 && newDist >= prevDist) ||
      (g.dir.dx > 0 && g.x <= centerX && nx >= centerX) ||
      (g.dir.dx < 0 && g.x >= centerX && nx <= centerX) ||
      (g.dir.dy > 0 && g.y <= centerY && ny >= centerY) ||
      (g.dir.dy < 0 && g.y >= centerY && ny <= centerY);

    const aheadBlocked = !isWalkableForGhost(
      col + g.dir.dx,
      row + g.dir.dy,
      allowDoor
    );

    if (passedCenter || aheadBlocked) {
      g.x = centerX;
      g.y = centerY;

      const options = DIR_LIST.filter((d) => {
        if (d.dx === -g.dir.dx && d.dy === -g.dir.dy) return false;
        return isWalkableForGhost(col + d.dx, row + d.dy, allowDoor);
      });

      if (options.length === 0) {
        g.dir = { dx: -g.dir.dx, dy: -g.dir.dy };
      } else if (g.state === "frightened") {
        g.dir = options[Math.floor(Math.random() * options.length)];
      } else {
        const target = getGhostTarget(g);
        let bestDir = options[0];
        let bestDist = Infinity;
        for (const d of options) {
          const tc = col + d.dx;
          const tr = row + d.dy;
          const dist = (tc - target.col) ** 2 + (tr - target.row) ** 2;
          if (dist < bestDist) {
            bestDist = dist;
            bestDir = d;
          }
        }
        g.dir = bestDir;
      }

      nx = g.x + g.dir.dx * (step * 0.45);
      ny = g.y + g.dir.dy * (step * 0.45);
    }

    g.x = nx;
    g.y = ny;

    if (g.x < 0) g.x += COLS;
    if (g.x >= COLS) g.x -= COLS;

    // Collision with Pac-Man
    const hitDist = Math.hypot(g.x - pac.x, g.y - pac.y);
    if (hitDist < 0.62) {
      if (g.state === "frightened") {
        g.state = "eaten";
        ghostCombo++;
        const pts = 200 * Math.pow(2, Math.min(3, ghostCombo - 1));
        addScore(pts);
        sound.eatGhost();
        triggerShake(4, 0.14);
        emitParticles(g.x - 0.5, g.y - 0.5, "#38bdf8", 18, 150);
        addPopup(g.x - 0.5, g.y - 0.5, `+${pts}`, "#38bdf8");
      } else if (g.state === "normal" && invulnTimer <= 0) {
        handlePacHit();
        return;
      }
    }
  }
}

function handlePacHit() {
  lives--;
  sound.hurt();
  triggerShake(9, 0.3);
  emitParticles(pac.x - 0.5, pac.y - 0.5, "#ffd43b", 24, 180);
  updateHUD();

  if (lives <= 0) {
    state = "gameover";
    showEndOverlay(false);
  } else {
    addPopup(pac.x - 0.5, pac.y - 0.5, "OUCH!", "#ff4d6d");
    resetPositions();
  }
}

function updateEffects(dt) {
  // Smooth tile interpolation & pop animations
  for (const t of tiles) {
    // Handle wrap-around jump cleanly
    if (Math.abs(t.col - t.rx) > COLS / 2) t.rx = t.col;
    t.rx += (t.col - t.rx) * Math.min(1, dt * 22);
    t.ry += (t.row - t.ry) * Math.min(1, dt * 22);
    t.scale += (1 - t.scale) * Math.min(1, dt * 14);
    if (t.mergeFlash > 0) t.mergeFlash = Math.max(0, t.mergeFlash - dt);
  }

  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vx *= 0.94;
    p.vy *= 0.94;
    p.life -= dt;
    if (p.life <= 0) particles.splice(i, 1);
  }

  for (let i = popups.length - 1; i >= 0; i--) {
    const pop = popups[i];
    pop.y -= 36 * dt;
    pop.life -= dt;
    if (pop.life <= 0) popups.splice(i, 1);
  }

  for (let i = slideTrails.length - 1; i >= 0; i--) {
    slideTrails[i].life -= dt;
    if (slideTrails[i].life <= 0) slideTrails.splice(i, 1);
  }

  if (shakeTimer > 0) {
    shakeTimer = Math.max(0, shakeTimer - dt);
    if (shakeTimer === 0) shakeMag = 0;
  }
}

function update(dt) {
  animTime += dt;
  updateEffects(dt);

  if (state !== "playing") return;

  if (invulnTimer > 0) invulnTimer = Math.max(0, invulnTimer - dt);

  if (shiftCooldown > 0) {
    shiftCooldown = Math.max(0, shiftCooldown - dt);
  }

  if (frightTimer > 0) {
    frightTimer = Math.max(0, frightTimer - dt);
    if (frightTimer === 0) {
      for (const g of ghosts) {
        if (g.state === "frightened") g.state = "normal";
      }
    }
  }

  // Alternate scatter / chase waves
  modeTimer += dt;
  if (scatterMode && modeTimer > 5) {
    scatterMode = false;
    modeTimer = 0;
  } else if (!scatterMode && modeTimer > 16) {
    scatterMode = true;
    modeTimer = 0;
  }

  // Periodic tile spawner to keep board stocked
  spawnTimer += dt;
  const targetTiles = Math.min(9, 7 + Math.floor(Math.log2(pacValue) / 4));
  if (spawnTimer >= 2.2 && tiles.length < targetTiles) {
    spawnTimer = 0;
    spawnTile();
  }

  // Guarantee player is never stuck without mergeable tiles
  const usable = tiles.filter((t) => t.value <= pacValue);
  if (usable.length < 2) {
    spawnTile(Math.max(2, pacValue >= 16 ? pacValue / 4 : 2));
  }

  updatePac(dt);
  if (state === "playing") {
    updateGhosts(dt);
  }
  updateHUD();
}

// ---------- Rendering ----------

function roundRect(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawMaze() {
  // Subtle grid background
  ctx.fillStyle = "#060913";
  ctx.fillRect(0, 0, CANVAS_SIZE, CANVAS_SIZE);

  // Subtle floor grid lines in walkable cells
  ctx.strokeStyle = "rgba(59, 130, 246, 0.06)";
  ctx.lineWidth = 1;
  for (let i = 1; i < COLS; i++) {
    ctx.beginPath();
    ctx.moveTo(i * CELL, 0);
    ctx.lineTo(i * CELL, CANVAS_SIZE);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i * CELL);
    ctx.lineTo(CANVAS_SIZE, i * CELL);
    ctx.stroke();
  }

  // Tunnel arrows hint
  ctx.fillStyle = "rgba(56, 189, 248, 0.25)";
  ctx.font = "bold 14px sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("⇄", CELL * 0.45, (TUNNEL_ROW + 0.5) * CELL);
  ctx.fillText("⇄", (COLS - 0.45) * CELL, (TUNNEL_ROW + 0.5) * CELL);

  // Walls & ghost house door
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const ch = MAZE_TEMPLATE[r][c];
      const x = c * CELL;
      const y = r * CELL;

      if (ch === "#") {
        ctx.fillStyle = "#0e1d44";
        roundRect(x + 2, y + 2, CELL - 4, CELL - 4, 7);
        ctx.fill();

        ctx.strokeStyle = "#2b59c3";
        ctx.lineWidth = 1.8;
        roundRect(x + 3, y + 3, CELL - 6, CELL - 6, 6);
        ctx.stroke();
      } else if (ch === "=") {
        ctx.fillStyle = "#f472b6";
        ctx.fillRect(x + 2, y + CELL * 0.42, CELL - 4, 5);
      } else if (ch === "G") {
        ctx.fillStyle = "rgba(244, 114, 182, 0.05)";
        ctx.fillRect(x, y, CELL, CELL);
      }
    }
  }
}

function drawDots() {
  ctx.fillStyle = "#fde68a";
  for (const key of dots) {
    const [c, r] = key.split(",").map(Number);
    if (tileAt(c, r)) continue;
    ctx.beginPath();
    ctx.arc((c + 0.5) * CELL, (r + 0.5) * CELL, 3.1, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawSlideTrails() {
  for (const tr of slideTrails) {
    const alpha = (tr.life / tr.maxLife) * 0.35;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = tr.color;
    ctx.lineWidth = CELL * 0.52;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo((tr.fromCol + 0.5) * CELL, (tr.fromRow + 0.5) * CELL);
    ctx.lineTo((tr.toCol + 0.5) * CELL, (tr.toRow + 0.5) * CELL);
    ctx.stroke();
    ctx.restore();
  }
}

function drawTiles() {
  for (const t of tiles) {
    const cx = (t.rx + 0.5) * CELL;
    const cy = (t.ry + 0.5) * CELL;
    const size = (CELL - 7) * t.scale;
    const style = getTileStyle(t.value);
    const isMatch = t.value === pacValue;
    const isLocked = t.value > pacValue;

    ctx.save();
    ctx.translate(cx, cy);

    // Pulsing target ring when tile matches Pac-Man's exact value
    if (isMatch) {
      const pulse = 1 + Math.sin(animTime * 8) * 0.09;
      ctx.strokeStyle = "#ffd43b";
      ctx.lineWidth = 2.6;
      ctx.shadowColor = "#ffd43b";
      ctx.shadowBlur = 12;
      roundRect(
        (-size * 0.56) * pulse,
        (-size * 0.56) * pulse,
        size * 1.12 * pulse,
        size * 1.12 * pulse,
        9
      );
      ctx.stroke();
      ctx.shadowBlur = 0;
    }

    ctx.globalAlpha = isLocked ? 0.52 : 1;
    ctx.fillStyle = style.bg;
    ctx.shadowColor = style.glow;
    ctx.shadowBlur = isMatch ? 14 : 6;
    roundRect(-size / 2, -size / 2, size, size, 7);
    ctx.fill();
    ctx.shadowBlur = 0;

    if (t.mergeFlash > 0) {
      ctx.fillStyle = `rgba(255,255,255,${t.mergeFlash * 1.6})`;
      roundRect(-size / 2, -size / 2, size, size, 7);
      ctx.fill();
    }

    // Tile number
    const digits = String(t.value).length;
    const fontSize = digits <= 2 ? 15 : digits === 3 ? 12 : 10;
    ctx.fillStyle = style.fg;
    ctx.font = `900 ${fontSize}px Inter, system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(String(t.value), 0, 1);

    ctx.restore();
  }
}

function drawPac() {
  const cx = pac.x * CELL;
  const cy = pac.y * CELL;
  const r = CELL * 0.44;
  const mouth = pac.moving ? 0.22 + Math.abs(Math.sin(pac.mouthPhase)) * 0.52 : 0.24;
  const angle = pac.facing.angle;

  // Invulnerability blink
  if (invulnTimer > 0 && Math.floor(animTime * 14) % 2 === 0) return;

  ctx.save();
  ctx.translate(cx, cy);

  // Outer aura tinted by current 2048 tier
  const tierStyle = getTileStyle(pacValue);
  ctx.shadowColor = tierStyle.glow;
  ctx.shadowBlur = 14;

  // Pac-Man body
  ctx.fillStyle = "#ffd43b";
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.arc(0, 0, r, angle + mouth, angle + Math.PI * 2 - mouth);
  ctx.closePath();
  ctx.fill();
  ctx.shadowBlur = 0;

  // Compact power badge on Pac-Man
  const badgeText = String(pacValue);
  const bw = Math.max(18, badgeText.length * 6.5 + 7);
  const bh = 13;
  ctx.fillStyle = tierStyle.bg;
  ctx.strokeStyle = "#0b1122";
  ctx.lineWidth = 1.5;
  roundRect(-bw / 2, -r - 10, bw, bh, 4);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = tierStyle.fg;
  ctx.font = "900 9px Inter, system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(badgeText, 0, -r - 3.3);

  ctx.restore();
}

function drawGhost(g) {
  const cx = g.x * CELL;
  const cy = g.y * CELL;
  const r = CELL * 0.42;

  ctx.save();
  ctx.translate(cx, cy);

  if (g.state !== "eaten") {
    let bodyColor = g.color;
    if (g.state === "frightened") {
      const flash = frightTimer < 1.6 && Math.floor(animTime * 10) % 2 === 0;
      bodyColor = flash ? "#e2e8f0" : "#2563eb";
    }

    ctx.fillStyle = bodyColor;
    ctx.shadowColor = bodyColor;
    ctx.shadowBlur = 8;

    // Classic ghost dome + wavy skirt
    ctx.beginPath();
    ctx.arc(0, -r * 0.15, r, Math.PI, 0, false);
    ctx.lineTo(r, r * 0.85);
    const wave = Math.sin(animTime * 14) * 2;
    ctx.lineTo(r * 0.55, r * 0.55 + wave);
    ctx.lineTo(r * 0.18, r * 0.85);
    ctx.lineTo(-r * 0.18, r * 0.55 - wave);
    ctx.lineTo(-r * 0.55, r * 0.85);
    ctx.lineTo(-r, r * 0.55 + wave);
    ctx.closePath();
    ctx.fill();
    ctx.shadowBlur = 0;
  }

  // Eyes
  const eyeOffsetX = g.dir.dx * 2.2;
  const eyeOffsetY = g.dir.dy * 2.2;
  if (g.state === "frightened") {
    ctx.fillStyle = "#f8fafc";
    ctx.beginPath();
    ctx.arc(-4.5, -2, 2.3, 0, Math.PI * 2);
    ctx.arc(4.5, -2, 2.3, 0, Math.PI * 2);
    ctx.fill();
    // Wavy frightened mouth
    ctx.strokeStyle = "#f8fafc";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-6, 5);
    ctx.lineTo(-3, 3);
    ctx.lineTo(0, 5);
    ctx.lineTo(3, 3);
    ctx.lineTo(6, 5);
    ctx.stroke();
  } else {
    for (const ex of [-5, 5]) {
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.ellipse(ex, -2.5, 3.7, 4.6, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#0f172a";
      ctx.beginPath();
      ctx.arc(ex + eyeOffsetX, -2.5 + eyeOffsetY, 2.0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.restore();
}

function drawParticlesAndPopups() {
  for (const p of particles) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  for (const pop of popups) {
    const alpha = Math.max(0, pop.life / pop.maxLife);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.font = "900 13px Inter, system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.strokeStyle = "#050814";
    ctx.lineWidth = 3.5;
    ctx.strokeText(pop.text, pop.x, pop.y);
    ctx.fillStyle = pop.color;
    ctx.fillText(pop.text, pop.x, pop.y);
    ctx.restore();
  }
}

function render() {
  ctx.save();
  if (shakeTimer > 0) {
    const ox = (Math.random() - 0.5) * shakeMag * 2;
    const oy = (Math.random() - 0.5) * shakeMag * 2;
    ctx.translate(ox, oy);
  }

  drawMaze();
  drawDots();
  drawSlideTrails();
  drawTiles();
  drawPac();
  for (const g of ghosts) drawGhost(g);
  drawParticlesAndPopups();

  ctx.restore();
}

// ---------- Input & Controls ----------

function setDirection(dirName) {
  const d = DIRS[dirName];
  if (!d) return;
  if (state === "start") {
    startNewGame();
  }
  if (state !== "playing") return;
  pac.nextDir = d;
}

function togglePause() {
  if (state === "playing") {
    state = "paused";
    overlayPause.classList.remove("hidden");
  } else if (state === "paused") {
    state = "playing";
    overlayPause.classList.add("hidden");
  }
}

const ICON_SOUND_ON = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>`;
const ICON_SOUND_OFF = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>`;

function syncSoundIcon(muted) {
  document.getElementById("btn-sound").innerHTML = muted ? ICON_SOUND_OFF : ICON_SOUND_ON;
}

window.addEventListener("keydown", (e) => {
  const key = e.key.toLowerCase();
  if (["arrowup", "arrowdown", "arrowleft", "arrowright", " "].includes(key)) {
    e.preventDefault();
  }
  if (key === "arrowup" || key === "w") setDirection("up");
  else if (key === "arrowdown" || key === "s") setDirection("down");
  else if (key === "arrowleft" || key === "a") setDirection("left");
  else if (key === "arrowright" || key === "d") setDirection("right");
  else if (key === " " || key === "shift") {
    if (state === "start") startNewGame();
    else triggerGlobalShift();
  } else if (key === "p" || key === "escape") {
    togglePause();
  } else if (key === "r") {
    startNewGame();
  } else if (key === "m") {
    syncSoundIcon(sound.toggleMute());
  } else if (key === "enter" && (state === "start" || state === "gameover")) {
    startNewGame();
  }
});

// Touch swipe on canvas
let touchStartX = 0;
let touchStartY = 0;
canvas.addEventListener(
  "touchstart",
  (e) => {
    const t = e.touches[0];
    touchStartX = t.clientX;
    touchStartY = t.clientY;
  },
  { passive: true }
);

canvas.addEventListener(
  "touchend",
  (e) => {
    const t = e.changedTouches[0];
    const dx = t.clientX - touchStartX;
    const dy = t.clientY - touchStartY;
    if (Math.hypot(dx, dy) < 22) return;
    if (Math.abs(dx) > Math.abs(dy)) {
      setDirection(dx > 0 ? "right" : "left");
    } else {
      setDirection(dy > 0 ? "down" : "up");
    }
  },
  { passive: true }
);

// UI Buttons
document.getElementById("btn-play").addEventListener("click", startNewGame);
document.getElementById("btn-resume").addEventListener("click", togglePause);
document.getElementById("btn-pause-restart").addEventListener("click", startNewGame);
document.getElementById("btn-play-again").addEventListener("click", startNewGame);
document.getElementById("btn-restart").addEventListener("click", startNewGame);
document.getElementById("btn-pause").addEventListener("click", togglePause);
shiftBtn.addEventListener("click", triggerGlobalShift);
document.getElementById("btn-touch-shift").addEventListener("click", triggerGlobalShift);

document.getElementById("btn-sound").addEventListener("click", () => {
  syncSoundIcon(sound.toggleMute());
});

btnEndless.addEventListener("click", () => {
  endlessMode = true;
  state = "playing";
  overlayEnd.classList.add("hidden");
  updateHUD();
});

document.querySelectorAll(".dpad-btn").forEach((btn) => {
  btn.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    setDirection(btn.dataset.dir);
  });
});

// Initialize preview board behind Start overlay
refillDots();
resetPositions();
spawnTile(2);
spawnTile(2);
spawnTile(4);
spawnTile(8);
updateHUD();

// Main Game Loop
let lastTs = performance.now();
function loop(ts) {
  const dt = Math.min(0.05, (ts - lastTs) / 1000);
  lastTs = ts;
  update(dt);
  render();
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
