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
const { schema, t } = require('@colyseus/schema');
const { init, createMatch, SLOTS, TICK, EXTRACT, armorOf } = require('./game');
const { BUILDS } = require('./shared/sim');

const PORT = +process.env.PORT || 3000;

// ---------- what every phone sees, kept in sync by Colyseus (only changes are sent) ----------
const Player = schema({
  id: t.uint16().default(0), name: t.string().default(''), color: t.string().default(''), s: t.string().default('spec'),
  x: t.float32().default(0), y: t.float32().default(0), aim: t.float32().default(0), hurt: t.boolean().default(false), stim: t.boolean().default(false),
  hp: t.uint8().default(100), ar: t.uint8().default(0), arMax: t.uint8().default(0),
  weapon: t.string().default(''), armor: t.string().default(''), gadget: t.string().default(''), offer: t.uint32().default(0),
  kills: t.uint8().default(0), place: t.uint8().default(0), killer: t.string().default(''), build: t.string().default(''), side: t.string().default('human'), bot: t.boolean().default(false),
  salvage: t.uint16().default(0), relics: t.uint8().default(0), ext: t.uint8().default(0),   // what it carries; how far through extracting (0-100)
}, 'Player');
const Item = schema({ x: t.int16().default(0), y: t.int16().default(0), k: t.string().default('m'), v: t.string().default('') }, 'Item');
const Pad = schema({ x: t.int16().default(0), y: t.int16().default(0), open: t.boolean().default(false), in: t.uint8().default(0) }, 'Pad');   // in: seconds until it opens
const Crate = schema({ x: t.int16().default(0), y: t.int16().default(0), open: t.boolean().default(false), t: t.float32().default(0) }, 'Crate');
const Zone = schema({
  x: t.int16().default(0), y: t.int16().default(0), r: t.int16().default(0),   // the storm's edge now
  tx: t.int16().default(0), ty: t.int16().default(0), tr: t.int16().default(0), // where it closes to next
  left: t.uint8().default(0), shrinking: t.boolean().default(false),
}, 'Zone');
const State = schema({
  phase: t.string().default('live'), t: t.uint16().default(0), size: t.uint16().default(0), match: t.uint16().default(0),
  alive: t.uint8().default(0), join: t.boolean().default(true), next: t.uint8().default(0), over: t.uint8().default(0),
  zone: Zone, players: t.map(Player), items: t.map(Item), crates: t.array(Crate), pads: t.array(Pad), feed: t.array('string'),
}, 'State');
// one step of the move stick (length up to 1): what the phone sends 30 times a second
const MoveInput = schema({ dx: t.float32().default(0), dy: t.float32().default(0) }, 'MoveInput');

// every other message is checked before it reaches the game (zod); Colyseus disconnects a phone that sends a malformed one
const Aim = z.object({ a: z.number().finite().nullable(), f: z.union([z.literal(0), z.literal(1)]) });
const Equip = z.object({ id: z.number().int().positive() });
const Name = z.object({ name: z.string().max(40) });
const Build = z.object({ id: z.enum(Object.keys(BUILDS)) });
const Side = z.object({ id: z.enum(['human', 'visitor']) });

// copy the plain match objects into the synced state; Colyseus only sends what changed
const set = (o, k, v) => { if (o[k] !== v) o[k] = v; };
function mirror(m, st) {
  const info = m.info(), z = m.zone;
  set(st, 'phase', m.phase); set(st, 't', m.time | 0); set(st, 'size', m.size);
  set(st, 'alive', info.alive); set(st, 'join', info.join); set(st, 'next', Math.max(0, info.next)); set(st, 'over', info.over);
  const sz = st.zone;
  set(sz, 'x', z.x | 0); set(sz, 'y', z.y | 0); set(sz, 'r', z.r | 0); set(sz, 'tx', z.to.x | 0); set(sz, 'ty', z.to.y | 0); set(sz, 'tr', z.to.r | 0);
  set(sz, 'left', Math.ceil(z.left)); set(sz, 'shrinking', !!z.shrinking);

  const ps = m.players;
  for (const key of [...st.players.keys()]) if (!ps[key]) st.players.delete(key);
  for (const p of Object.values(ps)) {
    let s = st.players.get(String(p.id));
    if (!s) { s = new Player(); s.id = p.id; st.players.set(String(p.id), s); }
    set(s, 'name', p.name); set(s, 'color', p.color); set(s, 's', p.state);
    set(s, 'x', p.x); set(s, 'y', p.y); set(s, 'aim', Math.round(p.aim * 50) / 50);
    set(s, 'hurt', m.time - p.hurtT < 0.15); set(s, 'stim', p.stimT > 0);
    set(s, 'hp', Math.max(0, Math.ceil(p.hp))); set(s, 'ar', Math.ceil(p.ar)); set(s, 'arMax', armorOf(p));
    for (const sl of SLOTS) set(s, sl, p.kit[sl]);
    set(s, 'offer', p.offer ? p.offer.id : 0); set(s, 'kills', p.kills); set(s, 'place', p.place); set(s, 'killer', p.killer || ''); set(s, 'build', p.build); set(s, 'side', p.side); set(s, 'bot', !!p.bot);
    set(s, 'salvage', Math.min(65535, p.salvage || 0)); set(s, 'relics', Math.min(255, p.relics || 0)); set(s, 'ext', Math.min(100, Math.round(100 * (p.ext || 0) / EXTRACT)));
  }

  const ids = new Set(m.items.map(it => String(it.id)));
  for (const key of [...st.items.keys()]) if (!ids.has(key)) st.items.delete(key);
  for (const it of m.items) if (!st.items.has(String(it.id))) {
    const s = new Item(); s.x = it.x | 0; s.y = it.y | 0; s.k = it.k; s.v = String(it.v); st.items.set(String(it.id), s);
  }

  if (st.crates.length !== m.crates.length) st.crates.clear();
  m.crates.forEach((c, i) => {
    let s = st.crates[i];
    if (!s) { s = new Crate(); st.crates.push(s); }
    set(s, 'x', c.x | 0); set(s, 'y', c.y | 0); set(s, 'open', c.open); set(s, 't', Math.round(c.t * 10) / 10);
  });

  if (st.pads.length !== m.pads.length) st.pads.clear();
  m.pads.forEach((d, i) => {
    let s = st.pads[i];
    if (!s) { s = new Pad(); st.pads.push(s); }
    set(s, 'x', d.x | 0); set(s, 'y', d.y | 0); set(s, 'open', d.open); set(s, 'in', Math.max(0, Math.ceil(d.at - m.time)));
  });

  const feed = m.feed.map(f => f.text);
  if (feed.join('\n') !== st.feed.join('\n')) { st.feed.clear(); for (const f of feed) st.feed.push(f); }
}

class BattleRoom extends Room {
  maxClients = 8;   // people; bots fill the rest of the match

  inputs = this.defineInput(MoveInput);   // the move stick, buffered per phone

  messages = {
    aim: validate(Aim, (client, d) => this.match.input(client.userData.p, 'aim', d)),       // aim stick and trigger
    equip: validate(Equip, (client, d) => this.match.input(client.userData.p, 'equip', d)), // take the gear you're standing on
    name: validate(Name, (client, d) => this.match.input(client.userData.p, 'name', d)),
    build: validate(Build, (client, d) => this.match.input(client.userData.p, 'build', d)),   // the starter build for your next launch
    side: validate(Side, (client, d) => this.match.input(client.userData.p, 'side', d)),      // human or Visitor drone (its look)
  };

  onCreate() {
    this.state = new State();
    this.state.zone = new Zone();
    // SEED=<n> starts the room on that seed: a match the log names replays, as far as bots go (people never play the same twice)
    this.match = createMatch({ seed: process.env.SEED ? +process.env.SEED >>> 0 : undefined, onWalls: walls => {
      this.walls = walls; this.state.match++; this.broadcast('walls', walls);
      console.log(`room ${this.roomId} match ${this.state.match} seed ${this.match.seed}`);   // to replay a match someone reports
    } });
    this.match.syncBots();
    this.match.newMatch();     // a city to show behind the first matchmaking countdown
    this.match.startLobby();
    this.setPatchRate(TICK);
    this.setFixedTimestep(() => {
      // one buffered stick input per phone per step (if one is late, the drone keeps its last heading)
      for (const client of this.clients) {
        const inp = client.userData && this.inputs.get(client.sessionId).next();
        if (inp) this.match.input(client.userData.p, 'input', inp);
      }
      this.match.update();
      mirror(this.match, this.state);
      // shots, hits and deaths go out as one-off events: each phone draws its own tracers and sparks
      if (this.match.events.length) this.broadcast('ev', this.match.events);
    }, 1000 / TICK);
  }

  onJoin(client, options) {
    const p = this.match.addPlayer('Raider', false);
    this.match.input(p, 'name', { name: options && options.name });
    this.match.syncBots();
    client.userData = { p };
    client.send('you', { id: p.id });
    client.send('walls', this.walls);
    mirror(this.match, this.state);
  }

  onLeave(client) {
    if (client.userData) this.match.removePlayer(client.userData.p);
  }

  onDispose() { this.match.dispose(); }
}

// the phone's code: client.js and what it imports (the Colyseus SDK, Rapier, nipplejs, ZzFX), bundled by
// esbuild when the server starts. Phaser itself is loaded by its own script tag.
function bundle() {
  return esbuild.build({
    entryPoints: [path.join(__dirname, 'client.js')], bundle: true, write: false, format: 'iife', platform: 'browser',
    target: 'es2022', minify: true, sourcemap: false, logLevel: 'warning',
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
  gameServer.define('battle', BattleRoom);
  await gameServer.listen(PORT);
  console.log(`Rustfall running on http://localhost:${PORT}`);
}
main();
