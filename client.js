// Rustfall client: a Phaser scene drawing the match that Colyseus keeps in sync with the server.
// The 8-bit look: every sprite is built from strings of palette letters, and the world camera
// zooms in so one art pixel is PX screen pixels. A second camera draws the HUD at screen scale.
const PX = 3;                                    // screen px per art pixel
let room = null, me = 0, GEAR = {}, SLOTS = ['weapon', 'armor', 'gadget'], walls = [], offerId = 0, watchId = 0, wonMatch = -1;
let dpr = window.devicePixelRatio || 1;

// ---------- a tiny 3x5 pixel font (5 rows of 3) ----------
const GLYPHS = {
  A: '.#. #.# ### #.# #.#', B: '##. #.# ##. #.# ##.', C: '.## #.. #.. #.. .##', D: '##. #.# #.# #.# ##.', E: '### #.. ##. #.. ###',
  F: '### #.. ##. #.. #..', G: '.## #.. #.# #.# .##', H: '#.# #.# ### #.# #.#', I: '### .#. .#. .#. ###', J: '..# ..# ..# #.# .#.',
  K: '#.# #.# ##. #.# #.#', L: '#.. #.. #.. #.. ###', M: '#.# ### ### #.# #.#', N: '##. #.# #.# #.# #.#', O: '.#. #.# #.# #.# .#.',
  P: '##. #.# ##. #.. #..', Q: '.#. #.# #.# ##. .##', R: '##. #.# ##. #.# #.#', S: '.## #.. .#. ..# ##.', T: '### .#. .#. .#. .#.',
  U: '#.# #.# #.# #.# ###', V: '#.# #.# #.# #.# .#.', W: '#.# #.# ### ### #.#', X: '#.# #.# .#. #.# #.#', Y: '#.# #.# .#. .#. .#.',
  Z: '### ..# .#. #.. ###', 0: '### #.# #.# #.# ###', 1: '.#. ##. .#. .#. ###', 2: '##. ..# .#. #.. ###', 3: '##. ..# .#. ..# ##.',
  4: '#.# #.# ### ..# ..#', 5: '### #.. ##. ..# ##.', 6: '.## #.. ### #.# ###', 7: '### ..# .#. .#. .#.', 8: '### #.# ### #.# ###',
  9: '### #.# ### ..# ##.', '/': '..# ..# .#. #.. #..', '.': '... ... ... ... .#.', ',': '... ... ... .#. #..', '!': '.#. .#. .#. ... .#.',
  '?': '##. ..# .#. ... .#.', ':': '... .#. ... .#. ...', '+': '... .#. ### .#. ...', '-': '... ... ### ... ...', "'": '.#. .#. ... ... ...',
  '#': '#.# ### #.# ### #.#', '(': '.#. #.. #.. #.. .#.', ')': '.#. ..# ..# ..# .#.', ' ': '... ... ... ... ...',
};
for (const k in GLYPHS) GLYPHS[k] = GLYPHS[k].split(' ').join('');
const FONT_CHARS = Object.keys(GLYPHS).join('');
const clean = s => String(s).replace(/[^\x20-\x7e]/g, '').trim().toUpperCase().split('').filter(c => GLYPHS[c]).join('');
// the canvas version, for the title on the join screen
function canvasText(c, s, x, y, sc, col, align = 'left', shadow = '#000') {
  s = clean(s);
  const w = s.length * 4 * sc - sc, x0 = Math.round(align === 'center' ? x - w / 2 : align === 'right' ? x - w : x);
  for (const [color, off] of shadow ? [[shadow, sc], [col, 0]] : [[col, 0]]) {
    c.fillStyle = color;
    for (let i = 0; i < s.length; i++) for (let k = 0; k < 15; k++) if (GLYPHS[s[i]][k] === '#') c.fillRect(x0 + i * 4 * sc + (k % 3) * sc + off, y + ((k / 3) | 0) * sc + off, sc, sc);
  }
}
const hex = c => parseInt(c.slice(1), 16);

// ---------- sprites: strings of palette letters, baked once into little canvases ----------
const cache = {};
function sprite(key, rows, pal, flip) {
  const id = key + (flip ? '<' : '>');
  if (cache[id]) return cache[id];
  const c = document.createElement('canvas'); c.width = rows[0].length; c.height = rows.length;
  const g = c.getContext('2d');
  rows.forEach((r, y) => [...(flip ? [...r].reverse().join('') : r)].forEach((ch, x) => {
    if (pal[ch]) { g.fillStyle = pal[ch]; g.fillRect(x, y, 1, 1); }
  }));
  c.key = id;
  return (cache[id] = c);
}
const mix = (h1, h2, t) => { const a = hex(h1), b = hex(h2), f = s => Math.round(((a >> s) & 255) * (1 - t) + ((b >> s) & 255) * t);
  return '#' + ((f(16) << 16) | (f(8) << 8) | f(0)).toString(16).padStart(6, '0'); };
const white = rows => Object.fromEntries([...new Set(rows.join(''))].filter(c => c !== '.').map(c => [c, '#fff']));

// a raider drone (11x14): a humanoid frame in pale plating, a faceless helmet with a visor slit that
// glows in the operator's colour (red on drones running on their own), shoulder plates and a chest core
const RAIDER = [
  '....kkk....', '...kaaak...', '..kaAeeek..', '...kAAAk...', '..kkkakkk..', 'kssaaaaassk', 'ksAaacaaAsk',
  '.kkAaaaAkk.', '...kAsAk...', '..kaakaak..', '..kAk.kAk..', '..kak.kak..', '..kAk.kAk..',
];
const RFEET = ['..kkk.kkk..', '.kkk...kkk.'];
function raiderSpr(color, frame, flip, hurt, auto) {
  const rows = [...RAIDER, RFEET[frame]];
  if (hurt) return sprite('rh' + frame, rows, white(rows), flip);
  const glow = auto ? '#ff3a2a' : mix(color, '#ffffff', 0.3);
  return sprite('r' + color + frame + (auto ? 'a' : ''), rows, { k: '#0d0b09', a: '#c4c7cd', A: '#767b84', s: color, e: glow, c: glow }, flip);
}
const CRATE = ['kkkkkkkkk', 'kGGGGGGGk', 'kggyyyggk', 'kGGGGGGGk', 'kgggggggk', 'kgggggggk', 'kkkkkkkkk'];
const CRATE_OPEN = ['kkkkkkkkk', 'kdddddddk', 'kdddddddk', 'kgggggggk', 'kgggggggk', 'kgggggggk', 'kkkkkkkkk'];
const crateSpr = open => sprite('crate' + open, open ? CRATE_OPEN : CRATE, { k: '#141008', G: '#6e7a44', g: '#56603a', y: '#e8b830', d: '#1e1a12' });
const ITEMS = {
  m: () => sprite('med', ['kkkkk', 'kwrwk', 'krrrk', 'kwrwk', 'kkkkk'], { k: '#141008', w: '#f0ece0', r: '#e03a30' }),
  g: key => {   // gear: an icon for its slot, in its colour
    const g = GEAR[key] || { slot: 'weapon', color: '#cccccc' }, c = g.color, d = mix(c, '#000000', 0.45);
    if (g.slot === 'weapon') return sprite('gw' + key, ['kkkkkkk.', 'kggggggk', 'kkcgkkk.', '..kk....'], { k: '#0d0b09', g: '#4a4744', c });
    if (g.slot === 'armor') return sprite('ga' + key, ['kkkkkkk', 'kdcccdk', 'kdcccdk', '.kdcdk.', '..kdk..'], { k: '#0d0b09', c, d });
    return sprite('gg' + key, ['..k..', '.kkk.', 'kcCck', 'kdddk', '.kkk.'], { k: '#0d0b09', c, C: '#ffffff', d });
  },
};

// ---------- the ruins, each pre-rendered once per zoom level ----------
function rng(seed) { let a = seed | 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function wallCanvas(w, U) {
  const W = Math.max(3, Math.round(w.w / U)), H = Math.max(3, Math.round(w.h / U)), F = w.k === 'b' ? 6 : w.k === 'w' ? 4 : 2;
  const c = document.createElement('canvas'); c.width = W; c.height = H + F; c.F = F;
  const g = c.getContext('2d'), r = rng(w.x * 7919 + w.y * 31), ri = (a, b) => Math.floor(a + r() * (b - a));
  const px = (x, y, col, ww = 1, hh = 1) => { g.fillStyle = col; g.fillRect(x, y, ww, hh); };
  if (w.k === 'b') {   // a gutted concrete block
    px(0, 0, '#1c1916', W, H); px(1, 1, '#77716a', W - 2, H - 2);
    for (let x = ri(4, 9); x < W - 2; x += ri(8, 14)) px(x, 1, '#68625b', 1, H - 2);
    for (let i = 0; i < (W * H) / 60; i++) px(ri(1, W - 4), ri(1, H - 4), r() < 0.5 ? '#6a645d' : '#837d74', ri(1, 4), ri(1, 3));
    const holes = 1 + (W * H > 700 ? ri(1, 3) : 0);
    for (let i = 0; i < holes; i++) {
      const hw = ri(4, Math.max(5, W / 3)), hh = ri(3, Math.max(4, H / 3)), hx = ri(2, Math.max(3, W - hw - 2)), hy = ri(2, Math.max(3, H - hh - 2));
      px(hx - 1, hy - 1, '#4e4943', hw + 2, hh + 2); px(hx, hy, '#120f0d', hw, hh);
      for (let k = 0; k < 2; k++) px(hx - 1, hy + ri(0, hh), '#8a5434', hw + 2, 1);
    }
    for (let i = 0; i < 3; i++) { const cx = r() < 0.5 ? 0 : W - 3, cy = r() < 0.5 ? 0 : H - 3; g.clearRect(cx, cy, ri(2, 4), ri(1, 3)); }
    px(0, H, '#1c1916', W, F); px(1, H, '#4c4741', W - 2, F - 1);
    for (let x = 3; x < W - 4; x += 5) if (r() < 0.8) px(x, H + 1, r() < 0.15 ? '#6a4a30' : '#15120f', 2, 3);
    for (let i = 0; i < 2; i++) px(ri(1, W - 2), H, '#38342f', 1, ri(2, F));
  } else if (w.k === 'w') {   // a crumbling brick wall
    px(0, 0, '#1c1410', W, H); px(1, 1, '#7d5c46', W - 2, H - 2);
    for (let y = 2; y < H - 1; y += 2) for (let x = 1 + ((y / 2) % 2) * 2; x < W - 1; x += 4) px(x, y, '#5e4433');
    for (let i = 0; i < Math.max(W, H) / 8; i++) g.clearRect(r() < 0.5 ? 0 : W - 2, ri(0, H), 2, ri(1, 3));
    px(0, H, '#1c1410', W, F); px(1, H, '#553e2f', W - 2, F - 1);
    for (let x = 2; x < W - 2; x += 4) px(x, H + 1, '#43301f', 2, 1);
  } else {   // a burnt-out car
    const horiz = W > H;
    px(0, 0, '#1a1210', W, H); px(1, 1, '#8f4c28', W - 2, H - 2); px(2, 1, '#a8603a', W - 4, 1);
    for (let i = 0; i < (W * H) / 25; i++) px(ri(1, W - 2), ri(1, H - 2), r() < 0.6 ? '#5c3018' : '#b06a40', ri(1, 3), 1);
    if (horiz) { const a = Math.round(W * 0.28), b = Math.round(W * 0.62); px(a, 2, '#2a2f36', 2, H - 4); px(b, 2, '#2a2f36', 2, H - 4); px(a, 2, '#7a8490'); }
    else { const a = Math.round(H * 0.28), b = Math.round(H * 0.62); px(2, a, '#2a2f36', W - 4, 2); px(2, b, '#2a2f36', W - 4, 2); px(2, a, '#7a8490'); }
    px(0, H, '#1a1210', W, F); px(1, H, '#4a2a18', W - 2, F - 1); px(1, H, '#0a0807', 2, F); px(W - 3, H, '#0a0807', 2, F);
  }
  return c;
}
// dusty, cracked asphalt with weeds, tiled
function groundCanvas() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'), r = rng(1234), ri = (a, b) => Math.floor(a + r() * (b - a));
  const px = (x, y, col, w = 1, h = 1) => { g.fillStyle = col; g.fillRect(x & 63, y & 63, w, h); };
  px(0, 0, '#3f3a34', 64, 64);
  for (let i = 0; i < 300; i++) px(ri(0, 64), ri(0, 64), r() < 0.5 ? '#46403a' : '#37322d');
  for (let i = 0; i < 7; i++) { const x = ri(0, 60), y = ri(0, 60); for (let k = 0; k < 14; k++) px(x + ri(-4, 5), y + ri(-3, 4), r() < 0.5 ? '#5a4a38' : '#6a5640', ri(1, 3), 1); }
  for (let i = 0; i < 5; i++) { let x = ri(0, 64), y = ri(0, 64); for (let k = 0; k < ri(5, 14); k++) { px(x, y, '#25211d'); x += ri(-1, 2); y += r() < 0.5 ? 1 : 0; } }
  for (let i = 0; i < 6; i++) { const x = ri(0, 64), y = ri(0, 64); px(x, y, '#5a6630'); px(x + 1, y - 1, '#6e7a38'); if (r() < 0.5) px(x - 1, y, '#4a5428'); }
  for (let i = 0; i < 10; i++) px(ri(0, 64), ri(0, 64), '#6e665c');
  for (let x = 4; x < 60; x += 12) px(x, 31, '#7a6c48', 6, 1);   // faded road paint
  return c;
}
// the title on the join screen
(function drawTitle() {
  const t = document.getElementById('title'), g = t.getContext('2d');
  t.width = 74; t.height = 22; t.style.width = '296px'; t.style.height = '88px';
  g.drawImage(raiderSpr('#ff5c5c', 0, false), 2, 7); g.drawImage(raiderSpr('#4da6ff', 0, true), 61, 7);
  canvasText(g, 'RUSTFALL', 38, 6, 1, '#e8b830', 'center', '#2a1004');
  g.fillStyle = '#c8641e'; g.fillRect(19, 14, 38, 1);
})();
let wins = 0;
try { document.getElementById('name').value = localStorage.rname || ''; wins = +localStorage.rwins || 0; } catch {}
if (wins) document.getElementById('stash').textContent = `Wins: ${wins}`;

// ---------- sound: tiny synthesized blips, no audio files ----------
let actx = null;
function blip(freq, dur, type = 'square', vol = 0.06, slide = 0, noise = false) {
  if (!actx || actx.state !== 'running') return;
  const t0 = actx.currentTime, g = actx.createGain();
  g.gain.setValueAtTime(vol, t0); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur); g.connect(actx.destination);
  let src;
  if (noise) {
    const buf = actx.createBuffer(1, Math.ceil(actx.sampleRate * dur), actx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    src = actx.createBufferSource(); src.buffer = buf;
    const f = actx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = freq; src.connect(f); f.connect(g);
  } else {
    src = actx.createOscillator(); src.type = type; src.frequency.setValueAtTime(freq, t0);
    if (slide) src.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t0 + dur);
    src.connect(g);
  }
  src.start(t0); src.stop(t0 + dur);
}
const SHOT_SOUND = { pistol: [900, 0.07], rifle: [1300, 0.05], scatter: [500, 0.14], rail: [2400, 0.2] };

// ---------- input: left thumb moves, right thumb aims and shoots (mouse aims and clicks, WASD moves) ----------
let stick = null, aimStick = null, aimA = null, mouseAim = false; const R = 60, DEAD = 14;
const keys = {};
const send = (dx, dy) => room && room.send('input', { dx, dy });
const sendAim = (a, f) => room && room.send('aim', { a, f: f ? 1 : 0 });
const meState = () => room && me ? room.state.players.get(String(me)) : null;
const facing = () => { const m = meState(); return m ? m.aim : 0; };
function stickMove(x, y) {
  let dx = x - stick.ox, dy = y - stick.oy; const l = Math.hypot(dx, dy);
  if (l > R) { dx *= R / l; dy *= R / l; }
  stick.x = stick.ox + dx; stick.y = stick.oy + dy;
  send(dx / R, dy / R);
}
function aimMove(x, y) {
  let dx = x - aimStick.ox, dy = y - aimStick.oy; const l = Math.hypot(dx, dy);
  if (l > R) { dx *= R / l; dy *= R / l; }
  aimStick.x = aimStick.ox + dx; aimStick.y = aimStick.oy + dy;
  if (l > DEAD) { aimStick.dragged = true; aimA = Math.atan2(dy, dx); sendAim(aimA, 1); }   // dragging aims and fires
}
function bindInput(canvas) {
  canvas.addEventListener('pointerdown', e => {
    if (e.pointerType === 'mouse') { mouseAim = true; sendAim(aimA, 1); return; }
    if (e.clientX < innerWidth / 2) { if (!stick) stick = { id: e.pointerId, ox: e.clientX, oy: e.clientY, x: e.clientX, y: e.clientY }; }
    else if (!aimStick) aimStick = { id: e.pointerId, ox: e.clientX, oy: e.clientY, x: e.clientX, y: e.clientY, dragged: false };
  });
  addEventListener('pointermove', e => {
    if (e.pointerType === 'mouse' && room) { mouseAim = true; aimA = Math.atan2(e.clientY - innerHeight / 2, e.clientX - innerWidth / 2); sendAim(aimA, e.buttons & 1); return; }
    if (stick && e.pointerId === stick.id) stickMove(e.clientX, e.clientY);
    if (aimStick && e.pointerId === aimStick.id) aimMove(e.clientX, e.clientY);
  });
  const end = e => {
    if (e.pointerType === 'mouse') { sendAim(aimA, 0); return; }
    if (stick && e.pointerId === stick.id) { stick = null; send(0, 0); }
    if (aimStick && e.pointerId === aimStick.id) {
      if (!aimStick.dragged) sendAim(facing(), 1);   // a tap fires once the way you're facing
      aimStick = null; aimA = null; sendAim(null, 0);
    }
  };
  addEventListener('pointerup', end); addEventListener('pointercancel', end);
  const keyInput = () => send((keys.d || keys.arrowright ? 1 : 0) - (keys.a || keys.arrowleft ? 1 : 0), (keys.s || keys.arrowdown ? 1 : 0) - (keys.w || keys.arrowup ? 1 : 0));
  addEventListener('keydown', e => { if (e.target.tagName === 'INPUT') return; const k = e.key.toLowerCase(); if (k === ' ') { sendAim(aimA ?? facing(), 1); return; } if (!keys[k]) { keys[k] = 1; keyInput(); } });
  addEventListener('keyup', e => { const k = e.key.toLowerCase(); if (k === ' ') { sendAim(aimA, 0); return; } keys[k] = 0; keyInput(); });
}
document.querySelector('#offer button').addEventListener('pointerdown', e => {
  e.preventDefault(); e.stopPropagation();
  if (room && offerId) room.send('equip', { id: offerId });
});

// ---------- the scene ----------
const mmss = t => `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
class Battle extends Phaser.Scene {
  constructor() { super('battle'); }

  create() {
    // the pixel font, as a Phaser retro font laid out from the glyphs above
    const fc = document.createElement('canvas'); fc.width = FONT_CHARS.length * 4; fc.height = 5;
    const fg = fc.getContext('2d'); fg.fillStyle = '#fff';
    [...FONT_CHARS].forEach((ch, i) => { for (let k = 0; k < 15; k++) if (GLYPHS[ch][k] === '#') fg.fillRect(i * 4 + (k % 3), (k / 3) | 0, 1, 1); });
    this.textures.addCanvas('font', fc);
    this.cache.bitmapFont.add('px', Phaser.GameObjects.RetroFont.Parse(this, { image: 'font', width: 4, height: 5, chars: FONT_CHARS, charsPerRow: FONT_CHARS.length }));
    const dot = document.createElement('canvas'); dot.width = dot.height = 1; const dg = dot.getContext('2d'); dg.fillStyle = '#fff'; dg.fillRect(0, 0, 1, 1);
    this.textures.addCanvas('dot', dot);
    this.textures.addCanvas('ground', groundCanvas());

    // two layers: the world (art pixels, zoomed by the main camera) and the HUD (screen pixels)
    this.world = this.add.layer(); this.hud = this.add.layer();
    this.hudCam = this.cameras.add(0, 0, this.scale.width, this.scale.height).setOrigin(0, 0);
    this.cameras.main.ignore(this.hud); this.hudCam.ignore(this.world);

    this.ground = this.add.tileSprite(0, 0, 4, 4, 'ground').setOrigin(0, 0).setDepth(-1e7); this.world.add(this.ground);
    this.edge = this.add.graphics().setDepth(-9e6); this.world.add(this.edge);
    this.low = this.add.graphics().setDepth(-5e6); this.world.add(this.low);     // shadows on the ground
    this.top = this.add.graphics().setDepth(1e6); this.world.add(this.top);      // tracers, bars, storm edge
    this.storm = this.add.graphics().setDepth(1e6 + 0.5); this.world.add(this.storm);
    this.screen = this.add.graphics().setDepth(-1); this.hud.add(this.screen);    // screen-space dust, haze, markers (art px)
    this.ui = this.add.graphics().setDepth(1); this.hud.add(this.ui);             // HUD bars, panels and sticks
    this.vignette = null;

    // object pools, refilled every frame: images and text in each layer
    this.pools = { wimg: [], wtxt: [], htxt: [], wgfx: [] };
    this.wallImgs = []; this.wallU = 0; this.mapKey = '';
    this.camX = 0; this.camY = 0; this.camSet = false;
    this.seen = {}; this.shots = []; this.lastShot = {}; this.hitMark = 0; this.cutT = -1e9; this.cutLen = 1; this.cutLabel = ''; this.cutPow = 0; this.prevS = '';

    // sparks, dust and blood: Phaser particle emitters, fired in bursts
    const em = (tints, speed, life, scale = 1) => { const e = this.add.particles(0, 0, 'dot', { speed: { min: speed * 0.3, max: speed }, angle: { min: 0, max: 360 },
      lifespan: { min: life * 500, max: life * 1000 }, tint: tints.map(hex), scale, alpha: { start: 1, end: 0.3 }, emitting: false }); e.setDepth(1e6 - 1); this.world.add(e); return e; };
    this.fx = {
      h: em(['#fff4c0', '#ffb030', '#ff6a2a'], 40, 0.25), w: em(['#8a8278', '#5a544c'], 20, 0.3), s: em(['#ff8a3a', '#c0501a'], 17, 0.4),
      x: em(['#c03028', '#6a1a14', '#3a2a20', '#8a7a5c'], 30, 0.7, 2), stim: em(['#ffd23f'], 2, 0.3),
    };

    const g = this.sys.game;
    bindInput(g.canvas);
    actx = this.sound && this.sound.context ? this.sound.context : null;
    addEventListener('resize', () => this.resize());
    this.resize();
  }

  resize() {
    dpr = window.devicePixelRatio || 1;
    const w = innerWidth, h = innerHeight;
    this.scale.resize(Math.round(w * dpr), Math.round(h * dpr)); this.scale.setZoom(1 / dpr);
    this.cameras.main.setSize(this.scale.width, this.scale.height);
    this.hudCam.setSize(this.scale.width, this.scale.height).setZoom(dpr);
    const zoom = Math.min(1, Math.min(w, h) / 600);
    this.U = PX / zoom;                                    // world units per art pixel
    this.cameras.main.setZoom(PX * dpr);
    // the vignette, baked for this screen size
    const LW = Math.ceil(w / PX), LH = Math.ceil(h / PX), vc = document.createElement('canvas'); vc.width = LW; vc.height = LH;
    const vx = vc.getContext('2d'), vg = vx.createRadialGradient(LW / 2, LH / 2, Math.min(LW, LH) * 0.35, LW / 2, LH / 2, Math.max(LW, LH) * 0.75);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(10,5,0,0.55)'); vx.fillStyle = vg; vx.fillRect(0, 0, LW, LH);
    if (this.vignette) { this.vignette.destroy(); this.textures.remove('vignette'); }
    if (!this.scan) {   // scanlines: every third screen pixel row is a little darker, like a camera feed
      const c = document.createElement('canvas'); c.width = 1; c.height = 3; const g = c.getContext('2d'); g.fillStyle = 'rgba(0,0,0,0.16)'; g.fillRect(0, 2, 1, 1);
      this.textures.addCanvas('scan', c);
      this.scan = this.add.tileSprite(0, 0, 4, 4, 'scan').setOrigin(0, 0).setDepth(0.5); this.hud.add(this.scan);
    }
    this.scan.setSize(w, h);
    this.textures.addCanvas('vignette', vc);
    this.vignette = this.add.image(0, 0, 'vignette').setOrigin(0, 0).setScale(PX).setDepth(-2); this.hud.add(this.vignette);
  }

  // ---- pooled drawing helpers ----
  img(key, canvas, x, y, depth, alpha = 1) {
    if (!this.textures.exists(key)) this.textures.addCanvas(key, canvas);
    const pool = this.pools.wimg; let o = pool[this.ni++];
    if (!o) { o = this.add.image(0, 0, key); this.world.add(o); pool.push(o); }
    if (o.texture.key !== key) o.setTexture(key);
    return o.setPosition(x, y).setOrigin(Math.round(canvas.width / 2) / canvas.width, 1).setDepth(depth).setAlpha(alpha).setVisible(true);
  }
  text(layer, s, x, y, sc, col, align = 'left', depth = 1e6 + 1) {
    const pool = layer === 'w' ? this.pools.wtxt : this.pools.htxt, i = layer === 'w' ? this.nw++ : this.nh++;
    let o = pool[i];
    if (!o) {
      o = { sh: this.add.bitmapText(0, 0, 'px', ''), tx: this.add.bitmapText(0, 0, 'px', '') };
      o.sh.setTint(0x000000);
      (layer === 'w' ? this.world : this.hud).add([o.sh, o.tx]); pool.push(o);
    }
    s = clean(s);
    const w = s.length * 4 * sc - sc, x0 = Math.round(x - (align === 'center' ? w / 2 : align === 'right' ? w : 0));
    for (const [t, off] of [[o.sh, sc], [o.tx, 0]]) {
      if (t.text !== s) t.setText(s);
      t.setScale(sc).setOrigin(0, 0).setPosition(x0 + off, Math.round(y) + off).setDepth(depth).setVisible(true);
    }
    o.tx.setTint(hex(col));
    return w;
  }
  gfx(depth) {   // a graphics object drawn in the world at a depth (guns sort with their raider)
    let o = this.pools.wgfx[this.ng++];
    if (!o) { o = this.add.graphics(); this.world.add(o); this.pools.wgfx.push(o); }
    return o.clear().setDepth(depth).setVisible(true);
  }

  // ---- messages from the room ----
  onWalls(ws) {
    walls = ws || [];
    this.wallU = 0; this.shots = [];
  }
  onEvents(evs) {
    const U = this.U, near = (x, y) => Math.hypot(x - this.camX, y - this.camY) < 700;
    for (const e of evs || []) {
      const [k, x, y] = e;
      if (k === 'b') {   // a shot: [b, x, y, angle, speed, range, shooter]
        const [, , , a, speed, range, who] = e;
        this.shots.push({ x, y, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed, life: range / speed });
        if (this.lastShot[who] !== this.time.now) {
          this.lastShot[who] = this.time.now;
          const p = room.state.players.get(String(who));
          if (p && near(x, y)) { const [f, d] = SHOT_SOUND[p.weapon] || SHOT_SOUND.pistol; blip(f, d, 'square', who === me ? 0.05 : 0.02, -f * 0.6); }
        }
      } else if (k === 'h') {   // a hit: [h, x, y, shooter, victim]
        this.fx.h.explode(4, x / U, y / U - 4);
        const i = this.shots.findIndex(s => Math.hypot(s.x - x, s.y - y) < 40); if (i >= 0) this.shots.splice(i, 1);
        if (e[3] === me) { this.hitMark = this.time.now; blip(1800, 0.05, 'square', 0.05); }
        if (e[4] === me) { this.cameras.main.shake(120, 0.004); blip(160, 0.12, 'sawtooth', 0.06, -80); if (this.time.now - this.cutT > this.cutLen) this.cut(0.18, '', 0.45); }
      } else if (k === 'w') this.fx.w.explode(2, x / U, y / U - 4);
      else if (k === 's') this.fx.s.explode(3, x / U, y / U - 4);
      else if (k === 'x') {   // a death: [x, x, y, killer, victim]
        this.fx.x.explode(14, x / U, y / U - 4);
        if (near(x, y)) blip(300, 0.35, 'square', 0.05, 0, true);
        if (e[3] === me) { this.floater('DRONE DOWN', '#ff5a3a'); this.cameras.main.shake(180, 0.006); }
        if (e[4] === me) this.cameras.main.shake(300, 0.01);
      } else if (k === 'p' && e[1] === me) { this.floater(e[2], e[3]); blip(660, 0.12, 'triangle', 0.05, 440); }
    }
  }
  // a burst of static across the feed: hits, death, and switching between drones' feeds
  cut(len, label = '', pow = 1) { this.cutT = this.time.now; this.cutLen = len * 1000; this.cutLabel = label; this.cutPow = pow; }
  // floating text over you that rises and fades: a Phaser tween
  floater(s, col) {
    const U = this.U, x = Math.round(this.camX / U), y = Math.round(this.camY / U) - 30;
    const t = this.add.bitmapText(x, y, 'px', clean(s)).setOrigin(0.5, 0).setTint(hex(col)).setDepth(1e6 + 2);
    const sh = this.add.bitmapText(x + 1, y + 1, 'px', clean(s)).setOrigin(0.5, 0).setTint(0).setDepth(1e6 + 1.5);
    this.world.add([sh, t]);
    this.tweens.add({ targets: [t, sh], y: '-=22', alpha: 0, duration: 1300, ease: 'Cubic.easeOut', onComplete: () => { t.destroy(); sh.destroy(); } });
  }

  // the floor and the barrier around the map, rebuilt when the map or zoom changes
  buildMap(size, U) {
    const key = size + '@' + U;
    if (key === this.mapKey) return; this.mapKey = key;
    const half = size / 2, P = v => Math.round(v / U), M0 = P(-half), M1 = P(half), LW = Math.ceil(innerWidth / PX) + 8, LH = Math.ceil(innerHeight / PX) + 8;
    this.ground.setPosition(M0 - LW, M0 - LH).setSize(M1 - M0 + 2 * LW, M1 - M0 + 2 * LH);
    this.ground.tilePositionX = M0 - LW; this.ground.tilePositionY = M0 - LH;
    const e = this.edge.clear();
    e.fillStyle(0x0c0804, 0.62);   // the wasteland beyond is darker
    e.fillRect(M0 - LW, M0 - LH, M1 - M0 + 2 * LW, LH); e.fillRect(M0 - LW, M1, M1 - M0 + 2 * LW, LH);
    e.fillRect(M0 - LW, M0, LW, M1 - M0); e.fillRect(M1, M0, LW, M1 - M0);
    e.fillStyle(0x2a1e12, 1);
    e.fillRect(M0 - 3, M0 - 3, M1 - M0 + 6, 3); e.fillRect(M0 - 3, M1, M1 - M0 + 6, 3); e.fillRect(M0 - 3, M0, 3, M1 - M0); e.fillRect(M1, M0, 3, M1 - M0);
  }
  buildWalls(U) {
    if (this.wallU === U && this.wallImgs.length === walls.length) return;
    for (const o of this.wallImgs) { const k = o.texture.key; o.destroy(); this.textures.remove(k); }
    this.wallImgs = walls.map((wl, i) => {
      const c = wallCanvas(wl, U), key = `wall${i}@${U}@${wl.x},${wl.y}`;
      if (!this.textures.exists(key)) this.textures.addCanvas(key, c);
      const o = this.add.image(Math.round(wl.x / U), Math.round(wl.y / U) - c.F, key).setOrigin(0, 0).setDepth((wl.y + wl.h) / U);
      this.world.add(o); return o;
    });
    this.wallU = U;
  }

  update(now, delta) {
    const dt = Math.min(0.05, delta / 1000);
    this.ni = this.nw = this.nh = this.ng = 0;
    this.low.clear(); this.top.clear(); this.screen.clear(); this.ui.clear();
    if (room && room.state && room.state.zone && me) this.draw(now, dt);
    for (const o of this.pools.wimg.slice(this.ni)) o.setVisible(false);
    for (const o of this.pools.wtxt.slice(this.nw)) { o.sh.setVisible(false); o.tx.setVisible(false); }
    for (const o of this.pools.htxt.slice(this.nh)) { o.sh.setVisible(false); o.tx.setVisible(false); }
    for (const o of this.pools.wgfx.slice(this.ng)) o.setVisible(false);
  }

  draw(now, dt) {
    const st = room.state, w = innerWidth, h = innerHeight, U = this.U, P = v => Math.round(v / U);
    const LW = Math.ceil(w / PX), LH = Math.ceil(h / PX);
    const players = [...st.players.values()], self = st.players.get(String(me)) || { x: 0, y: 0, s: 'spec', hp: 100 };
    const kitOf = p => [p.weapon, p.armor, p.gadget];
    const half = st.size / 2;
    this.buildMap(st.size, U); this.buildWalls(U);

    // smooth everyone between server updates
    for (const p of players) {
      const s = this.seen[p.id] || (this.seen[p.id] = { x: p.x, y: p.y, rx: p.x, ry: p.y, moving: 0 });
      if (Math.hypot(p.x - s.x, p.y - s.y) > 0.5) s.moving = now;
      s.x = p.x; s.y = p.y;
      if (Math.hypot(p.x - s.rx, p.y - s.ry) > 80) { s.rx = p.x; s.ry = p.y; }
      else { s.rx += (p.x - s.rx) * Math.min(1, dt * 20); s.ry += (p.y - s.ry) * Math.min(1, dt * 20); }
      if (p.id === me && st.phase === 'over' && p.place === 1 && wonMatch < 0) { wonMatch = 1; wins++; try { localStorage.rwins = wins; } catch {} }
    }
    if (st.phase === 'live') wonMatch = -1;
    const pos = p => this.seen[p.id] || p;
    // the camera follows you, or once you're out, whoever got you
    if (self.s === 'in' || !this.camSet) { const s = pos(self); this.camX = s.rx ?? s.x; this.camY = s.ry ?? s.y; this.camSet = true; }
    else {
      const live = players.filter(p => p.s === 'in');
      const f = live.find(p => p.name === self.killer) || live.find(p => p.id === watchId) || live.find(p => !p.name.includes('🤖')) || live[0];
      if (f && f.id !== watchId) {   // cut to another drone's feed
        if (watchId && this.time.now - this.cutT > this.cutLen) this.cut(0.35, 'SWITCHING FEED', 0.8);
        watchId = f.id; this.camX = pos(f).rx; this.camY = pos(f).ry;
      }
      if (f) { this.camX += (pos(f).rx - this.camX) * Math.min(1, dt * 8); this.camY += (pos(f).ry - this.camY) * Math.min(1, dt * 8); }
    }
    if (this.prevS === 'in' && self.s === 'dead') { this.cut(0.9, '', 1); blip(120, 0.6, 'square', 0.06, 0, true); }
    if (this.prevS && this.prevS !== 'in' && self.s === 'in') { this.cut(0.45, 'FEED ONLINE', 0.8); watchId = 0; }
    this.prevS = self.s;
    this.cameras.main.centerOn(Math.round(this.camX / U), Math.round(this.camY / U));
    const step = Math.floor(now / 140) % 2, blink = Math.floor(now / 250) % 2 === 0;
    const lo = this.low, top = this.top;

    // loot on the ground
    let near = null, nd = 130;   // only the nearest piece of gear shows its name
    st.items.forEach((it, id) => { const d = Math.hypot(it.x - this.camX, it.y - this.camY); if (it.k === 'g' && d > 32 && d < nd) { nd = d; near = id; } });
    st.items.forEach((it, id) => {
      const X = P(it.x), Y = P(it.y) + Math.round(Math.sin(now / 250 + it.x) * 0.8);
      lo.fillStyle(0, 0.45); lo.fillRect(X - 3, P(it.y) + 1, 7, 1);
      const c = ITEMS[it.k](it.v); this.img(c.key, c, X, Y, -4e6);
      if (it.k === 'g') {
        if ((now + it.x * 7) % 1400 < 120) { top.fillStyle(0xffffff, 1); top.fillRect(X + 2, Y - 6, 1, 1); }   // a glint draws the eye
        if (near === id && GEAR[it.v]) this.text('w', GEAR[it.v].name, X, Y - 13, 1, GEAR[it.v].color, 'center');
      }
    });
    // wall shadows
    lo.fillStyle(0, 0.3);
    for (const wl of walls) lo.fillRect(P(wl.x) + 2, P(wl.y) + 2, Math.round(wl.w / U), Math.round(wl.h / U));

    // crates and raiders sort by depth with the walls, so nearer things overlap farther ones
    st.crates.forEach(c => {
      const cs = crateSpr(c.open); this.img(cs.key, cs, P(c.x), P(c.y) + 3, c.y / U);
      if (!c.open && c.t > 0) { top.fillStyle(0x0b0a08, 1); top.fillRect(P(c.x) - 5, P(c.y) - 8, 11, 3); top.fillStyle(0xe8b830, 1); top.fillRect(P(c.x) - 4, P(c.y) - 7, Math.round(9 * Math.min(1, c.t)), 1); }
    });
    for (const p of players) if (p.s === 'in') {
      const s = pos(p), X = Math.round(s.rx / U), Y = Math.round(s.ry / U);
      if (p.stim && Math.random() < 0.6) this.fx.stim.explode(1, X + (Math.random() - 0.5) * 4, Y - 2);
      const aim = p.id === me && aimA !== null ? aimA : p.aim;   // your own aim shows instantly
      const moving = now - s.moving < 150, flip = Math.cos(aim) < 0, gunBehind = Math.sin(aim) < 0;
      lo.fillStyle(0, 0.5); lo.fillRect(X - 4, Y + 3, 9, 2);
      const spr = raiderSpr(p.color, moving ? step : 0, flip, p.hurt, p.name.includes('🤖'));
      this.img(spr.key, spr, X, Y + 4, s.ry / U);
      const gg = this.gfx(s.ry / U + (gunBehind ? -0.01 : 0.01));   // the gun, pointing where they aim
      const ca = Math.cos(aim), sa = Math.sin(aim), gx = X + (flip ? -2 : 2), gy = Y - 3;
      for (let i = 2; i < 8; i++) { gg.fillStyle(i === 7 ? hex((GEAR[p.weapon] || {}).color || '#cccccc') : 0x1e1c1a, 1); gg.fillRect(Math.round(gx + ca * i), Math.round(gy + sa * i), 1, 1); }
      if (now - (this.lastShotAt(p.id)) < 70) {   // muzzle flash
        gg.fillStyle(0xfff4a0, 1); gg.fillRect(Math.round(gx + ca * 9) - 1, Math.round(gy + sa * 9) - 1, 2, 2);
        gg.fillStyle(0xffb030, 1); gg.fillRect(Math.round(gx + ca * 10), Math.round(gy + sa * 10), 1, 1);
      }
    }

    // your aim line while you aim: a dotted line out to your gun's range
    if (self.s === 'in' && aimA !== null && GEAR[self.weapon]) {
      const s = pos(self), rr = GEAR[self.weapon].range / U, X = Math.round(s.rx / U), Y = Math.round(s.ry / U) - 3;
      top.fillStyle(0xfff0c8, 0.55);
      for (let i = 8; i < rr; i += 4) top.fillRect(Math.round(X + Math.cos(aimA) * i), Math.round(Y + Math.sin(aimA) * i), 1, 1);
    }
    // shots: tracers moved along from the shot events, stopped by walls
    this.shots = this.shots.filter(b => {
      b.life -= dt;
      const nx = b.x + b.vx * dt, ny = b.y + b.vy * dt;
      if (b.life <= 0 || Math.abs(nx) > half || Math.abs(ny) > half || walls.some(wl => nx > wl.x && nx < wl.x + wl.w && ny > wl.y && ny < wl.y + wl.h)) return false;
      b.x = nx; b.y = ny; return true;
    });
    for (const b of this.shots) {
      const X = P(b.x), Y = P(b.y) - 3, l = Math.hypot(b.vx, b.vy) || 1;
      for (let i = 3; i > 0; i--) { top.fillStyle(i === 3 ? 0xa05a1a : i === 2 ? 0xe8a040 : 0xffe27a, 1); top.fillRect(Math.round(X - (b.vx / l) * (i - 1) * 1.5), Math.round(Y - (b.vy / l) * (i - 1) * 1.5), 1, 1); }
    }
    // names and health above raiders
    for (const p of players) if (p.s === 'in') {
      const s = pos(p), X = Math.round(s.rx / U), Y = Math.round(s.ry / U);
      this.text('w', p.name, X, Y - 22, 1, p.id === me ? '#ffffff' : p.color, 'center');
      top.fillStyle(0x0b0a08, 1); top.fillRect(X - 7, Y - 16, 15, 4); top.fillStyle(0x3a0c10, 1); top.fillRect(X - 6, Y - 15, 13, 2);
      top.fillStyle(p.hp < 30 && blink ? 0xff8a8a : 0xd8232e, 1); top.fillRect(X - 6, Y - 15, Math.max(1, Math.round(13 * p.hp / 100)), 2);
      if (p.ar) { top.fillStyle(0x7ab8ff, 1); top.fillRect(X - 6, Y - 15, Math.max(1, Math.round(13 * p.ar / 100)), 1); }
    }
    // the storm: rust-red dust outside the circle (a very thick ring), and a dotted line where it will close to next
    // one polygon: a big square with a circular hole cut in it through a seam on the right
    const z = st.zone, B = Math.ceil(st.size / U) * 2 + LW + LH, cx = P(z.x), cy = P(z.y), zr = Math.max(0.5, z.r / U), ring = [];
    for (let i = 0; i <= 96; i++) { const a = -(i / 96) * Math.PI * 2; ring.push({ x: cx + Math.cos(a) * zr, y: cy + Math.sin(a) * zr }); }
    ring.push({ x: cx + B, y: cy }, { x: cx + B, y: cy + B }, { x: cx - B, y: cy + B }, { x: cx - B, y: cy - B }, { x: cx + B, y: cy - B }, { x: cx + B, y: cy });
    this.storm.clear().fillStyle(0x963214, 0.42).fillPoints(ring, true);
    top.fillStyle(0xff7a3a, 1);
    for (let i = 0; i < 160; i++) { const a = (i / 160) * Math.PI * 2 + now / 4000; top.fillRect(Math.round(P(z.x) + Math.cos(a) * z.r / U), Math.round(P(z.y) + Math.sin(a) * z.r / U), 1, 1); }
    if (z.tr < z.r - 2) { top.fillStyle(0xffffff, 0.7); for (let i = 0; i < 120; i += 2) { const a = (i / 120) * Math.PI * 2; top.fillRect(Math.round(P(z.tx) + Math.cos(a) * z.tr / U), Math.round(P(z.ty) + Math.sin(a) * z.tr / U), 1, 1); } }

    // ---------- screen space, in art pixels (drawn PX times bigger on the HUD camera) ----------
    const sc = this.screen, rect = (x, y, ww, hh, col, a = 1) => { sc.fillStyle(col, a); sc.fillRect(x * PX, y * PX, ww * PX, hh * PX); };
    rect(0, 0, LW, LH, 0xff8c3c, 0.07);   // dusk haze and drifting dust
    for (let i = 0; i < 24; i++) { const sx = ((i * 97 + now / (40 + i)) % (LW + 20)) - 10, sy = (i * 53 + Math.sin(now / 900 + i) * 6 + now / 300) % LH; rect(Math.round(sx), Math.round(sy), 1, 1, 0xe8c896, 0.35); }
    const inStorm = self.s === 'in' && Math.hypot(self.x - z.x, self.y - z.y) > z.r;
    if (inStorm) for (let i = 0; i < 60; i++) rect(Math.round((i * 131 + now / 3) % LW), Math.round((i * 71 + now / 5 + i * i) % LH), 2, 1, i % 2 ? 0xff7832 : 0x78280f, i % 2 ? 0.5 : 0.6);
    // static: a little while the storm scrambles your signal, a burst on a hit, a lot when the feed cuts
    const cutK = Math.max(0, 1 - (now - this.cutT) / this.cutLen), amt = Math.max(inStorm ? 0.22 : 0, cutK * this.cutPow);
    if (amt > 0) {
      if (amt > 0.5) rect(0, 0, LW, LH, 0x0b0a08, (amt - 0.5) * 1.4);
      for (let i = 0; i < amt * 380; i++) { const v = 60 + ((Math.random() * 170) | 0); rect((Math.random() * LW) | 0, (Math.random() * LH) | 0, 1 + ((Math.random() * 5) | 0), 1, (v << 16) | (v << 8) | v, 0.3 + 0.5 * amt); }
      for (let i = 0; i < 3; i++) rect(0, (Math.random() * LH) | 0, LW, 1 + ((Math.random() * 2) | 0), 0xd8d0c0, 0.2 * amt);
    }
    const ox = LW / 2 - this.camX / U, oy = LH / 2 - this.camY / U;   // world (art px) to screen (art px)
    { // when the safe circle is out of view, a marker at the screen edge points to it
      const X = P(z.tx) + ox, Y = P(z.ty) + oy, d = Math.hypot(self.x - z.tx, self.y - z.ty);
      if (self.s === 'in' && d > z.tr * 0.9 && (X < 3 || X > LW - 3 || Y < 20 || Y > LH - 3)) {
        const mx = Math.round(Math.max(6, Math.min(LW - 7, X))), my = Math.round(Math.max(36, Math.min(LH - 7, Y)));
        rect(mx - 4, my - 4, 9, 9, 0x0b0a08); rect(mx - 3, my - 3, 7, 7, inStorm && blink ? 0xff7a3a : 0xf0ece0); rect(mx - 1, my - 1, 3, 3, 0x0b0a08);
        this.text('h', 'SAFE', Math.max(10, Math.min(LW - 10, mx)) * PX, (my < LH / 2 ? my + 7 : my - 12) * PX, PX, '#f0ece0', 'center');
      }
    }
    if (self.s === 'in' && self.gadget === 'scanner') for (const p of players) {   // scanner: raiders nearby but out of view show at the edge
      if (p.s !== 'in' || p.id === me || Math.hypot(p.x - self.x, p.y - self.y) > 700) continue;
      const X = P(p.x) + ox, Y = P(p.y) + oy;
      if (X > 3 && X < LW - 3 && Y > 20 && Y < LH - 3) continue;
      const mx = Math.round(Math.max(4, Math.min(LW - 5, X))), my = Math.round(Math.max(34, Math.min(LH - 5, Y)));
      rect(mx - 3, my - 3, 7, 7, blink ? 0xff3a2a : 0x7a1a10); rect(mx - 1, my - 1, 3, 3, hex(p.color));
    }

    // the equip card: stand on gear to see how it compares, tap to swap
    const offer = self.s === 'in' && self.offer ? st.items.get(String(self.offer)) : null;
    const card = document.getElementById('offer');
    if (!offer) { if (offerId) { card.style.display = 'none'; offerId = 0; } }
    else if (offerId !== self.offer && GEAR[offer.v]) {
      offerId = self.offer;
      const g = GEAR[offer.v], cur = GEAR[kitOf(self)[SLOTS.indexOf(g.slot)]];
      card.style.display = 'block'; card.style.borderColor = g.color;
      card.querySelector('.slot').textContent = g.slot.toUpperCase();
      card.querySelector('.nm').textContent = g.name; card.querySelector('.nm').style.color = g.color;
      card.querySelector('.ds').textContent = g.desc;
      card.querySelector('.vs').textContent = cur ? `Now: ${cur.name} (${cur.desc.toLowerCase()})` : 'Now: nothing';
    }

    // ---------- HUD (screen pixels) ----------
    const ui = this.ui, live = self.s === 'in';
    this.text('h', `${st.alive} ${st.alive === 1 ? 'DRONE' : 'DRONES'} LEFT`, w / 2, 10, 3, '#e8dcc0', 'center');
    if (st.phase === 'live') {
      const msg2 = inStorm ? 'SIGNAL FAILING: LEAVE THE STORM' : z.shrinking ? `STORM CLOSING ${z.left}` : z.tr < z.r - 2 ? `STORM MOVES IN ${z.left}` : '';
      if (msg2) this.text('h', msg2, w / 2, 32, 2, inStorm ? (blink ? '#ff7a3a' : '#ffd27a') : z.shrinking ? '#ff9a5a' : '#c8bca0', 'center');
    }
    if (live) {
      ui.fillStyle(0x0b0a08, 1); ui.fillRect(10, 10, 84, 10); ui.fillStyle(0x3a0c10, 1); ui.fillRect(12, 12, 80, 6);
      ui.fillStyle(self.hp < 30 && blink ? 0xff8a8a : 0xd8232e, 1); ui.fillRect(12, 12, Math.round(80 * self.hp / 100), 6);
      if (self.ar) { ui.fillStyle(0x7ab8ff, 1); ui.fillRect(12, 12, Math.round(80 * self.ar / 100), 2); }
      kitOf(self).filter(Boolean).forEach((v, i) => GEAR[v] && this.text('h', GEAR[v].name, 10, 26 + i * 9, 1, GEAR[v].color));
      if (now - this.hitMark < 160) {   // hit marker: your shot landed
        const cx = w / 2, cy = h / 2; ui.fillStyle(0xffffff, 0.9);
        for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) for (let k = 5; k < 10; k++) ui.fillRect(cx + dx * k - 1, cy + dy * k - 1, 2, 2);
      }
    }
    this.text('h', `KILLS ${self.kills || 0}`, w - 10, 10, 2, '#c8bca0', 'right');
    { // the feed readout: which drone's camera you're looking through
      const fp = self.s === 'in' ? self : st.players.get(String(watchId));
      if (fp) {
        const x = this.text('h', `FEED ${String(fp.id).padStart(2, '0')}  ${clean(fp.name)}`, 22, h - 22, 1, '#d8d0c0');
        if (blink) { ui.fillStyle(0xff3a2a, 1); ui.fillRect(10, h - 22, 5, 5); }
        if (fp.name.includes('🤖')) this.text('h', 'AUTONOMOUS', 32 + x, h - 22, 1, '#ff7a6a');
      }
    }
    if (now - this.cutT < this.cutLen && this.cutLabel) this.text('h', this.cutLabel, w / 2, Math.round(h * 0.62), 3, '#f0ece0', 'center', 3);
    st.feed.toArray().slice(-4).forEach((f, i) => this.text('h', f, w - 10, 28 + i * 9, 1, '#d8c8a8', 'right'));

    // big messages on a dark band
    const msg = lines => {
      const y0 = Math.max(46, h / 2 - 170), hh = 24 + lines.length * 24;
      ui.fillStyle(0x0e0a06, 0.82); ui.fillRect(0, y0, w, hh); ui.fillStyle(0x6a3a14, 1); ui.fillRect(0, y0, w, 2); ui.fillRect(0, y0 + hh - 2, w, 2);
      lines.forEach(([s, size, c], i) => this.text('h', s, w / 2, y0 + 12 + i * 24 + (i ? 6 : 0), size, c, 'center', 2));
    };
    const soon = st.next > 0 ? [[`NEXT LAUNCH IN ${st.next}`, 2, '#a89f8e']] : [['WATCHING DRONE FEEDS', 1, '#a89f8e']];
    if (st.phase === 'over') {
      const won = players.find(p => p.place === 1);
      const rows = players.filter(p => p.place).sort((a, b) => a.place - b.place).slice(0, 8)
        .map(p => [`#${p.place} ${clean(p.name)}  ${p.kills} K`, 2, p.id === me ? '#ffffff' : p.color]);
      msg([[self.place === 1 ? 'LAST DRONE STANDING!' : won ? `${clean(won.name)} WINS` : 'MATCH OVER', 3, self.place === 1 ? '#8ce36a' : '#e8b830'], ...rows, [`NEXT LAUNCH IN ${st.over}`, 2, '#a89f8e']]);
    } else if (self.s === 'dead') msg([['SIGNAL LOST', 4, '#ff5a3a'], [`PLACED #${self.place}  ${self.kills} KILLS`, 2, '#ffd27a'], [`DOWNED BY ${clean(self.killer)}`, 2, '#e8dcc0'], ...soon]);
    else if (self.s === 'spec') msg([['DRONES IN THE FIELD', 3, '#e8b830'], ...soon]);

    // the sticks: move on the left; aim and fire on the right (a resting fire button shows where)
    if (stick) {
      ui.lineStyle(3, 0xe8c896, 0.35); ui.strokeCircle(stick.ox, stick.oy, R);
      ui.fillStyle(0xe8b830, 0.55); ui.fillCircle(stick.x, stick.y, 18);
    }
    if (live && !mouseAim) {
      const bx = aimStick ? aimStick.ox : w - 70, by = aimStick ? aimStick.oy : h - 110;
      ui.lineStyle(3, 0xff7850, aimStick ? 0.6 : 0.35); ui.strokeCircle(bx, by, aimStick ? R : 40);
      const kx = aimStick ? aimStick.x : bx, ky = aimStick ? aimStick.y : by;
      ui.fillStyle(0xff5a3a, aimStick ? 0.75 : 0.45); ui.fillCircle(kx, ky, 22);
      ui.fillStyle(0xfff3cf, 1); ui.fillRect(kx - 9, ky - 1, 7, 2); ui.fillRect(kx + 3, ky - 1, 7, 2); ui.fillRect(kx - 1, ky - 9, 2, 7); ui.fillRect(kx - 1, ky + 3, 2, 7);
    }
  }
  lastShotAt(id) { return this.lastShot[id] || -1e9; }
}

// ---------- joining: Colyseus finds (or makes) a room with space and keeps its state in sync ----------
document.getElementById('go').onclick = async () => {
  const name = document.getElementById('name').value.trim() || 'Raider';
  try { localStorage.rname = name; } catch {}
  document.getElementById('join').remove();
  const game = new Phaser.Game({
    type: Phaser.AUTO, parent: 'game', backgroundColor: '#16130f', pixelArt: true, roundPixels: true, banner: false,
    scale: { mode: Phaser.Scale.NONE, width: Math.round(innerWidth * dpr), height: Math.round(innerHeight * dpr), zoom: 1 / dpr },
    input: { keyboard: false, mouse: false, touch: false, gamepad: false },
    scene: Battle,
  });
  try {
    const client = new Colyseus.Client(location.origin);
    room = await client.joinOrCreate('battle', { name });
  } catch (e) { console.error(e); setTimeout(() => location.reload(), 2000); return; }
  const scene = () => game.scene.getScene('battle');
  room.onMessage('you', d => { me = d.id; GEAR = d.gear; SLOTS = d.slots; });
  room.onMessage('walls', ws => { const s = scene(); if (s && s.U) s.onWalls(ws); else walls = ws; });
  room.onMessage('ev', evs => { const s = scene(); if (s && s.U) s.onEvents(evs); });
  room.onLeave(() => setTimeout(() => location.reload(), 1000));
};
