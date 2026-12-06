// Rustfall — a tiny 8-bit multiplayer extraction shooter for phones.
// Drop into a ruined city, loot scrap, fight machines and other raiders (humans and bots),
// and reach a lift before the raid ends to bank what you carry. Die and you drop it all.
// Run: npm install && node server.js   then open http://localhost:3000
const http = require('http');
const fs = require('fs');
const { WebSocketServer } = require('ws');

const PORT = process.env.PORT || 3000;
const TICK = 1000 / 30, DT = TICK / 1000;
const RAID_LEN = +process.env.RAID_LEN || 180;   // seconds per raid. One life per raid: die or extract and you sit out until the next
const BETWEEN = 8;           // seconds of summary between raids
const DONE_GRACE = 4;        // once every human is out of the raid, it ends this many seconds later
const BOT_DROP = 80;         // bots drop in at staggered times over the first BOT_DROP seconds
const LATE = 40;             // no new drops in the last LATE seconds of a raid
const RAIDERS = 6;           // bots fill the raid up to this many raiders
const EXTRACT_TIME = 5, LIFT_R = 40;
const LEAD = 1;   // auto-aim leads moving targets
const SPEED = 190, RAIDER_R = 10, SEARCH_TIME = 1, ACQUIRE = 0.2, BOT_ACQUIRE = 0.35;
// ---------- gear: four slots, and every piece is a trade-off. Scavenging is how you build your raider ----------
const SLOTS = ['weapon', 'armor', 'pack', 'gadget'];
const GEAR = {
  pistol:  { slot: 'weapon', name: 'PIPE PISTOL', desc: 'RELIABLE SIDEARM', color: '#c8c0b0', range: 230, dmg: 14, rate: 2.6, spread: 0.05, speed: 700, score: 1, price: 0 },
  rifle:   { slot: 'weapon', name: 'SCRAP RIFLE', desc: 'RAPID FIRE, MID RANGE', color: '#8ce36a', range: 300, dmg: 13, rate: 5, spread: 0.05, speed: 1000, score: 3, price: 120 },
  scatter: { slot: 'weapon', name: 'SCATTERGUN', desc: 'DEVASTATING UP CLOSE', color: '#ff9f1c', range: 190, dmg: 16, rate: 1.5, spread: 0.16, speed: 700, pellets: 6, hold: 0.45, score: 3, price: 100 },
  rail:    { slot: 'weapon', name: 'RAIL CARBINE', desc: 'LONG RANGE, HITS HARD, HEAVY', color: '#d08cff', range: 420, dmg: 36, rate: 0.7, spread: 0.01, speed: 1200, move: -0.1, score: 3, price: 150 },
  vest:    { slot: 'armor', name: 'SCRAP VEST', desc: '+50 ARMOR', color: '#b8b0a0', ar: 50, score: 2, price: 60 },
  plate:   { slot: 'armor', name: 'RIOT PLATE', desc: '+75 ARMOR, BUT SLOWER', color: '#4da6ff', ar: 75, move: -0.2, score: 3, price: 120 },
  rig:     { slot: 'armor', name: 'RUNNER RIG', desc: '+25 ARMOR, MUCH FASTER', color: '#3ddbd9', ar: 25, move: 0.2, score: 2, price: 90 },
  satchel: { slot: 'pack', name: 'SATCHEL', desc: 'CARRIES 80 SCRAP', color: '#a07a50', cap: 80, score: 1, price: 0 },
  hauler:  { slot: 'pack', name: 'HAULER', desc: 'CARRIES 200, BUT SLOWER', color: '#e8b830', cap: 200, move: -0.1, score: 2, price: 100 },
  lockbox: { slot: 'pack', name: 'LOCKBOX', desc: 'CARRIES 60, KEEPS 30 IF YOU DIE', color: '#9a9aa8', cap: 60, keep: 30, score: 2, price: 80 },
  medic:   { slot: 'gadget', name: 'MED INJECTOR', desc: 'HEALS YOU OUT OF COMBAT', color: '#ff5c5c', score: 2, price: 80 },
  stim:    { slot: 'gadget', name: 'STIM', desc: 'SPEED BURST WHEN HIT', color: '#ffd23f', score: 2, price: 60 },
  scanner: { slot: 'gadget', name: 'SCANNER', desc: 'SHOWS RAIDERS NEARBY', color: '#7fe0ff', score: 1, price: 40 },
};
const STARTER = { weapon: 'pistol', armor: '', pack: 'satchel', gadget: '' };   // what you drop in with after losing your gear
const LOOT = Object.keys(GEAR).filter(k => !Object.values(STARTER).includes(k));
const weaponOf = p => GEAR[p.kit.weapon], capOf = p => GEAR[p.kit.pack].cap, armorOf = p => (GEAR[p.kit.armor] || {}).ar || 0;
const moveOf = p => 1 + SLOTS.reduce((m, k) => m + ((GEAR[p.kit[k]] || {}).move || 0), 0);
const worth = (p, key) => (key ? GEAR[key].score + ((p.likes && p.likes[key]) || 0) : 0);   // bots each have their own taste in gear
const tradeIn = key => (key ? Math.floor(GEAR[key].price / 2) : 0);   // what the workbench gives you for the piece you replace
// buy gear at the workbench between raids: the piece it replaces is traded in for half its price
function buy(p, key) {
  const g = GEAR[key];
  if (!g || p.state === 'in' || p.kit[g.slot] === key) return false;
  const cost = g.price - tradeIn(p.kit[g.slot]);
  if (p.stash < cost) return false;
  p.stash -= cost; p.kit[g.slot] = key;
  return true;
}
const better = (p, key) => worth(p, key) > worth(p, p.kit[GEAR[key].slot]);
const validKit = k => Object.fromEntries(SLOTS.map(sl => [sl, k && (k[sl] === '' ? !STARTER[sl] : GEAR[k[sl]] && GEAR[k[sl]].slot === sl) ? k[sl] : STARTER[sl]]));
const MACHINES = {
  hornet:  { hp: 30, r: 9, sp: 125, sight: 260, scrap: 6 },                                     // fast flying drone, zaps up close
  strider: { hp: 170, r: 16, sp: 45, sight: 330, scrap: 30, range: 270, rate: 1.1, bolt: 12 },  // slow walker, fires bolts
};
const sizeFor = n => Math.min(3200, 1700 + 150 * Math.max(RAIDERS, n));
const EXT = 1700;                   // walls and the nav grid cover -EXT..EXT
const CELL = 40, GN = Math.ceil((2 * EXT) / CELL);
const COLORS = ['#4da6ff', '#ff5c5c', '#ffd23f', '#c77dff', '#3ddbd9', '#ff9f1c', '#ff6fb5', '#8ce36a', '#e8e0c8'];

const server = http.createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/html' });
  fs.createReadStream(__dirname + '/index.html').pipe(res);
});
const wss = new WebSocketServer({ server });

let nextItem = 1;
const addItem = (x, y, k, v) => items.push({ id: nextItem++, x, y, k, v });
let players = {}, machines = [], bullets = [], items = [], crates = [], lifts = [], walls = [];
let nextId = 1, time = 0, phase = 'live', overT = 0, tick = 0, size = sizeFor(1), raidNo = 0;
let events = [], feed = [], doneT = null;
const rand = (a, b) => a + Math.random() * (b - a);
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const pick = a => a[Math.floor(Math.random() * a.length)];
const say = text => feed.push({ text, t: time, raid: raidNo });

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
const solid = new Uint8Array(GN * GN), queue = new Int32Array(GN * GN), raiderFlow = new Int32Array(GN * GN);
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
const BOT_NAMES = ['Rook', 'Vex', 'Kade', 'Juno', 'Pike', 'Moss', 'Wren', 'Sable'];
const humans = () => Object.values(players).filter(p => !p.bot);
const raiders = () => Object.values(players).filter(p => p.state === 'in');
function addPlayer(name, bot) {
  const used = new Set(Object.values(players).map(p => p.color));
  const p = { id: nextId++, name, bot, color: COLORS.find(c => !used.has(c)) || pick(COLORS), stash: 0, kills: 0,
    x: 0, y: 0, dx: 0, dy: 0, hp: 100, ar: 0, kit: { ...STARTER }, pack: 0, state: 'bench', outT: 0, ext: 0, aim: 0, cool: 0, acq: 0, tgt: null, hurtT: -9 };
  if (bot) Object.assign(p, { field: new Int32Array(GN * GN), greed: rand(50, 120), strafe: 1, think: 0, likes: Object.fromEntries(Object.keys(GEAR).map(k => [k, rand(0, 1.5)])) });
  if (bot) Object.assign(p, { dropAt: time + rand(2, 20), stay: rand(50, 110), exitAt: rand(25, 60) });
  players[p.id] = p;
  return p;
}
// bots fill the raid up to RAIDERS, leaving as real players arrive
function syncBots() {
  const bots = Object.values(players).filter(p => p.bot), want = Math.max(0, RAIDERS - humans().length);
  for (let i = bots.length; i < want; i++) {
    const taken = new Set(Object.values(players).map(p => p.name));
    addPlayer('🤖 ' + (BOT_NAMES.find(n => !taken.has('🤖 ' + n)) || 'Bot'), true);
  }
  for (const b of bots.slice(want)) delete players[b.id];
}
// drop in at the edge of the map, as far as possible from everyone else
function deploy(p) {
  const half = size / 2, lim = half - 50, others = [...raiders(), ...machines];
  let best = null, bestD = -1;
  for (let i = 0; i < 16; i++) {
    const side = Math.floor(rand(0, 4)), t = rand(-lim, lim);
    const c = [{ x: t, y: -lim }, { x: t, y: lim }, { x: -lim, y: t }, { x: lim, y: t }][side];
    const s = freeSpot(c.x, c.y, 20, half);
    const d = Math.min(9999, ...others.filter(o => o !== p).map(o => dist(o, s)));
    if (d > bestD) { bestD = d; best = s; }
  }
  Object.assign(p, best, { inT: time, lx: best.x, ly: best.y, hp: 100, ar: armorOf(p), pack: 0, stimT: 0, stimCd: 0, offer: null, state: 'in', ext: 0, cool: 0, acq: 0, tgt: null, foe: null, goal: null, hurtT: -9 });
}
function damageRaider(p, d, src) {
  if (p.state !== 'in') return;
  const soak = Math.min(p.ar, d); p.ar -= soak; p.hp -= d - soak;
  p.hurtT = time; p.ext = 0;
  if (p.kit.gadget === 'stim' && p.stimCd <= 0) { p.stimT = 2.5; p.stimCd = 12; }
  if (src && src.state === 'in' && !p.tgt) { p.tgt = src; p.acq = 0; }   // shoot back
  if (p.hp <= 0) killRaider(p, src);
}
function killRaider(p, src) {
  const by = src ? (src.type ? (src.type === 'hornet' ? 'A HORNET' : 'A STRIDER') : src.name) : 'THE RUINS';
  const keep = Math.min(p.pack, GEAR[p.kit.pack].keep || 0);   // a lockbox saves some scrap
  p.stash += keep; p.saved = keep;
  if (p.pack - keep > 0) addItem(p.x, p.y, 'b', p.pack - keep);
  for (const sl of SLOTS) if (p.kit[sl] && p.kit[sl] !== STARTER[sl]) addItem(p.x + rand(-34, 34), p.y + rand(-34, 34), 'g', p.kit[sl]);   // your gear spills out
  events.push(['x', p.x | 0, p.y | 0]);
  say(`${by} KILLED ${p.name}`);
  if (src && !src.type) src.kills++;
  Object.assign(p, { state: 'dead', outT: time, lost: p.pack - keep, killer: by, pack: 0, kit: { ...STARTER }, ar: 0, hp: 0, ext: 0 });
}

// ---------- machines ----------
let mId = 1;
function spawnMachine(type, half) {
  const rs = raiders();
  for (let i = 0; i < 30; i++) {
    const s = freeSpot(rand(-half, half), rand(-half, half), 24, half);
    if (rs.every(r => dist(r, s) > 500) && lifts.every(l => dist(l, s) > 200)) {
      const M = MACHINES[type];
      machines.push({ id: mId++, type, x: s.x, y: s.y, hp: M.hp, r: M.r, home: { ...s }, tgt: null, cool: rand(0, 1), zap: 0, wander: null, look: Math.floor(rand(0, 6)) });
      return;
    }
  }
}
function damageMachine(m, d, src) {
  m.hp -= d; events.push(['h', m.x | 0, m.y | 0]);
  if (src && src.state === 'in') { m.tgt = src; m.alertT = time; }
  if (m.hp <= 0) {
    const M = MACHINES[m.type];
    addItem(m.x, m.y, 's', M.scrap);
    if (m.type === 'strider' && Math.random() < 0.6) addItem(m.x + 16, m.y, 'g', pick(LOOT));
    events.push(['m', m.x | 0, m.y | 0, m.type === 'strider' ? 1 : 0]);
  }
}
// gunfire draws machines in
function noise(p) { for (const m of machines) if (!m.tgt && dist(m, p) < 450) { m.tgt = p; m.alertT = time; } }

// ---------- a new raid: fresh ruins, lifts, crates and machines ----------
function newRaid() {
  raidNo++;
  size = sizeFor(Object.keys(players).length);
  const half = size / 2;
  walls = makeWalls(half); buildSolid();
  // three lifts, spread around the city
  const a0 = rand(0, Math.PI * 2);
  lifts = [0, 1, 2].map(i => { const a = a0 + (i * Math.PI * 2) / 3, s = freeSpot(Math.cos(a) * half * 0.55, Math.sin(a) * half * 0.55, LIFT_R + 10, half); return { x: s.x, y: s.y }; });
  crates = [];
  const nC = Math.round((half * half) / 42000), bs = walls.filter(w => w.k === 'b');
  for (let i = 0; i < nC * 6 && crates.length < nC; i++) {
    const b = pick(bs), side = Math.floor(rand(0, 4));
    const c = b ? [{ x: b.x + rand(0, b.w), y: b.y - 20 }, { x: b.x + rand(0, b.w), y: b.y + b.h + 20 }, { x: b.x - 20, y: b.y + rand(0, b.h) }, { x: b.x + b.w + 20, y: b.y + rand(0, b.h) }][side]
                 : { x: rand(-half, half), y: rand(-half, half) };
    if (inWall(c.x, c.y, 14) || Math.abs(c.x) > half - 30 || Math.abs(c.y) > half - 30 || crates.some(o => dist(o, c) < 120)) continue;
    crates.push({ x: c.x, y: c.y, open: false, t: 0, claim: 0, claimT: 0 });
  }
  machines = []; bullets = []; items = []; time = 0; phase = 'live'; overT = 0;
  for (let i = 0; i < hornetsWanted(); i++) spawnMachine('hornet', half);
  for (let i = 0; i < stridersWanted(); i++) spawnMachine('strider', half);
  broadcast({ type: 'walls', walls });
  doneT = null;
  for (const p of Object.values(players)) {
    Object.assign(p, { state: 'bench', pack: 0, lost: 0, saved: 0, haul: 0, killer: '' });
    if (!p.bot) continue;
    for (const k of Object.keys(GEAR).sort(() => Math.random() - 0.5)) if (better(p, k)) buy(p, k);   // bots shop too
    Object.assign(p, { dropAt: Math.random() < 0.4 ? 0 : rand(5, BOT_DROP), stay: rand(50, 110), exitAt: rand(25, 60) });
  }
}
const canDrop = () => phase === 'live' && RAID_LEN - time > LATE;
const hornetsWanted = () => Math.round(4 + Object.keys(players).length * 1.2);
const stridersWanted = () => Math.round(1 + Object.keys(players).length / 3);
function endRaid() {
  phase = 'over'; overT = 0;
  for (const p of raiders()) { if (p.pack) say(`${p.name} WAS LEFT BEHIND`); Object.assign(p, { state: 'mia', lost: p.pack, pack: 0, kit: { ...STARTER }, outT: time }); }
}

// ---------- bot raiders ----------
// Each bot loots crates and drops, fights what it sees (keeping at range and strafing, running when
// badly hurt), and heads for a lift once its pack is heavy enough or time is running out.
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
function nearestLift(p) { return lifts.reduce((a, l) => (!a || dist(p, l) < dist(p, a) ? l : a), null); }
function botThink(b, half) {
  const W = weaponOf(b), left = RAID_LEN - time;
  if (time > b.think) {   // look around a few times a second
    b.think = time + 0.25;
    b.foe = null; let fd = Infinity;
    for (const o of raiders()) if (o !== b && dist(b, o) < 380 && dist(b, o) < fd && !blocked(b, o)) { b.foe = o; fd = dist(b, o); }
    for (const m of machines) if (dist(b, m) < (m.type === 'strider' ? 340 : 240) && dist(b, m) < fd && !blocked(b, m)) { b.foe = m; fd = dist(b, m); }
    if (Math.random() < 0.15) b.strafe = -b.strafe;
  }
  // head out late in the raid, or with a full pack once they've been in a while (bots linger, so late drops still find company)
  const leaving = left < b.exitAt || (b.pack >= Math.min(b.greed, capOf(b) - 5) && time - b.inT > b.stay);
  const lift = nearestLift(b);
  if (leaving && lift && dist(b, lift) < LIFT_R - 8) {   // on the lift: hold still, fight back from here
    b.dx = b.dy = 0; return;
  }
  const f = b.foe;
  if (f && f.hp > 0 && (f.state === 'in' || (f.type && machines.includes(f)))) {
    const d = dist(b, f), ux = (f.x - b.x) / (d || 1), uy = (f.y - b.y) / (d || 1);
    const fragile = b.hp + b.ar < 35 && !f.type && f.hp > b.hp;
    if (fragile || (f.type === 'strider' && b.kit.weapon === 'pistol' && b.hp < 60)) {   // run
      const away = { x: clamp(b.x - ux * 200, -half, half), y: clamp(b.y - uy * 200, -half, half) };
      navTo(b, leaving && lift ? lift : away); return;
    }
    const outgunned = !f.type && weaponOf(f).range > W.range;   // they out-range us: rush them instead of trading shots at their range
    const want = W.range * (f.type === 'hornet' ? 0.8 : outgunned ? 0.4 : W.hold || 0.7), radial = clamp((d - want) / 60, -1, 1);
    const mx = ux * radial - uy * b.strafe * 0.8, my = uy * radial + ux * b.strafe * 0.8;
    const l = Math.hypot(mx, my) || 1; b.dx = mx / l; b.dy = my / l;
    if (inWall(b.x + b.dx * 24, b.y + b.dy * 24, RAIDER_R)) b.strafe = -b.strafe;
    return;
  }
  if (leaving && lift) { navTo(b, lift); return; }
  // loot: the nearest worthwhile thing, preferring dropped packs and better guns
  if (!b.goal || time > b.goalT || b.goal.open || (b.goal.k && !items.includes(b.goal))) {
    let best = null, bs = 1100;
    for (const it of items) {
      if (it.k === 'g' && !better(b, it.v)) continue;
      if (it.k === 'm' && b.hp > 85) continue;
      const s = dist(b, it) - (it.k === 'b' ? 250 : it.k === 'g' ? 220 : it.k === 'm' && b.hp < 50 ? 300 : 40);
      if (s < bs) { bs = s; best = it; }
    }
    for (const c of crates) {
      if (c.open || (c.claim && c.claim !== b.id && time < c.claimT)) continue;
      const s = dist(b, c); if (s < bs) { bs = s; best = c; }
    }
    if (best && best.open === false) { best.claim = b.id; best.claimT = time + 8; }
    b.goal = best || freeSpot(rand(-half * 0.8, half * 0.8), rand(-half * 0.8, half * 0.8), 20, half);
    b.goalT = time + (best ? 8 : 5);
  }
  if (b.goal.open === false && dist(b, b.goal) < 18) { b.dx = b.dy = 0; return; }   // searching
  navTo(b, b.goal);
}

// ---------- shooting: everyone fires automatically at the nearest enemy in range and in sight ----------
function fire(p, W, a) {
  const spread = W.spread + (p.bot ? 0.05 : 0);
  for (let i = 0; i < (W.pellets || 1); i++) {
    const aa = a + rand(-spread, spread);
    bullets.push({ x: p.x + Math.cos(aa) * 12, y: p.y + Math.sin(aa) * 12, vx: Math.cos(aa) * W.speed, vy: Math.sin(aa) * W.speed, dmg: W.dmg, own: p, life: W.range / W.speed, k: 0 });
  }
}
function autoFire(p) {
  const W = weaponOf(p);
  p.cool -= DT; p.fired = false;
  const ok = t => t && (t.type ? t.hp > 0 && machines.includes(t) : t.state === 'in' && t !== p) && dist(p, t) < W.range + (t.r || RAIDER_R);
  if (!ok(p.tgt) || (tick + p.id) % 6 === 0) {   // re-pick a few times a second, sticking with the current target if still good
    let best = ok(p.tgt) && !blocked(p, p.tgt) ? p.tgt : null, bd = best ? dist(p, best) * 0.8 : Infinity;
    const cands = [...raiders().filter(o => o !== p), ...machines].filter(t => dist(p, t) < W.range + (t.r || RAIDER_R)).sort((a, b) => dist(p, a) - dist(p, b));
    for (const t of cands) { if (dist(p, t) >= bd) break; if (!blocked(p, t)) { best = t; break; } }
    if (best !== p.tgt) p.acq = 0;
    p.tgt = best;
  }
  if (!p.tgt) { if (p.dx || p.dy) p.aim = Math.atan2(p.dy, p.dx); return; }
  p.acq += DT;
  const t = p.tgt, lead = LEAD * dist(p, t) / W.speed;   // aim where they are heading, not where they were
  p.aim = Math.atan2(t.y + (t.y - (t.ly ?? t.y)) / DT * lead - p.y, t.x + (t.x - (t.lx ?? t.x)) / DT * lead - p.x);
  if (p.acq >= (p.bot ? BOT_ACQUIRE : ACQUIRE) && p.cool <= 0) { fire(p, W, p.aim); p.cool = 1 / W.rate; p.fired = true; noise(p); }
}
function equip(p, it) {
  const g = GEAR[it.v], old = p.kit[g.slot];
  p.kit[g.slot] = it.v;
  items.splice(items.indexOf(it), 1);
  if (old) { addItem(it.x, it.y, 'g', old); p.ignore = items[items.length - 1]; }   // don't offer back what you just put down
  if (g.slot === 'armor') p.ar = g.ar;
  if (g.slot === 'weapon') { p.tgt = null; p.cool = 0.3; }
  if (g.slot === 'pack' && p.pack > g.cap) { addItem(it.x, it.y + 10, 's', p.pack - g.cap); p.pack = g.cap; }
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
  if (phase === 'over') { overT += DT; if (overT > BETWEEN) newRaid(); }
  else {
    time += DT;
    if (time >= RAID_LEN) endRaid();
  }
  // bots on the bench drop in when their time comes
  for (const p of all) if (p.bot && p.state === 'bench' && canDrop() && time >= p.dropAt) deploy(p);
  // one life per raid: once every human has died or extracted, end the raid early so nobody waits long
  const hs = all.filter(p => !p.bot);
  if (phase === 'live' && hs.length && hs.every(p => p.state !== 'in' && !(p.state === 'bench' && canDrop()))) {
    doneT = doneT ?? time;
    if (time - doneT > DONE_GRACE) endRaid();
  } else doneT = null;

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
  for (const p of rs) autoFire(p);

  // machines
  if (tick % 15 === 0) buildFlow(rs, raiderFlow);
  for (const m of machines) {
    const M = MACHINES[m.type];
    if (m.tgt && (m.tgt.state !== 'in' || dist(m, m.tgt) > M.sight * 1.8)) m.tgt = null;
    if (!m.tgt && (tick + m.look) % 6 === 0)
      for (const r of rs) if (dist(m, r) < M.sight && !blocked(m, r)) { m.tgt = r; break; }
    m.cool -= DT; m.zap -= DT;
    let goal = null;
    if (m.tgt) {
      const t = m.tgt, d = dist(m, t);
      if (m.type === 'hornet') {   // flies straight over the rubble, weaving
        const a = Math.atan2(t.y - m.y, t.x - m.x) + Math.sin(time * 4 + m.id) * 0.6;
        m.x += Math.cos(a) * M.sp * DT; m.y += Math.sin(a) * M.sp * DT;
        if (d < m.r + RAIDER_R + 6 && m.zap <= 0) { damageRaider(t, 9, m); m.zap = 0.7; events.push(['z', t.x | 0, t.y | 0]); }
        continue;
      }
      const sees = (tick + m.look) % 3 === 0 ? (m.sees = !blocked(m, t)) : m.sees;
      if (sees && d < M.range) {   // strider: plant and fire bolts
        if (m.cool <= 0) {
          const a = Math.atan2(t.y - m.y, t.x - m.x);
          for (const da of [-0.12, 0, 0.12]) bullets.push({ x: m.x, y: m.y, vx: Math.cos(a + da) * 380, vy: Math.sin(a + da) * 380, dmg: M.bolt, own: m, life: (M.range + 60) / 380, k: 1 });
          m.cool = 1 / M.rate;
        }
        continue;
      }
      goal = sees ? t : downhill(m, t, raiderFlow);
    } else {
      if (!m.wander || dist(m, m.wander) < 20 || Math.random() < 0.004) m.wander = freeSpot(m.home.x + rand(-300, 300), m.home.y + rand(-300, 300), 20, half);
      goal = m.wander;
    }
    const sp = m.tgt ? M.sp : M.sp * 0.5, a = Math.atan2(goal.y - m.y, goal.x - m.x);
    m.x += Math.cos(a) * sp * DT; m.y += Math.sin(a) * sp * DT;
    if (m.type === 'strider') pushOut(m, m.r);
  }

  for (const t of [...rs, ...machines]) { t.lx = t.x; t.ly = t.y; }
  // bullets
  bullets = bullets.filter(b => {
    const nx = b.x + b.vx * DT, ny = b.y + b.vy * DT;
    b.life -= DT;
    if (b.life <= 0) return false;
    if (Math.abs(nx) > half || Math.abs(ny) > half || blocked(b, { x: nx, y: ny })) { events.push(['w', nx | 0, ny | 0]); return false; }
    for (const r of rs) if (r !== b.own && r.state === 'in' && segDist(b.x, b.y, nx, ny, r.x, r.y) < RAIDER_R + 2) {
      events.push(['h', r.x | 0, r.y | 0]); damageRaider(r, b.dmg, b.own.state === 'in' || b.own.type ? b.own : null); return false;
    }
    if (b.k === 0) for (const m of machines) if (m.hp > 0 && segDist(b.x, b.y, nx, ny, m.x, m.y) < m.r + 2) { damageMachine(m, b.dmg, b.own); return false; }
    b.x = nx; b.y = ny;
    return true;
  });
  machines = machines.filter(m => m.hp > 0);
  if (phase === 'live' && tick % 240 === 0) {   // machines trickle back in
    if (machines.filter(m => m.type === 'hornet').length < hornetsWanted()) spawnMachine('hornet', half);
    if (machines.filter(m => m.type === 'strider').length < stridersWanted()) spawnMachine('strider', half);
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
      const v = Math.round(rand(8, 24)), got = Math.min(v, capOf(by) - by.pack);
      by.pack += got; events.push(['p', by.id, got ? `+${got} SCRAP` : 'PACK FULL', '#ffd27a']);
      if (v > got) drop('s', v - got);
      if (Math.random() < 0.3) drop('m', 50);
      if (Math.random() < 0.4) drop('g', pick(LOOT));
    }
  }
  // pick up scrap and med kits you walk over. Gear is a choice: players get an offer to equip it,
  // bots take it if it's better than what they have.
  for (const p of rs) { p.offer = null; if (p.ignore && (!items.includes(p.ignore) || dist(p, p.ignore) > 40)) p.ignore = null; }
  for (const it of [...items]) {
    for (const p of rs) {
      if (!items.includes(it) || dist(p, it) > (it.k === 'g' ? 30 : 22)) continue;
      if (it.k === 's' || it.k === 'b') {
        const got = Math.min(it.v, capOf(p) - p.pack);
        if (!got) continue;
        p.pack += got; it.v -= got; events.push(['p', p.id, `+${got} SCRAP`, '#ffd27a']);
        if (!it.v) items.splice(items.indexOf(it), 1);
      } else if (it.k === 'm' && p.hp < 100) { p.hp = Math.min(100, p.hp + it.v); events.push(['p', p.id, `+${it.v} HP`, '#8ce36a']); items.splice(items.indexOf(it), 1); }
      else if (it.k === 'g' && it.v !== p.kit[GEAR[it.v].slot]) {
        if (!p.bot) { if (it !== p.ignore) p.offer = p.offer || it; }
        else if (better(p, it.v)) equip(p, it);
      }
    }
  }

  // lifts: stand on one for EXTRACT_TIME without being hit to bank your pack
  for (const p of rs) {
    if (p.state !== 'in') continue;
    const on = lifts.some(l => dist(p, l) < LIFT_R);
    p.ext = on && phase === 'live' ? p.ext + DT : 0;
    if (p.ext >= EXTRACT_TIME) {
      p.stash += p.pack; say(`${p.name} EXTRACTED WITH ${p.pack}`);
      events.push(['e', p.id, p.pack]);
      Object.assign(p, { state: 'out', outT: time, haul: p.pack, pack: 0, ext: 0 });   // you keep your gear
    }
  }

  feed = feed.filter(f => f.raid === raidNo && time - f.t < 6);
  const live = raiders();
  const state = JSON.stringify({
    type: 'state', t: Math.max(0, RAID_LEN - time) | 0, phase, over: Math.max(0, BETWEEN - overT) | 0, size, late: LATE, drop: canDrop() ? 1 : 0,
    next: Math.ceil(phase === 'over' ? BETWEEN - overT : (doneT !== null ? DONE_GRACE - (time - doneT) : RAID_LEN - time) + BETWEEN),
    players: all.map(p => ({ id: p.id, x: p.x | 0, y: p.y | 0, hp: Math.max(0, p.hp) | 0, ar: p.ar | 0, arMax: armorOf(p), kit: SLOTS.map(sl => p.kit[sl]), cap: capOf(p), offer: p.offer ? p.offer.id : 0, stim: p.stimT > 0 ? 1 : 0, saved: p.saved || 0, name: p.name, color: p.color, s: p.state,
      pack: p.pack, stash: p.stash, kills: p.kills, aim: +p.aim.toFixed(2), f: p.fired ? 1 : 0, ext: +(p.ext / EXTRACT_TIME).toFixed(2),
      hurt: time - p.hurtT < 0.15 ? 1 : 0, lost: p.lost || 0, killer: p.killer || '', haul: p.haul || 0, })),
    machines: machines.map(m => [m.x | 0, m.y | 0, m.type === 'strider' ? 1 : 0, +(m.hp / MACHINES[m.type].hp).toFixed(2), m.tgt ? 1 : 0]),
    bullets: bullets.map(b => [b.x | 0, b.y | 0, (b.vx / 60) | 0, (b.vy / 60) | 0, b.k]),
    items: items.map(it => [it.x | 0, it.y | 0, it.k, it.v, it.id]),
    crates: crates.map(c => [c.x | 0, c.y | 0, c.open ? 1 : 0, +(c.t / SEARCH_TIME).toFixed(2)]),
    lifts: lifts.map(l => [l.x | 0, l.y | 0, live.filter(p => dist(p, l) < LIFT_R).map(p => p.id)]),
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
      if (d.type === 'input') {   // analog stick: vector with length up to 1
        let dx = +d.dx || 0, dy = +d.dy || 0; const l = Math.hypot(dx, dy);
        if (l > 1) { dx /= l; dy /= l; }
        p.dx = dx; p.dy = dy;
      }
      if (d.type === 'equip') {   // take the gear you're standing on; what you had drops in its place
        const it = items.find(i => i.id === d.id && i.k === 'g');
        if (it && p.state === 'in' && dist(p, it) < 40) equip(p, it);
      }
      if (d.type === 'drop' && p.state === 'bench' && canDrop()) deploy(p);
      if (d.type === 'buy') buy(p, String(d.key));
      if (d.type === 'name') {
        p.name = String(d.name).replace(/🤖/gu, '').trim().slice(0, 12) || 'Raider';
        p.stash = clamp(Math.floor(+d.stash || 0), 0, 1e7);   // your stash and kit live on your phone
        p.kit = validKit(d.kit);
        if (p.state === 'in') p.ar = armorOf(p);
      }
    } catch {}
  });
  ws.on('close', () => { delete players[p.id]; syncBots(); });
});

// tests and simulations require this file and drive update() themselves
if (require.main === module) {
  syncBots();
  newRaid();
  setInterval(update, TICK);
  server.listen(PORT, () => console.log(`Rustfall running on http://localhost:${PORT}`));
}
module.exports = {
  get players() { return players; }, get machines() { return machines; }, set machines(v) { machines = v; },
  get items() { return items; }, set items(v) { items = v; }, get crates() { return crates; }, set crates(v) { crates = v; },
  get lifts() { return lifts; }, set lifts(v) { lifts = v; }, get walls() { return walls; }, set walls(w) { walls = w; buildSolid(); },
  get time() { return time; }, set time(t) { time = t; }, get phase() { return phase; }, endRaid, get feed() { return feed; }, get size() { return size; },
  addPlayer, syncBots, newRaid, update, deploy, buy, tradeIn, canDrop, spawnMachine, damageRaider, equip, GEAR, STARTER, RAID_LEN, EXTRACT_TIME, LIFT_R,
};
