// Rustfall game rules: one extraction match. The Colyseus room (server.js) runs one of these
// per room, and the tests and sims drive update() directly.
// The lore (LORE.md): a war between humans and the Visitors (aliens) ended with no winner. Humans live
// underground, the Visitors are stuck on their ship in orbit, and neither can survive on the surface, so both
// send drones into the ruined city to strip it for salvage, every operator for their own. Loot crates
// for better parts and salvage, shoot down the other drones (some operated, some running on their own),
// dodge the Seal's sentries (the city's old quarantine system), and call the lift on an extraction pad and hold it
// before the gates close: anyone still in the city then goes down. In the code a drone is still called a raider.
// Libraries: Rapier does collision (shared/sim.js, also run on the phone for prediction), Recast
// builds a navigation mesh of each new city for the bots to walk, and a behavior tree (rex plugins)
// decides what each bot does. Call init() once before creating a match: they load WebAssembly.
const S = require('./shared/sim');
const { LORE_SIDES } = require('./shared/lore');
const { TICK, STEP: DT } = S;
// every tunable number lives here. For playtests, override any of them without editing code:
//   TUNE='{"LOBBY":3,"PADS":[[5,10]],"PEOPLE":true}' node server.js
// PEOPLE makes bots treat each other the way they treat a person (slower to react, less accurate,
// and calm toward them), so a bot-only run approximates a room of people.
const T = {
  BETWEEN: 6,           // seconds of results after a match
  LOBBY: 12,            // then this many seconds of matchmaking (pick a build) before everyone drops in together
  DONE_GRACE: 4,        // once every human is out of the match, it ends this many seconds later
  JOIN_WINDOW: 20,      // a person who arrives this early in a match drops straight in, and a bot makes room
  LATE_JOIN: 100,       // up to this far in they still drop in (as an extra drone); later, they wait
  BOT_LEAD: 0.5, BOT_ACQUIRE: 0.4, BOT_SPREAD: 0.06,   // bots aim like a decent human, not a machine
  // for their first few minutes (each bot's own calm time) bots mostly loot: they see less, only open fire up close,
  // and back off once hurt. After that they hunt.
  BOT_CALM: [140, 190], CALM: { sight: 140, reach: 120, flee: 70 }, HUNT: { sight: 300, flee: 45 },
  // each bot plays one way. w: how many bots are like this (relative); calm, greed: times its calm time and greed; flee: hp+armor it
  // runs at once it's hunting; chase: seconds it follows a rig it lost sight of (or a gunshot it heard, within
  // hear); camp: once a pad is open it waits near it, in cover, for rigs coming to extract
  STYLES: {
    hunter: { w: 3, calm: 0.5, flee: 35, chase: 6, hear: 600, greed: 1.4 },
    looter: { w: 4, calm: 1, flee: 60, chase: 0, hear: 0 },
    camper: { w: 2, calm: 0.8, flee: 45, chase: 2, hear: 350, camp: true },
  },
  COVER_AT: 60,   // in a fight, a bot below this hp+armor (or between shots of a slow gun) ducks behind something
  // against people, bots are slower to react and less accurate (a thumb on glass can't match a machine), and
  // while calm they only notice a person who comes close or shoots them
  VS_HUMAN: { acquire: 0.75, spread: 0.1, calmSight: 90 },
  // extraction: pads open around the city on a schedule, announced ahead. Stepping onto an open one calls the lift, and
  // every rig on the pad EXTRACT seconds later (shared/sim.js) leaves with what it carries (to its stash).
  // The last drone standing extracts too, with a bonus.
  PADS: [[38, 60], [88, 110], [128, 150]],   // [announced at, opens at] seconds into the match (the last leaves time for a call before the gates)
  // the gates: at GATES seconds every pad closes for good, and every rig still in the city goes down with what it carries
  GATES: 180, GATE_WARN: [60, 30, 10],   // warnings this many seconds before
  LAST_BONUS: 100, CRATE_SALVAGE: [15, 35],
  // vaults: a few crates a map hold a relic (the only place relics come from). Slow to crack, and everyone sees one being
  // cracked. A relic from a vault is named when it's picked up: usually (VAULT_BIAS) one that person is still missing
  CRATE_AREA: 50000,   // one crate per this much of the map (world units squared, of a quarter of it): with bots, about 97% get opened; aim for 75-95% in real play (npm run logs, "loot found")
  FILL: 0.16,   // how much of the city its pieces cover (a piece's footprint, a gutted shell's floor included)
  COVER: [240, 5],   // cover pieces: break open lines longer than [0]; at most [1] pieces per 1000x1000
  VAULTS: [3, 4], VAULT_TIME: 4, VAULT_SALVAGE: [40, 80], VAULT_BIAS: 0.75,
  DMG: 3,   // every gun's damage times this: fights are short and a couple of good hits decide them
  BOT_GREED: [150, 300],   // a bot heads for a pad once it carries this much salvage (or late, or hurt)
  PEOPLE: false,
  // the Seal (LORE.md): the city's old quarantine system, still running. Its sentries patrol slowly, come to gunshots
  // (hear), a vault being cracked (vault) and a called lift (call), and shoot any rig, human or Visitor. per: sentries
  // per 1000x1000 of map; a downed one drops salvage, and the Seal sends another (respawn s later, far from every rig)
  // (tuned on the bot scorecard: sentries down about 1 rig in 5, about 40% get out, and about 40% of lives end with a full bag)
  // Each guards a post: a vault first, then a crate, patrolling within guard of it; it goes no farther than leash from
  // its post after a sound or a rig (a called lift excepted), and takes a new post once its own is looted
  SEAL: { per: 0.45, hp: 280, speed: 0.55, patrol: 0.6, sight: 300, hear: 650, vault: 900, call: 900, acquire: 0.5, guard: 140, leash: 450,
    W: { range: 280, dmg: 6, rate: 1.6, spread: 0.06, speed: 650, hold: 0.6 }, salvage: [10, 25], respawn: 45 },
};
const tune = JSON.parse(process.env.TUNE || '{}');
for (const k of Object.keys(tune)) if (!(k in T)) throw new Error(`TUNE: unknown key ${k} (known: ${Object.keys(T).join(' ')})`);
Object.assign(T, tune);
const { BETWEEN, LOBBY, DONE_GRACE, JOIN_WINDOW, LATE_JOIN, BOT_LEAD, BOT_ACQUIRE, BOT_SPREAD, BOT_CALM, CALM, HUNT, VS_HUMAN, GATES, GATE_WARN, PADS,
  LAST_BONUS, CRATE_SALVAGE, DMG, SEAL, VAULTS, VAULT_TIME, VAULT_SALVAGE, VAULT_BIAS, BOT_GREED, PEOPLE, COVER, FILL, CRATE_AREA, STYLES, COVER_AT } = T;
const { EXTRACT, PAD_R, BAG, STACK } = S, CALL_ARM = 1;   // CALL_ARM: seconds on an open pad before the lift is called
const asBot = t => t.bot && !PEOPLE;   // does a bot aim at t the way it aims at a bot?
const RAIDERS = +process.env.RAIDERS || 8;   // bots fill each match up to this many raiders
const { SPEED, RAIDER_R, SLOTS, GEAR, BUILDS, RELICS, PERKS } = S, SEARCH_TIME = 1;
// how far you reach: a crate you search, salvage / med kits / relics you scoop up, and gear you can equip (the phone's loot
// card offers gear a little inside GRAB, so its button never offers what the server would refuse)
const SEARCH_R = 44, PICKUP_R = 40, GRAB = 72;   // (and only what you can see: never through a wall)
// gear lives in shared/sim.js: the phone needs it too
const STARTER = S.STARTERS.human;   // the arm pistol and empty slots (a Visitor rig's is the thorn spitter: S.STARTERS)
const starterOf = p => S.STARTERS[p.side] || STARTER, sidearm = v => S.SIDEARMS.includes(v);
// gear you got out with, kept for your next launch: real gear in its own slot, no sidearm. null when there's none
const keepable = kit => { const k = {}; for (const sl of SLOTS) { const v = kit && kit[sl]; if (GEAR[v] && GEAR[v].slot === sl && !sidearm(v)) k[sl] = v; } return Object.keys(k).length ? k : null; };
const LOOT = Object.keys(GEAR).filter(k => !sidearm(k));   // both makes, human and Visitor, in the one bag
const PAID = Object.keys(BUILDS).filter(k => BUILDS[k].cost);   // bots pick from these, free (their side's twin at launch)
const weaponOf = p => p.W || GEAR[p.kit.weapon], armorOf = p => ((GEAR[p.kit.armor] || {}).ar || 0) + S.platingAr(p.plate || 0);   // armor gear plus the rig's own plating
const worth = (p, key) => (key ? GEAR[key].score + ((p.likes && p.likes[key]) || 0) : 0);   // bots each have their own taste in gear
const better = (p, key) => worth(p, key) > worth(p, p.kit[GEAR[key].slot]);
const bagUsed = p => S.bagUsed(p.salvage, p.relics.length), bagRoom = p => S.bagRoom(p.salvage, p.relics.length);
const sizeFor = n => Math.min(4100, 1900 + 250 * Math.max(RAIDERS, n));   // 3900 across for 8 rigs
const COLORS = ['#4da6ff', '#ff5c5c', '#ffd23f', '#c77dff', '#3ddbd9', '#ff9f1c', '#ff6fb5', '#8ce36a', '#e8e0c8'];

// ---------- loading the WebAssembly libraries ----------
let Recast = null, BT = null, Gashapon = null;
async function init() {
  if (BT) return;
  await S.initPhysics();
  const rn = await import('recast-navigation');
  await rn.init();
  Recast = { NavMeshQuery: rn.NavMeshQuery, importNavMesh: rn.importNavMesh, ...(await import('@recast-navigation/generators')) };
  globalThis.window ??= globalThis;   // the behavior tree's id helper looks for window.crypto
  BT = await import('phaser4-rex-plugins/plugins/logic/behaviortree/index.js');
  // rex's gashapon draws crate loot from a shuffled bag. It imports Phaser for one helper, and Phaser can't
  // load on a server, so bundle it with a stand-in for that helper (shared/phaser-shim.js)
  const out = require('esbuild').buildSync({ entryPoints: [require.resolve('phaser4-rex-plugins/plugins/gashapon.js')], bundle: true, write: false,
    format: 'cjs', platform: 'node', alias: { phaser: require.resolve('./shared/phaser-shim.js') }, logLevel: 'silent' });
  const mod = { exports: {} }; new Function('module', 'exports', 'require', out.outputFiles[0].text)(mod, mod.exports, require);
  Gashapon = mod.exports.default;
}
// a small seeded random number generator (mulberry32): every random choice in a match comes from it,
// so the same seed replays the same match (the balance tool, and "a bot got stuck" reports)
const seeded = seed => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

// the navigation mesh's settings (navworker.js builds with the same ones)
const NAV = { cs: 6, ch: 2, walkableRadius: 2 /* cells: 12 units, just over a drone's radius (10) */, walkableHeight: 5, walkableClimb: 1, walkableSlopeAngle: 45,
  maxEdgeLen: 200, maxSimplificationError: 1.3, minRegionArea: 4, mergeRegionArea: 20, maxVertsPerPoly: 6, detailSampleDist: 6, detailSampleMaxError: 1 };
// buildNav: (pos, idx, NAV) => Promise<Uint8Array>, a navigation mesh built off this thread (navworker.js); without it the mesh is built here
function createMatch({ onWalls = () => {}, seed = (Math.random() * 2 ** 32) >>> 0, withSeal = true, buildNav = null } = {}) {   // withSeal: false, a city with no sentries (the rules tests)
  let random = seeded(seed), matchSeed = seed, lootBag = null;
  let nextItem = 1;
  // loot lands on open ground: anything that would fall inside a wall is moved just clear of it
  const addItem = (x, y, k, v) => { const s = inWall(x, y, 12) ? freeSpot(x, y, 12, size / 2) : { x, y }; items.push({ id: nextItem++, x: s.x, y: s.y, k, v }); };
  let players = {}, bullets = [], items = [], crates = [], walls = [], pads = [], sentries = [];
  let noise = [];   // recent gunshots ({x, y, t, who}): bots hear them
  let matches = [];   // how each match's loot went (for the play log): queued at its end, taken by the server
  let lives = [];
  let calls = [];   // how each called lift went (see updateCalls), for the server's log and the balance tool (drained there)   // how each person's life in the field went, for the server's log (drained there)
  let districtsOf = [];   // the city's district centres ({x, y, k}); a point belongs to the nearest
  const districtAt = pt => districtsOf.length ? districtsOf.reduce((m, c) => (dist(c, pt) < dist(m, pt) ? c : m)).k : '';
  let nextId = 1, time = 0, phase = 'lobby', overT = 0, lobbyT = 0, tick = 0, size = sizeFor(1), matchNo = 0;
  let events = [], feed = [], doneT = null;
  const rand = (a, b) => a + random() * (b - a);
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const pick = a => a[Math.floor(random() * a.length)];
  const lerp = (a, b, t) => a + (b - a) * t;
  const say = text => feed.push({ text, t: time, match: matchNo });

  // ---------- the city: districts, each built from its own pieces ----------
  // pieces (k): gutted blocks (b), brick walls (w), burnt-out cars (c), sandbags (s), tank hulks (t) and chain-link
  // fences (f: they stop a drone but not a shot or a look). The city is split into districts, each with its own mix,
  // so different parts of the map fight differently:
  //   downtown  big blocks with cars in the streets: long lanes, corners to peek round
  //   ruins     gutted shells you can walk into and L-shaped corners: close quarters
  //   yard      an old checkpoint: sandbag bunkers, tank hulks, fences you can see and shoot through but not cross
  //   plaza     wide open with scattered wrecks: dangerous to cross
  const DISTRICTS = {
    downtown: { b: 5, c: 2, w: 1, corner: 1, shell: 0.5 },
    ruins:    { shell: 4, corner: 3, w: 2, b: 1, c: 1 },
    yard:     { bunker: 3, fence: 2.5, t: 2, c: 1.5, w: 1 },
    plaza:    { c: 2, bunker: 2, w: 1.5, t: 1.5, corner: 1 },
  };
  const COVER_BY = { downtown: ['w', 'c'], ruins: ['w', 'c'], yard: ['s', 't'], plaza: ['s', 'c'] };   // what fills an open line in each
  function makeWalls(half) {
    const out = [], lim = half - 60;
    const fits = (x, y, w, h, gap) => !out.some(o => x < o.x + o.w + gap && x + w + gap > o.x && y < o.y + o.h + gap && y + h + gap > o.y);
    const inside = r => r.x > -lim && r.y > -lim && r.x + r.w < lim && r.y + r.h < lim;
    // districts: a few centres; every point belongs to the nearest. Every kind shows up at least once
    // a big city gets a second downtown and a second ruins; centres are spread on a jittered grid so districts come out much the same size
    const kinds = half > 1700 ? ['downtown', 'downtown', 'ruins', 'ruins', 'yard', 'plaza'] : ['downtown', 'ruins', 'yard', 'plaza'];
    for (let i = kinds.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [kinds[i], kinds[j]] = [kinds[j], kinds[i]]; }
    const cols = kinds.length > 4 ? 3 : 2, cell = (2 * lim) / cols, rows = Math.ceil(kinds.length / cols), cellY = (2 * lim) / rows;
    const centres = kinds.map((k, i) => ({ x: -lim + cell * ((i % cols) + rand(0.25, 0.75)), y: -lim + cellY * (Math.floor(i / cols) + rand(0.25, 0.75)), k }));
    const districtAt = (x, y) => centres.reduce((m, c) => (Math.hypot(c.x - x, c.y - y) < Math.hypot(m.x - x, m.y - y) ? c : m)).k;
    districtsOf = centres;   // kept, so the play log can say where things happen
    const weighted = o => { let r = random() * Object.values(o).reduce((s, v) => s + v, 0); for (const [k, v] of Object.entries(o)) if ((r -= v) < 0) return k; return Object.keys(o)[0]; };
    const flip = (vert, L, T) => (vert ? [T, L] : [L, T]);
    // a piece at (x, y): one or more rects, laid out from there
    const piece = (kind, x, y) => {
      const v = random() < 0.5;
      switch (kind) {
        case 'b': return [{ x, y, w: rand(110, 240), h: rand(90, 200), k: 'b' }];
        case 'w': { const [w, h] = flip(v, rand(140, 320), 26); return [{ x, y, w, h, k: 'w' }]; }
        case 'c': { const [w, h] = flip(random() < 0.4, 54, 30); return [{ x, y, w, h, k: 'c' }]; }
        case 't': { const [w, h] = flip(v, 96, 56); return [{ x, y, w, h, k: 't' }]; }
        case 'corner': {   // two brick walls meeting at a corner, open toward a random side
          const L1 = rand(90, 150), L2 = rand(90, 150), T = 24, sx = random() < 0.5, sy = random() < 0.5;
          return [{ x, y: sy ? y : y + L2 - T, w: L1, h: T, k: 'w' }, { x: sx ? x : x + L1 - T, y, w: T, h: L2, k: 'w' }];
        }
        case 'shell': {   // a gutted building: four brick walls round an empty floor, with doorways
          const W = rand(150, 230), H = rand(140, 210), T = 22, door = 48, out = [];
          const side = (horiz, x0, y0, len) => {   // a wall with a doorway somewhere along it (or a whole gap knocked out)
            if (random() < 0.25) { const g = rand(0.3, 0.7) * len; out.push(horiz ? { x: x0, y: y0, w: g - door / 2, h: T } : { x: x0, y: y0, w: T, h: g - door / 2 }); return; }
            const d = rand(T + 10, len - T - 10 - door);
            out.push(horiz ? { x: x0, y: y0, w: d, h: T } : { x: x0, y: y0, w: T, h: d });
            out.push(horiz ? { x: x0 + d + door, y: y0, w: len - d - door, h: T } : { x: x0, y: y0 + d + door, w: T, h: len - d - door });
          };
          side(true, x, y, W); side(true, x, y + H - T, W); side(false, x, y + T, H - 2 * T); side(false, x + W - T, y + T, H - 2 * T);
          return out.filter(r => r.w > 8 && r.h > 8).map(r => ({ ...r, k: 'w' }));
        }
        case 'bunker': {   // sandbags in a U, open one way: cover from three sides
          const S = rand(70, 100), T = 18, open = Math.floor(random() * 4), sides = [
            { x, y, w: S, h: T }, { x, y: y + S - T, w: S, h: T }, { x, y: y + T, w: T, h: S - 2 * T }, { x: x + S - T, y: y + T, w: T, h: S - 2 * T }];
          sides.splice(open, 1); return sides.map(r => ({ ...r, k: 's' }));
        }
        case 'fence': {   // a long chain-link run, with a gap somewhere to get through
          const L = rand(180, 320), gap = 50, at = rand(30, L - 30 - gap), T = 10;
          return [[0, at], [at + gap, L - at - gap]].filter(([, l]) => l > 20).map(([o, l]) => (v ? { x, y: y + o, w: T, h: l } : { x: x + o, y, w: l, h: T })).map(r => ({ ...r, k: 'f' }));
        }
      }
    };
    const GAP = { b: 90, w: 80, c: 60, t: 70, s: 60, f: 60 };
    const place = rs => {
      rs = rs.map(r => ({ x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.w), h: Math.round(r.h), k: r.k }));
      if (!rs.every(inside) || !rs.every(r => fits(r.x, r.y, r.w, r.h, GAP[r.k]))) return false;
      out.push(...rs); return true;
    };
    // fill to about FILL of the map (by each piece's footprint, a shell's floor included), a plaza far less
    const want = FILL * (2 * lim) * (2 * lim);
    for (let tries = 0, area = 0; area < want && tries < 12000; tries++) {
      const x = rand(-lim, lim - 120), y = rand(-lim, lim - 120), d = districtAt(x, y);
      if (d === 'plaza' && random() < 0.6) continue;   // a plaza stays open
      const rs = piece(weighted(DISTRICTS[d]), x, y);
      if (!place(rs)) continue;
      const x0 = Math.min(...rs.map(r => r.x)), y0 = Math.min(...rs.map(r => r.y));
      area += Math.max(7000, (Math.max(...rs.map(r => r.x + r.w)) - x0) * (Math.max(...rs.map(r => r.y + r.h)) - y0));   // a small piece counts as a medium one: no carpet of wrecks
    }
    // cover: from open ground, a line of sight that runs past COVER[0] gets something across it, somewhere along
    // the way (what fits the district), so most fights have something to duck behind; COVER[1] caps the pieces per 1000x1000
    const solid = (x, y) => out.some(o => o.k !== 'f' && x > o.x && x < o.x + o.w && y > o.y && y < o.y + o.h);
    const [run, per] = COVER, cap = out.length + Math.round(per * (2 * half) * (2 * half) / 1e6);
    for (let tries = 0; out.length < cap && tries < 4000; tries++) {
      const x0 = rand(-lim, lim), y0 = rand(-lim, lim), a = rand(0, Math.PI * 2), dx = Math.cos(a), dy = Math.sin(a);
      if (solid(x0, y0)) continue;
      let d = 0; while (d < run && !solid(x0 + dx * d, y0 + dy * d) && Math.abs(x0 + dx * d) < lim && Math.abs(y0 + dy * d) < lim) d += 10;
      if (d < run) continue;   // this line is already broken (or runs off the map)
      const at = rand(run * 0.35, run * 0.75), cx = x0 + dx * at, cy = y0 + dy * at, across = Math.abs(dx) > Math.abs(dy);   // across: the piece stands up and down
      const k = random() < 0.65 ? COVER_BY[districtAt(cx, cy)][0] : COVER_BY[districtAt(cx, cy)][1];
      const [w, h] = k === 'c' ? (across ? [30, 54] : [54, 30]) : k === 't' ? (across ? [56, 96] : [96, 56]) : k === 's' ? (across ? [18, rand(60, 100)] : [rand(60, 100), 18])
        : (across ? [26, rand(90, 160)] : [rand(90, 160), 26]);
      const r = { x: Math.round(cx - w / 2), y: Math.round(cy - h / 2), w: Math.round(w), h: Math.round(h), k };
      if (inside(r) && fits(r.x, r.y, r.w, r.h, 55)) out.push(r);
    }
    return out;
  }
  const inWall = (x, y, pad = 0) => walls.some(w => x > w.x - pad && x < w.x + w.w + pad && y > w.y - pad && y < w.y + w.h + pad);
  const inSolid = (x, y, pad = 0) => walls.some(w => !S.seeThrough(w) && x > w.x - pad && x < w.x + w.w + pad && y > w.y - pad && y < w.y + w.h + pad);   // what stops a shot
  // ---------- collision (Rapier) and navigation (Recast), rebuilt for each new city ----------
  let phys = null, nav = null, navMesh = null, building = null;   // building: a new city waiting for its navigation mesh
  const blocked = (a, b) => S.lineBlocked(phys, a, b);   // can a see b, or is a wall in the way?
  // the navigation mesh's input: the city as 3D boxes standing on a floor (map x, y is Recast's x, z)
  function navGeometry() {
    const half = Math.max(size / 2, ...walls.map(w => Math.max(Math.abs(w.x), Math.abs(w.y), Math.abs(w.x + w.w), Math.abs(w.y + w.h))));
    const pos = [], idx = [], H = 40;
    pos.push(-half, 0, -half, half, 0, -half, half, 0, half, -half, 0, half); idx.push(0, 2, 1, 0, 3, 2);
    for (const w of walls) {
      const x0 = w.x, z0 = w.y, x1 = w.x + w.w, z1 = w.y + w.h, b = pos.length / 3;
      pos.push(x0, 0, z0, x1, 0, z0, x1, 0, z1, x0, 0, z1, x0, H, z0, x1, H, z0, x1, H, z1, x0, H, z1);
      idx.push(b + 4, b + 6, b + 5, b + 4, b + 7, b + 6, b, b + 1, b + 5, b, b + 5, b + 4, b + 1, b + 2, b + 6, b + 1, b + 6, b + 5,
        b + 2, b + 3, b + 7, b + 2, b + 7, b + 6, b + 3, b, b + 4, b + 3, b + 4, b + 7);
    }
    return { pos, idx };
  }
  // bytes: the mesh already built (exported) by a worker; without them it's built here (about 100 ms for a city)
  function buildWorld(bytes) {
    if (phys) phys.world.free();
    phys = S.makeWorld(walls);
    for (const p of [...Object.values(players), ...sentries]) p.col = p.state === 'in' ? S.addDrone(phys, p.x, p.y, p) : null;
    if (nav) { nav.destroy(); navMesh.destroy(); }
    if (bytes) navMesh = Recast.importNavMesh(bytes).navMesh;
    else {
      const { pos, idx } = navGeometry(), r = Recast.generateSoloNavMesh(pos, idx, NAV);
      if (!r.success) throw new Error('navmesh: ' + r.error);
      navMesh = r.navMesh;
    }
    nav = new Recast.NavMeshQuery(navMesh);
  }
  // the corners of a walkable path from a to b (empty if there's none)
  function pathTo(a, b) {
    const r = nav.computePath({ x: a.x, y: 0, z: a.y }, { x: b.x, y: 0, z: b.y }, { halfExtents: { x: 80, y: 10, z: 80 } });
    return r.success ? r.path.map(c => ({ x: c.x, y: c.z })) : [];
  }
  function dropDrone(p) { if (p.col) { S.removeDrone(phys, p.col); p.col = null; } }
  // a spot near (x, y) clear of walls by pad, inside the map
  function freeSpot(x, y, pad, half) {
    for (let i = 0; i < 60; i++) {
      const s = 20 + i * 8, px = clamp(x + rand(-s, s), -half + pad, half - pad), py = clamp(y + rand(-s, s), -half + pad, half - pad);
      if (!inWall(px, py, pad)) return { x: px, y: py };
    }
    // still nothing (a crowded corner of the city): the nearest clear point on a grid over the whole map
    let best = null, bd = Infinity;
    for (let gx = -half + pad; gx <= half - pad; gx += 24) for (let gy = -half + pad; gy <= half - pad; gy += 24) {
      const d = Math.hypot(gx - x, gy - y);
      if (d < bd && !inWall(gx, gy, pad)) { bd = d; best = { x: gx, y: gy }; }
    }
    return best || { x: 0, y: 0 };
  }


  // ---------- raiders ----------
  const BOT_NAMES = ['Rook', 'Vex', 'Kade', 'Juno', 'Pike', 'Moss', 'Wren', 'Sable', 'Ash', 'Ixil', 'Oro', 'Thessa', 'Quill', 'Ume'];
  const humans = () => Object.values(players).filter(p => !p.bot);
  const raiders = () => Object.values(players).filter(p => p.state === 'in');
  const seal = () => sentries.filter(s => s.state === 'in');   // the Seal's sentries still up
  const foes = () => [...raiders(), ...seal()];   // everything a shot can be aimed at
  // a person's name, build and side come with their join (opts), so a drone that drops straight in launches as picked
  // join: the person's opening messages ([type, data] pairs, already checked), applied before they're placed
  function addPlayer(name, bot, join = []) {
    const used = new Set(Object.values(players).map(p => p.color));
    const p = { id: nextId++, name, bot, color: COLORS.find(c => !used.has(c)) || pick(COLORS), kills: 0, place: 0, wins: 0,
      x: 0, y: 0, dx: 0, dy: 0, hp: 100, ar: 0, kit: { ...STARTER }, build: bot ? pick(PAID) : 'scavenger', side: bot && random() < 0.5 ? 'visitor' : 'human', state: 'spec', aim: 0, aimA: null, trig: false, pull: false, cool: 0, acq: 0, tgt: null, hurtT: -9, hitT: -9 };
    if (bot && LORE_SIDES[name]) p.side = LORE_SIDES[name];   // Kade and Juno fly as humans, Ixil and Thessa as Visitors
    if (bot) Object.assign(p, { mind: new BT.Blackboard(), strafe: 1, think: 0, likes: Object.fromEntries(Object.keys(GEAR).map(k => [k, rand(0, 1.5)])) });
    players[p.id] = p;
    for (const [type, d] of join) input(p, type, d);
    // people play together, and play at once: during most of a match you drop straight in (early on a bot makes
    // room; later you're one drone more). Only near the end do you wait for the next launch,
    // and if only bots are left in it then, a new one starts right away.
    if (!bot && phase === 'live') {
      if (time < JOIN_WINDOW) { syncBots(); deploy(p); }
      else if (time < LATE_JOIN) deploy(p);
      else if (!humans().some(h => h !== p && h.state === 'in')) startLobby();
    }
    return p;
  }
  // bots fill the match up to RAIDERS, leaving as real players arrive
  function syncBots() {
    const bots = Object.values(players).filter(p => p.bot), want = Math.max(0, RAIDERS - humans().length);
    for (let i = bots.length; i < want; i++) {
      const taken = new Set(Object.values(players).map(p => p.name));
      addPlayer(BOT_NAMES.find(n => !taken.has(n)) || 'Bot', true);
    }
    // bots make room for people between matches, or early in one (never out of a fight in progress)
    const spare = bots.filter(b => b.state !== 'in' || phase !== 'live' || time < JOIN_WINDOW).sort((a, b) => (a.state === 'in') - (b.state === 'in'));
    for (const b of spare.slice(0, Math.max(0, bots.length - want))) { dropDrone(b); delete players[b.id]; }
  }
  // drop in somewhere in the city, as far as possible from everyone else, with your build
  function deploy(p) {
    const half = size / 2, lim = half * 0.85, others = raiders().filter(o => o !== p);
    let best = null, bestD = -1;
    for (let i = 0; i < 40; i++) {
      const s = freeSpot(rand(-lim, lim), rand(-lim, lim), 20, half);
      const seen = seal().some(t => dist(t, s) < SEAL.sight + 150);   // never in a sentry's sights: a launch shouldn't end before you can move
      const d = Math.min(9999, ...others.map(o => dist(o, s))) - (seen ? 1e5 : 0);
      if (d > bestD) { bestD = d; best = s; }
    }
    if (p.bot) {
      const ws = Object.entries(STYLES); let r = random() * ws.reduce((t, [, st]) => t + st.w, 0);
      p.style = ws.find(([, st]) => (r -= st.w) < 0)?.[0] || ws[0][0];
      const st = STYLES[p.style];
      p.calm = rand(...BOT_CALM) * st.calm; p.greed = rand(...BOT_GREED) * (st.greed || 1); p.leave = rand(35, 60);
      Object.assign(p, { seen: null, hold: null, cover: null, camp: null });
    }   // leave: how long before the gates close it heads out
    // your build's kit, with the gear you got out with last time in place of it (carried in: it's lost if you go down,
    // and the build costs nothing, only its trait counts)
    const bid = BUILDS[p.build] ? S.buildFor(p.build, p.side) : '';   // your side's version of the build you picked
    if (bid) p.build = bid;
    const kit = { ...(BUILDS[bid] ? BUILDS[bid].kit : starterOf(p)) }, carried = p.bot ? null : keepable(p.carry);
    if (carried) Object.assign(kit, carried);
    p.carry = null;
    if (!p.bot) events.push(['l', p.id, p.build, carried ? 1 : 0]);   // launched with this build: the phone pays for it (nothing when carrying in)
    Object.assign(p, best, { kit, lx: best.x, ly: best.y, hp: 100, ar: 0, stimT: 0, stimCd: 0, offer: null, state: 'in', place: 0, kills: 0, salvage: 0, relics: [], ext: 0, banked: 0, bankedRelics: 0, bounty: 0, alone: false,
      cool: 0, acq: 0, tgt: null, foe: null, goal: null, path: null, hurtT: -9, hitT: -9, aimA: null, trig: false, pull: false, killer: '', killerId: 0 });
    p.ar = armorOf(p);
    p.log = { t0: time, carried: carried ? SLOTS.map(sl => carried[sl]).filter(Boolean).join('+') : '', shots: 0, hits: 0, dealt: 0, taken: 0, crates: 0, equips: 0, walked: 0, seen: null, low: 100, people: humans().length, rigs: raiders().length,
      vaults: 0, full: null, spilled: 0, looted: 0, sealTaken: 0, sentries: 0, called: 0, held: 0 };
    dropDrone(p); if (phys) p.col = S.addDrone(phys, p.x, p.y, p);
  }
  // shred: armor takes that many times the damage (a Visitor gun that tears armor). Returns the damage done
  function damageRaider(p, d, src, shred = 1) {
    if (p.state !== 'in') return 0;
    const soak = Math.min(p.ar / shred, d); p.ar -= soak * shred; p.hp -= d - soak;
    if (p.log) { p.log.taken += d; p.log.low = Math.min(p.log.low, Math.max(0, p.hp)); if (src && src.sentry) p.log.sealTaken += d; }
    if (src && src.log && src !== p) { src.log.dealt += d; src.log.hits++; }
    if (p.holding) { p.holding.hits++; p.holding.firstHit ??= +(time - p.holding.t).toFixed(1); }   // shot while holding a called pad
    p.hurtT = p.hitT = time;   // (hitT: the white flash; a hit doesn't stop a called lift: hold the pad)
    if (S.does(p.kit.gadget) === 'stim' && p.stimCd <= 0) { p.stimT = 2.5; p.stimCd = 12; }
    if (p.bot && src && src.state === 'in') { p.tgt = p.tgt || src; p.foe = p.foe || src; }   // shoot back
    if (p.hp <= 0) killRaider(p, src);
    return d;
  }
  const filled = p => { if (p.log && p.log.full === null && bagUsed(p) >= BAG) p.log.full = +(time - p.log.t0).toFixed(1); };   // when the bag first filled
  // a shot or blast landing on r: a rig, or one of the Seal's sentries
  const hurt = (r, d, src, shred) => (r.sentry ? damageSentry(r, d, src) : damageRaider(r, d, src, shred));
  // drain: the shooter heals a share of the damage its shot did (some Visitor guns)
  const drainTo = (src, b, d) => { if (src && b.drain && src.state === 'in' && src.hp < 100) src.hp = Math.min(100, src.hp + d * b.drain); };
  // a rig's life in the field is over: a record for the server's log (people only; nothing about who they are but a
  // random id) and the balance tool (everyone)
  function endLife(p, outcome, by = '', src = null) {
    const l = p.log; if (!l) return; p.log = null;
    lives.push({ bot: !!p.bot, anon: p.anon || '', outcome, by, place: p.place, of: l.rigs, people: l.people, build: p.build, carried: l.carried, weapon: p.kit.weapon, armor: p.kit.armor, gadget: p.kit.gadget,
      plate: p.plate || 0, archive: (p.have || []).length, joined: +l.t0.toFixed(1), life: +(time - l.t0).toFixed(1), kills: p.kills, salvage: p.salvage, relics: p.relics.length,   // carried: banked unless downed
      shots: l.shots, hits: l.hits, dealt: Math.round(l.dealt), taken: Math.round(l.taken), low: Math.round(l.low), crates: l.crates, equips: l.equips, walked: Math.round(l.walked),
      seen: l.seen === null ? null : +l.seen.toFixed(1), match: matchNo,
      firstCrate: l.firstCrate ?? null, firstEquip: l.firstEquip ?? null, vaults: l.vaults, full: l.full, spilled: l.spilled, looted: l.looted,   // full: when the bag filled
      sealTaken: Math.round(l.sealTaken), sentries: l.sentries, called: l.called, held: +l.held.toFixed(1),   // called, held: lifts it called, seconds it held a called pad
      pocket: outcome === 'down' ? (p.relics.length ? 'relic' : Math.min(STACK, p.salvage)) : null,   // what the safe pocket kept
      where: districtAt(p), gates: Math.round(gatesLeft()),   // gates: seconds to spare
      foeGun: src ? (src.sentry ? 'seal' : src.kit.weapon) : '', range: src ? Math.round(dist(src, p)) : null, foeHp: src ? Math.round(src.hp + src.ar) : null });
  }
  function killRaider(p, src) {
    if (p.holding) p.holding.downed++;
    const by = src ? src.name : 'THE GATES';
    p.place = raiders().length;   // 1 + how many are still standing after you
    endLife(p, 'down', src ? (src.sentry ? 'seal' : src.bot ? 'bot' : 'person') : 'gates', src);
    // the safe pocket: one slot of the bag is kept (a relic if it carries one, else a stack of salvage), to the stash
    const keptR = p.relics.slice(0, 1), keptS = keptR.length ? 0 : Math.min(STACK, p.salvage);
    p.relics = p.relics.slice(keptR.length); p.salvage -= keptS;
    if (keptR.length || keptS) events.push(['k', p.id, keptS, keptR]);
    for (const sl of SLOTS) if (p.kit[sl] && !sidearm(p.kit[sl])) addItem(p.x + rand(-34, 34), p.y + rand(-34, 34), 'g', p.kit[sl]);   // your gear spills out
    addItem(p.x, p.y, 'm', 40);
    if (p.salvage > 0) addItem(p.x + rand(-20, 20), p.y + rand(-20, 20), 's', p.salvage);   // and the salvage it carried
    for (const r of p.relics) addItem(p.x + rand(-24, 24), p.y + rand(-24, 24), 'r', r);   // and its relics
    p.salvage = 0; p.relics = [];
    events.push(['x', p.x | 0, p.y | 0, src ? src.id : 0, p.id]);
    say(`${by} DOWNED ${p.name}`);
    if (src && !src.sentry) { src.kills++; src.bounty += S.KILL_BOUNTY; events.push(['p', src.id, `+${S.KILL_BOUNTY} BOUNTY`, '#e8b830']); }
    Object.assign(p, { state: 'dead', killer: by, killerId: src && !src.sentry ? src.id : 0, ar: 0, hp: 0, trig: false, pull: false });
    dropDrone(p);
  }

  // a frag shell going off at (x, y): everyone within its radius who isn't behind a wall is hurt, less toward the
  // edge; never the one who fired it
  function blast(b, x, y, src) {
    events.push(['B', x | 0, y | 0, b.blast, b.own.id]);
    for (const r of foes()) {
      const d = Math.hypot(r.x - x, r.y - y);
      if (r === b.own || d > b.blast + RAIDER_R || blocked({ x, y }, r)) continue;
      events.push(['h', r.x | 0, r.y | 0, b.own.id, r.id]);
      hurt(r, b.dmg * (1 - 0.5 * Math.min(1, d / b.blast)) * (1 - ((GEAR[r.kit.armor] || {}).blastproof || 0)), src);   // (a reef carapace shrugs some off)
    }
  }
  // a fresh relic out of a vault: usually one this person is still missing, so a collection doesn't stall on the last few
  function relicFor(p) {
    const missing = p.have ? RELICS.filter(r => !p.have.includes(r) && !p.relics.includes(r)) : [];
    return missing.length && random() < VAULT_BIAS ? pick(missing) : pick(RELICS);
  }
  // a few of the crates are vaults, spread out: each as far as it can be from the others
  function pickVaults(half) {
    const n = Math.min(crates.length, half > 2000 ? VAULTS[1] : VAULTS[0]);
    if (!n) return;
    const vs = [pick(crates)];
    while (vs.length < n) vs.push(crates.filter(c => !vs.includes(c)).sort((a, b) => Math.min(...vs.map(v => dist(v, b))) - Math.min(...vs.map(v => dist(v, a))))[0]);
    for (const v of vs) v.vault = true;
  }

  // ---------- the gates: when they close, every pad shuts and anyone still in the city goes down ----------
  const gatesLeft = () => Math.max(0, GATES - time);
  function closeGates() {
    say('THE GATES ARE CLOSED');
    for (const d of pads) { d.open = false; endCall(d, []); }
    const left = raiders(), place = left.length;
    for (const p of left) killRaider(p, null);
    for (const p of left) p.place = Math.max(2, place);   // everyone caught out ties (and caught is never a win, even alone)
  }
  // the point pulled in to at least pad inside the map
  function inside(pt, pad) {
    const half = size / 2 - pad;
    return { x: clamp(pt.x, -half, half), y: clamp(pt.y, -half, half) };
  }

  // ---------- a new match: fresh ruins and crates, everyone drops in ----------
  function newMatch(offThread = false) {   // offThread: with buildNav, the mesh is built elsewhere (only from update(): a caller outside gets its city at once)
    matchNo++;
    matchSeed = (seed + Math.imul(matchNo - 1, 0x9e3779b9)) >>> 0; random = seeded(matchSeed);   // each match has its own seed (the first uses the room's seed as is, so SEED=<a logged seed> replays that match)
    // crate gear comes from a shuffled bag (rex gashapon): every piece turns up before any repeats
    lootBag = new Gashapon({ mode: 'shuffle', reload: true, items: Object.fromEntries(LOOT.map(k => [k, 2])), rnd: { frac: () => random() } });
    size = sizeFor(Object.keys(players).length);
    const half = size / 2;
    sentries = [];   // (the old city's sentries go with its physics world)
    walls = makeWalls(half);
    if (offThread && buildNav) {   // the mesh is built on another thread; update() finishes the match on the step after it's back,
      const b = building = { bytes: null, failed: false };   // so a new city doesn't stall every other room on this server
      const { pos, idx } = navGeometry();
      b.done = buildNav(pos, idx, NAV).then(bytes => { b.bytes = bytes; }, err => { console.error('navmesh worker:', err.message || err); b.failed = true; });
      return;
    }
    finishMatch(null);
  }
  // a new city with its mesh built off this thread, ready when the promise is (for a room that's just opening: no steps yet)
  async function newMatchOffThread() {
    newMatch(true);
    if (!building) return;
    await building.done;
    const b = building; if (!b) return;   // (disposed meanwhile)
    building = null; finishMatch(b.bytes);
  }
  function finishMatch(bytes) {
    const half = size / 2;
    buildWorld(bytes);
    crates = [];
    const nC = Math.round((half * half) / CRATE_AREA), solid = walls.filter(w => !S.seeThrough(w)), bs = [...solid, ...walls.filter(w => w.k === 'b')];   // crates stand against anything solid, most often a block
    for (let i = 0; i < nC * 6 && crates.length < nC; i++) {
      const b = pick(bs), side = Math.floor(rand(0, 4));
      const c = b ? [{ x: b.x + rand(0, b.w), y: b.y - 20 }, { x: b.x + rand(0, b.w), y: b.y + b.h + 20 }, { x: b.x - 20, y: b.y + rand(0, b.h) }, { x: b.x + b.w + 20, y: b.y + rand(0, b.h) }][side]
                   : { x: rand(-half, half), y: rand(-half, half) };
      if (inWall(c.x, c.y, 14) || Math.abs(c.x) > half - 30 || Math.abs(c.y) > half - 30 || crates.some(o => dist(o, c) < 100)) continue;
      crates.push({ x: c.x, y: c.y, open: false, t: 0, claim: 0, claimT: 0 });
    }
    pickVaults(half);
    const nS = withSeal ? Math.round(size * size / 1e6 * SEAL.per) : 0;
    for (let i = 0; i < nS; i++) sentries.push(makeSentry(i, half));   // (each takes a post: vaults first, then crates spread out)
    bullets = []; items = []; pads = []; noise = []; time = 0; phase = 'live'; overT = 0; doneT = null;
    onWalls(walls, districtsOf);   // (the districts: each phone paints its ground to match)
    for (const p of Object.values(players)) if (!p.dropped) deploy(p);   // a phone that's dropped (server.js) sits this one out: no rig without a phone
  }
  // matchmaking: nobody's in the field; everyone drops in when the countdown ends
  function startLobby() {
    phase = 'lobby'; lobbyT = 0; doneT = null;
    for (const p of Object.values(players)) { if (p.state === 'in') dropDrone(p); p.state = 'spec'; if (p.bot) p.build = pick(PAID); }
    syncBots();   // bots that stayed for the last match make room for the people waiting
  }
  // a drone leaves the city with what it carries
  function extract(p, bonus = 0) {
    p.salvage += bonus; p.banked = p.salvage; p.bankedRelics = p.relics.length;
    if (!p.place) p.place = raiders().length;
    if (p.place === 1) p.wins++;
    p.carry = keepable(p.kit);   // the gear you got out with is yours for the next launch
    events.push(['e', p.id, p.banked, p.relics, p.carry]);
    endLife(p, p.place === 1 ? 'won' : 'out');   // the relics by name, for the phone's archive
    say(`${p.name} EXTRACTED${p.banked ? ' WITH ' + p.banked + ' SALVAGE' : ''}`);
    leaveField(p);
  }
  function leaveField(p) { Object.assign(p, { state: 'out', ext: 0, trig: false, pull: false }); dropDrone(p); }
  // the pads for this point in the match: announce, then open, each inside the circle that will be safe
  function updatePads() {
    PADS.forEach(([at, open], i) => {
      if (!pads[i] && time >= at) {
        // anywhere in the inner city, away from the pads already there
        const lim = size / 2 * 0.75; let spot = null;
        for (let k = 0; k < 20 && !spot; k++) { const s = freeSpot(rand(-lim, lim), rand(-lim, lim), PAD_R, size / 2); if (pads.every(d => !d || dist(d, s) > size * 0.3) || k === 19) spot = s; }
        pads[i] = { ...spot, open: false, at: open, call: null, shut: false, cool: 0 };
        say(`EXTRACTION PAD OPENS IN ${open - at}`);
      }
      if (pads[i] && !pads[i].open && time >= open) { pads[i].open = true; say('EXTRACTION PAD OPEN'); }
    });
  }
  // the lift: a rig on an open pad calls it (everyone is told, and the Seal hears it), and every rig still on the pad
  // EXTRACT seconds later leaves with what it carries. Too close to the gates for a lift to come, a pad shuts
  // Each call is also a record (calls, for the play log and the balance tool): who held the pad, whether anyone shot
  // them there (hits), who went down on it, whether a sentry got there, and who rode the lift out
  function updateCalls(rs) {
    for (const p of rs) { p.ext = 0; p.holding = null; }
    for (const d of pads) {
      if (!d || !d.open) continue;
      const on = rs.filter(p => p.state === 'in' && dist(p, d) < PAD_R);
      if (!d.call) {
        if (gatesLeft() < EXTRACT + 0.5) { d.open = false; d.shut = true; continue; }
        d.arm = on.length ? (d.arm || 0) + DT : 0;   // a rig has to stand on it a moment: walking across doesn't call it
        if (on.length && d.arm >= CALL_ARM && time >= (d.cool || 0)) {
          d.call = { t: time, n: 0, held: new Set(), hits: 0, downed: 0, seal: null, firstHit: null };
          say(`${on[0].name} CALLED THE LIFT`); if (on[0].log) on[0].log.called++;
        }
      }
      if (!d.call) continue;
      const c = d.call, left = time - c.t;
      if (left >= c.n) { c.n++; noise.push({ x: d.x, y: d.y, t: time, who: on[0] || null, loud: SEAL.call }); }   // the Seal hears it, every second
      for (const p of on) { p.ext = left; p.holding = c; c.held.add(p); if (p.log) p.log.held += DT; }
      if (c.seal === null && seal().some(q => dist(q, d) < SEAL.W.range)) c.seal = +left.toFixed(1);   // a sentry in range of the pad
      if (left >= EXTRACT) { for (const p of on) extract(p); endCall(d, on); d.cool = time + 3; d.arm = 0; }
    }
  }
  function endCall(d, rode) {
    const c = d.call; d.call = null; if (!c) return;
    const held = [...c.held];
    calls.push({ match: matchNo, callT: +c.t.toFixed(1), held: held.length, people: held.filter(p => !p.bot).length, rode: rode.length, peopleRode: rode.filter(p => !p.bot).length,
      hits: c.hits, firstHit: c.firstHit, downed: c.downed, seal: c.seal, gaveUp: held.filter(p => p.state === 'in' && !rode.includes(p)).length, gates: !rode.length && gatesLeft() <= 0 });
  }
  function endMatch(winner) {
    phase = 'over'; overT = 0;
    // was the loot found? crates opened (by people), and the gear still lying in the city
    const opened = crates.filter(c => c.open);
    matches.push({ match: matchNo, length: +time.toFixed(1), size, rigs: Object.values(players).filter(p => p.log && p.log.t0 <= time).length, people: humans().length,
      crates: crates.length, opened: opened.length, byPeople: opened.filter(c => c.by && !c.by.bot).length, vaults: crates.filter(c => c.vault).length,
      vaultsOpened: opened.filter(c => c.vault).length, gearLeft: items.filter(it => it.k === 'g').length });
    if (winner) { winner.place = 1; say(`${winner.name} IS THE LAST RIG STANDING`); extract(winner, LAST_BONUS); }
    // no last drone (every person is out): the bots still standing leave the field together, tied, so the
    // results don't change under you while they keep fighting
    const left = raiders();
    for (const p of left) { p.place = left.length; endLife(p, 'tied'); leaveField(p); }
  }

  // ---------- the Seal's sentries ----------
  // Slow quarantine drones guarding the loot: each keeps watch over a post (a vault, else a crate), goes to look at what
  // it hears nearby (a gunshot, a vault being cracked) or anywhere (a called lift), and fires on any rig it sees. Nobody runs them.
  // a post for a sentry: an unopened vault no other sentry guards, else such a crate; near: the closest to it,
  // else the one farthest from the other posts (and from every rig, for a new sentry mid-match)
  function postFor(t, near) {
    const taken = new Set(sentries.filter(o => o !== t && o.state === 'in').map(o => o.post));
    const free = crates.filter(c => !c.open && !taken.has(c)), pool = free.some(c => c.vault) ? free.filter(c => c.vault) : free;
    if (!pool.length) return null;
    const away = c => Math.min(9999, ...[...taken].filter(Boolean).map(o => dist(o, c)), ...(time > 0 ? raiders().map(r => dist(r, c)) : []));
    return near ? pool.reduce((m, c) => (dist(c, t) < dist(m, t) ? c : m)) : pool.reduce((m, c) => (away(c) > away(m) ? c : m));
  }
  function takePost(t, c, half) {
    t.post = c; t.goal = null;
    if (c) t.home = freeSpot(c.x + rand(-60, 60), c.y + rand(-60, 60), 20, half);
  }
  function makeSentry(i, half) {
    const lim = half * 0.8, c = postFor({ x: 0, y: 0 }, false), at = c ? freeSpot(c.x + rand(-60, 60), c.y + rand(-60, 60), 20, half) : freeSpot(rand(-lim, lim), rand(-lim, lim), 20, half);
    const t = { id: 60000 + i, sentry: true, bot: true, name: 'A SEAL SENTRY', state: 'in', x: at.x, y: at.y, lx: at.x, ly: at.y, home: { x: at.x, y: at.y }, post: c,
      hp: SEAL.hp, ar: 0, kit: { weapon: '', armor: '', gadget: '' }, W: SEAL.W, aim: random() * 6.28, cool: 0, acq: 0, tgt: null, alert: null, goal: null, goalT: 0,
      path: null, think: 0, strafe: 1, hurtT: -9, hitT: -9, kills: 0, bounty: 0, dx: 0, dy: 0, deadT: 0 };
    if (phys) t.col = S.addDrone(phys, t.x, t.y, t);
    return t;
  }
  function damageSentry(t, d, src) {
    if (t.state !== 'in') return 0;
    t.hp -= d; t.hurtT = t.hitT = time;
    if (src && src.log) { src.log.dealt += d; src.log.hits++; }
    if (src && src.state === 'in' && !src.sentry) { if (!t.tgt) t.acq = 0; t.tgt = src; t.alert = { x: src.x, y: src.y, t: time }; }   // it turns on whoever shot it
    if (t.hp <= 0) {
      t.state = 'dead'; t.deadT = time; t.tgt = null; dropDrone(t); if (src && src.log) src.log.sentries++;
      addItem(t.x, t.y, 's', Math.round(rand(...SEAL.salvage)));
      if (random() < 0.3) addItem(t.x + rand(-20, 20), t.y + rand(-20, 20), 'm', 30);
      events.push(['X', t.x | 0, t.y | 0, src ? src.id : 0, t.id]);
    }
    return d;
  }
  function sentryThink(t, half) {
    if (t.state !== 'in') {   // the Seal sends another, to loot still unguarded, as far from every rig as it can
      if (time - t.deadT < SEAL.respawn) return;
      const c = postFor(t, false); if (!c) return;   // nothing left to guard
      takePost(t, c, half);
      Object.assign(t, { x: t.home.x, y: t.home.y, lx: t.home.x, ly: t.home.y, hp: SEAL.hp, state: 'in', tgt: null, alert: null, goal: null, path: null });
      t.col = S.addDrone(phys, t.x, t.y, t);
      return;
    }
    if (t.post && t.post.open) takePost(t, postFor(t, true), half);   // its post was looted: on to the nearest loot still shut
    const leashed = pt => dist(pt, t.home) < SEAL.leash;   // close enough to its post to go after
    if (time > t.think) {   // a few times a second: anything in sight? anything to hear?
      t.think = time + 0.25;
      const keep = t.tgt && t.tgt.state === 'in' && dist(t, t.tgt) < SEAL.sight * 1.3 && !blocked(t, t.tgt) && (leashed(t.tgt) || time - t.hurtT < 3 || t.lift) ? t.tgt : null;   // (it won't be drawn off its post, unless shot)
      let best = keep, bd = keep ? dist(t, keep) * 0.8 : SEAL.sight;
      for (const r of raiders()) { const d = dist(t, r); if (d < bd && !blocked(t, r)) { best = r; bd = d; } }
      if (best !== t.tgt) t.acq = 0;
      t.tgt = best;
      if (best) t.alert = { x: best.x, y: best.y, t: time };
      else {
        const n = noise.filter(n => !(n.who && n.who.sentry) && time - n.t < 1 && dist(n, t) < (n.loud || SEAL.hear) && (n.loud === SEAL.call || leashed(n))).sort((a, b) => dist(t, a) - dist(t, b))[0];
        if (n && (!t.alert || time - t.alert.t > 1)) { t.alert = { x: n.x, y: n.y, t: time }; t.lift = n.loud === SEAL.call; }   // a called lift draws it anywhere
      }
      if (random() < 0.15) t.strafe = -t.strafe;
    }
    let pace = 1;
    if (t.tgt) {   // hold off at range and drift sideways
      const f = t.tgt, d = dist(t, f) || 1, ux = (f.x - t.x) / d, uy = (f.y - t.y) / d, radial = clamp((d - SEAL.W.range * SEAL.W.hold) / 60, -1, 1);
      t.dx = ux * radial - uy * t.strafe * 0.6; t.dy = uy * radial + ux * t.strafe * 0.6; t.path = null;
    } else if (t.alert && time - t.alert.t < (t.lift ? 12 : 6)) { navTo(t, t.alert); if (dist(t, t.alert) < 30) t.alert = null; }
    else {   // back to its post, and round it, slowly
      pace = SEAL.patrol; t.lift = false;
      if (!t.goal || dist(t, t.goal) < 20 || time > t.goalT) { const r = SEAL.guard; t.goal = freeSpot(t.home.x + rand(-r, r), t.home.y + rand(-r, r), 20, half); t.goalT = time + 8; }
      navTo(t, t.goal);
    }
    Object.assign(t, S.moveDrone(phys, t.col, t.x, t.y, t.dx, t.dy, SPEED * SEAL.speed * pace, DT, half));
    t.cool -= DT;
    if (t.tgt) {
      t.acq += DT;
      const f = t.tgt, lead = 0.5 * dist(t, f) / SEAL.W.speed;
      t.aim = Math.atan2(f.y + (f.y - (f.ly ?? f.y)) / DT * lead - t.y, f.x + (f.x - (f.lx ?? f.x)) / DT * lead - t.x);
      if (t.acq >= SEAL.acquire && t.cool <= 0 && dist(t, f) < SEAL.W.range + RAIDER_R) fire(t, SEAL.W, t.aim);
    } else if (t.dx || t.dy) t.aim = Math.atan2(t.dy, t.dx);
  }

  // ---------- bot raiders ----------
  // Each bot loots crates and gear, fights what it sees (keeping at range and strafing, running when
  // badly hurt), and gets to a pad before the gates close. A behavior tree picks which of those to do each tick;
  // walking anywhere follows a Recast path around the ruins.
  function navTo(b, goal) {
    if (!goal) { b.dx = b.dy = 0; return; }
    let tgt = goal;
    if (dist(b, goal) > 30 || S.walkBlocked(phys, b, goal)) {   // walk the Recast path (always, so the bot never flips between path and beeline)
      // a new path when the goal moves, every 2 s, or when we've stopped getting closer to the next corner
      const stuck = b.path && time - b.progT > 0.6;
      if (!b.path || dist(b.pathGoal, goal) > 40 || time - b.pathT > 2 || stuck) {
        b.path = pathTo(b, goal); b.pathGoal = { x: goal.x, y: goal.y }; b.pathT = time; b.progT = time; b.best = Infinity;
        if (stuck) b.path.unshift({ x: b.x + rand(-30, 30), y: b.y + rand(-30, 30) });   // shake loose first
      }
      while (b.path.length && dist(b, b.path[0]) < 12) { b.path.shift(); b.best = Infinity; b.progT = time; }   // reached this corner
      tgt = b.path[0] || goal;
      const d = dist(b, tgt);
      if (d < b.best - 3) { b.best = d; b.progT = time; }
    } else b.path = null;
    const dx = tgt.x - b.x, dy = tgt.y - b.y, d = Math.hypot(dx, dy) || 1;
    b.dx = dx / d; b.dy = dy / d;
  }

  // the bot's brain, as a behavior tree: look around, then the first of these that applies
  //   flee -> back off when badly hurt      extract -> get to a pad        fight -> keep at range, strafe, duck into cover
  //   hunt -> go where a rig was last seen, or a shot was heard            camp -> wait in cover near an open pad
  //   search -> wait at a crate             loot -> go get something
  // Once an action starts it holds for a moment (hold, seconds): nothing but fleeing can cut in, so a bot doesn't
  // flip between two things every tick (toward a pad, away from a rig, toward the pad...). A rig in sight cuts short
  // a hunt or a camp, and a rig shooting at us cuts short the walk to a pad.
  let brain = null;
  function makeBrain() {
    const { BehaviorTree, Sequence, Selector, Action, SUCCESS, FAILURE } = BT;
    class Do extends Action {   // an action from a function: true is success, false is failure
      constructor(name, fn, hold = 0, urgent = false) { super({ name }); Object.assign(this, { fn, hold, urgent }); }
      tick(t) {
        const b = t.target, h = b.hold && time < b.hold.until ? b.hold : null;
        if (h && h.name !== this.name && !(this.urgent === true || this.urgent?.includes(h.name))) return FAILURE;   // something else has the floor
        if (!this.fn(b)) { if (h) b.hold = null; return FAILURE; }
        if (this.hold && (!h || h.name !== this.name)) b.hold = { name: this.name, until: time + this.hold };
        b.act = this.name; return SUCCESS;   // act: what it's doing, for debugging
      }
    }
    const tree = new BehaviorTree();
    tree.setRoot(new Sequence({ children: [
      new Do('look', look, 0, true),
      new Selector({ children: [new Do('flee', flee, 1.5, true), new Do('extract', goExtract, 2.5), new Do('fight', fight, 0.8, ['hunt', 'camp']), new Do('hunt', hunt, 1.5),
        new Do('camp', camp, 2), new Do('search', search), new Do('loot', loot)] }),
    ] }));
    return tree;
  }
  let H = 0;   // the half-map, for this tick
  function look(b) {   // a few times a second: who's the threat?
    if (time <= b.think) return true;
    b.think = time + 0.25;
    const keep = b.foe && b.foe.state === 'in' && (time - b.hurtT < 3 || b.seen?.who === b.foe && time - b.seen.t < 1.5) ? b.foe : null;   // whoever just shot us (or slipped out of sight a moment ago) stays the target
    const sight = time < b.calm ? CALM.sight : HUNT.sight;
    b.foe = keep; let fd = keep ? dist(b, keep) : Infinity;
    for (const o of raiders()) if (o !== b && dist(b, o) < (asBot(o) || time >= b.calm ? sight : VS_HUMAN.calmSight) && dist(b, o) < fd && !blocked(b, o)) { b.foe = o; fd = dist(b, o); }
    for (const o of seal()) if ((o.tgt === b || dist(b, o) < 200) && dist(b, o) < fd && !blocked(b, o)) { b.foe = o; fd = dist(b, o); }   // a sentry: only one that's close, or on to us
    if (random() < 0.15) b.strafe = -b.strafe;
    // memory: where the rig we're after was last seen; and once hunting, a gunshot within earshot is worth a look
    const st = STYLES[b.style] || STYLES.looter;
    if (b.foe && !blocked(b, b.foe)) b.seen = { x: b.foe.x, y: b.foe.y, t: time, who: b.foe };
    else if ((st.hear || S.does(b.kit.gadget) === 'ear') && (!b.seen || time - b.seen.t > 2)) {   // (while calm, only a bot's shots: a person new to it isn't run down)
      const ear = S.does(b.kit.gadget) === 'ear' ? Math.max(500, st.hear * 2) : st.hear;   // a hull mic hears twice as far
      const shot = noise.filter(n => n.who && n.who !== b && n.who.state === 'in' && (time >= b.calm || asBot(n.who)) && time - n.t < 1 && dist(n, b) < ear).sort((x, y) => dist(b, x) - dist(b, y))[0];
      if (shot) b.seen = { x: shot.x, y: shot.y, t: time, who: shot.who };
    }
    return true;
  }
  function hunt(b) {   // no one in sight, but we know (or heard) where someone was: go there, for a while
    const st = STYLES[b.style] || STYLES.looter, s = b.seen;
    if (!st.chase || !s || time - s.t > st.chase || s.who.state !== 'in' || time < b.calm && !asBot(s.who) && time - b.hurtT > 3) return false;
    if (dist(b, s) < 30) { b.seen = null; return false; }   // got there: nobody
    navTo(b, s); return true;
  }
  function camp(b) {   // a camper, with a pad open and nothing to do: wait behind something near it, for rigs coming to extract
    if (!STYLES[b.style]?.camp || time < 60 || gatesLeft() < b.leave + 15) return false;
    const d = pads.filter(p => p.open).sort((x, y) => dist(b, x) - dist(b, y))[0];
    if (!d) { b.camp = null; return false; }
    if (!b.camp || b.camp.pad !== d) {   // a spot 110-200 from the pad, with something solid next to it
      let best = null;
      for (let i = 0; i < 16; i++) {
        const a = random() * Math.PI * 2, r = rand(110, 200), pt = { x: d.x + Math.cos(a) * r, y: d.y + Math.sin(a) * r };
        if (inWall(pt.x, pt.y, RAIDER_R + 4) || blocked(pt, d) || !inWall(pt.x, pt.y, 40)) continue;   // sees the pad, a wall right by
        if (!best || dist(b, pt) < dist(b, best)) best = pt;
      }
      b.camp = { pad: d, at: best || freeSpot(d.x + 150, d.y, 20, H) };
    }
    if (dist(b, b.camp.at) > 12) navTo(b, b.camp.at); else { b.dx = b.dy = 0; b.path = null; b.aim = Math.atan2(d.y - b.y, d.x - b.x); }
    return true;
  }
  // somewhere close that a wall hides from f (and we can walk straight to), or null
  function coverFrom(b, f) {
    if (b.cover && time < b.cover.t + 0.5 && b.cover.from === f) return b.cover.at;
    let best = null;
    for (let i = 0; i < 12; i++) {
      const a = i / 12 * Math.PI * 2, r = 45 + (i % 3) * 30, pt = { x: b.x + Math.cos(a) * r, y: b.y + Math.sin(a) * r };
      if (inWall(pt.x, pt.y, RAIDER_R + 2) || !blocked(pt, f) || S.walkBlocked(phys, b, pt)) continue;
      if (!best || dist(b, pt) < dist(b, best)) best = pt;
    }
    b.cover = { at: best, from: f, t: time };
    return best;
  }
  function flee(b) {
    const f = b.foe;
    // badly hurt and losing, or (early on, while still looting) hurt at all: get out of there
    if (!f || f.state !== 'in') return false;
    if (b.holding && time - b.holding.t > EXTRACT * 0.5) return false;   // the lift is half way here: hold on
    const mine = b.hp + b.ar, losing = mine < (STYLES[b.style] || HUNT).flee && f.hp + f.ar > mine, early = time < b.calm && mine < CALM.flee;
    if (!losing && !early) return false;
    const d = dist(b, f) || 1;
    b.fled = { x: f.x, y: f.y, t: time };   // for a while, a pad that way isn't worth it
    if (b.goal) { b.shun = b.goal; b.shunT = time + 10; b.goal = null; }   // nor whatever we were going for: it's that way too
    const away = inside({ x: b.x - (f.x - b.x) / d * 200, y: b.y - (f.y - b.y) / d * 200 }, 60);
    navTo(b, freeSpot(away.x, away.y, 20, H)); return true;   // open ground that way (not inside a wall we'd push against)
  }
  function goExtract(b) {   // carrying enough (or the gates are closing, or we're hurt and have something): get to a pad
    // (not a pad the rig we just ran from is nearer to: we'd run back into it, then away, over and over)
    const shy = d => b.fled && time - b.fled.t < 10 && dist(d, b.fled) < dist(d, b);
    const near = pads.filter(d => !d.shut && (d.open || d.at - time < 8) && !shy(d)).sort((x, y) => dist(b, x) - dist(b, y))[0];
    if (!near) return false;
    if (near.call && dist(b, near) < PAD_R) {   // the lift is coming: hold the pad (shooting from it), near the middle
      const d = dist(b, near) || 1; b.path = null;
      if (d > PAD_R * 0.5) { b.dx = (near.x - b.x) / d; b.dy = (near.y - b.y) / d; } else { b.dx = b.dy = 0; }
      return true;
    }
    const ride = near.call && b.salvage > 0 && dist(b, near) < 350 && dist(b, near) / SPEED < EXTRACT - (time - near.call.t) - 1;   // a lift coming close by, in time to catch it
    const want = ride || b.salvage >= b.greed || bagUsed(b) >= BAG || gatesLeft() < b.leave || (b.salvage > 0 && b.hp + b.ar < 50);
    const going = b.hold?.name === 'extract' && time < b.hold.until && time - b.hurtT > 1;   // set on it, and not being shot this second
    const busy = !going && b.foe && b.foe.state === 'in' && dist(b, b.foe) < 150;   // a fight right here comes first
    if (!want || busy) return false;
    if (dist(b, near) > PAD_R * 0.5) navTo(b, near); else { b.dx = b.dy = 0; b.path = null; }
    return true;
  }
  function fight(b) {
    const f = b.foe;
    if (!f || f.state !== 'in') return false;
    const W = weaponOf(b), d = dist(b, f), ux = (f.x - b.x) / (d || 1), uy = (f.y - b.y) / (d || 1);
    if (blocked(b, f) && b.seen?.who === f && time - b.hurtT > 0.5) { navTo(b, b.seen); return true; }   // it ducked out of sight: go round after it
    // hurt, or between shots of a slow gun: duck behind something, then step back out to shoot
    if ((b.hp + b.ar < COVER_AT || (W.rate < 1.5 && b.cool > 0.3)) && d < W.range * 1.2) {
      const c = coverFrom(b, f);
      if (c) { navTo(b, c); return true; }
    }
    const outgunned = weaponOf(f).range > W.range;   // they out-range us: rush them instead of trading shots at their range
    const want = W.range * (outgunned ? 0.4 : W.hold || 0.7), radial = clamp((d - want) / 60, -1, 1);
    const mx = ux * radial - uy * b.strafe * 0.8, my = uy * radial + ux * b.strafe * 0.8;
    const l = Math.hypot(mx, my) || 1; b.dx = mx / l; b.dy = my / l;
    if (inWall(b.x + b.dx * 24, b.y + b.dy * 24, RAIDER_R)) b.strafe = -b.strafe;   // a wall that way (allowing for our size): strafe the other way
    b.path = null;   // steering ourselves: any old path is stale by the time we walk again
    return true;
  }
  function search(b) {   // standing at a crate while it opens
    if (!b.goal || b.goal.open !== false || dist(b, b.goal) >= 18) return false;
    b.dx = b.dy = 0; b.path = null; return true;
  }
  function loot(b) {   // the nearest worthwhile thing, or a wander
    const ok = t => t !== b.shun || time > b.shunT;
    const there = b.goal && b.goal.open === undefined && !b.goal.k && dist(b, b.goal) < 16;   // reached a spot we were wandering to
    const nofit = b.goal && ((b.goal.k === 's' && !bagRoom(b)) || (b.goal.k === 'r' && bagUsed(b) >= BAG) || (b.goal.k === 'm' && b.hp > 85));   // the bag filled up on the way (or it healed: a med kit it can't use)
    if (!b.goal || there || nofit || time > b.goalT || b.goal.open || (b.goal.k && !items.includes(b.goal))) {
      let best = null, bs = 1100;
      for (const it of items) {
        if (!ok(it) || (it.k === 'g' && !better(b, it.v)) || (it.k === 'm' && b.hp > 85) || (it.k === 's' && !bagRoom(b)) || (it.k === 'r' && bagUsed(b) >= BAG)) continue;
        const s = dist(b, it) - (it.k === 'g' ? 220 : it.k === 's' || it.k === 'r' ? 260 : it.k === 'm' && b.hp < 50 ? 300 : 40);
        if (s < bs) { bs = s; best = it; }
      }
      for (const c of crates) {
        if (c.open || !ok(c) || (c.claim && c.claim !== b.id && time < c.claimT)) continue;
        const s = dist(b, c) - (c.vault ? 250 : 0); if (s < bs) { bs = s; best = c; }
      }
      if (best && best.open === false) { best.claim = b.id; best.claimT = time + 8; }
      const roam = H * 0.7;
      b.goal = best || freeSpot(rand(-roam, roam), rand(-roam, roam), 20, H);
      b.goalT = time + (best ? 8 : 5);
    }
    navTo(b, b.goal); return true;
  }
  function botThink(b, half) {
    H = half;
    brain = brain || makeBrain();
    brain.tick(b.mind, b);
  }

  // ---------- shooting: players aim and pull the trigger; bots pick a target and aim for it ----------
  function fire(p, W, a) {
    const spread = W.spread + (p.bot ? (p.tgt && !asBot(p.tgt) ? VS_HUMAN.spread : BOT_SPREAD) : 0);
    for (let i = 0; i < (W.pellets || 1); i++) {
      const aa = a + rand(-spread, spread);
      events.push(['b', (p.x + Math.cos(aa) * 12) | 0, (p.y + Math.sin(aa) * 12) | 0, +aa.toFixed(3), W.speed, W.range, p.id]);
      bullets.push({ x: p.x + Math.cos(aa) * 12, y: p.y + Math.sin(aa) * 12, vx: Math.cos(aa) * W.speed, vy: Math.sin(aa) * W.speed, dmg: W.dmg * DMG, own: p, life: W.range / W.speed,
        bounce: W.bounce || 0, blast: W.blast || 0, pierce: !!W.pierce, drain: W.drain || 0, shred: W.shred || 1, hit: null });
    }
    p.cool = 1 / W.rate; p.fired = true; p.recoilN = S.RECOIL;
    noise.push({ x: p.x, y: p.y, t: time, who: p });
    if (p.log) p.log.shots++;
  }
  function playerFire(p) {
    const W = weaponOf(p);
    p.cool -= DT; p.fired = false;
    if (!p.trig) p.lock = null;   // the lock lasts while you hold the trigger
    // not aiming: the gun points the way you last walked, and comes back there after each shot; letting go of
    // the aim stick keeps that aim a moment first, so the gun doesn't swing away between bursts
    const now = tick * DT;
    if (p.aimA !== null) { p.face = p.aimA; p.aimT = now; }
    else if (now - (p.aimT ?? -1e9) >= S.AIM_HOLD) p.face = S.faceOf(p.dx, p.dy, p.face ?? p.aim);
    p.aim = p.aimA !== null ? p.aimA : p.face;
    if ((p.trig || p.pull) && p.cool <= 0) {
      // aim assist, always on: a shot aimed close to a drone bends onto it (it never fires for you)
      const tap = p.pull && p.aimA === null;   // a tap on the aim stick: fire at what you're facing
      const t = S.assistTarget(p, p.aim, W.range + RAIDER_R, foes().filter(o => o !== p), blocked, { prev: p.lock && p.lock.state === 'in' ? p.lock : null, tap });
      p.lock = t;
      if (t) {   // lead them: where they'll be when the shot gets there
        const lead = dist(p, t) / W.speed;
        p.aim = Math.atan2(t.y + (t.y - (t.ly ?? t.y)) / DT * lead - p.y, t.x + (t.x - (t.lx ?? t.x)) / DT * lead - p.x);
      }
      fire(p, W, p.aim); p.pull = false;
    }
  }
  function botFire(p) {
    const W = weaponOf(p);
    p.cool -= DT; p.fired = false;
    const reach = time < p.calm && time - p.hurtT > 3 ? CALM.reach : W.range + RAIDER_R;   // early on, bots only open fire up close (or if shot)
    const ok = t => t && t.state === 'in' && t !== p && (!t.sentry || t.tgt === p || dist(p, t) < 200) && dist(p, t) < (asBot(t) || time >= p.calm || t === p.foe ? reach : VS_HUMAN.calmSight);   // a sentry: only one that's close, or on to us
    if (!ok(p.tgt) || (tick + p.id) % 6 === 0) {   // re-pick a few times a second, sticking with the current target if still good
      let best = ok(p.tgt) && !blocked(p, p.tgt) ? p.tgt : null, bd = best ? dist(p, best) * 0.8 : Infinity;
      const cands = foes().filter(ok).sort((a, b) => dist(p, a) - dist(p, b));
      for (const t of cands) { if (dist(p, t) >= bd) break; if (!blocked(p, t)) { best = t; break; } }
      if (best !== p.tgt) p.acq = 0;
      p.tgt = best;
    }
    if (!p.tgt) { if (p.dx || p.dy) p.aim = Math.atan2(p.dy, p.dx); return; }
    p.acq += DT;
    const t = p.tgt, lead = BOT_LEAD * dist(p, t) / W.speed;   // half-lead moving targets: dodging works on bots
    p.aim = Math.atan2(t.y + (t.y - (t.ly ?? t.y)) / DT * lead - p.y, t.x + (t.x - (t.lx ?? t.x)) / DT * lead - p.x);
    if (p.acq >= (asBot(t) ? BOT_ACQUIRE : VS_HUMAN.acquire) && p.cool <= 0) fire(p, W, p.aim);
  }
  function equip(p, it) {
    const g = GEAR[it.v], old = p.kit[g.slot];
    p.kit[g.slot] = it.v; if (p.log) { p.log.equips++; p.log.firstEquip ??= +(time - p.log.t0).toFixed(1); }
    items.splice(items.indexOf(it), 1);
    if (old) { addItem(it.x, it.y, 'g', old); p.ignore = items[items.length - 1]; }   // don't offer back what you just put down
    if (g.slot === 'armor') p.ar = armorOf(p);
    if (g.slot === 'weapon') { p.tgt = null; p.cool = 0.3; }
    if (g.slot === 'gadget') p.stimCd = 0;
    events.push(['p', p.id, g.name, g.color]);
  }

  // ---------- the game loop ----------
  function update() {
    events = [];
    if (building) {   // a new city's navigation mesh is still being built: nothing moves until it's back (a few steps)
      if (!building.bytes && !building.failed) return;
      const b = building; building = null;
      finishMatch(b.bytes);   // (a failed build makes it here instead)
    } else {
      tick++;
      if (noise.length) noise = noise.filter(n => time - n.t < 2);
      if (phase === 'over') { overT += DT; if (overT > BETWEEN) startLobby(); }
      else if (phase === 'lobby') { lobbyT += DT; if (lobbyT > LOBBY) { newMatch(true); if (building) return; } }
      else time += DT;
    }
    const all = Object.values(players);
    const half = size / 2;   // after newMatch, which can change the map's size

    const rs = raiders();
    // movement
    for (const b of rs) if (b.bot) botThink(b, half);
    for (const p of rs) {   // the same step the phone predicts for its own drone (shared/sim.js)
      const x0 = p.x, y0 = p.y;
      Object.assign(p, S.moveDrone(phys, p.col, p.x, p.y, p.dx, p.dy, S.speedOf(p.kit, p.stimT > 0, p.recoilN > 0), DT, half));
      p.stimT -= DT; p.stimCd -= DT; p.recoilN--;
      if (p.log) {
        p.log.walked += Math.hypot(p.x - x0, p.y - y0);
        if (p.log.seen === null && tick % 6 === 0 && rs.some(o => o !== p && Math.abs(o.x - p.x) < S.VIEW.short / 2 && Math.abs(o.y - p.y) < S.VIEW.short / 2)) p.log.seen = time - p.log.t0;   // first rig surely on screen
      }
      if (S.does(p.kit.gadget) === 'medic' && time - p.hurtT > 3 && p.hp < 100) p.hp = Math.min(100, p.hp + 5 * DT);   // the nanites patch you up
      { const A = GEAR[p.kit.armor]; if (A && A.regrow && time - p.hurtT > 3 && p.ar < armorOf(p)) p.ar = Math.min(armorOf(p), p.ar + A.regrow * DT); }   // a seed husk grows back
    }
    if (phase === 'live') for (const t of sentries) sentryThink(t, half);
    for (let i = 0; i < rs.length; i++) for (let j = i + 1; j < rs.length; j++) {   // drones don't overlap: nudge apart, still sliding on walls
      const a = rs[i], b = rs[j], a0 = { x: a.x, y: a.y };
      if (dist(a, b) < RAIDER_R * 2) { Object.assign(a, S.pushApart(phys, a.col, a, b, DT, half)); Object.assign(b, S.pushApart(phys, b.col, b, a0, DT, half)); }
    }
    S.syncQueries(phys);   // shots and sight see where everyone now is
    for (const p of rs) (p.bot ? botFire : playerFire)(p);
    for (const t of [...rs, ...sentries]) { t.lx = t.x; t.ly = t.y; }

    // bullets
    bullets = bullets.filter(b => {
      const nx = b.x + b.vx * DT, ny = b.y + b.vy * DT, src = b.own.state === 'in' ? b.own : null;
      b.life -= DT;
      if (b.life <= 0) { if (b.blast) blast(b, b.x, b.y, src); return false; }   // a frag shell goes off at the end of its range
      const hit = S.castShot(phys, b.x, b.y, b.vx, b.vy, DT, b.own.col);   // the first wall or drone in its way this tick
      if (hit && hit.drone && hit.drone.state === 'in' && hit.drone !== b.hit) {
        const r = hit.drone;
        if (b.own.sentry && r.sentry) return false;   // the Seal's shots don't hurt its own
        if (b.blast) { blast(b, b.x + b.vx * hit.t, b.y + b.vy * hit.t, src); return false; }
        events.push(['h', r.x | 0, r.y | 0, b.own.id, r.id]); drainTo(src, b, hurt(r, b.dmg, src, b.shred));
        if (!b.pierce) return false;
        b.pierce = false; b.hit = r;   // a nail goes on through this one (and stops at the next)
      } else if (hit && !hit.drone) {
        const ix = b.x + b.vx * hit.t, iy = b.y + b.vy * hit.t;
        if (b.blast) { blast(b, ix - b.vx * 0.01, iy - b.vy * 0.01, src); return false; }
        if (b.bounce > 0) {   // a ricochet: flip whichever way runs into the wall, and carry on from where it hit
          b.bounce--; b.x = ix - b.vx * 0.005; b.y = iy - b.vy * 0.005;
          const fx = inSolid(b.x + b.vx * DT, b.y, 2), fy = inSolid(b.x, b.y + b.vy * DT, 2);
          if (fx || !fy) b.vx = -b.vx; if (fy || !fx) b.vy = -b.vy;
          events.push(['w', ix | 0, iy | 0]);
          return true;
        }
        events.push(['w', ix | 0, iy | 0]); return false;
      }
      if (Math.abs(nx) > half || Math.abs(ny) > half) {
        if (b.bounce > 0) { b.bounce--; if (Math.abs(nx) > half) b.vx = -b.vx; if (Math.abs(ny) > half) b.vy = -b.vy; return true; }
        events.push(['w', nx | 0, ny | 0]); return false;
      }
      b.x = nx; b.y = ny;
      return true;
    });
    // the gates: warnings, then they close
    if (phase === 'live') {
      for (const w of GATE_WARN) if (time >= GATES - w && time - DT < GATES - w) say(`GATES CLOSE IN ${w}`);
      if (time >= GATES) closeGates();
    }

    rs.splice(0, rs.length, ...rs.filter(p => p.state === 'in'));   // anyone killed this tick can't loot
    // crates: stand at one for a second to search it
    // (t: how far through, 0 to 1; a vault takes longer, and QUICK HANDS is faster)
    for (const c of crates) {
      if (c.open) continue;
      const by = rs.find(p => dist(p, c) < SEARCH_R && !blocked(p, c)), base = c.vault ? VAULT_TIME : SEARCH_TIME;
      c.t = by ? c.t + DT / (base * (by.perks && by.perks.has('quick') ? PERKS.quick.search : 1)) : Math.max(0, c.t - DT / base);
      if (by && c.vault && !c.loud) { c.loud = true; if (time - (c.saidT ?? -99) > 10) { c.saidT = time; say(`${by.name} IS CRACKING A VAULT`); } }   // everyone hears it (and sees it on the map); the feed says so once, not each time it steps back in
      if (by && c.vault && tick % 15 === 0) noise.push({ x: c.x, y: c.y, t: time, who: by, loud: SEAL.vault });   // and so does the Seal
      if (!by) c.loud = false;
      if (by && c.t >= 1) {
        c.open = true; c.by = by;
        const sv = Math.round(rand(...(c.vault ? VAULT_SALVAGE : CRATE_SALVAGE)) * ((BUILDS[by.build] || {}).scrounge || 1)), fit = Math.min(sv, bagRoom(by)); by.salvage += fit; if (by.log) { by.log.crates++; by.log.firstCrate ??= +(time - by.log.t0).toFixed(1); if (c.vault) by.log.vaults++; by.log.spilled += sv - fit; filled(by); }   // (SCROUNGER)
        events.push(['p', by.id, fit ? `+${fit} SALVAGE${fit < sv ? ' (BAG FULL)' : ''}` : 'BAG FULL', fit ? '#e8b830' : '#ff9f1c']);
        const got = [['g', lootBag.next()]];
        if (fit < sv) got.push(['s', sv - fit]);   // what didn't fit stays in the crate's row
        if (c.vault) got.push(['r', '?']);   // named when it's picked up
        if (random() < 0.35) got.push(['g', lootBag.next()]);
        if (random() < 0.4) got.push(['m', 50]);
        // laid out in a row on the crate's open side (away from the building it stands by), so each piece shows
        const wall = walls.filter(w => w.k === 'b').map(w => ({ w, d: Math.hypot(clamp(c.x, w.x, w.x + w.w) - c.x, clamp(c.y, w.y, w.y + w.h) - c.y) })).sort((a, b) => a.d - b.d)[0];
        let ux = 0, uy = 1;
        if (wall && wall.d < 40) { const w = wall.w, nx = c.x - clamp(c.x, w.x, w.x + w.w), ny = c.y - clamp(c.y, w.y, w.y + w.h), l = Math.hypot(nx, ny) || 1; ux = nx / l; uy = ny / l; }
        got.forEach(([k, val], i) => { const o = (i - (got.length - 1) / 2) * 18; addItem(c.x + ux * 22 - uy * o, c.y + uy * 22 + ux * o, k, val); });
      }
    }
    // walk over med kits to heal. Gear is a choice: players get an offer to equip it,
    // bots take it if it's better than what they have.
    for (const p of rs) { p.offer = null; if (p.ignore && (!items.includes(p.ignore) || dist(p, p.ignore) > GRAB + 10)) p.ignore = null; }
    for (const it of [...items]) {
      for (const p of rs) {
        if (!items.includes(it) || dist(p, it) > (it.k === 'g' ? GRAB : PICKUP_R) || blocked(p, it)) continue;   // (not through a wall)
        if ((it.k === 'r' && bagUsed(p) >= BAG) || (it.k === 's' && !bagRoom(p))) {   // no room in the bag: it stays where it is
          if (!p.bot && time - (p.fullT || -9) > 2) { p.fullT = time; events.push(['p', p.id, 'BAG FULL', '#ff9f1c']); }
          continue;
        }
        if (it.k === 'r') {
          const name = it.v === '?' ? relicFor(p) : it.v, fresh = p.have && !p.have.includes(name) && !p.relics.includes(name);
          p.relics.push(name); filled(p); events.push(['p', p.id, `RELIC: ${name}${fresh ? ' (NEW)' : ''}`, '#bfe8ff']); items.splice(items.indexOf(it), 1);
        }
        else if (it.k === 's') {   // as much as fits; the rest stays on the ground
          const take = Math.min(it.v, bagRoom(p)); p.salvage += take; if (p.log) p.log.looted += take; filled(p); events.push(['p', p.id, `+${take} SALVAGE${take < it.v ? ' (BAG FULL)' : ''}`, '#e8b830']);
          if (take < it.v) { it.v -= take; it.id = nextItem++; } else items.splice(items.indexOf(it), 1);   // (a new id: the phones redraw it with its new amount)
        }
        else if (it.k === 'm' && p.hp < 100) { p.hp = Math.min(100, p.hp + it.v); events.push(['p', p.id, `+${it.v} HP`, '#8ce36a']); items.splice(items.indexOf(it), 1); }
        else if (it.k === 'g' && it.v !== p.kit[GEAR[it.v].slot]) {
          if (!p.bot) { if (it !== p.ignore) p.offer = p.offer || it; }
          else if (better(p, it.v)) equip(p, it);
        }
      }
    }

    // extraction: standing on an open pad
    if (phase === 'live') {
      if (time < GATES) updatePads();   // (once the gates close, none opens again)
      updateCalls(rs);
    }

    // the end: every person is out (no point making them wait), or one bot left standing. A person left on their own
    // isn't done: the last-standing bonus goes in with their salvage, and they still have to get it to a pad before
    // the gates close (it's a win once they're out)
    if (phase === 'live') {
      const alive = raiders(), hs = all.filter(p => !p.bot), last = alive.length === 1 && !alive[0].bot ? alive[0] : null;
      if (last && time > 1) {
        if (!last.alone) { last.alone = true; last.salvage += LAST_BONUS; say(`${last.name} IS THE LAST RIG STANDING: GET TO A PAD`); events.push(['p', last.id, `+${LAST_BONUS} LAST STANDING`, '#e8b830']); }
      } else if (alive.length <= 1 && time > 1) endMatch(alive[0]);
      else if (hs.length && hs.every(p => p.state !== 'in')) { doneT = doneT ?? time; if (time - doneT > DONE_GRACE) endMatch(null); }
      else doneT = null;
    }

    feed = feed.filter(f => f.match === matchNo && time - f.t < 6);
  }

  // what a player sends: the move stick, the aim stick and trigger, taking gear, their name
  function input(p, type, d) {
    if (!p || !d || typeof d !== 'object') return;
    if (type === 'input') {   // movement stick: vector with length up to 1
      let dx = Number.isFinite(+d.dx) ? +d.dx : 0, dy = Number.isFinite(+d.dy) ? +d.dy : 0; const l = Math.hypot(dx, dy);
      if (l > 1) { dx /= l; dy /= l; }
      p.dx = dx; p.dy = dy;
      // a phone's step also carries its aim and trigger, so a shot lands on the same step on both sides
      if (d.f !== undefined) input(p, 'aim', { a: d.aiming ? d.a : null, f: d.f });
    }
    if (type === 'aim') {     // aim stick: an angle (or null to stop aiming) and whether the trigger is held
      const a = +d.a;
      p.aimA = d.a === null || !Number.isFinite(a) ? null : a;
      p.trig = !!d.f;
      if (d.f) p.pull = true;   // a quick tap still fires one shot
    }
    if (type === 'equip') {   // take the gear you're standing on; what you had drops in its place
      const it = items.find(i => i.id === d.id && i.k === 'g');
      if (it && p.state === 'in' && dist(p, it) < GRAB && !blocked(p, it)) equip(p, it);   // (the phone's loot card offers what's within 70)
    }
    if (type === 'build' && BUILDS[d.id]) p.build = d.id;   // used from your next launch
    if (type === 'side' && (d.id === 'human' || d.id === 'visitor')) p.side = d.id;   // the look of your drone
    if (type === 'have') { p.have = d.relics.filter(r => RELICS.includes(r)); p.perks = S.rewardsOf(p.have); }   // the phone's archive: which relics it has
    if (type === 'carry') p.carry = keepable(d.kit);   // the phone's kept gear (from extracting, maybe in another room)
    if (type === 'plate') p.plate = d.lvl;   // plating bought with salvage: armor from the next launch
    if (type === 'name') { const name = String(d.name).trim().slice(0, 12); const reserved = ['THE STORM', 'THE GATES', 'A SEAL SENTRY', ...BOT_NAMES].some(n => n.slice(0, 12).toUpperCase() === name.toUpperCase()); p.name = name && !reserved ? name : 'Raider'; }
  }
  // free the WebAssembly memory (Rapier's world, Recast's mesh) when the room closes: the garbage collector can't
  function dispose() { building = null; if (phys) phys.world.free(); if (nav) { nav.destroy(); navMesh.destroy(); } phys = nav = navMesh = null; }
  function removePlayer(p) { if (p.state === 'in' && phase === 'live') endLife(p, 'left'); dropDrone(p); delete players[p.id]; syncBots(); }
  // the numbers the HUD needs that aren't stored anywhere
  const info = () => ({
    alive: raiders().length, over: Math.max(0, BETWEEN - overT) | 0, join: phase === 'lobby',
    next: Math.ceil(phase === 'lobby' ? LOBBY - lobbyT : phase === 'over' ? BETWEEN - overT + LOBBY : (doneT !== null ? DONE_GRACE - (time - doneT) + BETWEEN + LOBBY : 0)),
  });

  return {
    get players() { return players; }, get items() { return items; }, set items(v) { items = v; }, get crates() { return crates; }, set crates(v) { crates = v; },
    get pads() { return pads; }, get sentries() { return sentries; }, set sentries(v) { for (const t of sentries) if (!v.includes(t)) dropDrone(t); sentries = v; }, get walls() { return walls; }, set walls(w) { walls = w; buildWorld(); }, get gates() { return gatesLeft(); }, districtAt, get bullets() { return bullets; },
    get seed() { return matchSeed; }, get time() { return time; }, set time(t) { time = t; }, get phase() { return phase; }, get feed() { return feed; }, get size() { return size; },
    get events() { return events; }, takeLives() { const l = lives; lives = []; return l; }, takeMatches() { const m = matches; matches = []; return m; }, takeCalls() { const c = calls; calls = []; return c; }, get phys() { return phys; }, humans,
    addPlayer, removePlayer, dispose, syncBots, newMatch: () => newMatch(), newMatchOffThread, startLobby, endMatch, update, deploy, damageRaider, equip, input, info,
  };
}

module.exports = { init, createMatch, TUNE: T, JOIN_WINDOW, LATE_JOIN, EXTRACT, CALL_ARM, PADS, PAD_R, RAIDERS, GEAR, SLOTS, STARTER, BUILDS, LOOT, GATES, LOBBY, BETWEEN, TICK, armorOf };
