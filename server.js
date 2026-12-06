// Rustfall — a tiny 8-bit multiplayer battle royale for phones.
// Everyone drops into a ruined city with a pistol. Loot crates for better gear, aim and shoot
// to take out other raiders (humans and bots), and stay inside the closing storm. Last one standing wins.
// Run: npm install && node server.js   then open http://localhost:3000
const http = require('http');
const fs = require('fs');
const { WebSocketServer } = require('ws');

const PORT = process.env.PORT || 3000;
const TICK = 1000 / 30, DT = TICK / 1000;
const BETWEEN = 8;           // seconds of results between matches
const JOIN_WINDOW = 12;      // you can still drop into a match this many seconds after it starts
const DONE_GRACE = 4;        // once every human is out of the match, it ends this many seconds later
const RAIDERS = +process.env.RAIDERS || 8;   // bots fill each match up to this many raiders
const SPEED = 190, RAIDER_R = 10, SEARCH_TIME = 1;
const BOT_LEAD = 0.5, BOT_ACQUIRE = 0.4, BOT_SPREAD = 0.06;   // bots aim like a decent human, not a machine
// the storm: each stage holds, then shrinks to a smaller circle inside the last one. Outside it you lose hp per second
const STAGES = [   // [hold s, shrink s, radius as a fraction of the half-map, damage per second]
  [18, 15, 0.65, 2], [12, 15, 0.4, 4], [10, 12, 0.22, 7], [8, 10, 0.08, 12], [6, 8, 0, 20],
];
// ---------- gear: three slots, and every piece is a trade-off. Loot crates to build your raider ----------
const SLOTS = ['weapon', 'armor', 'gadget'];
const GEAR = {
  pistol:  { slot: 'weapon', name: 'PIPE PISTOL', desc: 'RELIABLE SIDEARM', color: '#c8c0b0', range: 230, dmg: 14, rate: 2.6, spread: 0.05, speed: 700, score: 1 },
  rifle:   { slot: 'weapon', name: 'SCRAP RIFLE', desc: 'RAPID FIRE, MID RANGE', color: '#8ce36a', range: 300, dmg: 13, rate: 5, spread: 0.05, speed: 1000, score: 3 },
  scatter: { slot: 'weapon', name: 'SCATTERGUN', desc: 'DEVASTATING UP CLOSE', color: '#ff9f1c', range: 190, dmg: 16, rate: 1.5, spread: 0.16, speed: 700, pellets: 6, hold: 0.45, score: 3 },
  rail:    { slot: 'weapon', name: 'RAIL CARBINE', desc: 'LONG RANGE, HITS HARD, HEAVY', color: '#d08cff', range: 420, dmg: 36, rate: 0.7, spread: 0.01, speed: 1200, move: -0.1, score: 3 },
  vest:    { slot: 'armor', name: 'SCRAP VEST', desc: '+50 ARMOR', color: '#b8b0a0', ar: 50, score: 2 },
  plate:   { slot: 'armor', name: 'RIOT PLATE', desc: '+75 ARMOR, BUT SLOWER', color: '#4da6ff', ar: 75, move: -0.2, score: 3 },
  rig:     { slot: 'armor', name: 'RUNNER RIG', desc: '+25 ARMOR, MUCH FASTER', color: '#3ddbd9', ar: 25, move: 0.2, score: 2 },
  medic:   { slot: 'gadget', name: 'MED INJECTOR', desc: 'HEALS YOU OUT OF COMBAT', color: '#ff5c5c', score: 2 },
  stim:    { slot: 'gadget', name: 'STIM', desc: 'SPEED BURST WHEN HIT', color: '#ffd23f', score: 2 },
  scanner: { slot: 'gadget', name: 'SCANNER', desc: 'SHOWS RAIDERS NEARBY', color: '#7fe0ff', score: 1 },
};
const STARTER = { weapon: 'pistol', armor: '', gadget: '' };   // everyone drops in with this
const LOOT = Object.keys(GEAR).filter(k => !Object.values(STARTER).includes(k));
const weaponOf = p => GEAR[p.kit.weapon], armorOf = p => (GEAR[p.kit.armor] || {}).ar || 0;
const moveOf = p => 1 + SLOTS.reduce((m, k) => m + ((GEAR[p.kit[k]] || {}).move || 0), 0);
const worth = (p, key) => (key ? GEAR[key].score + ((p.likes && p.likes[key]) || 0) : 0);   // bots each have their own taste in gear
const better = (p, key) => worth(p, key) > worth(p, p.kit[GEAR[key].slot]);
const sizeFor = n => Math.min(3300, 1500 + 200 * Math.max(RAIDERS, n));
const EXT = 1700;                  // walls and the nav grid cover -EXT..EXT
const CELL = 40, GN = Math.ceil((2 * EXT) / CELL);
const COLORS = ['#4da6ff', '#ff5c5c', '#ffd23f', '#c77dff', '#3ddbd9', '#ff9f1c', '#ff6fb5', '#8ce36a', '#e8e0c8'];

const server = http.createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/html' });
  fs.createReadStream(__dirname + '/index.html').pipe(res);
});
const wss = new WebSocketServer({ server });

let nextItem = 1;
const addItem = (x, y, k, v) => items.push({ id: nextItem++, x, y, k, v });
let players = {}, bullets = [], items = [], crates = [], walls = [], zone = null;
let nextId = 1, time = 0, phase = 'live', overT = 0, tick = 0, size = sizeFor(1), matchNo = 0;
let events = [], feed = [], doneT = null;
const rand = (a, b) => a + Math.random() * (b - a);
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const pick = a => a[Math.floor(Math.random() * a.length)];
const lerp = (a, b, t) => a + (b - a) * t;
const say = text => feed.push({ text, t: time, match: matchNo });

// ---------- the ruins: buildings (b), crumbling walls (w) and wrecked cars (c) ----------
function makeWalls(half) {
  const out = [], lim = half - 60, n = Math.round((half * half) / 26000);
  const fits = (x, y, w, h, gap) => !out.some(o => x < o.x + o.w + gap && x + w + gap > o.x && y < o.y + o.h + gap && y + h + gap > o.y);
  for (let tries = 0; out.length < n && tries < 6000; tries++) {
    const r = Math.random(); let w, h, k;
    if (r < 0.45) { k = 'b'; w = Math.round(rand(110, 240)); h = Math.round(rand(90, 200)); }
    else if (r < 0.72) { k = 'w'; const L = Math.round(rand(140, 320)); [w, h] = Math.random() < 0.5 ? [L, 26] : [26, L]; }
    else { k = 'c'; [w, h] = Math.random() < 0.6 ? [54, 30] : [30, 54]; }
    const x = Math.round(rand(-lim, lim - w)), y = Math.round(rand(-lim, lim - h));
    if (!fits(x, y, w, h, k === 'c' ? 60 : 90)) continue;
    out.push({ x, y, w, h, k });
  }
  return out;
}
const inWall = (x, y, pad = 0) => walls.some(w => x > w.x - pad && x < w.x + w.w + pad && y > w.y - pad && y < w.y + w.h + pad);
// push a circle (center c, radius r) out of every wall it overlaps
function pushOut(c, r) {
  for (const w of walls) {
    if (c.x < w.x - r || c.x > w.x + w.w + r || c.y < w.y - r || c.y > w.y + w.h + r) continue;
    const cx = clamp(c.x, w.x, w.x + w.w), cy = clamp(c.y, w.y, w.y + w.h);
    const dx = c.x - cx, dy = c.y - cy, d = Math.hypot(dx, dy);
    if (d >= r) continue;
    if (d > 0) { c.x = cx + (dx / d) * r; c.y = cy + (dy / d) * r; continue; }
    const l = c.x - w.x, rt = w.x + w.w - c.x, t = c.y - w.y, b = w.y + w.h - c.y, m = Math.min(l, rt, t, b);
    if (m === l) c.x = w.x - r; else if (m === rt) c.x = w.x + w.w + r; else if (m === t) c.y = w.y - r; else c.y = w.y + w.h + r;
  }
}
// does the segment a-b cross any wall? (Liang-Barsky clip against each rectangle)
function blocked(a, b) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const minX = Math.min(a.x, b.x), maxX = Math.max(a.x, b.x), minY = Math.min(a.y, b.y), maxY = Math.max(a.y, b.y);
  outer: for (const w of walls) {
    if (maxX < w.x || minX > w.x + w.w || maxY < w.y || minY > w.y + w.h) continue;
    let t0 = 0, t1 = 1;
    for (const [p, q] of [[-dx, a.x - w.x], [dx, w.x + w.w - a.x], [-dy, a.y - w.y], [dy, w.y + w.h - a.y]]) {
      if (p === 0) { if (q < 0) continue outer; }
      else { const t = q / p; if (p < 0) { if (t > t1) continue outer; t0 = Math.max(t0, t); } else { if (t < t0) continue outer; t1 = Math.min(t1, t); } }
    }
    return true;
  }
  return false;
}
// a spot near (x, y) clear of walls by pad, inside the map
function freeSpot(x, y, pad, half) {
  for (let i = 0; i < 60; i++) {
    const s = 20 + i * 8, px = clamp(x + rand(-s, s), -half + pad, half - pad), py = clamp(y + rand(-s, s), -half + pad, half - pad);
    if (!inWall(px, py, pad)) return { x: px, y: py };
  }
  return { x: 0, y: 0 };
}

// ---------- navigation: flow fields of walking distance over a grid ----------
const solid = new Uint8Array(GN * GN), queue = new Int32Array(GN * GN);
const cellOf = (x, y) => {
  const i = Math.floor((x + EXT) / CELL), j = Math.floor((y + EXT) / CELL);
  return i < 0 || j < 0 || i >= GN || j >= GN ? -1 : j * GN + i;
};
const cellCenter = c => ({ x: -EXT + ((c % GN) + 0.5) * CELL, y: -EXT + (((c / GN) | 0) + 0.5) * CELL });
function buildSolid() {
  solid.fill(0);
  for (let c = 0; c < GN * GN; c++) { const p = cellCenter(c); if (inWall(p.x, p.y, 14)) solid[c] = 1; }
}
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
function buildFlow(sources, field) {
  field.fill(-1);
  let head = 0, tail = 0;
  for (const p of sources) { const c = cellOf(p.x, p.y); if (c >= 0 && field[c] < 0) { field[c] = 0; queue[tail++] = c; } }
  while (head < tail) {
    const c = queue[head++], i = c % GN, j = (c / GN) | 0;
    for (const [di, dj] of DIRS) {
      const ni = i + di, nj = j + dj;
      if (ni < 0 || nj < 0 || ni >= GN || nj >= GN) continue;
      const n = nj * GN + ni;
      if (solid[n] || field[n] >= 0) continue;
      if (di && dj && (solid[j * GN + ni] || solid[nj * GN + i])) continue;   // no cutting corners
      field[n] = field[c] + 1; queue[tail++] = n;
    }
  }
}
// next waypoint downhill on a flow field (or the target itself if there's nothing better)
function downhill(p, target, field) {
  const c = cellOf(p.x, p.y);
  if (c < 0) return target;
  let best = -1, bestV = field[c] >= 0 ? field[c] : Infinity;
  const i = c % GN, j = (c / GN) | 0;
  for (const [di, dj] of DIRS) {
    const ni = i + di, nj = j + dj;
    if (ni < 0 || nj < 0 || ni >= GN || nj >= GN) continue;
    const n = nj * GN + ni;
    if (field[n] >= 0 && field[n] < bestV) { bestV = field[n]; best = n; }
  }
  return best >= 0 ? cellCenter(best) : target;
}

// ---------- raiders ----------
const BOT_NAMES = ['Rook', 'Vex', 'Kade', 'Juno', 'Pike', 'Moss', 'Wren', 'Sable', 'Ash'];
const humans = () => Object.values(players).filter(p => !p.bot);
const raiders = () => Object.values(players).filter(p => p.state === 'in');
function addPlayer(name, bot) {
  const used = new Set(Object.values(players).map(p => p.color));
  const p = { id: nextId++, name, bot, color: COLORS.find(c => !used.has(c)) || pick(COLORS), kills: 0, place: 0, wins: 0,
    x: 0, y: 0, dx: 0, dy: 0, hp: 100, ar: 0, kit: { ...STARTER }, state: 'spec', aim: 0, aimA: null, trig: false, pull: false, cool: 0, acq: 0, tgt: null, hurtT: -9 };
  if (bot) Object.assign(p, { field: new Int32Array(GN * GN), strafe: 1, think: 0, likes: Object.fromEntries(Object.keys(GEAR).map(k => [k, rand(0, 1.5)])) });
  players[p.id] = p;
  if (phase === 'live' && time < JOIN_WINDOW) deploy(p);   // just after the start you can still drop in
  return p;
}
// bots fill the match up to RAIDERS, leaving as real players arrive
function syncBots() {
  const bots = Object.values(players).filter(p => p.bot), want = Math.max(0, RAIDERS - humans().length);
  for (let i = bots.length; i < want; i++) {
    const taken = new Set(Object.values(players).map(p => p.name));
    addPlayer('🤖 ' + (BOT_NAMES.find(n => !taken.has('🤖 ' + n)) || 'Bot'), true);
  }
  for (const b of bots.slice(want)) delete players[b.id];
}
// drop in somewhere in the city, as far as possible from everyone else
function deploy(p) {
  const half = size / 2, lim = half * 0.85, others = raiders().filter(o => o !== p);
  let best = null, bestD = -1;
  for (let i = 0; i < 24; i++) {
    const s = freeSpot(rand(-lim, lim), rand(-lim, lim), 20, half);
    const d = Math.min(9999, ...others.map(o => dist(o, s)));
    if (d > bestD) { bestD = d; best = s; }
  }
  if (p.bot) p.calm = rand(25, 50);
  Object.assign(p, best, { kit: { ...STARTER }, lx: best.x, ly: best.y, hp: 100, ar: 0, stimT: 0, stimCd: 0, offer: null, state: 'in', place: 0, kills: 0,
    cool: 0, acq: 0, tgt: null, foe: null, goal: null, hurtT: -9, aimA: null, trig: false, pull: false, killer: '' });
}
function damageRaider(p, d, src) {
  if (p.state !== 'in') return;
  const soak = Math.min(p.ar, d); p.ar -= soak; p.hp -= d - soak;
  p.hurtT = time;
  if (p.kit.gadget === 'stim' && p.stimCd <= 0) { p.stimT = 2.5; p.stimCd = 12; }
  if (p.bot && src && src.state === 'in') { p.tgt = p.tgt || src; p.foe = p.foe || src; }   // shoot back
  if (p.hp <= 0) killRaider(p, src);
}
function killRaider(p, src) {
  const by = src ? src.name : 'THE STORM';
  p.place = raiders().length;   // 1 + how many are still standing after you
  for (const sl of SLOTS) if (p.kit[sl] && p.kit[sl] !== STARTER[sl]) addItem(p.x + rand(-34, 34), p.y + rand(-34, 34), 'g', p.kit[sl]);   // your gear spills out
  addItem(p.x, p.y, 'm', 40);
  events.push(['x', p.x | 0, p.y | 0]);
  say(`${by} KILLED ${p.name}`);
  if (src) src.kills++;
  Object.assign(p, { state: 'dead', killer: by, ar: 0, hp: 0, trig: false, pull: false });
}

// ---------- the storm ----------
function startStage(i) {
  const half = size / 2, [, , frac] = STAGES[i], from = { x: zone.x, y: zone.y, r: zone.r }, nr = frac * half;
  const room = Math.max(0, from.r - nr) * 0.9, a = rand(0, Math.PI * 2), d = Math.sqrt(Math.random()) * room;   // the next circle sits inside this one
  const to = { x: clamp(from.x + Math.cos(a) * d, -half + nr, half - nr), y: clamp(from.y + Math.sin(a) * d, -half + nr, half - nr), r: nr };
  Object.assign(zone, { stage: i, t0: time, from, to });
}
function updateZone() {
  const [hold, shrink] = STAGES[zone.stage], s = time - zone.t0;
  const k = clamp((s - hold) / shrink, 0, 1);
  zone.x = lerp(zone.from.x, zone.to.x, k); zone.y = lerp(zone.from.y, zone.to.y, k); zone.r = lerp(zone.from.r, zone.to.r, k);
  zone.shrinking = s >= hold && k < 1;
  zone.left = Math.max(0, s < hold ? hold - s : hold + shrink - s);
  if (k >= 1 && zone.stage + 1 < STAGES.length) startStage(zone.stage + 1);
}
const outside = p => dist(p, zone) > zone.r;

// ---------- a new match: fresh ruins and crates, everyone drops in ----------
function newMatch() {
  matchNo++;
  size = sizeFor(Object.keys(players).length);
  const half = size / 2;
  walls = makeWalls(half); buildSolid();
  crates = [];
  const nC = Math.round((half * half) / 30000), bs = walls.filter(w => w.k === 'b');
  for (let i = 0; i < nC * 6 && crates.length < nC; i++) {
    const b = pick(bs), side = Math.floor(rand(0, 4));
    const c = b ? [{ x: b.x + rand(0, b.w), y: b.y - 20 }, { x: b.x + rand(0, b.w), y: b.y + b.h + 20 }, { x: b.x - 20, y: b.y + rand(0, b.h) }, { x: b.x + b.w + 20, y: b.y + rand(0, b.h) }][side]
                 : { x: rand(-half, half), y: rand(-half, half) };
    if (inWall(c.x, c.y, 14) || Math.abs(c.x) > half - 30 || Math.abs(c.y) > half - 30 || crates.some(o => dist(o, c) < 100)) continue;
    crates.push({ x: c.x, y: c.y, open: false, t: 0, claim: 0, claimT: 0 });
  }
  bullets = []; items = []; time = 0; phase = 'live'; overT = 0; doneT = null;
  zone = { x: 0, y: 0, r: half * 1.45 }; startStage(0); updateZone();
  broadcast({ type: 'walls', walls });
  for (const p of Object.values(players)) deploy(p);
}
function endMatch(winner) {
  phase = 'over'; overT = 0;
  if (winner) { winner.place = 1; winner.wins++; say(`${winner.name} IS THE LAST ONE STANDING`); }
  for (const p of raiders()) if (!p.place) p.place = 1;
}

// ---------- bot raiders ----------
// Each bot loots crates and gear, fights what it sees (keeping at range and strafing, running when
// badly hurt), and keeps ahead of the storm.
function navTo(b, goal) {
  if (!goal) { b.dx = b.dy = 0; return; }
  let tgt = goal;
  if (dist(b, goal) > 60 && blocked(b, goal)) {
    if (!b.navGoal || dist(b.navGoal, goal) > 60 || time - b.navT > 1) { buildFlow([goal], b.field); b.navGoal = { x: goal.x, y: goal.y }; b.navT = time; }
    tgt = downhill(b, goal, b.field);
  }
  const dx = tgt.x - b.x, dy = tgt.y - b.y, d = Math.hypot(dx, dy) || 1;
  b.dx = dx / d; b.dy = dy / d;
}
function botThink(b, half) {
  const W = weaponOf(b), safe = zone.to;
  if (time > b.think) {   // look around a few times a second
    b.think = time + 0.25;
    const keep = b.foe && b.foe.state === 'in' && time - b.hurtT < 3 ? b.foe : null;   // whoever just shot us stays the target
    const sight = time < b.calm ? 200 : 380;   // early on, bots loot and only fight what's close
    b.foe = keep; let fd = keep ? dist(b, keep) : Infinity;
    for (const o of raiders()) if (o !== b && dist(b, o) < sight && dist(b, o) < fd && !blocked(b, o)) { b.foe = o; fd = dist(b, o); }
    if (Math.random() < 0.15) b.strafe = -b.strafe;
  }
  // the storm: head for the next safe circle when it's about to close, or when it's already on us
  const far = dist(b, safe) > Math.max(30, safe.r * 0.8);
  const storm = outside(b) || (far && (zone.shrinking || zone.left < 12));
  const f = b.foe;
  if (storm && (!f || dist(b, f) > 170)) { navTo(b, freeSpot(safe.x, safe.y, 20, half)); return; }
  if (f && f.state === 'in') {
    const d = dist(b, f), ux = (f.x - b.x) / (d || 1), uy = (f.y - b.y) / (d || 1);
    if (b.hp + b.ar < 35 && f.hp > b.hp) {   // run
      navTo(b, { x: clamp(b.x - ux * 200, -half, half), y: clamp(b.y - uy * 200, -half, half) }); return;
    }
    const outgunned = weaponOf(f).range > W.range;   // they out-range us: rush them instead of trading shots at their range
    const want = W.range * (outgunned ? 0.4 : W.hold || 0.7), radial = clamp((d - want) / 60, -1, 1);
    const mx = ux * radial - uy * b.strafe * 0.8, my = uy * radial + ux * b.strafe * 0.8;
    const l = Math.hypot(mx, my) || 1; b.dx = mx / l; b.dy = my / l;
    if (inWall(b.x + b.dx * 24, b.y + b.dy * 24, RAIDER_R)) b.strafe = -b.strafe;
    return;
  }
  // loot: the nearest worthwhile thing that's safe from the storm
  const area = zone.shrinking || zone.left < 15 ? safe : zone;   // loot anywhere the storm won't reach before we're done
  const ok = t => dist(t, area) < area.r + 60;
  if (!b.goal || time > b.goalT || b.goal.open || (b.goal.k && !items.includes(b.goal))) {
    let best = null, bs = 1100;
    for (const it of items) {
      if (!ok(it) || (it.k === 'g' && !better(b, it.v)) || (it.k === 'm' && b.hp > 85)) continue;
      const s = dist(b, it) - (it.k === 'g' ? 220 : it.k === 'm' && b.hp < 50 ? 300 : 40);
      if (s < bs) { bs = s; best = it; }
    }
    for (const c of crates) {
      if (c.open || !ok(c) || (c.claim && c.claim !== b.id && time < c.claimT)) continue;
      const s = dist(b, c); if (s < bs) { bs = s; best = c; }
    }
    if (best && best.open === false) { best.claim = b.id; best.claimT = time + 8; }
    const roam = Math.max(40, safe.r * 0.7);
    b.goal = best || freeSpot(safe.x + rand(-roam, roam), safe.y + rand(-roam, roam), 20, half);
    b.goalT = time + (best ? 8 : 5);
  }
  if (b.goal.open === false && dist(b, b.goal) < 18) { b.dx = b.dy = 0; return; }   // searching
  navTo(b, b.goal);
}

// ---------- shooting: players aim and pull the trigger; bots pick a target and aim for it ----------
function fire(p, W, a) {
  const spread = W.spread + (p.bot ? BOT_SPREAD : 0);
  for (let i = 0; i < (W.pellets || 1); i++) {
    const aa = a + rand(-spread, spread);
    bullets.push({ x: p.x + Math.cos(aa) * 12, y: p.y + Math.sin(aa) * 12, vx: Math.cos(aa) * W.speed, vy: Math.sin(aa) * W.speed, dmg: W.dmg, own: p, life: W.range / W.speed });
  }
  p.cool = 1 / W.rate; p.fired = true;
}
function playerFire(p) {
  const W = weaponOf(p);
  p.cool -= DT; p.fired = false;
  if (p.aimA !== null) p.aim = p.aimA;
  else if (p.dx || p.dy) p.aim = Math.atan2(p.dy, p.dx);   // not aiming: face where you walk
  if ((p.trig || p.pull) && p.cool <= 0) { fire(p, W, p.aim); p.pull = false; }
}
function botFire(p) {
  const W = weaponOf(p);
  p.cool -= DT; p.fired = false;
  const reach = time < p.calm && time - p.hurtT > 3 ? 150 : W.range + RAIDER_R;   // early on, bots only open fire up close (or if shot)
  const ok = t => t && t.state === 'in' && t !== p && dist(p, t) < reach;
  if (!ok(p.tgt) || (tick + p.id) % 6 === 0) {   // re-pick a few times a second, sticking with the current target if still good
    let best = ok(p.tgt) && !blocked(p, p.tgt) ? p.tgt : null, bd = best ? dist(p, best) * 0.8 : Infinity;
    const cands = raiders().filter(t => t !== p && dist(p, t) < reach).sort((a, b) => dist(p, a) - dist(p, b));
    for (const t of cands) { if (dist(p, t) >= bd) break; if (!blocked(p, t)) { best = t; break; } }
    if (best !== p.tgt) p.acq = 0;
    p.tgt = best;
  }
  if (!p.tgt) { if (p.dx || p.dy) p.aim = Math.atan2(p.dy, p.dx); return; }
  p.acq += DT;
  const t = p.tgt, lead = BOT_LEAD * dist(p, t) / W.speed;   // half-lead moving targets: dodging works on bots
  p.aim = Math.atan2(t.y + (t.y - (t.ly ?? t.y)) / DT * lead - p.y, t.x + (t.x - (t.lx ?? t.x)) / DT * lead - p.x);
  if (p.acq >= BOT_ACQUIRE && p.cool <= 0) fire(p, W, p.aim);
}
function equip(p, it) {
  const g = GEAR[it.v], old = p.kit[g.slot];
  p.kit[g.slot] = it.v;
  items.splice(items.indexOf(it), 1);
  if (old) { addItem(it.x, it.y, 'g', old); p.ignore = items[items.length - 1]; }   // don't offer back what you just put down
  if (g.slot === 'armor') p.ar = g.ar;
  if (g.slot === 'weapon') { p.tgt = null; p.cool = 0.3; }
  if (g.slot === 'gadget') p.stimCd = 0;
  events.push(['p', p.id, g.name, g.color]);
}
// distance from point c to the segment a-b
function segDist(ax, ay, bx, by, cx, cy) {
  const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy || 1, t = clamp(((cx - ax) * dx + (cy - ay) * dy) / l2, 0, 1);
  return Math.hypot(ax + dx * t - cx, ay + dy * t - cy);
}

// ---------- the game loop ----------
function update() {
  tick++;
  const half = size / 2;
  events = [];
  const all = Object.values(players);
  if (phase === 'over') { overT += DT; if (overT > BETWEEN) newMatch(); }
  else { time += DT; updateZone(); }

  const rs = raiders();
  // movement
  for (const b of rs) if (b.bot) botThink(b, half);
  for (const p of rs) {
    const sp = SPEED * moveOf(p) * (p.stimT > 0 ? 1.5 : 1);
    p.x = clamp(p.x + p.dx * sp * DT, -half + RAIDER_R, half - RAIDER_R);
    p.y = clamp(p.y + p.dy * sp * DT, -half + RAIDER_R, half - RAIDER_R);
    p.stimT -= DT; p.stimCd -= DT;
    if (p.kit.gadget === 'medic' && time - p.hurtT > 3 && p.hp < 100) p.hp = Math.min(100, p.hp + 5 * DT);   // the injector patches you up
    pushOut(p, RAIDER_R);
  }
  for (let i = 0; i < rs.length; i++) for (let j = i + 1; j < rs.length; j++) {   // raiders don't overlap
    const a = rs[i], b = rs[j], d = dist(a, b);
    if (d < RAIDER_R * 2 && d > 0) { const o = (RAIDER_R * 2 - d) / 2, ux = (b.x - a.x) / d, uy = (b.y - a.y) / d; a.x -= ux * o; a.y -= uy * o; b.x += ux * o; b.y += uy * o; }
  }
  for (const p of rs) (p.bot ? botFire : playerFire)(p);
  for (const t of rs) { t.lx = t.x; t.ly = t.y; }

  // bullets
  bullets = bullets.filter(b => {
    const nx = b.x + b.vx * DT, ny = b.y + b.vy * DT;
    b.life -= DT;
    if (b.life <= 0) return false;
    if (Math.abs(nx) > half || Math.abs(ny) > half || blocked(b, { x: nx, y: ny })) { events.push(['w', nx | 0, ny | 0]); return false; }
    for (const r of rs) if (r !== b.own && r.state === 'in' && segDist(b.x, b.y, nx, ny, r.x, r.y) < RAIDER_R + 2) {
      events.push(['h', r.x | 0, r.y | 0]); damageRaider(r, b.dmg, b.own.state === 'in' ? b.own : null); return false;
    }
    b.x = nx; b.y = ny;
    return true;
  });
  // the storm eats at anyone outside it (armor doesn't help)
  if (phase === 'live') for (const p of rs) if (p.state === 'in' && outside(p)) {
    p.hp -= STAGES[zone.stage][3] * DT; p.hurtT = time;
    if (tick % 15 === 0) events.push(['s', p.x | 0, p.y | 0]);
    if (p.hp <= 0) killRaider(p, null);
  }

  rs.splice(0, rs.length, ...rs.filter(p => p.state === 'in'));   // anyone killed this tick can't loot
  // crates: stand at one for a second to search it
  for (const c of crates) {
    if (c.open) continue;
    const by = rs.find(p => dist(p, c) < 26);
    c.t = by ? c.t + DT : Math.max(0, c.t - DT);
    if (by && c.t >= SEARCH_TIME) {
      c.open = true;
      const drop = (k, val) => addItem(c.x + rand(-16, 16), c.y + rand(10, 20), k, val);
      drop('g', pick(LOOT));
      if (Math.random() < 0.35) drop('g', pick(LOOT));
      if (Math.random() < 0.4) drop('m', 50);
    }
  }
  // walk over med kits to heal. Gear is a choice: players get an offer to equip it,
  // bots take it if it's better than what they have.
  for (const p of rs) { p.offer = null; if (p.ignore && (!items.includes(p.ignore) || dist(p, p.ignore) > 40)) p.ignore = null; }
  for (const it of [...items]) {
    for (const p of rs) {
      if (!items.includes(it) || dist(p, it) > (it.k === 'g' ? 30 : 22)) continue;
      if (it.k === 'm' && p.hp < 100) { p.hp = Math.min(100, p.hp + it.v); events.push(['p', p.id, `+${it.v} HP`, '#8ce36a']); items.splice(items.indexOf(it), 1); }
      else if (it.k === 'g' && it.v !== p.kit[GEAR[it.v].slot]) {
        if (!p.bot) { if (it !== p.ignore) p.offer = p.offer || it; }
        else if (better(p, it.v)) equip(p, it);
      }
    }
  }

  // the end: one raider left standing, or every human is out (no point making them wait)
  if (phase === 'live') {
    const alive = raiders(), hs = all.filter(p => !p.bot);
    if (alive.length <= 1 && time > 1) endMatch(alive[0]);
    else if (hs.length && hs.every(p => p.state !== 'in')) { doneT = doneT ?? time; if (time - doneT > DONE_GRACE) endMatch(null); }
    else doneT = null;
  }

  feed = feed.filter(f => f.match === matchNo && time - f.t < 6);
  const alive = raiders().length;
  const state = JSON.stringify({
    type: 'state', phase, t: time | 0, over: Math.max(0, BETWEEN - overT) | 0, size, alive, join: phase === 'live' && time < JOIN_WINDOW ? 1 : 0,
    next: Math.ceil(phase === 'over' ? BETWEEN - overT : (doneT !== null ? DONE_GRACE - (time - doneT) + BETWEEN : 0)),
    zone: [zone.x | 0, zone.y | 0, zone.r | 0, zone.to.x | 0, zone.to.y | 0, zone.to.r | 0, Math.ceil(zone.left), zone.shrinking ? 1 : 0],
    players: all.map(p => ({ id: p.id, x: p.x | 0, y: p.y | 0, hp: Math.max(0, p.hp) | 0, ar: p.ar | 0, arMax: armorOf(p), kit: SLOTS.map(sl => p.kit[sl]),
      offer: p.offer ? p.offer.id : 0, stim: p.stimT > 0 ? 1 : 0, name: p.name, color: p.color, s: p.state, kills: p.kills, place: p.place,
      aim: +p.aim.toFixed(2), f: p.fired ? 1 : 0, hurt: time - p.hurtT < 0.15 ? 1 : 0, killer: p.killer || '' })),
    bullets: bullets.map(b => [b.x | 0, b.y | 0, (b.vx / 60) | 0, (b.vy / 60) | 0]),
    items: items.map(it => [it.x | 0, it.y | 0, it.k, it.v, it.id]),
    crates: crates.map(c => [c.x | 0, c.y | 0, c.open ? 1 : 0, +(c.t / SEARCH_TIME).toFixed(2)]),
    feed: feed.map(f => f.text), ev: events,
  });
  for (const c of wss.clients) if (c.readyState === 1) c.send(state);
}
function broadcast(msg) { const s = JSON.stringify(msg); for (const c of wss.clients) if (c.readyState === 1) c.send(s); }

wss.on('connection', ws => {
  const p = addPlayer('Raider', false);
  syncBots();
  ws.send(JSON.stringify({ type: 'you', id: p.id, gear: GEAR, slots: SLOTS }));
  ws.send(JSON.stringify({ type: 'walls', walls }));
  ws.on('message', m => {
    try {
      const d = JSON.parse(m);
      if (d.type === 'input') {   // movement stick: vector with length up to 1
        let dx = +d.dx || 0, dy = +d.dy || 0; const l = Math.hypot(dx, dy);
        if (l > 1) { dx /= l; dy /= l; }
        p.dx = dx; p.dy = dy;
      }
      if (d.type === 'aim') {     // aim stick: an angle (or null to stop aiming) and whether the trigger is held
        const a = +d.a;
        p.aimA = d.a === null || !Number.isFinite(a) ? null : a;
        p.trig = !!d.f;
        if (d.f) p.pull = true;   // a quick tap still fires one shot
      }
      if (d.type === 'equip') {   // take the gear you're standing on; what you had drops in its place
        const it = items.find(i => i.id === d.id && i.k === 'g');
        if (it && p.state === 'in' && dist(p, it) < 40) equip(p, it);
      }
      if (d.type === 'name') p.name = String(d.name).replace(/🤖/gu, '').trim().slice(0, 12) || 'Raider';
    } catch {}
  });
  ws.on('close', () => { delete players[p.id]; syncBots(); });
});

// tests and simulations require this file and drive update() themselves
if (require.main === module) {
  syncBots();
  newMatch();
  setInterval(update, TICK);
  server.listen(PORT, () => console.log(`Rustfall running on http://localhost:${PORT}`));
}
module.exports = {
  get players() { return players; }, get items() { return items; }, set items(v) { items = v; }, get crates() { return crates; }, set crates(v) { crates = v; },
  get walls() { return walls; }, set walls(w) { walls = w; buildSolid(); }, get zone() { return zone; }, get bullets() { return bullets; },
  get time() { return time; }, set time(t) { time = t; }, get phase() { return phase; }, get feed() { return feed; }, get size() { return size; },
  addPlayer, syncBots, newMatch, endMatch, update, deploy, damageRaider, equip, startStage, GEAR, STARTER, STAGES, JOIN_WINDOW,
};
