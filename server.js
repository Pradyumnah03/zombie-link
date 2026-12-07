// Rustfall — a tiny 8-bit multiplayer battle royale for phones.
// The server is a Colyseus app: each room runs one match (game.js) for up to 8 people, with bots
// filling the empty places, and Colyseus keeps every phone's copy of the room's state in sync.
// Each phone predicts its own drone's movement (Colyseus input prediction): it sends its stick as a
// stream of inputs, one per 30 Hz step, and the server runs the very same step (shared/sim.js).
// Run: npm install && node server.js   then open http://localhost:3000
const path = require('path');
const fs = require('fs');
const zlib = require('zlib');
const esbuild = require('esbuild');
const { z } = require('zod');
const { Server, Room, validate } = require('colyseus');
const { WebSocketTransport } = require('@colyseus/ws-transport');
const { schema, t, StateView } = require('@colyseus/schema');
const { init, createMatch, TICK, EXTRACT, armorOf } = require('./game');
const { BUILDS, PLATING } = require('./shared/sim');
const { navPool } = require('./navworker');
// every room's new cities get their navigation mesh from these workers, so building one doesn't stall the others
// (NAV_WORKERS=0 builds on the game's thread, as the tools and tests do)
const NAV_WORKERS = process.env.NAV_WORKERS !== undefined ? +process.env.NAV_WORKERS : Math.min(2, Math.max(1, require('os').availableParallelism() - 1));
const buildNav = NAV_WORKERS > 0 ? navPool(NAV_WORKERS) : null;

const PORT = +process.env.PORT || 3000;

// ---------- what every phone sees, kept in sync by Colyseus (only changes are sent) ----------
const Player = schema({
  id: t.uint16().default(0), name: t.string().default(''), color: t.string().default(''), s: t.string().default('spec'),
  x: t.float32().default(0), y: t.float32().default(0), aim: t.float32().default(0), hurt: t.boolean().default(false), stim: t.boolean().default(false),
  hp: t.uint8().default(100), ar: t.uint8().default(0), arMax: t.uint8().default(0),
  weapon: t.string().default(''), armor: t.string().default(''), gadget: t.string().default(''), offer: t.uint32().default(0),
  kills: t.uint8().default(0), score: t.uint16().default(0), place: t.uint8().default(0), killer: t.string().default(''), killerId: t.uint16().default(0), build: t.string().default(''), side: t.string().default('human'), bot: t.boolean().default(false),
  salvage: t.uint16().default(0), relics: t.uint8().default(0), ext: t.uint8().default(0),   // what it carries; how far through extracting (0-100)
}, 'Player');
const Item = schema({ x: t.int16().default(0), y: t.int16().default(0), k: t.string().default('m'), v: t.string().default('') }, 'Item');
const Pad = schema({ x: t.int16().default(0), y: t.int16().default(0), open: t.boolean().default(false), in: t.uint8().default(0),
  call: t.uint8().default(0), shut: t.boolean().default(false) }, 'Pad');   // in: seconds until it opens; call: seconds until a called lift comes (0: none); shut: too late for a lift
// one of the Seal's sentries (the city's old quarantine drones): a = aim, on = it has a rig in its sights
const Sentry = schema({ x: t.float32().default(0), y: t.float32().default(0), a: t.float32().default(0), on: t.boolean().default(false), hurt: t.boolean().default(false), hp: t.uint8().default(0) }, 'Sentry');
const District = schema({ x: t.int16().default(0), y: t.int16().default(0), k: t.string().default('') }, 'District');   // a district's centre: the ground looks its kind
const Wall = schema({ x: t.int16().default(0), y: t.int16().default(0), w: t.int16().default(0), h: t.int16().default(0), k: t.string().default('w') }, 'Wall');
const Crate = schema({ x: t.int16().default(0), y: t.int16().default(0), open: t.boolean().default(false), t: t.float32().default(0), v: t.boolean().default(false) }, 'Crate');   // t: how far through opening (0-1); v: a vault
const Vault = schema({ x: t.int16().default(0), y: t.int16().default(0), open: t.boolean().default(false), t: t.uint8().default(0) }, 'Vault');   // every vault, for the map (t: 0-100 cracked)
const State = schema({
  phase: t.string().default('live'), t: t.uint16().default(0), size: t.uint16().default(0), match: t.uint16().default(0),
  alive: t.uint8().default(0), join: t.boolean().default(true), next: t.uint8().default(0), over: t.uint8().default(0),
  gates: t.uint16().default(0),   // seconds until the gates close (every pad shuts; anyone still in the city goes down)
  pads: t.array(Pad), vaults: t.array(Vault), feed: t.array('string'),
  walls: t.array(Wall), districts: t.array(District),   // the city: set once a match (state.match changes with it)
  // each phone is sent only the drones, loot and crates near it (Colyseus state views, see views() below):
  // no seeing through the fog of the screen edge, and fewer bytes when the map is busy
  players: t.map(Player).view(), items: t.map(Item).view(), crates: t.map(Crate).view(), sentries: t.map(Sentry).view(),
}, 'State');
// one step of the move stick (length up to 1): what the phone sends 30 times a second
// one step of a phone's thumbs: the move stick, the aim (a, while aiming) and the trigger (f), sent together so the
// server fires on the same step the phone predicted. s: the phone's own guess that this step is slowed by recoil,
// which only its prediction uses (the server works the slowdown out itself)
const MoveInput = schema({ dx: t.float32().default(0), dy: t.float32().default(0), a: t.float32().default(0), aiming: t.boolean().default(false),
  f: t.boolean().default(false), s: t.boolean().default(false) }, 'MoveInput');

// every other message is checked before it reaches the game (zod); Colyseus disconnects a phone that sends a malformed one
const Equip = z.object({ id: z.number().int().positive() });
const Name = z.object({ name: z.string().max(40) });
const Build = z.object({ id: z.enum(Object.keys(BUILDS)) });
const Side = z.object({ id: z.enum(['human', 'visitor']) });
const Have = z.object({ relics: z.array(z.string().max(40)).max(64) });   // the relics in the phone's archive
// who's playing, for the play log: a random id the phone made up and the day it first played. Nothing else about the person
const Anon = z.object({ anon: z.string().regex(/^[a-z0-9]{8,16}$/), first: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), touch: z.boolean() });
const Perf = z.object({ fps: z.number().min(0).max(1000), low: z.number().min(0).max(1000), long: z.number().min(0).max(1), ping: z.number().min(0).max(60000), w: z.number().int().min(0).max(10000), h: z.number().int().min(0).max(10000), secs: z.number().min(0).max(36000) });   // how a phone ran one life
const Away = z.object({}).strict();   // (nothing: the message is the news)
const Plate = z.object({ lvl: z.number().int().min(0).max(PLATING.length) });   // the plating it has bought
const Slot = z.string().max(20).optional();
const Carry = z.object({ kit: z.object({ weapon: Slot, armor: Slot, gadget: Slot }).nullable() });   // gear it got out with, for its next launch (the game checks it's real)

// copy the plain match objects into the synced state; Colyseus only sends what changed.
// Each synced type has a table: field -> how to read it from the match. Every schema field must have one
// (checked when the server starts), so a field added to a schema can't silently never sync.
const set = (o, k, v) => { if (o[k] !== v) o[k] = v; };
const copy = (s, table, src, m) => { for (const k in table) set(s, k, table[k](src, m)); };
const PLAYER = {
  id: p => p.id, name: p => p.name, color: p => p.color, s: p => p.state,
  x: p => p.x, y: p => p.y, aim: p => Math.round(p.aim * 50) / 50, hurt: (p, m) => m.time - p.hitT < 0.15, stim: p => p.stimT > 0,
  hp: p => Math.max(0, Math.ceil(p.hp)), ar: p => Math.ceil(p.ar), arMax: p => armorOf(p),
  weapon: p => p.kit.weapon, armor: p => p.kit.armor, gadget: p => p.kit.gadget, offer: p => (p.offer ? p.offer.id : 0),
  kills: p => p.kills, score: p => (p.bounty || 0) + (p.banked || 0), place: p => p.place,   // score: bounties plus what you got out
   killer: p => p.killer || '', killerId: p => p.killerId || 0, build: p => p.build, side: p => p.side, bot: p => !!p.bot,
  salvage: p => Math.min(65535, p.salvage || 0), relics: p => Math.min(255, (p.relics || []).length), ext: p => Math.min(100, Math.round(100 * (p.ext || 0) / EXTRACT)),
};
const ITEM = { x: it => it.x | 0, y: it => it.y | 0, k: it => it.k, v: it => String(it.v) };   // loot never moves: set once
const CRATE = { x: c => c.x | 0, y: c => c.y | 0, open: c => c.open, t: c => Math.round(c.t * 20) / 20, v: c => !!c.vault };
const VAULT = { x: c => c.x | 0, y: c => c.y | 0, open: c => c.open, t: c => Math.min(100, Math.round(c.t * 100)) };
const PAD = { x: d => d.x | 0, y: d => d.y | 0, open: d => d.open, in: (d, m) => Math.max(0, Math.ceil(d.at - m.time)),
  call: (d, m) => (d.call ? Math.max(1, Math.ceil(EXTRACT - (m.time - d.call.t))) : 0), shut: d => !!d.shut };
const SENTRY = { x: q => q.x, y: q => q.y, a: q => Math.round(q.aim * 50) / 50, on: q => !!q.tgt, hurt: (q, m) => m.time - q.hitT < 0.15, hp: q => Math.min(255, Math.max(0, Math.ceil(q.hp))) };
const WALL = { x: w => w.x, y: w => w.y, w: w => w.w, h: w => w.h, k: w => w.k };
const STATE = {   // the room's own fields (walls and the collections are filled below)
  phase: m => m.phase, t: m => m.time | 0, size: m => m.size, alive: m => m.info().alive, join: m => m.info().join,
  next: m => Math.max(0, m.info().next), over: m => m.info().over, gates: m => Math.ceil(m.gates),
};
for (const [S, table, own] of [[Sentry, SENTRY], [Player, PLAYER], [Item, ITEM], [Crate, CRATE], [Vault, VAULT], [Pad, PAD], [Wall, WALL],
  [State, STATE, ['players', 'items', 'crates', 'sentries', 'pads', 'vaults', 'feed', 'walls', 'districts', 'match']]]) {
  const missing = Object.keys(new S().toJSON()).filter(k => !(k in table) && !(own || []).includes(k));
  if (missing.length) throw new Error(`server.js: no sync rule for ${S.name || 'a schema'} field(s) ${missing.join(', ')}`);
}
function mirror(m, st) {
  copy(st, STATE, m);

  const ps = m.players;
  for (const key of [...st.players.keys()]) if (!ps[key]) st.players.delete(key);
  for (const p of Object.values(ps)) {
    let s = st.players.get(String(p.id));
    if (!s) { s = new Player(); st.players.set(String(p.id), s); }
    copy(s, PLAYER, p, m);
  }

  const up = m.sentries.filter(q => q.state === 'in'), sids = new Set(up.map(q => String(q.id)));   // a downed sentry leaves the map (a new one comes later)
  for (const key of [...st.sentries.keys()]) if (!sids.has(key)) st.sentries.delete(key);
  for (const q of up) {
    let s = st.sentries.get(String(q.id));
    if (!s) { s = new Sentry(); st.sentries.set(String(q.id), s); }
    copy(s, SENTRY, q, m);
  }

  const ids = new Set(m.items.map(it => String(it.id)));
  for (const key of [...st.items.keys()]) if (!ids.has(key)) st.items.delete(key);
  for (const it of m.items) if (!st.items.has(String(it.id))) { const s = new Item(); copy(s, ITEM, it, m); st.items.set(String(it.id), s); }

  if (st.crates.size !== m.crates.length) st.crates.clear();
  m.crates.forEach((c, i) => {
    let s = st.crates.get(String(i));
    if (!s) { s = new Crate(); st.crates.set(String(i), s); }
    copy(s, CRATE, c, m);
  });

  const vs = m.crates.filter(c => c.vault);
  if (st.vaults.length !== vs.length) st.vaults.clear();
  vs.forEach((c, i) => {
    let s = st.vaults[i];
    if (!s) { s = new Vault(); st.vaults.push(s); }
    copy(s, VAULT, c, m);
  });

  if (st.pads.length !== m.pads.length) st.pads.clear();
  m.pads.forEach((d, i) => {
    let s = st.pads[i];
    if (!s) { s = new Pad(); st.pads.push(s); }
    copy(s, PAD, d, m);
  });

  const feed = m.feed.map(f => f.text);
  if (feed.join('\n') !== st.feed.join('\n')) { st.feed.clear(); for (const f of feed) st.feed.push(f); }
}

// how far from its drone a screen can see: every screen shows the same 800 x 1280 world units (shared/sim.js
// VIEW), about 760 from its middle to a corner, plus up to 140 of camera lead; the scanner gadget reaches 700. A little farther before things drop out of
// view again, so a drone on the edge doesn't flicker in and out.
const VIEW = 1100, VIEW_OUT = 1250;
const RECONNECT = 30;   // seconds a dropped phone has to come back to its rig (the phone retries about as long)
// the events that happen somewhere (shots, hits, sparks, wrecks) carry x, y at [1], [2]; the rest are
// about one drone, whose id is at [1]
const PLACED = new Set(['b', 'h', 'w', 'x', 'B', 'X']);
// a phone's eye: its drone while it's in the field. Out of it (waiting, watching, between matches) it sees everything.
// whether a shot, hit or wreck is your own (as shooter or target), wherever it is
const involves = (e, id) => (e[0] === 'b' ? e[6] === id : (e[0] === 'h' || e[0] === 'x') && (e[3] === id || e[4] === id));
// a rig whose phone has gone (put away, or dropped): it stops where it is, not firing, until the phone's next input
const halt = (m, p) => { if (p) { m.input(p, 'input', { dx: 0, dy: 0, a: 0, aiming: false, f: false }); p.pull = false; } };
const eyeOf = (m, p) => (m.phase === 'live' && p && p.state === 'in' ? p : null);

class BattleRoom extends Room {
  maxClients = 8;   // people; bots fill the rest of the match

  inputs = this.defineInput(MoveInput);   // the thumbs (move, aim, trigger), one buffered step at a time per phone

  messages = {
    equip: validate(Equip, (client, d) => this.match.input(client.userData.p, 'equip', d)), // take the gear you're standing on
    name: validate(Name, (client, d) => this.match.input(client.userData.p, 'name', d)),
    build: validate(Build, (client, d) => this.match.input(client.userData.p, 'build', d)),   // the starter build for your next launch
    side: validate(Side, (client, d) => this.match.input(client.userData.p, 'side', d)),      // human or Visitor drone (its look)
    have: validate(Have, (client, d) => this.match.input(client.userData.p, 'have', d)),      // the archive, after it changes
    plate: validate(Plate, (client, d) => this.match.input(client.userData.p, 'plate', d)),   // plating, after buying more
    perf: validate(Perf, (client, d) => stat('perf', { room: this.roomId, anon: client.userData.p.anon || '', ...d })),   // frame rate and ping over a life
    carry: validate(Carry, (client, d) => this.match.input(client.userData.p, 'carry', d)),   // the gear kept from extracting
    away: validate(Away, client => halt(this.match, client.userData && client.userData.p)),   // the phone was put away: no stick or trigger left held
  };

  async onCreate() {
    this.state = new State();
    // SEED=<n> starts the room on that seed: a match the log names replays, as far as bots go (people never play the same twice)
    this.match = createMatch({ seed: process.env.SEED ? +process.env.SEED >>> 0 : undefined, buildNav, onWalls: (walls, districts = []) => {
      const sw = this.state.walls; sw.clear();
      for (const w of walls) { const s = new Wall(); copy(s, WALL, w); sw.push(s); }
      const sd = this.state.districts; sd.clear();
      for (const d of districts) { const s = new District(); s.x = Math.round(d.x); s.y = Math.round(d.y); s.k = d.k; sd.push(s); }
      this.state.match++;
      console.log(`room ${this.roomId} match ${this.state.match} seed ${this.match.seed}`);   // to replay a match someone reports
    } });
    this.match.syncBots();
    await this.match.newMatchOffThread();     // a city to show behind the first matchmaking countdown (built off the game's thread: a room opening doesn't stall the others)
    this.match.startLobby();
    this.setPatchRate(TICK);
    this.ticks = [];   // how long each step took (ms): for the match's log line
    this.setFixedTimestep(() => {
      const t0 = performance.now();
      // one buffered stick input per phone per step (if one is late, the drone keeps its last heading)
      for (const client of this.clients) {
        const inp = client.userData && this.inputs.get(client.sessionId).next();
        if (inp) this.match.input(client.userData.p, 'input', inp);
      }
      this.match.update();
      for (const l of this.match.takeLives()) if (!l.bot) stat('life', { room: this.roomId, ...l });
      for (const m of this.match.takeMatches()) {   // a match with people in it: was its loot found, and did the server keep up?
        const tk = this.ticks.sort((a, b) => a - b), at = q => +(tk[Math.min(tk.length - 1, Math.floor(q * tk.length))] || 0).toFixed(2);
        if (m.people) stat('match', { room: this.roomId, ...m, tick: { p50: at(0.5), p99: at(0.99), max: at(1), over: +(tk.filter(v => v > TICK).length / Math.max(1, tk.length)).toFixed(4), budget: +TICK.toFixed(1) } });
        this.ticks = [];
      }   // a match with people in it: was its loot found?
      for (const c of this.match.takeCalls()) if (c.people) stat('lift', { room: this.roomId, ...c });   // a lift a person held: was it a fight?
      mirror(this.match, this.state);
      this.views();
      // shots, hits and deaths go out as one-off events: each phone draws its own tracers and sparks.
      // Like the state, each phone only hears about what happens near it (and everything about its own drone).
      const evs = this.match.events;
      if (evs.length) for (const client of this.clients) {
        const p = client.userData && client.userData.p, eye = eyeOf(this.match, p); if (!p) continue;
        const mine = eye ? evs.filter(e => (PLACED.has(e[0]) ? Math.hypot(e[1] - eye.x, e[2] - eye.y) < VIEW_OUT || involves(e, p.id) : e[1] === p.id))
          : evs.filter(e => PLACED.has(e[0]) || e[1] === p.id);
        if (mine.length) client.send('ev', mine);
      }
      if (this.ticks.length < 20000) this.ticks.push(performance.now() - t0);
    }, 1000 / TICK);
  }

  // what each phone can see: drones, loot and crates within VIEW of its drone (dropping out past VIEW_OUT),
  // its own drone always, and everything while it isn't in the field
  views() {
    const m = this.match, st = this.state, IN = VIEW * VIEW, OUT = VIEW_OUT * VIEW_OUT;
    const drones = [];   // [the game's drone, its schema], once a step for every phone
    for (const q of Object.values(m.players)) { const s = st.players.get(String(q.id)); if (s) drones.push(q, s); }
    for (const client of this.clients) {
      const p = client.userData && client.userData.p, v = client.view; if (!p || !v) continue;
      const eye = eyeOf(m, p), seen = client.userData.seen;   // what this phone is sent (StateView's own has() can't be trusted
      const show = (obj, x, y) => {                          // for a drone that's in more than one phone's view)
        const dx = eye ? x - eye.x : 0, dy = eye ? y - eye.y : 0, d = dx * dx + dy * dy, has = seen.has(obj);   // (squared)
        if (!has && d < IN) { v.add(obj); seen.add(obj); } else if (has && d > OUT) { v.remove(obj); seen.delete(obj); }
      };
      for (let i = 0; i < drones.length; i += 2) { const q = drones[i]; if (q === p) show(drones[i + 1], eye ? eye.x : 0, eye ? eye.y : 0); else show(drones[i + 1], q.x, q.y); }
      st.items.forEach(s => show(s, s.x, s.y));
      st.crates.forEach(s => show(s, s.x, s.y));
      st.sentries.forEach(s => show(s, s.x, s.y));
    }
  }

  onJoin(client, options) {
    // the join's options are the phone's name, build and side: the messages they stand for, checked the same way
    const o = options || {};
    const join = [['name', Name, { name: o.name }], ['build', Build, { id: o.build }], ['side', Side, { id: o.side }], ['have', Have, { relics: o.have }], ['plate', Plate, { lvl: o.plate }], ['carry', Carry, { kit: o.carry ?? null }]]
      .filter(([, schema, d]) => schema.safeParse(d).success).map(([type, , d]) => [type, d]);
    const a = Anon.safeParse({ anon: o.anon, first: o.first, touch: o.touch });
    const p = this.match.addPlayer('Raider', false, join);
    if (a.success) p.anon = a.data.anon;
    stat('join', { room: this.roomId, anon: p.anon || '', first: a.success ? a.data.first : '', touch: a.success ? a.data.touch : null, people: this.clients.length, archive: (p.have || []).length, plate: p.plate || 0 });
    this.match.syncBots();
    client.userData = { p, seen: new Set(), at: Date.now() };
    client.view = new StateView();
    client.send('you', { id: p.id });
    mirror(this.match, this.state);
    this.views();
  }

  // a phone that drops without leaving (put away mid-match, a tunnel, a switch of network) has RECONNECT seconds to
  // come back to its rig. The rig stops where it is (no stick, no trigger) and can still be shot meanwhile, so
  // dropping is no way out of a fight. After that the phone has left (onLeave).
  onDrop(client) {
    const u = client.userData; if (!u) return;
    halt(this.match, u.p); u.p.dropped = true;   // (not deployed into a new match until it's back)
    stat('drop', { room: this.roomId, anon: u.p.anon || '', phase: this.match.phase });
    this.allowReconnection(client, RECONNECT);
  }
  onReconnect(client) {
    const u = client.userData; if (!u) return;
    u.p.dropped = false;
    client.send('you', { id: u.p.id });
    stat('back', { room: this.roomId, anon: u.p.anon || '', phase: this.match.phase });
  }

  onLeave(client) {
    if (!client.userData) return;
    const p = client.userData.p;
    this.match.removePlayer(p);
    for (const l of this.match.takeLives()) if (!l.bot) stat('life', { room: this.roomId, ...l });   // walked away mid-match
    stat('leave', { room: this.roomId, anon: p.anon || '', mins: +((Date.now() - client.userData.at) / 60000).toFixed(1), phase: this.match.phase });
  }

  onDispose() { this.match.dispose(); }
}

// the play log: one JSON line per event, which tools/logs.js reads back from the host's logs
// v: the build (Render sets RENDER_GIT_COMMIT), so a change's effect can be read off before and after it
const VERSION = (process.env.RENDER_GIT_COMMIT || '').slice(0, 7);
function stat(t, d) { if (!process.env.NO_STATS) console.log('stat ' + JSON.stringify({ t, at: new Date().toISOString(), v: VERSION, ...d })); }

// the phone's code: client.js and what it imports (the Colyseus SDK, Rapier, Rex's joystick, ZzFX), bundled by
// esbuild when the server starts. Phaser itself is loaded by its own script tag.
function bundle() {
  return esbuild.build({
    entryPoints: [path.join(__dirname, 'client.js')], bundle: true, write: false, format: 'iife', platform: 'browser',
    target: 'es2022', minify: true, sourcemap: false, logLevel: 'warning',
    alias: { phaser: path.join(__dirname, 'shared/phaser-global.js') },   // Rex's plugins import Phaser; use the page's copy
  }).then(r => r.outputFiles[0].contents);
}

async function main() {
  await init();   // Rapier, Recast and the behavior tree load WebAssembly / ES modules
  // the two scripts are big (the bundle is mostly Rapier's WebAssembly), so they're compressed once here
  const packed = buf => ({ raw: buf, br: zlib.brotliCompressSync(buf, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 9 } }), gzip: zlib.gzipSync(buf, { level: 9 }) });
  const scripts = { '/bundle.js': packed(Buffer.from(await bundle())), '/phaser.min.js': packed(fs.readFileSync(path.join(__dirname, 'node_modules/phaser/dist/phaser.min.js'))) };
  const gameServer = new Server({
    greet: false,
    transport: new WebSocketTransport(),
    express: app => {
      const file = (url, f) => app.get(url, (req, res) => res.sendFile(path.join(__dirname, f)));
      file('/', 'index.html');
      for (const [url, s] of Object.entries(scripts)) app.get(url, (req, res) => {
        const enc = req.acceptsEncodings('br', 'gzip');
        res.type('js').set('Vary', 'Accept-Encoding');
        if (enc) res.set('Content-Encoding', enc);
        res.send(s[enc || 'raw']);
      });
    },
  });
  // a phone joins the fullest room with space, so people end up in the same matches (not one each, with bots)
  gameServer.define('battle', BattleRoom).sortBy({ clients: -1 });
  await gameServer.listen(PORT);
  console.log(`Rustfall running on http://localhost:${PORT}`);
}
main();
