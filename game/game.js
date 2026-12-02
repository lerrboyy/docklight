// DOCKLIGHT — Harbour Crane Arcade
// A night-shift crane game. All art is drawn in code, all sound is generated
// with WebAudio. No network, no images, no audio files.
"use strict";

const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
const W = 960, H = 640;

// ---------------------------------------------------------------- types
const TYPES = {
  timber:   { color: "#b07a3e", dark: "#7d5222", pts: 10, label: "T", name: "Timber",   weight: 1.0, frag: false },
  steel:    { color: "#9aa7b5", dark: "#5f6d7c", pts: 25, label: "S", name: "Steel",    weight: 1.6, frag: false },
  glass:    { color: "#8fd4e8", dark: "#4d93a8", pts: 50, label: "G", name: "Glass",    weight: 0.9, frag: true  },
  fruit:    { color: "#7bc96f", dark: "#4a8a3f", pts: 20, label: "F", name: "Fruit",    weight: 1.0, frag: false },
  firework: { color: "#e8574b", dark: "#a52f24", pts: 30, label: "!", name: "Firework", weight: 1.1, frag: false },
  ice:      { color: "#e8f4ff", dark: "#9db8cc", pts: 15, label: "I", name: "Ice",      weight: 0.9, frag: false },
};
const TYPE_KEYS = Object.keys(TYPES);

// ---------------------------------------------------------------- layout
const HUD_H = 64;
const COLS = 7, ROWS = 8;
const CELL_W = 52, CELL_H = 46;
const HOLD_W = COLS * CELL_W;               // 364
const HOLD_H = ROWS * CELL_H;               // 368
const HOLD_X = (W - HOLD_W) / 2;            // 298
const HOLD_Y = H - 30 - HOLD_H;             // 242
const RAIL_Y = 92;
const BELT_Y = 128;
const CRANE_MIN_X = 70, CRANE_MAX_X = W - 70;
const HOOK_TOP = RAIL_Y + 10, HOOK_MAX = HOLD_Y + 30;

// ---------------------------------------------------------------- audio
let audioCtx = null, muted = false;
function ac() {
  if (!audioCtx) { try { audioCtx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { audioCtx = null; } }
  if (audioCtx && audioCtx.state === "suspended") audioCtx.resume();
  return audioCtx;
}
function tone(freq, dur, type, vol, slideTo) {
  if (muted) return;
  const c = ac(); if (!c) return;
  const o = c.createOscillator(), g = c.createGain();
  o.type = type || "square"; o.frequency.setValueAtTime(freq, c.currentTime);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, c.currentTime + dur);
  g.gain.setValueAtTime(vol || 0.08, c.currentTime);
  g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + dur);
  o.connect(g); g.connect(c.destination);
  o.start(); o.stop(c.currentTime + dur);
}
function noiseBurst(dur, vol, low) {
  if (muted) return;
  const c = ac(); if (!c) return;
  const len = Math.floor(c.sampleRate * dur);
  const buf = c.createBuffer(1, len, c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (rngFx() * 2 - 1) * (1 - i / len);
  const src = c.createBufferSource(); src.buffer = buf;
  const f = c.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = low || 1200;
  const g = c.createGain(); g.gain.setValueAtTime(vol || 0.15, c.currentTime);
  g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + dur);
  src.connect(f); f.connect(g); g.connect(c.destination); src.start();
}
const sfx = {
  grab() { tone(420, 0.07, "square", 0.06, 620); },
  drop() { tone(300, 0.09, "square", 0.07, 180); },
  land() { tone(140, 0.08, "triangle", 0.10, 90); noiseBurst(0.05, 0.05, 600); },
  clear() { [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => tone(f, 0.12, "sine", 0.09), i * 55)); },
  combo() { [660, 880, 1108].forEach((f, i) => setTimeout(() => tone(f, 0.1, "triangle", 0.08), i * 45)); },
  shatter() { noiseBurst(0.25, 0.18, 3000); tone(1800, 0.15, "sawtooth", 0.04, 300); },
  pop() { tone(900, 0.12, "sine", 0.10, 1400); noiseBurst(0.12, 0.10, 2000); },
  hurt() { tone(220, 0.25, "sawtooth", 0.12, 70); noiseBurst(0.15, 0.10, 500); },
  horn() { tone(196, 0.5, "sawtooth", 0.07); tone(147, 0.5, "sawtooth", 0.06); },
  coin() { tone(988, 0.08, "sine", 0.08); setTimeout(() => tone(1319, 0.12, "sine", 0.08), 70); },
  thunder() { noiseBurst(0.9, 0.16, 220); },
  buy() { tone(784, 0.1, "sine", 0.09); setTimeout(() => tone(1046, 0.14, "sine", 0.09), 80); },
};

// ---------------------------------------------------------------- state
const DOCK_NAMES = ["Calm Water", "Crosswind", "Chop", "Squall", "Typhoon"];
const UPGRADES = [
  { id: "magnet", name: "Magnet Hook", cost: 8,  desc: "Containers snap to the nearest column" },
  { id: "gyro",   name: "Gyro Stabiliser", cost: 10, desc: "The ship rolls 30% less" },
  { id: "slow",   name: "Slow Time", cost: 6,  desc: "SHIFT slows the fall for 8s, once a ship" },
  { id: "hull",   name: "Spare Hull", cost: 12, desc: "+1 hull heart (max 5)" },
  { id: "wide",   name: "Wide Hook", cost: 14, desc: "Grab two containers at once" },
  { id: "lamp",   name: "Storm Lantern", cost: 5, desc: "Wind warnings come 1s earlier" },
];

function newGrid() { return Array.from({ length: ROWS }, () => Array(COLS).fill(null)); }

const G = {
  screen: "title",           // title | playing | shop | gameover
  paused: false,
  score: 0, coins: 0, best: 0,
  hull: 3, hullMax: 3,
  dock: 1, ship: 1, night: 1,
  shipsInDock: 0,
  quota: 16, loaded: 0,
  wind: 0, gust: 0, gustTimer: 0, gustWarn: 0, gustDir: 1, gustTime: 0,
  swayT: 0,
  craneX: W / 2, hookY: HOOK_TOP, hookTarget: HOOK_TOP,
  carrying: null, carrying2: null,
  belt: null, beltTimer: 0, nextQueue: [],
  falling: null,
  grid: newGrid(),
  particles: [], floats: [],
  shake: 0, flash: 0, lightning: 0,
  slowTimer: 0, slowUsed: false,
  rain: [],
  time: 0, comboBest: 0, shipsCleared: 0,
  upgrades: {},
  msg: "", msgTimer: 0,
  shipLeaving: 0,
};
try { G.best = parseInt(localStorage.getItem("docklight-best") || "0", 10) || 0; } catch (e) { G.best = 0; }

function saveBest() {
  if (G.score > G.best) {
    G.best = G.score;
    try { localStorage.setItem("docklight-best", String(G.best)); } catch (e) {}
  }
}

// ---------------------------------------------------------------- helpers
// ---------------------------------------------------------------- deterministic randomness
// Every random draw in the game comes from a seeded PRNG (mulberry32), so the
// same sequence of inputs always plays the same game. Two separate streams:
// rngGame drives gameplay (wind, gusts, container types) and rngFx drives
// cosmetics (particles, shake, rain, lightning, audio noise), so rendering
// can never perturb the gameplay sequence. No Math.random() anywhere.
function makeRng(seed) {
  let s = seed >>> 0;
  return function () {
    s |= 0; s = (s + 0x6D2B79F5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rngGame = makeRng(20261201);   // gameplay stream: fixed seed, fixed sequence
const rngFx = makeRng(987654321);    // cosmetics stream: fixed seed, fixed sequence
function rand(a, b) { return a + rngGame() * (b - a); }       // gameplay
function randFx(a, b) { return a + rngFx() * (b - a); }       // cosmetics
function pick(arr) { return arr[Math.floor(rngGame() * arr.length)]; }
function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
function swayAmp() {
  let amp = [0, 6, 10, 16, 22, 30][G.dock] || 6;
  if (isTyphoon()) amp += 10;
  if (G.upgrades.gyro) amp *= 0.7;
  amp += (G.night - 1) * 3;
  return amp;
}
function swayX() { return Math.sin(G.swayT * 0.9) * swayAmp(); }
function baseWind() {
  let w = [0, 0, 0.35, 0.55, 0.85, 1.2][G.dock] || 0;
  return w + (G.night - 1) * 0.15;
}
function isTyphoon() { return G.ship % 5 === 0; }
function quotaForShip() { return 14 + G.dock * 2; }
function spawnBeltContainer() {
  // Weighted: early ships favour timber/steel; later ships add the tricky types.
  const pool = ["timber", "timber", "steel", "steel", "fruit", "ice"];
  if (G.dock >= 2) pool.push("glass", "fruit");
  if (G.dock >= 3) pool.push("firework", "glass");
  if (G.dock >= 4) pool.push("firework", "ice", "glass");
  const type = pick(pool);
  return { type, x: -40, y: BELT_Y, born: G.time, spoiled: false };
}
function nextInQueue() {
  while (G.nextQueue.length < 2) G.nextQueue.push(spawnBeltContainer());
  return G.nextQueue[0];
}
function startShip() {
  G.quota = quotaForShip();
  G.loaded = 0;
  G.grid = newGrid();
  G.falling = null;
  G.carrying = null; G.carrying2 = null;
  G.belt = null; G.beltTimer = 0.5;
  G.nextQueue = [];
  G.slowUsed = false; G.slowTimer = 0;
  G.wind = (rngGame() < 0.5 ? -1 : 1) * baseWind() * rand(0.5, 1);
  G.gust = 0; G.gustTimer = rand(4, 7); G.gustWarn = 0; G.gustTime = 0;
  G.shipLeaving = 0;
  G.screen = "playing";
}
function startGame() {
  G.score = 0; G.coins = 0; G.hull = 3; G.hullMax = 3;
  G.dock = 1; G.ship = 1; G.night = 1; G.shipsInDock = 0;
  G.upgrades = {}; G.comboBest = 0; G.shipsCleared = 0;
  G.particles = []; G.floats = []; G.rain = [];
  startShip();
}
function dockAdvance() {
  G.shipsInDock++;
  if (G.shipsInDock >= 3) {
    G.shipsInDock = 0;
    if (G.dock < 5) G.dock++;
    else G.night++;
  }
}
function shipComplete() {
  G.shipsCleared++;
  const bonus = 200 + G.dock * 50;
  G.score += bonus; G.coins += 5;
  addFloat(W / 2, 300, "SHIP LOADED! +" + bonus, "#ffd166", 26);
  sfx.horn(); sfx.coin();
  G.shipLeaving = 2.2;
}
function openShop() {
  G.screen = "shop";
}
function gameOver() {
  saveBest();
  G.screen = "gameover";
  noiseBurst(0.5, 0.12, 400);
}
function hullHit(reason) {
  G.hull--;
  G.shake = 14; G.flash = 0.45;
  addFloat(W / 2, 250, reason, "#ff6b5e", 26);
  sfx.hurt();
  if (G.hull <= 0) gameOver();
}
function addFloat(x, y, text, color, size) {
  G.floats.push({ x, y, text, color: color || "#fff", size: size || 18, life: 1.4 });
}
function burst(x, y, color, n, speed) {
  for (let i = 0; i < (n || 12); i++) {
    const a = rngFx() * Math.PI * 2, s = randFx(40, speed || 180);
    G.particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 40, life: randFx(0.4, 0.9), color, size: randFx(2, 5) });
  }
}
function addScore(n, x, y) {
  G.score += n;
  if (x !== undefined) addFloat(x, y, "+" + n, "#ffd166", 16);
}

// ---------------------------------------------------------------- grid logic
function colAt(x) {
  const rel = x - (HOLD_X + swayX());
  const c = Math.floor(rel / CELL_W);
  return clamp(c, 0, COLS - 1);
}
function placeContainer(c) {
  // Find the lowest empty row in the column at the container's x.
  let col = colAt(c.x);
  if (G.upgrades.magnet) {
    // Snap to the nearest column centre.
    col = clamp(Math.round((c.x - (HOLD_X + swayX()) - CELL_W / 2) / CELL_W), 0, COLS - 1);
  }
  // Typhoon barge blocks two drifting columns.
  if (isTyphoon()) {
    const b = bargeCols();
    if (b.includes(col)) {
      col = nearestFreeCol(col, b);
      if (col < 0) { seaDrop(c); return; }
    }
  }
  for (let r = ROWS - 1; r >= 0; r--) {
    if (!G.grid[r][col]) {
      landInCell(c, r, col);
      return;
    }
  }
  seaDrop(c); // column full to the top
}
function nearestFreeCol(from, blocked) {
  for (let d = 1; d < COLS; d++) {
    for (const cand of [from - d, from + d]) {
      if (cand < 0 || cand >= COLS) continue;
      if (blocked.includes(cand)) continue;
      let free = false;
      for (let r = 0; r < ROWS; r++) if (!G.grid[r][cand]) { free = true; break; }
      if (free) return cand;
    }
  }
  return -1;
}
function bargeCols() {
  const c = Math.floor(3 + Math.sin(G.time * 0.45) * 2.2);
  return [clamp(c, 0, COLS - 2), clamp(c + 1, 1, COLS - 1)];
}
function landInCell(c, r, col) {
  const cell = { type: c.type, born: c.born, landedAt: G.time, spoiled: c.spoiled };
  const px = HOLD_X + col * CELL_W + CELL_W / 2;
  const py = HOLD_Y + r * CELL_H + CELL_H / 2;
  G.grid[r][col] = cell;
  G.loaded++;
  burst(px, py, TYPES[c.type].color, 8, 120);
  const pts = c.spoiled ? 0 : TYPES[c.type].pts;
  addScore(pts, px, py - 30);
  sfx.land();
  checkFirework(r, col);
  checkCombo(r, col);
  checkRows();
  if (G.loaded >= G.quota) shipComplete();
}
function seaDrop(c) {
  burst(c.x, HOLD_Y + HOLD_H + 10, "#4d7ea8", 16, 200);
  hullHit("INTO THE SEA! -1 HULL");
}
function checkFirework(r, col) {
  // A firework landing next to another firework pops a 3x3 pocket.
  for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
    if (!dr && !dc) continue;
    const rr = r + dr, cc = col + dc;
    if (rr < 0 || rr >= ROWS || cc < 0 || cc >= COLS) continue;
    const other = G.grid[rr][cc];
    if (other && other.type === "firework" && G.grid[r][col] && G.grid[r][col].type === "firework") {
      let gained = 0;
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
        const pr = r + a, pc = col + b;
        if (pr < 0 || pr >= ROWS || pc < 0 || pc >= COLS) continue;
        const cell = G.grid[pr][pc];
        if (cell) { gained += TYPES[cell.type].pts; G.grid[pr][pc] = null; }
      }
      const px = HOLD_X + col * CELL_W + CELL_W / 2, py = HOLD_Y + r * CELL_H + CELL_H / 2;
      burst(px, py, "#ff9a3d", 26, 260);
      addScore(gained + 60, px, py - 34);
      addFloat(px, py - 56, "FIREWORK POP!", "#ff9a3d", 20);
      sfx.pop();
      return;
    }
  }
}
function checkCombo(r, col) {
  const cell = G.grid[r][col];
  if (!cell) return;
  let left = col, right = col;
  while (left - 1 >= 0 && G.grid[r][left - 1] && G.grid[r][left - 1].type === cell.type) left--;
  while (right + 1 < COLS && G.grid[r][right + 1] && G.grid[r][right + 1].type === cell.type) right++;
  const run = right - left + 1;
  if (run >= 3) {
    let gained = 0;
    for (let cc = left; cc <= right; cc++) {
      const cl = G.grid[r][cc];
      gained += 50 + TYPES[cl.type].pts;
      burst(HOLD_X + cc * CELL_W + CELL_W / 2, HOLD_Y + r * CELL_H + CELL_H / 2, TYPES[cl.type].color, 8, 150);
      G.grid[r][cc] = null;
    }
    G.coins += run;
    G.comboBest = Math.max(G.comboBest, run);
    addScore(gained, HOLD_X + col * CELL_W + CELL_W / 2, HOLD_Y + r * CELL_H - 20);
    addFloat(HOLD_X + col * CELL_W + CELL_W / 2, HOLD_Y + r * CELL_H - 44, "COMBO x" + run + "!", "#7CFC98", 20);
    sfx.combo();
    collapseGrid();
  }
}
function checkRows() {
  for (let r = ROWS - 1; r >= 0; r--) {
    let full = true;
    for (let c = 0; c < COLS; c++) if (!G.grid[r][c]) { full = false; break; }
    if (full) {
      for (let c = 0; c < COLS; c++) {
        burst(HOLD_X + c * CELL_W + CELL_W / 2, HOLD_Y + r * CELL_H + CELL_H / 2, "#ffd166", 6, 160);
        G.grid[r][c] = null;
      }
      G.coins += 3;
      addScore(100, W / 2, HOLD_Y + r * CELL_H);
      addFloat(W / 2, HOLD_Y + r * CELL_H - 20, "ROW CLEARED! +100", "#ffd166", 20);
      sfx.clear();
      collapseGrid();
      r++; // re-check the same row index after collapse
    }
  }
}
function collapseGrid() {
  for (let c = 0; c < COLS; c++) {
    let write = ROWS - 1;
    for (let r = ROWS - 1; r >= 0; r--) {
      if (G.grid[r][c]) { G.grid[write][c] = G.grid[r][c]; if (write !== r) G.grid[r][c] = null; write--; }
    }
  }
}

// ---------------------------------------------------------------- update
const keys = {};
let mouseX = W / 2, mouseDown = false;

function dropCarried() {
  if (!G.carrying) return;
  const c = G.carrying;
  G.carrying = null;
  if (G.carrying2) { G.carrying = G.carrying2; G.carrying2 = null; }
  const dropHeight = c.y;
  G.falling = { type: c.type, born: c.born, spoiled: c.spoiled, x: G.craneX, y: dropHeight, vy: 0, vx: 0, startY: dropHeight };
  sfx.drop();
}
function tryGrab() {
  if (G.carrying && G.upgrades.wide && !G.carrying2) {
    // Second grab while already carrying one (wide hook).
    if (G.belt && Math.abs(G.craneX - G.belt.x) < 60) {
      G.carrying2 = { type: G.belt.type, born: G.belt.born, spoiled: G.belt.spoiled, x: G.craneX, y: G.hookY };
      G.belt = null; G.beltTimer = 0.9;
      sfx.grab();
    }
    return;
  }
  if (G.carrying) { dropCarried(); return; }
  if (G.belt && Math.abs(G.craneX - G.belt.x) < 60) {
    G.carrying = { type: G.belt.type, born: G.belt.born, spoiled: G.belt.spoiled, x: G.craneX, y: G.hookY };
    G.belt = null; G.beltTimer = 0.9;
    sfx.grab();
  }
}

function update(dt) {
  G.time += dt;
  if (G.shake > 0) G.shake = Math.max(0, G.shake - dt * 30);
  if (G.flash > 0) G.flash = Math.max(0, G.flash - dt * 1.4);
  if (G.lightning > 0) G.lightning = Math.max(0, G.lightning - dt * 2.5);
  if (G.msgTimer > 0) G.msgTimer -= dt;
  for (const p of G.particles) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 220 * dt; p.life -= dt; }
  G.particles = G.particles.filter(p => p.life > 0);
  for (const f of G.floats) { f.y -= 34 * dt; f.life -= dt; }
  G.floats = G.floats.filter(f => f.life > 0);
  if (G.screen !== "playing" || G.paused) return;

  G.swayT += dt;
  // Rain in storms.
  if (G.dock >= 4 || isTyphoon()) {
    if (rngFx() < 0.35) G.rain.push({ x: randFx(0, W), y: -10, s: randFx(420, 620) });
  }
  for (const r of G.rain) { r.y += r.s * dt; r.x -= 60 * dt; }
  G.rain = G.rain.filter(r => r.y < H + 10);
  // Lightning in the typhoon.
  if (isTyphoon() && rngFx() < dt * 0.25) { G.lightning = 0.8; sfx.thunder(); }

  // Ship leaving animation, then the shop.
  if (G.shipLeaving > 0) {
    G.shipLeaving -= dt;
    if (G.shipLeaving <= 0) {
      G.ship++;
      dockAdvance();
      openShop();
    }
    return;
  }

  // Wind and gusts.
  const warnLead = G.upgrades.lamp ? 2 : 1;
  if (G.gustTimer > 0) {
    G.gustTimer -= dt;
    if (G.gustTimer <= 0 && (G.dock >= 4 || isTyphoon())) {
      G.gustWarn = warnLead;
      G.gustDir = rngGame() < 0.5 ? -1 : 1;
    }
  } else if (G.gustWarn > 0) {
    G.gustWarn -= dt;
    if (G.gustWarn <= 0) { G.gust = G.gustDir * rand(1.2, 1.9); G.gustTimer = rand(5, 9); G.gustTime = 2.2; }
  }
  // A gust lasts a fixed 2.2s of game time (was a wall-clock setTimeout).
  if (G.gustTime > 0) {
    G.gustTime -= dt;
    if (G.gustTime <= 0) G.gust = 0;
  }
  const windNow = G.wind + G.gust;

  // Slow time.
  if (G.slowTimer > 0) G.slowTimer -= dt;
  const slow = G.slowTimer > 0 ? 0.45 : 1;

  // Crane movement.
  const speed = 460;
  if (keys["arrowleft"] || keys["a"]) G.craneX -= speed * dt;
  if (keys["arrowright"] || keys["d"]) G.craneX += speed * dt;
  if (mouseX !== null && !keys["arrowleft"] && !keys["arrowright"] && !keys["a"] && !keys["d"]) {
    // Mouse steers the crane when no arrow key is held.
    const dx = mouseX - G.craneX;
    if (Math.abs(dx) > 2) G.craneX += clamp(dx, -speed * dt, speed * dt);
  }
  G.craneX = clamp(G.craneX, CRANE_MIN_X, CRANE_MAX_X);
  // Winch.
  if (keys["arrowup"] || keys["w"]) G.hookTarget = Math.max(HOOK_TOP, G.hookTarget - 260 * dt);
  if (keys["arrowdown"] || keys["s"]) G.hookTarget = Math.min(HOOK_MAX, G.hookTarget + 260 * dt);
  G.hookY += (G.hookTarget - G.hookY) * Math.min(1, dt * 10);
  if (G.carrying) { G.carrying.x = G.craneX; G.carrying.y = G.hookY + 26; }
  if (G.carrying2) { G.carrying2.x = G.craneX; G.carrying2.y = G.hookY + 52; }

  // Conveyor.
  if (!G.belt) {
    G.beltTimer -= dt;
    if (G.beltTimer <= 0) { G.belt = nextInQueue(); G.nextQueue.shift(); }
  } else {
    G.belt.x += (120 + G.dock * 15) * dt;
    if (G.belt.x > W + 40) { G.belt = null; G.beltTimer = 0.4; } // missed, no penalty
    // Fruit spoils 12s after it appears.
    if (G.belt.type === "fruit" && !G.belt.spoiled && G.time - G.belt.born > 12) {
      G.belt.spoiled = true;
      addFloat(G.belt.x, G.belt.y - 24, "SPOILED", "#9aa7b5", 13);
    }
  }

  // Falling container.
  if (G.falling) {
    const f = G.falling;
    f.vy += 900 * TYPES[f.type].weight * dt * slow;
    f.vx += windNow * 260 * dt * slow;
    f.vx = clamp(f.vx, -260, 260);
    f.x += f.vx * dt * slow;
    f.y += f.vy * dt * slow;
    const topY = HOLD_Y;
    if (f.y >= topY - 8) {
      // Glass shatters when dropped from more than two cells high.
      const fallCells = (f.y - f.startY) / CELL_H;
      G.falling = null;
      if (TYPES[f.type].frag && fallCells > 2) {
        burst(f.x, topY, "#bfe9f5", 22, 240);
        addFloat(f.x, topY - 26, "GLASS SHATTERED!", "#bfe9f5", 18);
        sfx.shatter();
        hullHit("GLASS SHATTERED! -1 HULL");
      } else {
        placeContainer(f);
      }
    }
    if (f.x < -30 || f.x > W + 30) { G.falling = null; seaDrop(f); }
  }

  // Ice melts 20s after landing.
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    const cell = G.grid[r][c];
    if (cell && cell.type === "ice" && G.time - cell.landedAt > 20) {
      G.grid[r][c] = null;
      burst(HOLD_X + c * CELL_W + CELL_W / 2, HOLD_Y + r * CELL_H + CELL_H / 2, "#9db8cc", 8, 90);
      collapseGrid();
    }
  }
}

// ---------------------------------------------------------------- render
function rr(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
function drawContainer(x, y, type, spoiled, ghost) {
  const t = TYPES[type];
  const w = CELL_W - 8, h = CELL_H - 10;
  ctx.globalAlpha = ghost ? 0.45 : 1;
  ctx.fillStyle = spoiled ? "#6b7280" : t.dark;
  rr(x - w / 2, y - h / 2, w, h, 5); ctx.fill();
  ctx.fillStyle = spoiled ? "#8a919c" : t.color;
  rr(x - w / 2, y - h / 2 + 2, w, h - 5, 5); ctx.fill();
  ctx.strokeStyle = "rgba(0,0,0,0.35)"; ctx.lineWidth = 2;
  rr(x - w / 2, y - h / 2, w, h, 5); ctx.stroke();
  ctx.strokeStyle = "rgba(255,255,255,0.25)"; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(x - w / 2 + 5, y - h / 2 + 9); ctx.lineTo(x + w / 2 - 5, y - h / 2 + 9); ctx.stroke();
  ctx.fillStyle = spoiled ? "#4b5563" : "#10151f";
  ctx.font = "bold 20px 'Segoe UI', sans-serif";
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.fillText(t.label, x, y + 1);
  ctx.globalAlpha = 1;
}
function drawSea() {
  const g = ctx.createLinearGradient(0, HOLD_Y + HOLD_H - 40, 0, H);
  g.addColorStop(0, "#0d2b45"); g.addColorStop(1, "#061222");
  ctx.fillStyle = g; ctx.fillRect(0, HOLD_Y + HOLD_H - 40, W, H - (HOLD_Y + HOLD_H - 40));
  ctx.strokeStyle = "rgba(140,190,255,0.25)"; ctx.lineWidth = 2;
  for (let i = 0; i < 3; i++) {
    const y = HOLD_Y + HOLD_H - 18 + i * 12;
    ctx.beginPath();
    for (let x = 0; x <= W; x += 16) {
      const yy = y + Math.sin(x * 0.02 + G.time * 1.6 + i * 2) * 3;
      if (x === 0) ctx.moveTo(x, yy); else ctx.lineTo(x, yy);
    }
    ctx.stroke();
  }
}
function drawShip() {
  const sway = swayX();
  const roll = Math.sin(G.swayT * 0.9) * 0.012 * (G.dock >= 4 ? 1.6 : 1);
  const leave = G.shipLeaving > 0 ? (2.2 - G.shipLeaving) * 260 : 0;
  ctx.save();
  ctx.translate(HOLD_X + HOLD_W / 2 + sway + leave, HOLD_Y + HOLD_H / 2);
  ctx.rotate(roll);
  ctx.translate(-(HOLD_X + HOLD_W / 2), -(HOLD_Y + HOLD_H / 2));
  // Hull.
  ctx.fillStyle = "#33506e";
  ctx.beginPath();
  ctx.moveTo(HOLD_X - 26, HOLD_Y + HOLD_H - 8);
  ctx.lineTo(HOLD_X + HOLD_W + 26, HOLD_Y + HOLD_H - 8);
  ctx.lineTo(HOLD_X + HOLD_W + 6, HOLD_Y + HOLD_H + 26);
  ctx.lineTo(HOLD_X - 6, HOLD_Y + HOLD_H + 26);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = "#3d5f83";
  ctx.fillRect(HOLD_X - 26, HOLD_Y + HOLD_H - 8, HOLD_W + 52, 8);
  // Waterline foam.
  ctx.strokeStyle = "rgba(200,225,255,0.55)"; ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(HOLD_X - 8, HOLD_Y + HOLD_H + 26);
  ctx.lineTo(HOLD_X + HOLD_W + 8, HOLD_Y + HOLD_H + 26);
  ctx.stroke();
  // Bridge cabin on the stern + ship name.
  ctx.fillStyle = "#3d5f83";
  ctx.fillRect(HOLD_X + HOLD_W - 2, HOLD_Y + HOLD_H - 36, 30, 28);
  ctx.fillStyle = "#ffd166";
  ctx.fillRect(HOLD_X + HOLD_W + 4, HOLD_Y + HOLD_H - 30, 7, 7);
  ctx.fillRect(HOLD_X + HOLD_W + 15, HOLD_Y + HOLD_H - 30, 7, 7);
  ctx.fillStyle = "rgba(255,255,255,0.6)"; ctx.font = "bold 11px 'Segoe UI', sans-serif";
  ctx.textAlign = "left"; ctx.textBaseline = "middle";
  ctx.fillText("MV DOCKLIGHT", HOLD_X + 10, HOLD_Y + HOLD_H + 13);
  // Hold frame.
  ctx.fillStyle = "#0a1626";
  ctx.fillRect(HOLD_X - 4, HOLD_Y - 4, HOLD_W + 8, HOLD_H + 8);
  // Grid lines.
  ctx.strokeStyle = "rgba(120,160,210,0.20)"; ctx.lineWidth = 1;
  for (let c = 0; c <= COLS; c++) {
    ctx.beginPath(); ctx.moveTo(HOLD_X + c * CELL_W, HOLD_Y); ctx.lineTo(HOLD_X + c * CELL_W, HOLD_Y + HOLD_H); ctx.stroke();
  }
  for (let r = 0; r <= ROWS; r++) {
    ctx.beginPath(); ctx.moveTo(HOLD_X, HOLD_Y + r * CELL_H); ctx.lineTo(HOLD_X + HOLD_W, HOLD_Y + r * CELL_H); ctx.stroke();
  }
  // Containers.
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    const cell = G.grid[r][c];
    if (!cell) continue;
    const x = HOLD_X + c * CELL_W + CELL_W / 2;
    const y = HOLD_Y + r * CELL_H + CELL_H / 2;
    drawContainer(x, y, cell.type, cell.spoiled);
    if (cell.type === "fruit" && !cell.spoiled) {
      const left = 12 - (G.time - cell.born);
      if (left < 5) {
        ctx.fillStyle = "#ff6b5e"; ctx.font = "bold 11px 'Segoe UI', sans-serif";
        ctx.textAlign = "center"; ctx.fillText(Math.ceil(left) + "s", x, y - CELL_H / 2 + 12);
      }
    }
    if (cell.type === "ice") {
      const left = 20 - (G.time - cell.landedAt);
      ctx.fillStyle = "rgba(220,240,255,0.85)"; ctx.font = "bold 10px 'Segoe UI', sans-serif";
      ctx.textAlign = "center"; ctx.fillText(Math.ceil(left) + "s", x, y + CELL_H / 2 - 8);
    }
  }
  // Typhoon barge.
  if (isTyphoon() && G.screen === "playing") {
    const b = bargeCols();
    const bx = HOLD_X + b[0] * CELL_W;
    ctx.fillStyle = "#3a2f1d";
    rr(bx - 4, HOLD_Y - 26, CELL_W * 2 + 8, 18, 4); ctx.fill();
    ctx.fillStyle = "#ffd166"; ctx.font = "bold 11px 'Segoe UI', sans-serif";
    ctx.textAlign = "center"; ctx.fillText("BARGE", bx + CELL_W, HOLD_Y - 13);
  }
  ctx.restore();
}
function drawCrane() {
  const x = G.craneX;
  // Rail.
  ctx.fillStyle = "#24344d"; ctx.fillRect(40, RAIL_Y - 6, W - 80, 8);
  ctx.fillStyle = "#ffd166";
  for (let lx = 60; lx < W - 40; lx += 60) { ctx.beginPath(); ctx.arc(lx, RAIL_Y - 2, 3, 0, Math.PI * 2); ctx.fill(); }
  // Tower + jib.
  ctx.fillStyle = "#2c3e57";
  ctx.fillRect(x - 16, RAIL_Y - 6, 32, 26);
  ctx.fillStyle = "#3a506e";
  ctx.fillRect(x - 4, RAIL_Y - 6, 8, 26);
  ctx.fillStyle = "#ffd166";
  ctx.font = "bold 11px 'Segoe UI', sans-serif"; ctx.textAlign = "center";
  ctx.fillText("DOCKLIGHT", x, RAIL_Y - 12);
  // Cable + hook.
  ctx.strokeStyle = "#c8d4e4"; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(x, RAIL_Y + 20); ctx.lineTo(x, G.hookY); ctx.stroke();
  ctx.fillStyle = "#e8eef6";
  ctx.beginPath(); ctx.arc(x, G.hookY + 6, 8, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#10151f"; ctx.beginPath(); ctx.arc(x, G.hookY + 6, 3, 0, Math.PI * 2); ctx.fill();
  // Carried containers hang under the hook.
  if (G.carrying) drawContainer(G.carrying.x, G.carrying.y, G.carrying.type, G.carrying.spoiled);
  if (G.carrying2) drawContainer(G.carrying2.x, G.carrying2.y, G.carrying2.type, G.carrying2.spoiled);
  // Falling container.
  if (G.falling) drawContainer(G.falling.x, G.falling.y, G.falling.type, G.falling.spoiled);
}
function drawConveyor() {
  ctx.fillStyle = "#1a2839";
  ctx.fillRect(40, BELT_Y - 16, W - 80, 34);
  ctx.fillStyle = "#0e1826";
  for (let x = 48; x < W - 40; x += 24) {
    ctx.beginPath(); ctx.arc(x, BELT_Y + 1, 5, 0, Math.PI * 2); ctx.fill();
  }
  ctx.fillStyle = "#ffd166"; ctx.font = "bold 11px 'Segoe UI', sans-serif"; ctx.textAlign = "left";
  ctx.fillText("CONVEYOR", 48, BELT_Y - 22);
  if (G.belt) drawContainer(G.belt.x, G.belt.y, G.belt.type, G.belt.spoiled);
  // Pickup hint.
  if (!G.carrying && G.belt && Math.abs(G.craneX - G.belt.x) < 60) {
    ctx.fillStyle = "#7CFC98"; ctx.font = "bold 13px 'Segoe UI', sans-serif"; ctx.textAlign = "center";
    ctx.fillText("SPACE TO GRAB", G.belt.x, BELT_Y + 36);
  }
}
function drawHUD() {
  ctx.fillStyle = "rgba(7,13,24,0.85)";
  ctx.fillRect(0, 0, W, HUD_H);
  ctx.fillStyle = "#24344d"; ctx.fillRect(0, HUD_H - 2, W, 2);
  // Dock / ship top-left.
  ctx.textAlign = "left"; ctx.textBaseline = "middle";
  ctx.fillStyle = "#ffd166"; ctx.font = "bold 19px 'Segoe UI', sans-serif";
  ctx.fillText("DOCK " + G.dock + " · " + DOCK_NAMES[G.dock - 1].toUpperCase(), 16, 22);
  ctx.fillStyle = "#9fb4d0"; ctx.font = "14px 'Segoe UI', sans-serif";
  ctx.fillText("SHIP " + G.ship + (isTyphoon() ? " — TYPHOON!" : "") + "  ·  NIGHT " + G.night, 16, 46);
  // Score top-centre.
  ctx.textAlign = "center";
  ctx.fillStyle = "#ffffff"; ctx.font = "bold 30px 'Segoe UI', sans-serif";
  ctx.fillText(String(G.score).padStart(6, "0"), W / 2, 24);
  ctx.fillStyle = "#9fb4d0"; ctx.font = "12px 'Segoe UI', sans-serif";
  ctx.fillText("SCORE", W / 2, 48);
  // Hull hearts top-right.
  ctx.textAlign = "right";
  for (let i = 0; i < G.hullMax; i++) {
    const x = W - 24 - i * 30, y = 22;
    ctx.font = "22px 'Segoe UI', sans-serif";
    ctx.fillStyle = i < G.hull ? "#ff6b5e" : "rgba(255,255,255,0.18)";
    ctx.fillText("♥", x, y);
  }
  ctx.fillStyle = "#9fb4d0"; ctx.font = "12px 'Segoe UI', sans-serif";
  ctx.fillText("HULL", W - 24, 46);
  // Coins, wind, quota, next.
  ctx.textAlign = "left"; ctx.fillStyle = "#ffd166"; ctx.font = "bold 15px 'Segoe UI', sans-serif";
  ctx.fillText("◉ " + G.coins, 16, HUD_H + 16);
  const windNow = G.wind + G.gust;
  ctx.fillStyle = "#9fb4d0"; ctx.font = "13px 'Segoe UI', sans-serif";
  ctx.fillText("WIND " + (windNow >= 0 ? "→" : "←") + " " + Math.abs(windNow).toFixed(1), 90, HUD_H + 16);
  if (G.gustWarn > 0) {
    ctx.fillStyle = "#ff9a3d"; ctx.font = "bold 14px 'Segoe UI', sans-serif";
    ctx.fillText("⚠ GUST " + (G.gustDir > 0 ? "→" : "←") + " INCOMING", 310, HUD_H + 16);
  }
  ctx.textAlign = "right"; ctx.fillStyle = "#9fb4d0"; ctx.font = "13px 'Segoe UI', sans-serif";
  ctx.fillText("LOADED " + G.loaded + "/" + G.quota, W - 16, HUD_H + 16);
  const nq = nextInQueue();
  ctx.fillStyle = "#9fb4d0"; ctx.textAlign = "left";
  ctx.fillText("NEXT:", 198, HUD_H + 16);
  drawContainer(270, HUD_H + 16, nq.type, false);
  if (G.slowTimer > 0) {
    ctx.textAlign = "center"; ctx.fillStyle = "#8fd4e8"; ctx.font = "bold 14px 'Segoe UI', sans-serif";
    ctx.fillText("SLOW TIME " + G.slowTimer.toFixed(1) + "s", W / 2, HUD_H + 16);
  }
}
function drawRain() {
  if (!G.rain.length) return;
  ctx.strokeStyle = "rgba(160,190,235,0.35)"; ctx.lineWidth = 1;
  ctx.beginPath();
  for (const r of G.rain) { ctx.moveTo(r.x, r.y); ctx.lineTo(r.x - 8, r.y + 16); }
  ctx.stroke();
}
function drawParticles() {
  for (const p of G.particles) {
    ctx.globalAlpha = Math.max(0, p.life / 0.9);
    ctx.fillStyle = p.color;
    ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
  }
  ctx.globalAlpha = 1;
  for (const f of G.floats) {
    ctx.globalAlpha = Math.max(0, Math.min(1, f.life));
    ctx.fillStyle = f.color; ctx.font = "bold " + f.size + "px 'Segoe UI', sans-serif";
    ctx.textAlign = "center"; ctx.fillText(f.text, f.x, f.y);
  }
  ctx.globalAlpha = 1;
}
function drawTitle() {
  ctx.fillStyle = "rgba(5,10,20,0.72)"; ctx.fillRect(0, 0, W, H);
  ctx.textAlign = "center";
  ctx.fillStyle = "#ffd166"; ctx.font = "bold 64px 'Segoe UI', sans-serif";
  ctx.fillText("DOCKLIGHT", W / 2, 190);
  ctx.fillStyle = "#cfe3ff"; ctx.font = "20px 'Segoe UI', sans-serif";
  ctx.fillText("Harbour Crane Arcade — the night shift never stops rocking", W / 2, 232);
  ctx.fillStyle = "#9fb4d0"; ctx.font = "16px 'Segoe UI', sans-serif";
  ctx.fillText("Grab containers off the conveyor. Stack the hold. Clear rows. Survive the typhoon.", W / 2, 268);
  ctx.fillStyle = "#ffffff"; ctx.font = "bold 22px 'Segoe UI', sans-serif";
  ctx.fillText("PRESS SPACE TO START", W / 2, 340);
  ctx.fillStyle = "#9fb4d0"; ctx.font = "15px 'Segoe UI', sans-serif";
  ctx.fillText("← → / A D move crane · ↑ ↓ / W S winch · SPACE / click grab & drop · SHIFT slow time · P pause · M mute", W / 2, 384);
  ctx.fillText("Glass shatters if dropped far · Fruit spoils in 12s · Ice melts in 20s · Fireworks pop in pairs", W / 2, 410);
  if (G.best > 0) {
    ctx.fillStyle = "#ffd166"; ctx.font = "bold 18px 'Segoe UI', sans-serif";
    ctx.fillText("BEST SCORE: " + G.best, W / 2, 460);
  }
}
function drawShop() {
  ctx.fillStyle = "rgba(5,10,20,0.78)"; ctx.fillRect(0, 0, W, H);
  ctx.textAlign = "center";
  ctx.fillStyle = "#ffd166"; ctx.font = "bold 34px 'Segoe UI', sans-serif";
  ctx.fillText("THE CHANDLERY", W / 2, 96);
  ctx.fillStyle = "#cfe3ff"; ctx.font = "17px 'Segoe UI', sans-serif";
  ctx.fillText("Ship " + (G.ship - 1) + " loaded. Spend your coins — " + G.coins + " ◉ in the till.", W / 2, 128);
  UPGRADES.forEach((u, i) => {
    const y = 168 + i * 62;
    const owned = !!G.upgrades[u.id];
    const afford = G.coins >= u.cost && !owned;
    ctx.fillStyle = owned ? "rgba(124,252,152,0.12)" : afford ? "rgba(255,209,102,0.10)" : "rgba(255,255,255,0.04)";
    rr(W / 2 - 330, y, 660, 52, 8); ctx.fill();
    ctx.strokeStyle = owned ? "#7CFC98" : "#24344d"; ctx.lineWidth = 1.5;
    rr(W / 2 - 330, y, 660, 52, 8); ctx.stroke();
    ctx.textAlign = "left";
    ctx.fillStyle = owned ? "#7CFC98" : "#ffffff"; ctx.font = "bold 17px 'Segoe UI', sans-serif";
    ctx.fillText((i + 1) + ". " + u.name, W / 2 - 310, y + 20);
    ctx.fillStyle = "#9fb4d0"; ctx.font = "14px 'Segoe UI', sans-serif";
    ctx.fillText(u.desc, W / 2 - 310, y + 40);
    ctx.textAlign = "right";
    ctx.fillStyle = owned ? "#7CFC98" : afford ? "#ffd166" : "#5b6b82";
    ctx.font = "bold 17px 'Segoe UI', sans-serif";
    ctx.fillText(owned ? "OWNED" : u.cost + " ◉", W / 2 + 310, y + 29);
  });
  ctx.fillStyle = "#ffffff"; ctx.font = "bold 19px 'Segoe UI', sans-serif";
  ctx.fillText("PRESS ENTER TO SET SAIL — or press 1-6 to buy", W / 2, 566);
}
function drawGameOver() {
  ctx.fillStyle = "rgba(5,10,20,0.78)"; ctx.fillRect(0, 0, W, H);
  ctx.textAlign = "center";
  ctx.fillStyle = "#ff6b5e"; ctx.font = "bold 52px 'Segoe UI', sans-serif";
  ctx.fillText("SHIFT OVER", W / 2, 180);
  ctx.fillStyle = "#ffffff"; ctx.font = "bold 30px 'Segoe UI', sans-serif";
  ctx.fillText("FINAL SCORE: " + G.score, W / 2, 250);
  ctx.fillStyle = "#cfe3ff"; ctx.font = "18px 'Segoe UI', sans-serif";
  ctx.fillText("Ships cleared: " + G.shipsCleared + "   ·   Best combo: x" + Math.max(3, G.comboBest) + "   ·   Reached Dock " + G.dock, W / 2, 296);
  ctx.fillStyle = "#ffd166"; ctx.font = "bold 20px 'Segoe UI', sans-serif";
  ctx.fillText("BEST SCORE: " + G.best, W / 2, 336);
  ctx.fillStyle = "#ffffff"; ctx.font = "bold 20px 'Segoe UI', sans-serif";
  ctx.fillText("PRESS R TO WORK ANOTHER NIGHT", W / 2, 400);
}
function render() {
  ctx.save();
  if (G.shake > 0) ctx.translate(randFx(-G.shake, G.shake) * 0.4, randFx(-G.shake, G.shake) * 0.4);
  // Sky.
  const sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, "#0a1626"); sky.addColorStop(0.55, "#0d2138"); sky.addColorStop(1, "#081120");
  ctx.fillStyle = sky; ctx.fillRect(-20, -20, W + 40, H + 40);
  // Stars + moon.
  ctx.fillStyle = "rgba(255,255,255,0.5)";
  for (let i = 0; i < 40; i++) {
    const sx = (i * 173) % W, sy = (i * 97) % 120;
    ctx.fillRect(sx, sy, 2, 2);
  }
  ctx.fillStyle = "#f5e9c8"; ctx.beginPath(); ctx.arc(880, 108, 22, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#0a1626"; ctx.beginPath(); ctx.arc(888, 102, 19, 0, Math.PI * 2); ctx.fill();
  // Distant cranes + lamps.
  ctx.fillStyle = "#101d30";
  ctx.fillRect(30, 210, 10, 120); ctx.fillRect(40, 210, 90, 8);
  ctx.fillRect(880, 230, 10, 100); ctx.fillRect(820, 230, 70, 8);
  ctx.fillStyle = "rgba(255,209,102,0.5)";
  ctx.beginPath(); ctx.arc(52, 340, 4, 0, Math.PI * 2); ctx.arc(900, 336, 4, 0, Math.PI * 2); ctx.fill();
  drawSea();
  if (G.screen === "title") { drawHUD(); drawShip(); drawConveyor(); drawCrane(); drawTitle(); }
  else {
    drawShip();
    drawConveyor();
    drawCrane();
    drawHUD();
    drawRain();
    drawParticles();
    if (G.screen === "shop") drawShop();
    if (G.screen === "gameover") drawGameOver();
    if (G.paused && G.screen === "playing") {
      ctx.fillStyle = "rgba(5,10,20,0.6)"; ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = "#fff"; ctx.font = "bold 40px 'Segoe UI', sans-serif"; ctx.textAlign = "center";
      ctx.fillText("PAUSED", W / 2, H / 2);
    }
    if (G.msgTimer > 0) {
      ctx.fillStyle = "#ffd166"; ctx.font = "bold 20px 'Segoe UI', sans-serif"; ctx.textAlign = "center";
      ctx.fillText(G.msg, W / 2, 120);
    }
  }
  if (G.lightning > 0) { ctx.fillStyle = "rgba(220,235,255," + (G.lightning * 0.35) + ")"; ctx.fillRect(0, 0, W, H); }
  if (G.flash > 0) { ctx.fillStyle = "rgba(255,60,40," + (G.flash * 0.4) + ")"; ctx.fillRect(0, 0, W, H); }
  ctx.restore();
}

// ---------------------------------------------------------------- input
function buyUpgrade(i) {
  const u = UPGRADES[i];
  if (!u || G.screen !== "shop") return;
  if (G.upgrades[u.id]) return;
  if (G.coins < u.cost) { G.msg = "Not enough coins for " + u.name; G.msgTimer = 1.5; return; }
  G.coins -= u.cost;
  G.upgrades[u.id] = true;
  if (u.id === "hull") { G.hullMax = Math.min(5, G.hullMax + 1); G.hull = Math.min(G.hullMax, G.hull + 1); }
  sfx.buy();
}
window.addEventListener("keydown", (e) => {
  const k = e.key.toLowerCase();
  if (["arrowleft", "arrowright", "arrowup", "arrowdown", " "].includes(k)) e.preventDefault();
  keys[k] = true;
  ac();
  if (k === "m") { muted = !muted; return; }
  if (k === "p" && G.screen === "playing") { G.paused = !G.paused; return; }
  if (k === "shift" && G.screen === "playing" && G.upgrades.slow && !G.slowUsed && G.slowTimer <= 0) {
    G.slowUsed = true; G.slowTimer = 8; tone(600, 0.2, "sine", 0.07, 900); return;
  }
  if (G.screen === "title" && (k === " " || k === "enter")) { startGame(); return; }
  if (G.screen === "playing" && !G.paused && k === " ") { tryGrab(); return; }
  if (G.screen === "shop") {
    if (k === "enter") { startShip(); return; }
    const n = parseInt(k, 10);
    if (n >= 1 && n <= 6) buyUpgrade(n - 1);
    return;
  }
  if (G.screen === "gameover" && k === "r") { startGame(); return; }
});
window.addEventListener("keyup", (e) => { keys[e.key.toLowerCase()] = false; });
canvas.addEventListener("mousemove", (e) => {
  const r = canvas.getBoundingClientRect();
  mouseX = (e.clientX - r.left) * (W / r.width);
});
canvas.addEventListener("mousedown", (e) => {
  ac();
  const r = canvas.getBoundingClientRect();
  mouseX = (e.clientX - r.left) * (W / r.width);
  if (G.screen === "title") { startGame(); return; }
  if (G.screen === "playing" && !G.paused) {
    const my = (e.clientY - r.top) * (H / r.height);
    if (my > HUD_H) tryGrab();
    return;
  }
  if (G.screen === "shop") {
    const my = (e.clientY - r.top) * (H / r.height);
    const mx = (e.clientX - r.left) * (W / r.width);
    UPGRADES.forEach((u, i) => {
      const y = 168 + i * 62;
      if (mx > W / 2 - 330 && mx < W / 2 + 330 && my > y && my < y + 52) buyUpgrade(i);
    });
    return;
  }
  if (G.screen === "gameover") { startGame(); return; }
});

// ---------------------------------------------------------------- loop
let last = performance.now();
function loop(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  update(dt);
  render();
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

// Debug hooks for automated play-testing and screenshots (real game state).
window.__docklight = {
  state: () => G,
  start: () => startGame(),
  forceGameOver: () => { G.hull = 0; saveBest(); G.screen = "gameover"; },
  setTyphoon: () => { G.ship = 5; G.dock = 5; },
  dropSome: () => {
    // Pre-fill part of the hold so screenshots show a busy ship.
    const demo = ["steel", "timber", "glass", "fruit", "steel", "timber", "ice"];
    for (let r = ROWS - 1; r >= ROWS - 3; r--) {
      for (let c = 0; c < COLS; c++) {
        if (rngFx() < 0.75) G.grid[r][c] = { type: demo[(r + c) % demo.length], born: G.time, landedAt: G.time, spoiled: false };
      }
    }
    G.loaded = 9; G.score = 1240; G.coins = 11;
  },
};
