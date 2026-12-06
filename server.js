// Lamplighters — tiny multiplayer survival game: light every street lamp before the monsters get you.
// (Internally the monsters are still called zombies and herb bundles are medkits.)
// Run: npm install && node server.js   then open http://localhost:3000
const http = require('http');
const fs = require('fs');
const { WebSocketServer } = require('ws');

const PORT = process.env.PORT || 3000;
// The world is a square centered on (0, 0) that grows as people join.
// It grows right away, but only shrinks between rounds so nobody ends up outside the walls.
const sizeFor = n => Math.min(5000, 1500 + 250 * n);
let size = sizeFor(1);
// Lantern light: everyone lights a small circle. Lanterns whose lights touch (with no wall between)
// merge into one pool, chains included; every lantern in a pool shines further, and pooled light
// burns and slows monsters inside it, heals everyone in it, and shares herbs across the whole pool.
const LIGHT_BASE = 110, LIGHT_STEP = 35, LIGHT_MAX = 300;
// sparks: monsters that burn up drop sparks; each one you pick up makes your own light a little bigger
// (for the rest of the run). Sparks drift to anyone close and fade if nobody takes them.
const SPARK_LIGHT = 0.6, SPARK_LIGHT_MAX = 100, SPARK_PULL = 90, SPARK_LIFE = 20;
const TICK = 1000 / 30;
// zombie spawns per second, per living player: SPAWN_BASE at the start, +1 every SPAWN_RAMP seconds
const SPAWN_BASE = 0.35, SPAWN_RAMP = 160, SPAWN_PEAK = 120;   // ramps for SPAWN_PEAK seconds, then holds
const MEDKIT_HEAL = 60;            // one bundle of herbs, shared across your light pool, most hurt first
// Street lamps: walk through a lamp to light it, or to fill a lit one back up. A lit lamp burns
// down: its light shrinks as the oil runs out and it goes out when empty. Spectres and wraiths
// attack lamplighters and smother lamps: each goes for the nearest flame, and light burns them.
// A night lasts NIGHT_LEN seconds; at dawn every lamp still burning is kept. The run is lost if
// everyone falls, or if fewer than half the lamps are burning when the night ends. Each night brings NIGHT_RAMP more monsters.
const LAMP_R = 150, LAMP_MIN_R = 60, LAMP_FUEL = 20, LAMP_TOUCH = 34, NIGHT_LEN = 120, WRAITH_SMOTHER = 3, LAMP_BURN = 20, LANTERN_BURN = 16, POOL_BURN = 25, SPECTRE_SMOTHER = 1, WRAITH_LAMP_PULL = 0.5, NIGHT_RAMP = 0.6, lampsFor = n => Math.min(24, 3 * Math.max(1, n));   // about 3 lamps per lamplighter
const EXT = 2900;                  // walls and the zombie nav grid cover -EXT..EXT (max world + spawn ring)
const CELL = 40, GN = Math.ceil((2 * EXT) / CELL);
// distinct player colors, handed out in order (none are zombie-green)
const COLORS = ['#4da6ff', '#ff5c5c', '#ffd23f', '#c77dff', '#ff9f1c', '#ffffff', '#ff6fb5', '#3ddbd9'];

const server = http.createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/html' });
  fs.createReadStream(__dirname + '/index.html').pipe(res);
});
const wss = new WebSocketServer({ server });

let players = {}, zombies = [], medkits = [], sparks = [], lamps = [], nextId = 1, time = 0, resetTimer = 0, tick = 0;
let nights = 0, wonTimer = 0, kept = 0, lastKept = 0, lost = null;   // nights survived; seconds into dawn; lamps kept this run / at the last dawn; why the run was lost
const rand = (a, b) => a + Math.random() * (b - a);
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// ---------- walls ----------
// A fresh layout each round: blocks and long wall segments, the spawn area kept clear,
// and at least 90 units between walls so no area can be sealed off.
let walls = [];
function makeWalls() {
  const out = [];
  for (let tries = 0; out.length < 110 && tries < 4000; tries++) {
    const long = Math.random() < 0.6, horiz = Math.random() < 0.5;
    const a = Math.round(long ? rand(160, 420) : rand(70, 160)), b = Math.round(long ? 36 : rand(70, 160));
    const w = horiz ? a : b, h = horiz ? b : a;
    const x = Math.round(rand(-2500, 2500 - w)), y = Math.round(rand(-2500, 2500 - h));
    if (Math.hypot(clamp(0, x, x + w), clamp(0, y, y + h)) < 260) continue;
    if (out.some(o => x < o.x + o.w + 90 && x + w + 90 > o.x && y < o.y + o.h + 90 && y + h + 90 > o.y)) continue;
    out.push({ x, y, w, h });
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

// ---------- zombie navigation: a flow field of walking distance to the nearest player ----------
const solid = new Uint8Array(GN * GN), flow = new Int32Array(GN * GN), queue = new Int32Array(GN * GN);
const cellOf = (x, y) => {
  const i = Math.floor((x + EXT) / CELL), j = Math.floor((y + EXT) / CELL);
  return i < 0 || j < 0 || i >= GN || j >= GN ? -1 : j * GN + i;
};
const cellCenter = c => ({ x: -EXT + ((c % GN) + 0.5) * CELL, y: -EXT + (((c / GN) | 0) + 0.5) * CELL });
function buildSolid() {
  solid.fill(0);
  for (let c = 0; c < GN * GN; c++) { const p = cellCenter(c); if (inWall(p.x, p.y, 16)) solid[c] = 1; }
}
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
function buildFlow(sources, flow) {
  flow.fill(-1);
  let head = 0, tail = 0;
  for (const p of sources) { const c = cellOf(p.x, p.y); if (c >= 0 && flow[c] < 0) { flow[c] = 0; queue[tail++] = c; } }
  while (head < tail) {
    const c = queue[head++], i = c % GN, j = (c / GN) | 0;
    for (const [di, dj] of DIRS) {
      const ni = i + di, nj = j + dj;
      if (ni < 0 || nj < 0 || ni >= GN || nj >= GN) continue;
      const n = nj * GN + ni;
      if (solid[n] || flow[n] >= 0) continue;
      if (di && dj && (solid[j * GN + ni] || solid[nj * GN + i])) continue; // no cutting corners
      flow[n] = flow[c] + 1; queue[tail++] = n;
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
// where a zombie should head next
function zombieGoal(z, target, field) {
  // re-check line of sight every 5 ticks per zombie (staggered) to save CPU
  if (z.seen === undefined || (tick + z.id) % 5 === 0) z.seen = dist(z, target) < 400 && !blocked(z, target);
  return z.seen ? target : downhill(z, target, field);
}
const lampFlow = new Int32Array(GN * GN);   // walking distance to the nearest lit lamp (for wraiths)

// ---------- friendly bots ----------
// Three AI teammates keep a lone player company, and leave as soon as a second real player joins
// (and come back if that player is alone again). Each one plays on its own: it keeps away from
// monsters (nearer and bigger ones are scarier), chooses between guarding lamps that wraiths are
// after and lighting / topping up lamps, roams when there's nothing to do, grabs herbs when hurt and
// revives fallen players when it's safe.
const BOT_NAMES = ['🤖 Ava', '🤖 Max', '🤖 Zed'];
// a little personality each: how scared of zombies, and how often they seek company
// caution: fear of monsters; social: how often they roam toward teammates;
// guard / light: how much they like defending a threatened lamp vs lighting and topping up lamps
const BOT_STYLE = {
  '🤖 Ava': { caution: 1.3, social: 0.6, guard: 0.6, light: 1.3 },
  '🤖 Max': { caution: 0.8, social: 0.3, guard: 1.5, light: 0.8 },
  '🤖 Zed': { caution: 1.0, social: 0.45, guard: 1.0, light: 1.0 },
};
const humans = () => Object.values(players).filter(p => !p.bot);
function addPlayer(name, bot) {
  const used = new Set(Object.values(players).map(p => p.color));
  const color = COLORS.find(c => !used.has(c)) || COLORS[nextId % COLORS.length];
  const p = { id: nextId++, name, color, dx: 0, dy: 0, score: 0, bot };
  spawnPlayer(p);
  players[p.id] = p;
  return p;
}
function syncBots() {
  const bots = Object.values(players).filter(p => p.bot);
  if (humans().length === 1) { if (!bots.length) BOT_NAMES.forEach(n => addPlayer(n, true)); }
  else for (const b of bots) delete players[b.id];
}
// a random open spot within r of `near`, inside the world
function freeSpot(near, r, half) {
  for (let i = 0; i < 12; i++) {
    const a = rand(0, Math.PI * 2), d = rand(r * 0.4, r);
    const x = clamp(near.x + Math.cos(a) * d, -half + 40, half - 40), y = clamp(near.y + Math.sin(a) * d, -half + 40, half - 40);
    if (!inWall(x, y, 30)) return { x, y };
  }
  return null;
}
function botPlan(b, all, half, st) {
  const nearest = list => list.reduce((best, q) => (!best || dist(b, q) < dist(b, best) ? q : best), null);
  const swarm = q => zombies.reduce((n, z) => n + (dist(z, q) < 160 ? 1 : 0), 0);
  // revive a fallen player, unless they're swarmed (braver bots accept more risk)
  const fallen = nearest(all.filter(p => p.dead && dist(b, p) < 800 && swarm(p) <= (st.caution < 1 ? 3 : 1)));
  if (fallen) return { x: fallen.x, y: fallen.y, kind: 'revive', stop: 8 };
  // hurt: go get a medkit
  if (b.hp < 70) { const k = nearest(medkits.filter(k => dist(b, k) < 800)); if (k) return { x: k.x, y: k.y, kind: 'medkit', stop: 0 }; }
  // sparks lying close by are worth a quick detour
  const sp = nearest(sparks.filter(s => dist(b, s) < 160 && swarm(s) <= 1));
  if (sp) return { x: sp.x, y: sp.y, kind: 'spark', stop: 0 };
  // lamp work: guard a lamp that wraiths are closing in on, or light / top up a lamp that needs it.
  // Each option is scored by need, distance and the bot's taste; the current job gets a bonus so
  // bots don't flip-flop. Lighting jobs are one bot per lamp; any number can guard.
  const near = l => 1 / (1 + dist(b, l) / 400);
  const taken = new Set(all.filter(p => p !== b && p.plan && p.plan.kind === 'light').map(p => p.plan.lamp));
  const cur = b.plan && b.plan.lamp;
  let best = null, bestScore = 0;
  // the closer the street is to dawn, the more the last dark lamps matter
  const litFrac = lamps.filter(l => l.lit).length / (lamps.length || 1), push = 1 + 4 * litFrac * litFrac;
  for (const l of lamps) {
    const wraiths = zombies.reduce((n, z) => n + (isWraith(z) && dist(z, l) < 350 ? 1 : 0), 0);
    if (l.lit && wraiths) {                                   // guard: wraiths are coming for this one
      // a lamp being smothered right now is an emergency, worse the less oil it has left
      const smother = zombies.some(z => isWraith(z) && dist(z, l) < lampR(l) + z.r + 12) ? 2 + 2 * (1 - l.fuel / LAMP_FUEL) : 1;
      const sc = st.guard * Math.min(3, wraiths) * smother * near(l) * (cur === l && b.plan.kind === 'guard' ? 1.5 : 1);
      if (sc > bestScore) { bestScore = sc; best = { x: l.x, y: l.y, kind: 'guard', lamp: l, stop: 20 }; }
    }
    const need = !l.lit ? push : 1 - l.fuel / LAMP_FUEL;          // light it, or top it up when it's running low
    const keep = cur === l && b.plan.kind === 'light' && (!l.lit || l.fuel < LAMP_FUEL * 0.95);
    if ((need > 0.5 || keep) && !taken.has(l) && swarm(l) <= (st.caution < 1 ? 3 : 1)) {
      const sc = st.light * need * near(l) * (keep ? 1.5 : 1) + (keep ? 0.3 : 0);
      if (sc > bestScore) { bestScore = sc; best = { x: l.x, y: l.y, kind: 'light', lamp: l, stop: 20 }; }
    }
  }
  if (best) return best;
  // otherwise keep roaming toward the current spot for a while
  if (b.plan && b.plan.kind === 'roam' && tick < b.plan.until && dist(b, b.plan) > 30) return b.plan;
  // new roam spot: sometimes near a teammate (to link up), otherwise somewhere to explore
  const allies = all.filter(p => p !== b && !p.dead);
  let spot = null;
  if (allies.length && Math.random() < st.social) spot = freeSpot(allies[(Math.random() * allies.length) | 0], 160, half);
  if (!spot) spot = freeSpot(b, 450, half);
  return spot && { ...spot, kind: 'roam', stop: 30, until: tick + 30 * rand(4, 8) };
}
function botThink(b, all, half) {
  const st = BOT_STYLE[b.name] || { caution: 1, social: 0.4 };
  const plan = (b.plan = botPlan(b, all, half, st));
  // steer toward the plan, walking around walls when there's no straight line
  let gx = 0, gy = 0;
  if (plan && dist(b, plan) > plan.stop) {
    let wp = plan;
    if (blocked(b, plan)) {
      if (!b.fieldAt || dist(b.fieldAt, plan) > 40 || (tick + b.id) % 15 === 0) {
        b.field = b.field || new Int32Array(GN * GN);
        buildFlow([plan], b.field); b.fieldAt = { x: plan.x, y: plan.y };
      }
      wp = downhill(b, plan, b.field);
    }
    const d = dist(b, wp) || 1; gx = (wp.x - b.x) / d; gy = (wp.y - b.y) / d;
  }
  // flee from monsters: wraiths from far off, but spectres only once they're close, since
  // a lantern burns them as they come (and a shared light pool burns them much faster)
  let fx = 0, fy = 0, danger = 0;
  const pooled = b.pool && b.pool.length > 1;
  for (const z of zombies) {
    const d = dist(b, z), R = isWraith(z) ? 230 : pooled ? 45 : 85;
    if (d >= R || d === 0) continue;
    const w = ((R - d) / R) ** 2 * (z.r > 15 ? 1.6 : 1) * st.caution;
    fx += ((b.x - z.x) / d) * w; fy += ((b.y - z.y) / d) * w; danger += w;
  }
  // in danger the plan matters less, except a medkit run. Inside a lamp's light, monsters burn as they
  // reach you, so a bot tending or guarding a lamp mostly holds its ground.
  const sheltered = plan && (plan.kind === 'guard' || plan.kind === 'light') && inLight(b.x, b.y, -20);
  const fw = sheltered ? 0.5 : 2.5;
  const gw = plan && plan.kind === 'medkit' ? 1 : 1 / (1 + danger * (sheltered ? 0.2 : 1.5));
  let dx = gx * gw + fx * fw, dy = gy * gw + fy * fw;
  // don't run into walls or the border: turn toward the open side
  const l = Math.hypot(dx, dy);
  if (l > 0.05) {
    const a0 = Math.atan2(dy, dx);
    for (const off of [0, 0.6, -0.6, 1.2, -1.2, 1.8, -1.8, 2.4, -2.4]) {
      const a = a0 + off, x = b.x + Math.cos(a) * 40, y = b.y + Math.sin(a) * 40;
      if (Math.abs(x) < half - 14 && Math.abs(y) < half - 14 && !inWall(x, y, 14)) { dx = Math.cos(a) * l; dy = Math.sin(a) * l; break; }
    }
  }
  const n = Math.hypot(dx, dy);
  if (n > 1) { dx /= n; dy /= n; }
  b.dx = dx; b.dy = dy;
  // stuck while roaming? pick a new spot
  if ((tick + b.id) % 45 === 0) {
    if (b.lastPos && dist(b, b.lastPos) < 20 && plan && plan.kind === 'roam') b.plan = null;
    b.lastPos = { x: b.x, y: b.y };
  }
}
// Zombies push apart when they overlap; heavier (bigger) ones shove lighter ones more.
// A flat bucket grid (linked lists in typed arrays) keeps it cheap: each zombie only checks
// the 3x3 buckets around it, and each pair is handled once.
const SEP_CELL = 50, SN = Math.ceil((2 * EXT) / SEP_CELL);
const sepHead = new Int32Array(SN * SN), sepNext = new Int32Array(1024);
const sepCell = v => Math.max(0, Math.min(SN - 1, Math.floor((v + EXT) / SEP_CELL)));
function separateZombies() {
  sepHead.fill(-1);
  const n = Math.min(zombies.length, sepNext.length);
  for (let i = 0; i < n; i++) { const c = sepCell(zombies[i].y) * SN + sepCell(zombies[i].x); sepNext[i] = sepHead[c]; sepHead[c] = i; }
  for (let i = 0; i < n; i++) {
    const z = zombies[i], cx = sepCell(z.x), cy = sepCell(z.y);
    for (let gy = Math.max(0, cy - 1); gy <= Math.min(SN - 1, cy + 1); gy++)
      for (let gx = Math.max(0, cx - 1); gx <= Math.min(SN - 1, cx + 1); gx++)
        for (let j = sepHead[gy * SN + gx]; j >= 0; j = sepNext[j]) {
          if (j <= i) continue;                          // each pair once
          const o = zombies[j];
          let dx = o.x - z.x, dy = o.y - z.y, d = Math.hypot(dx, dy);
          const overlap = z.r + o.r - d;
          if (overlap <= 0) continue;
          if (d === 0) { const a = Math.random() * Math.PI * 2; dx = Math.cos(a); dy = Math.sin(a); d = 1; }
          const mz = z.r * z.r, mo = o.r * o.r, ux = dx / d, uy = dy / d;
          z.x -= ux * overlap * (mo / (mz + mo)); z.y -= uy * overlap * (mo / (mz + mo));
          o.x += ux * overlap * (mz / (mz + mo)); o.y += uy * overlap * (mz / (mz + mo));
        }
  }
}
function broadcast(msg) { const s = JSON.stringify(msg); for (const c of wss.clients) if (c.readyState === 1) c.send(s); }

function spawnPlayer(p) {
  Object.assign(p, { x: rand(-100, 100), y: rand(-100, 100), hp: 100, dead: false });
}

function newLayout() { walls = makeWalls(); buildSolid(); }

// spread the lamps out over open ground, away from the start
function makeLamps(half) {
  const out = [], want = lampsFor(Object.keys(players).length);
  // the first lamp stands right by the start, so a new player lights one within a second or two
  for (const [x, y] of [[0, -140], [140, 0], [-140, 0], [0, 140]]) if (!inWall(x, y, 45)) { out.push({ x, y, lit: false, prog: 0, fuel: 0 }); break; }
  for (let tries = 0; out.length < want && tries < 3000; tries++) {
    const x = rand(-half + 80, half - 80), y = rand(-half + 80, half - 80);
    if (Math.hypot(x, y) < 350 || inWall(x, y, 45)) continue;
    if (out.some(l => Math.hypot(l.x - x, l.y - y) < 350)) continue;
    out.push({ x, y, lit: false, prog: 0, fuel: 0 });
  }
  return out;
}
// a new night: fresh map and lamps. After a lost night the streak and scores reset.
function reset(won = false) {
  zombies = []; medkits = []; sparks = []; time = 0; wonTimer = 0; lost = null;
  if (!won) { nights = 0; kept = 0; lastKept = 0; }
  size = sizeFor(Object.keys(players).length);
  newLayout();
  lamps = makeLamps(size / 2);
  broadcast({ type: 'walls', walls });
  for (const p of Object.values(players)) { spawnPlayer(p); if (!won) { p.score = 0; p.sparks = 0; } }
}
const lampR = l => (l.lit ? LAMP_MIN_R + (LAMP_R - LAMP_MIN_R) * (l.fuel / LAMP_FUEL) : 0);
const inLight = (x, y, pad = 0) => lamps.some(l => l.lit && Math.hypot(l.x - x, l.y - y) < lampR(l) + pad);
const isWraith = z => z.r > 15;

wss.on('connection', ws => {
  const first = humans().length === 0;
  const p = addPlayer('Player', false);
  syncBots();
  if (first) reset();
  ws.send(JSON.stringify({ type: 'you', id: p.id }));
  ws.send(JSON.stringify({ type: 'walls', walls }));
  ws.on('message', m => {
    try {
      const d = JSON.parse(m);
      if (d.type === 'input') {
        // analog stick: vector with length up to 1
        let dx = +d.dx || 0, dy = +d.dy || 0; const l = Math.hypot(dx, dy);
        if (l > 1) { dx /= l; dy /= l; }
        p.dx = dx; p.dy = dy;
      }
      if (d.type === 'name') p.name = String(d.name).replace(/🤖/gu, '').trim().slice(0, 12) || 'Player';
    } catch {}
  });
  ws.on('close', () => { delete players[p.id]; syncBots(); });
});

// group living players into light pools (union-find over lanterns whose base lights touch)
function makePools(alive) {
  const parent = alive.map((_, i) => i);
  const find = i => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  for (let i = 0; i < alive.length; i++)
    for (let j = i + 1; j < alive.length; j++)
      if (dist(alive[i], alive[j]) < LIGHT_BASE * 2 && !blocked(alive[i], alive[j])) parent[find(i)] = find(j);
  const groups = new Map();
  alive.forEach((p, i) => { const r = find(i); if (!groups.has(r)) groups.set(r, []); groups.get(r).push(p); });
  for (const g of groups.values()) for (const p of g) { p.pool = g; p.light = Math.min(LIGHT_MAX, LIGHT_BASE + Math.min(SPARK_LIGHT_MAX, SPARK_LIGHT * (p.sparks || 0)) + LIGHT_STEP * (g.length - 1)); }
}

const needAtDawn = () => Math.ceil(lamps.length / 2);
// monsters that burn up leave sparks behind (a wraith leaves three)
function burnUp(list) {
  return list.filter(z => {
    if (z.hp > 0) return true;
    if (sparks.length < 300) for (let i = isWraith(z) ? 3 : 1; i > 0; i--) sparks.push({ x: z.x + rand(-12, 12), y: z.y + rand(-12, 12), life: SPARK_LIFE });
    return false;
  });
}

function update() {
  const dt = TICK / 1000;
  const all = Object.values(players);
  size = Math.max(size, sizeFor(all.length));
  const half = size / 2;
  const alive = all.filter(p => !p.dead);
  time += dt;

  // the run is lost if everyone falls, or if the whole town goes dark; start over after 4s
  if (!lost && !wonTimer && all.length && !alive.length) lost = 'fallen';
  if (lost) { resetTimer += dt; if (resetTimer > 4) { reset(); resetTimer = 0; } } else resetTimer = 0;
  // the night ends on a timer: dawn keeps every lamp still burning, then the next night after 6s
  if (!wonTimer && !lost && time >= NIGHT_LEN) {
    lastKept = lamps.filter(l => l.lit).length;
    if (lastKept < needAtDawn()) lost = 'dark';                 // too few lamps burning: the town falls
    else { kept += lastKept; nights++; wonTimer = 0.001; zombies = []; }
  }
  if (wonTimer) { wonTimer += dt; if (wonTimer > 6) reset(true); }

  // spawn monsters around players, faster over time (never inside a lamp's light, never at dawn)
  const rate = (SPAWN_BASE + Math.min(time, SPAWN_PEAK) / SPAWN_RAMP) * (1 + NIGHT_RAMP * nights) * Math.max(1, alive.length) * dt;
  if (alive.length && !wonTimer && !lost && Math.random() < rate && zombies.length < 400) {
    const t = alive[(Math.random() * alive.length) | 0], a = rand(0, Math.PI * 2);
    // wraiths: a growing share of spawns, but only one per two players (plus one) at once
    const big = zombies.filter(isWraith).length < 1 + Math.ceil(all.length / 2) && Math.random() < Math.min(0.3, 0.08 + time / 600 + 0.04 * nights);
    const x = t.x + Math.cos(a) * 600, y = t.y + Math.sin(a) * 600;
    if (!inWall(x, y, 30) && !inLight(x, y, 40)) zombies.push({ id: tick, x, y, hp: big ? 60 : 20, r: big ? 22 : 12, sp: big ? 55 : rand(70, 110) });
  }

  all.filter(p => p.bot && !p.dead).forEach(b => botThink(b, all, half));

  makePools(alive);
  const pooled = alive.filter(p => p.pool.length > 1);

  for (const p of alive) {
    p.x = Math.max(-half, Math.min(half, p.x + p.dx * 200 * dt));
    p.y = Math.max(-half, Math.min(half, p.y + p.dy * 200 * dt));
    pushOut(p, 14);
    // sharing a light pool slowly heals you
    if (p.pool.length > 1) p.hp = Math.min(100, p.hp + 4 * dt);
  }

  // revive: a living player standing on a dead one brings them back
  for (const d of all.filter(p => p.dead))
    for (const p of alive)
      if (dist(p, d) < 30) { d.revive = (d.revive || 0) + dt; if (d.revive > 1.5) { d.dead = false; d.hp = 50; d.revive = 0; } }


  // lamps: walking through one lights it, or fills it back up; lit lamps burn down
  for (const l of lamps) {
    const touched = alive.filter(p => Math.hypot(p.x - l.x, p.y - l.y) < LAMP_TOUCH);
    if (touched.length) {
      if (!l.lit) for (const p of touched) p.score += 2;
      l.lit = true; l.fuel = LAMP_FUEL;
    } else if (l.lit) {
      l.fuel -= dt;
      if (l.fuel <= 0) { l.lit = false; l.fuel = 0; }
    }
  }
  // the warm light of a lit lamp slowly heals you
  for (const p of alive) if (inLight(p.x, p.y)) p.hp = Math.min(100, p.hp + 3 * dt);

  // medkits: spawn near a random living player, a few at a time
  if (alive.length && medkits.length < 1 + Math.ceil(alive.length / 2) && Math.random() < dt / 5) {
    const t = alive[(Math.random() * alive.length) | 0], a = rand(0, Math.PI * 2), r = rand(200, 500);
    const m = { x: clamp(t.x + Math.cos(a) * r, -half + 30, half - 30), y: clamp(t.y + Math.sin(a) * r, -half + 30, half - 30) };
    if (!inWall(m.x, m.y, 20)) medkits.push(m);
  }
  // pick up herbs: shared with everyone in your light pool, most hurt first
  const heals = [];
  medkits = medkits.filter(m => {
    const p = alive.find(p => dist(p, m) < 26);
    if (!p) return true;
    const group = p.pool;
    if (!group.some(q => q.hp < 100)) return true;          // nobody needs it: leave it for later
    const got = new Map(group.map(q => [q, 0]));
    for (let left = MEDKIT_HEAL; left > 0; left--) {
      const low = group.reduce((a, b) => (b.hp < a.hp ? b : a));
      if (low.hp >= 100) break;
      low.hp = Math.min(100, low.hp + 1); got.set(low, got.get(low) + 1);
    }
    for (const [q, n] of got) if (n > 0) heals.push([q.id, n]);
    return false;
  });

  const litLamps = lamps.filter(l => l.lit);
  if (tick++ % 10 === 0) { buildFlow(alive, flow); buildFlow(litLamps, lampFlow); }
  for (const z of zombies) {
    // monsters go for the nearest flame: a lamplighter to attack, or a lit lamp to smother.
    // Wraiths would rather put out a lamp (it counts as half as far), but will turn on anyone close.
    let t = null, td = Infinity;
    for (const p of alive) { const d = dist(p, z); if (d < td) { td = d; t = p; } }
    let goalT = t, field = flow;
    if (litLamps.length) {
      const l = litLamps.reduce((a, l) => (dist(z, l) < dist(z, a) ? l : a));
      if (dist(z, l) * (isWraith(z) ? WRAITH_LAMP_PULL : 1) < td) { goalT = l; field = lampFlow; }
    }
    // lantern light burns monsters a little (hottest near the lantern); a shared light pool burns
    // much harder and slows them to half speed
    let burn = 0, slow = false;
    for (const p of alive) {
      const d = dist(p, z); if (d >= p.light) continue;
      const pooled = p.pool.length > 1;
      burn = Math.max(burn, (pooled ? POOL_BURN : LANTERN_BURN) * (1 - 0.6 * d / p.light));
      if (pooled) slow = true;
    }
    z.hp -= burn * dt;
    if (z.hp <= 0 && t && td < t.light) t.score += isWraith(z) ? 3 : 1;
    if (goalT) {
      const g = zombieGoal(z, goalT, field), a = Math.atan2(g.y - z.y, g.x - z.x), sp = z.sp * (slow ? 0.5 : 1);
      z.x += Math.cos(a) * sp * dt; z.y += Math.sin(a) * sp * dt;
      if (t && td < z.r + 14) { t.hp -= 25 * dt; if (t.hp <= 0) { t.dead = true; t.hp = 0; } }
    }
  }
  zombies = burnUp(zombies);
  separateZombies();
  // lamp light: monsters walk in to smother the lamp, and the light burns them the whole way.
  // Any that reach the lamp itself smother it, choking its oil away until it goes out.
  for (const z of zombies) for (const l of lamps) {
    if (!l.lit) continue;
    const d = dist(z, l), r = lampR(l);
    if (d < r + z.r * 0.5) z.hp -= LAMP_BURN * dt;
    if (d < 18 + z.r) l.fuel -= (isWraith(z) ? WRAITH_SMOTHER : SPECTRE_SMOTHER) * dt;
  }
  zombies = burnUp(zombies);
  for (const z of zombies) pushOut(z, z.r);   // walls win over crowd shoves

  // sparks drift toward anyone close, are picked up on touch, and fade after a while
  sparks = sparks.filter(sp => {
    sp.life -= dt;
    let near = null, nd = SPARK_PULL;
    for (const p of alive) { const d = dist(p, sp); if (d < nd) { nd = d; near = p; } }
    if (near) {
      if (nd < 22) { near.sparks = (near.sparks || 0) + 1; return false; }
      sp.x += ((near.x - sp.x) / nd) * 260 * dt; sp.y += ((near.y - sp.y) / nd) * 260 * dt;
    }
    return sp.life > 0;
  });

  const state = JSON.stringify({
    type: 'state', t: time | 0, night: Math.min(1, time / NIGHT_LEN).toFixed(3) * 1, reset: resetTimer, lost, size, nights, dawn: wonTimer > 0, kept, lastKept, need: needAtDawn(),
    lamps: lamps.map(l => [l.x | 0, l.y | 0, l.lit ? 1 : 0, 0, (l.fuel / LAMP_FUEL).toFixed(2) * 1]),
    sparks: sparks.map(sp => [sp.x | 0, sp.y | 0]),
    players: all.map(p => ({ id: p.id, x: p.x | 0, y: p.y | 0, hp: p.hp | 0, dead: p.dead, name: p.name, color: p.color, score: p.score,
      light: p.dead ? 0 : p.light | 0, pool: p.dead ? 0 : p.pool.length, sparks: p.sparks || 0 })),
    zombies: zombies.map(z => [z.x | 0, z.y | 0, z.r]),
    medkits: medkits.map(m => [m.x | 0, m.y | 0]),
    heals,
  });
  for (const c of wss.clients) if (c.readyState === 1) c.send(state);
}

newLayout();
lamps = makeLamps(size / 2);
setInterval(update, TICK);
server.listen(PORT, () => console.log(`Lamplighters running on http://localhost:${PORT}`));
