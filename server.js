// Rustfall — a tiny 8-bit multiplayer battle royale for phones.
// The server is a Colyseus app: each room runs one match (game.js) for up to 8 people, with bots
// filling the empty places, and Colyseus keeps every phone's copy of the room's state in sync.
// Run: npm install && node server.js   then open http://localhost:3000
const path = require('path');
const { Server, Room } = require('colyseus');
const { WebSocketTransport } = require('@colyseus/ws-transport');
const { schema, t } = require('@colyseus/schema');
const { createMatch, GEAR, SLOTS, TICK, armorOf } = require('./game');

const PORT = +process.env.PORT || 3000;

// ---------- what every phone sees, kept in sync by Colyseus (only changes are sent) ----------
const Player = schema({
  id: t.uint16().default(0), name: t.string().default(''), color: t.string().default(''), s: t.string().default('spec'),
  x: t.int16().default(0), y: t.int16().default(0), aim: t.float32().default(0), hurt: t.boolean().default(false), stim: t.boolean().default(false),
  hp: t.uint8().default(100), ar: t.uint8().default(0), arMax: t.uint8().default(0),
  weapon: t.string().default(''), armor: t.string().default(''), gadget: t.string().default(''), offer: t.uint32().default(0),
  kills: t.uint8().default(0), place: t.uint8().default(0), killer: t.string().default(''),
}, 'Player');
const Item = schema({ x: t.int16().default(0), y: t.int16().default(0), k: t.string().default('m'), v: t.string().default('') }, 'Item');
const Crate = schema({ x: t.int16().default(0), y: t.int16().default(0), open: t.boolean().default(false), t: t.float32().default(0) }, 'Crate');
const Zone = schema({
  x: t.int16().default(0), y: t.int16().default(0), r: t.int16().default(0),   // the storm's edge now
  tx: t.int16().default(0), ty: t.int16().default(0), tr: t.int16().default(0), // where it closes to next
  left: t.uint8().default(0), shrinking: t.boolean().default(false),
}, 'Zone');
const State = schema({
  phase: t.string().default('live'), t: t.uint16().default(0), size: t.uint16().default(0), match: t.uint16().default(0),
  alive: t.uint8().default(0), join: t.boolean().default(true), next: t.uint8().default(0), over: t.uint8().default(0),
  zone: Zone, players: t.map(Player), items: t.map(Item), crates: t.array(Crate), feed: t.array('string'),
}, 'State');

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
    set(s, 'x', p.x | 0); set(s, 'y', p.y | 0); set(s, 'aim', Math.round(p.aim * 50) / 50);
    set(s, 'hurt', m.time - p.hurtT < 0.15); set(s, 'stim', p.stimT > 0);
    set(s, 'hp', Math.max(0, Math.ceil(p.hp))); set(s, 'ar', Math.ceil(p.ar)); set(s, 'arMax', armorOf(p));
    for (const sl of SLOTS) set(s, sl, p.kit[sl]);
    set(s, 'offer', p.offer ? p.offer.id : 0); set(s, 'kills', p.kills); set(s, 'place', p.place); set(s, 'killer', p.killer || '');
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

  const feed = m.feed.map(f => f.text);
  if (feed.join('\n') !== st.feed.join('\n')) { st.feed.clear(); for (const f of feed) st.feed.push(f); }
}

class BattleRoom extends Room {
  maxClients = 8;   // people; bots fill the rest of the match

  messages = {
    input: (client, d) => this.match.input(client.userData.p, 'input', d),   // move stick
    aim: (client, d) => this.match.input(client.userData.p, 'aim', d),       // aim stick and trigger
    equip: (client, d) => this.match.input(client.userData.p, 'equip', d),   // take the gear you're standing on
    name: (client, d) => this.match.input(client.userData.p, 'name', d),
  };

  onCreate() {
    this.state = new State();
    this.state.zone = new Zone();
    this.match = createMatch({ onWalls: walls => { this.walls = walls; this.state.match++; this.broadcast('walls', walls); } });
    this.match.syncBots();
    this.match.newMatch();
    this.setPatchRate(TICK);
    this.setSimulationInterval(() => {
      this.match.update();
      mirror(this.match, this.state);
      // shots, hits and deaths go out as one-off events: each phone draws its own tracers and sparks
      if (this.match.events.length) this.broadcast('ev', this.match.events);
    }, TICK);
  }

  onJoin(client, options) {
    const p = this.match.addPlayer('Raider', false);
    this.match.input(p, 'name', { name: options && options.name });
    this.match.syncBots();
    client.userData = { p };
    client.send('you', { id: p.id, gear: GEAR, slots: SLOTS });
    client.send('walls', this.walls);
    mirror(this.match, this.state);
  }

  onLeave(client) {
    if (client.userData) this.match.removePlayer(client.userData.p);
  }
}

const gameServer = new Server({
  greet: false,
  transport: new WebSocketTransport(),
  express: app => {
    // the client: one page, plus Phaser and the Colyseus SDK straight out of node_modules (no build step)
    const file = (url, f) => app.get(url, (req, res) => res.sendFile(path.join(__dirname, f)));
    file('/', 'index.html');
    file('/client.js', 'client.js');
    file('/phaser.min.js', 'node_modules/phaser/dist/phaser.min.js');
    file('/colyseus.js', 'node_modules/@colyseus/sdk/dist/colyseus.js');
  },
});
gameServer.define('battle', BattleRoom);
gameServer.listen(PORT).then(() => console.log(`Rustfall running on http://localhost:${PORT}`));
