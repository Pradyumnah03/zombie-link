// Zombie Link — tiny multiplayer zombie survival server.
// Run: npm install && node server.js   then open http://localhost:3000
const http = require('http');
const fs = require('fs');
const { WebSocketServer } = require('ws');

const PORT = process.env.PORT || 3000;
// The world is a square centered on (0, 0) that grows as people join.
// It grows right away, but only shrinks between rounds so nobody ends up outside the walls.
const sizeFor = n => Math.min(5000, 1500 + 250 * n);
let size = sizeFor(1);
const LINK_RANGE = 260;            // players closer than this are "linked"
const TICK = 1000 / 30;
const MEDKIT_HEAL = 60;            // shared between the picker and everyone linked to them
// distinct player colors, handed out in order (none are zombie-green)
const COLORS = ['#4da6ff', '#ff5c5c', '#ffd23f', '#c77dff', '#ff9f1c', '#ffffff', '#ff6fb5', '#3ddbd9'];

const server = http.createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/html' });
  fs.createReadStream(__dirname + '/index.html').pipe(res);
});
const wss = new WebSocketServer({ server });

let players = {}, zombies = [], bullets = [], medkits = [], nextId = 1, time = 0, resetTimer = 0;
const rand = (a, b) => a + Math.random() * (b - a);
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

// distance from point p to segment a-b
function segDist(p, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y, len = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

function spawnPlayer(p) {
  Object.assign(p, { x: rand(-100, 100), y: rand(-100, 100), hp: 100, dead: false, cd: 0 });
}

function reset() {
  zombies = []; bullets = []; medkits = []; time = 0;
  size = sizeFor(Object.keys(players).length);
  for (const p of Object.values(players)) { spawnPlayer(p); p.score = 0; }
}

wss.on('connection', ws => {
  const used = new Set(Object.values(players).map(p => p.color));
  const color = COLORS.find(c => !used.has(c)) || COLORS[nextId % COLORS.length];
  const p = { id: nextId++, name: 'Player', color, dx: 0, dy: 0, score: 0 };
  spawnPlayer(p);
  players[p.id] = p;
  ws.send(JSON.stringify({ type: 'you', id: p.id }));
  ws.on('message', m => {
    try {
      const d = JSON.parse(m);
      if (d.type === 'input') {
        // analog stick: vector with length up to 1
        let dx = +d.dx || 0, dy = +d.dy || 0; const l = Math.hypot(dx, dy);
        if (l > 1) { dx /= l; dy /= l; }
        p.dx = dx; p.dy = dy;
      }
      if (d.type === 'name') p.name = String(d.name).slice(0, 12) || 'Player';
    } catch {}
  });
  ws.on('close', () => delete players[p.id]);
});

function links(alive) {
  const out = [];
  for (let i = 0; i < alive.length; i++)
    for (let j = i + 1; j < alive.length; j++)
      if (dist(alive[i], alive[j]) < LINK_RANGE) out.push([alive[i], alive[j]]);
  return out;
}

function update() {
  const dt = TICK / 1000;
  const all = Object.values(players);
  size = Math.max(size, sizeFor(all.length));
  const half = size / 2;
  const alive = all.filter(p => !p.dead);
  time += dt;

  // everyone dead -> reset after 4s
  if (all.length && !alive.length) {
    resetTimer += dt;
    if (resetTimer > 4) { reset(); resetTimer = 0; }
  } else resetTimer = 0;

  // spawn zombies around players, faster over time
  const rate = (1 + time / 20) * Math.max(1, alive.length) * dt;
  if (alive.length && Math.random() < rate && zombies.length < 400) {
    const t = alive[(Math.random() * alive.length) | 0], a = rand(0, Math.PI * 2);
    const big = Math.random() < Math.min(0.3, time / 300);
    zombies.push({ x: t.x + Math.cos(a) * 600, y: t.y + Math.sin(a) * 600,
      hp: big ? 60 : 20, r: big ? 22 : 12, sp: big ? 55 : rand(70, 110) });
  }

  const linked = links(alive);
  const linkedSet = new Set(linked.flat());

  for (const p of alive) {
    p.x = Math.max(-half, Math.min(half, p.x + p.dx * 200 * dt));
    p.y = Math.max(-half, Math.min(half, p.y + p.dy * 200 * dt));
    // linked players regen and fire faster
    if (linkedSet.has(p)) p.hp = Math.min(100, p.hp + 4 * dt);
    p.cd -= dt;
    if (p.cd <= 0) {
      let best = null, bd = 450;
      for (const z of zombies) { const d = dist(p, z); if (d < bd) { bd = d; best = z; } }
      if (best) {
        const a = Math.atan2(best.y - p.y, best.x - p.x);
        bullets.push({ x: p.x, y: p.y, vx: Math.cos(a) * 600, vy: Math.sin(a) * 600, life: 0.8, owner: p });
        p.cd = linkedSet.has(p) ? 0.25 : 0.5;
      }
    }
  }

  // revive: a living player standing on a dead one brings them back
  for (const d of all.filter(p => p.dead))
    for (const p of alive)
      if (dist(p, d) < 30) { d.revive = (d.revive || 0) + dt; if (d.revive > 1.5) { d.dead = false; d.hp = 50; d.revive = 0; } }

  for (const b of bullets) {
    b.x += b.vx * dt; b.y += b.vy * dt; b.life -= dt;
    for (const z of zombies) if (z.hp > 0 && dist(b, z) < z.r) { z.hp -= 10; b.life = 0; if (z.hp <= 0) b.owner.score++; break; }
  }
  bullets = bullets.filter(b => b.life > 0);

  // medkits: spawn near a random living player, a few at a time
  if (alive.length && medkits.length < 1 + Math.ceil(alive.length / 2) && Math.random() < dt / 5) {
    const t = alive[(Math.random() * alive.length) | 0], a = rand(0, Math.PI * 2), r = rand(200, 500);
    medkits.push({ x: Math.max(-half + 30, Math.min(half - 30, t.x + Math.cos(a) * r)),
                   y: Math.max(-half + 30, Math.min(half - 30, t.y + Math.sin(a) * r)) });
  }
  // pick up: the heal is shared with everyone linked to you, most hurt first
  const heals = [];
  medkits = medkits.filter(m => {
    const p = alive.find(p => dist(p, m) < 26);
    if (!p) return true;
    const group = [p, ...linked.filter(l => l.includes(p)).map(l => (l[0] === p ? l[1] : l[0]))];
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

  for (const z of zombies) {
    // chase nearest living player
    let t = null, td = Infinity;
    for (const p of alive) { const d = dist(p, z); if (d < td) { td = d; t = p; } }
    if (t) {
      const a = Math.atan2(t.y - z.y, t.x - z.x);
      z.x += Math.cos(a) * z.sp * dt; z.y += Math.sin(a) * z.sp * dt;
      if (td < z.r + 14) { t.hp -= 25 * dt; if (t.hp <= 0) { t.dead = true; t.hp = 0; } }
    }
    // the link beam between two players burns zombies that cross it
    for (const [a, b] of linked) if (segDist(z, a, b) < z.r) z.hp -= 60 * dt;
  }
  zombies = zombies.filter(z => z.hp > 0);

  const state = JSON.stringify({
    type: 'state', t: time | 0, reset: resetTimer, size,
    players: all.map(p => ({ id: p.id, x: p.x | 0, y: p.y | 0, hp: p.hp | 0, dead: p.dead, name: p.name, color: p.color, score: p.score })),
    zombies: zombies.map(z => [z.x | 0, z.y | 0, z.r]),
    bullets: bullets.map(b => [b.x | 0, b.y | 0]),
    medkits: medkits.map(m => [m.x | 0, m.y | 0]),
    heals,
    links: linked.map(([a, b]) => [a.id, b.id]),
  });
  for (const c of wss.clients) if (c.readyState === 1) c.send(state);
}

setInterval(update, TICK);
server.listen(PORT, () => console.log(`Zombie Link running on http://localhost:${PORT}`));
