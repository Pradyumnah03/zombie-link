// Rustfall client: a Phaser scene drawing the match that Colyseus keeps in sync with the server.
// The 8-bit look: every sprite is built from strings of palette letters, and the world camera
// zooms in so one art pixel is PX screen pixels. A second camera draws the HUD at screen scale.
// Bundled by esbuild when the server starts (server.js); Phaser itself comes from its own script tag.
import { Client } from '@colyseus/sdk';
import { Predict } from '@colyseus/sdk/predict';
import VirtualJoyStick from 'phaser4-rex-plugins/plugins/virtualjoystick.js';
import { zzfx, ZZFX } from 'zzfx';
import * as S from './shared/sim.js';
import * as L from './shared/lore.js';   // the world's words, from LORE.md
const PX = 3;                                    // screen px per art pixel
const { GEAR, SLOTS, PAD_R, EXTRACT } = S;   // the gear table and extraction sizes are shared with the server
let room = null, me = 0, walls = [], watchId = 0, wonMatch = -1;
let districts = [];   // the city's district centres ({x, y, k}): the ground and the ruins look their kind (a point belongs to the nearest)
const districtOf = (x, y) => (districts.length ? districts.reduce((m, c) => (Math.hypot(c.x - x, c.y - y) < Math.hypot(m.x - x, m.y - y) ? c : m)).k : '');
// the canvas's resolution: screen pixels per CSS pixel, at most RES. The art is PX CSS pixels a pixel, so a lower
// resolution still lands every art pixel on whole screen pixels (the browser scales the canvas up, pixelated), and the
// phone fills far fewer pixels a frame: a 3x phone at 3 fills 9 times as many as at 1, for the same picture.
const RES = (() => { try { return +localStorage.rres || 1; } catch { return 1; } })();   // (localStorage.rres overrides it, to compare)
const resOf = () => Math.min(window.devicePixelRatio || 1, RES);
let dpr = resOf();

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
// 1 when an effect starts at t0, easing to 0 over len ms
const fade = (now, t0, len) => Math.max(0, 1 - (now - t0) / len);
function sprite(key, rows, pal, flip) {
  const id = key + (flip ? '<' : '>');
  if (cache[id]) return cache[id];
  if (typeof pal === 'function') pal = pal();   // a palette can be built lazily, only when the sprite isn't cached yet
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
// glows in the operator's colour (bots too: nothing marks a rig as a bot), shoulder plates and a chest core.
// Drawn three-quarter, facing right (flipped for left); seen from behind (no visor, no core) when walking up.
const RAIDER = ['....kkk....', '...kaaak...', '..kaAeeek..', '...kAAAk...', '..kkkakkk..', 'kssaaaaassk', 'ksAaacaaAsk', '.kkAaaaAkk.', '...kAsAk...'];
// the legs: standing, then a four-step walk (stride, right foot lifted, stride, left foot lifted)
const RLEGS = [
  ['..kaakaak..', '..kAk.kAk..', '..kak.kak..', '..kAk.kAk..', '..kkk.kkk..'],
  ['..kaakaak..', '..kAk.kAk..', '.kak...kak.', '.kAk...kAk.', 'kkk.....kkk'],
  ['..kaakaak..', '..kAk.kAk..', '..kak.kkk..', '..kAk......', '..kkk......'],
  ['..kaakaak..', '..kAk.kAk..', '.kak...kak.', '.kAk...kAk.', 'kkk.....kkk'],
  ['..kaakaak..', '..kAk.kAk..', '..kkk.kak..', '......kAk..', '......kkk..'],
];
// the Visitors' drones: a hovering shell with one eye, trailing feelers that sway as it moves
const VISITOR = ['...kkkkk...', '..kAaaaAk..', '.kAaeeeaAk.', '.kaeEEEeak.', '.kAaeeeaAk.', '..kAaaaAk..', '.kskkkkksk.', 'ksAk.c.kAsk', 'k.sk...ks.k'];
const VTAIL = ['...kAsAk...', '....kak....', '....kAk....', '.....k.....', '....k.k....'];
const shift = (r, n) => (n > 0 ? '.'.repeat(n) + r.slice(0, r.length - n) : n < 0 ? r.slice(-n) + '.'.repeat(-n) : r);
const VSWAY = [[0, 0, 0, 0, 0], [0, 0, 1, 1, 2], [0, 0, 0, 0, 0], [0, 0, -1, -1, -2], [0, 0, 0, 0, 0]];   // per walk step, how far each tail row trails
const backOf = rows => rows.map(r => r.replace(/[eE]/g, 'A').replace(/c/g, 'a'));   // from behind: no visor or eye, no core
// the rows for each look (raider/visitor × front/back × walk frame), built once
const RROWS = {};
for (const visitor of [false, true]) for (const back of [false, true]) for (let f = 0; f < 5; f++) {
  const rows = visitor ? [...VISITOR, ...VTAIL.map((r, i) => shift(r, VSWAY[f][i]))] : [...RAIDER, ...RLEGS[f]];
  RROWS[(visitor ? 'v' : '') + (back ? 'b' : '') + f] = back ? backOf(rows) : rows;
}
// how hard your own shot jolts your view (art px), by gun: heavier guns harder
const SHAKE = { pistol: 2, rifle: 1.5, scatter: 4, rail: 5, smg: 1, bouncer: 2, frag: 6, nailer: 3 };
const SND = { smg: 'rifle', bouncer: 'pistol', frag: 'scatter', nailer: 'rail' };   // the new guns borrow a sound
for (const [k, g] of Object.entries(GEAR)) if (g.like && g.slot === 'weapon') { SHAKE[k] ??= SHAKE[g.like]; SND[k] = 'v' + (SND[g.like] || g.like); }   // Visitor guns: their human twin's kick, a sung version of its sound
function raiderSpr(color, frame, flip, hurt, auto, visitor, back) {
  const v = (visitor ? 'v' : '') + (back ? 'b' : ''), rows = RROWS[v + frame];
  if (hurt) return sprite('rh' + v + frame, rows, () => white(rows), flip);
  return sprite('r' + v + color + frame + (auto ? 'a' : ''), rows, () => { const glow = auto ? '#ff3a2a' : mix(color, '#ffffff', 0.3); return visitor ? { k: '#0d0b09', a: '#3e5058', A: '#25323a', s: color, e: glow, E: '#ffffff', c: glow } : { k: '#0d0b09', a: '#c4c7cd', A: '#767b84', s: color, e: glow, c: glow }; }, flip);
}
// a Seal sentry: the city's old quarantine drone, hazard-yellow, one lens (amber on patrol, red with a rig in its sights)
const SENTRY_ROWS = ['..kkkkk..', '.kyykyyk.', 'kyyLELyyk', 'kkkLELkkk', 'kbbbbbbbk', '.kbkbkbk.', '..k...k..'];
const sentrySpr = (on, hurt) => sprite('sentry' + (hurt ? 'h' : on ? 'o' : 'i'), SENTRY_ROWS, hurt ? { k: '#ffffff', y: '#ffffff', b: '#ffffff', L: '#ffffff', E: '#ffffff' }
  : { k: '#0d0b09', y: '#e8b830', b: '#3a3530', L: '#5a1a10', E: on ? '#ff3a2a' : '#ff9f1c' });
const CRATE = ['kkkkkkkkk', 'kGGGGGGGk', 'kggyyyggk', 'kGGGGGGGk', 'kgggggggk', 'kgggggggk', 'kkkkkkkkk'];
const CRATE_OPEN = ['kkkkkkkkk', 'kdddddddk', 'kdddddddk', 'kgggggggk', 'kgggggggk', 'kgggggggk', 'kkkkkkkkk'];
const crateSpr = open => sprite('crate' + open, open ? CRATE_OPEN : CRATE, { k: '#141008', G: '#6e7a44', g: '#56603a', y: '#e8b830', d: '#1e1a12' });
const vaultSpr = open => sprite('vault' + open, open ? CRATE_OPEN : CRATE, { k: '#0a0e14', G: '#6a86a8', g: '#46607e', y: '#bfe8ff', d: '#121a24' });   // a vault: steel blue, a relic inside
const ITEMS = {
  r: () => sprite('relic', ['..w..', '.wbw.', 'wbBbw', '.wbw.', '..w..'], { w: '#f0f4ff', b: '#7fc8ff', B: '#ffffff' }),   // a relic: something from before
  s: () => sprite('salv', ['.kkk.', 'kyoyk', 'koyok', 'kyoyk', '.kkk.'], { k: '#141008', y: '#e8b830', o: '#a8641e' }),   // salvage
  m: () => sprite('med', ['kkkkk', 'kwrwk', 'krrrk', 'kwrwk', 'kkkkk'], { k: '#141008', w: '#f0ece0', r: '#e03a30' }),
  g: key => {   // gear: an icon for its slot, in its colour
    const g = GEAR[key] || { slot: 'weapon', color: '#cccccc' }, c = g.color, d = mix(c, '#000000', 0.45);
    if (g.make === 'visitor') {   // Visitor make: grown, not machined (rounded, a bright core)
      if (g.slot === 'weapon') return sprite('gw' + key, ['.kkkkk..', 'kddcCck.', '.kkdckkk', '...kk...'], { k: '#0d0b09', d, c, C: '#ffffff' });
      if (g.slot === 'armor') return sprite('ga' + key, ['.kkkkk.', 'kdcCcdk', 'kcdcdck', '.kcdck.', '..kkk..'], { k: '#0d0b09', c, C: '#ffffff', d });
      return sprite('gg' + key, ['.kkk.', 'kcCck', 'kcdck', '.kdk.', '..k..'], { k: '#0d0b09', c, C: '#ffffff', d });
    }
    if (g.slot === 'weapon') return sprite('gw' + key, ['kkkkkkk.', 'kggggggk', 'kkcgkkk.', '..kk....'], { k: '#0d0b09', g: '#4a4744', c });
    if (g.slot === 'armor') return sprite('ga' + key, ['kkkkkkk', 'kdcccdk', 'kdcccdk', '.kdcdk.', '..kdk..'], { k: '#0d0b09', c, d });
    return sprite('gg' + key, ['..k..', '.kkk.', 'kcCck', 'kdddk', '.kkk.'], { k: '#0d0b09', c, C: '#ffffff', d });
  },
};

// ---------- the ruins, each pre-rendered once per zoom level ----------
function rng(seed) { let a = seed | 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
// ivy hanging down a ruin's face and moss along its top: the city is slowly going green
function vines(g, r, W, H) {
  for (let x = 1; x < W - 1; x++) {
    if (r() < 0.25) { g.fillStyle = r() < 0.5 ? '#4e6a30' : '#5e7a38'; g.fillRect(x, 0, 1, 1); }
    if (r() < 0.06) { const len = 2 + Math.floor(r() * Math.min(10, H - 2)); for (let y = 0; y < len; y++) { g.fillStyle = y % 3 ? '#4a6430' : '#6a8a40'; g.fillRect(x + (y % 4 === 3 ? 1 : 0), y, 1, 1); } }
  }
}
function wallCanvas(w, U) {
  const W = Math.max(3, Math.round(w.w / U)), H = Math.max(3, Math.round(w.h / U)), F = { b: 6, w: 4, t: 3, s: 2, f: 3 }[w.k] || 2;
  const c = document.createElement('canvas'); c.width = W; c.height = H + F; c.F = F;
  const g = c.getContext('2d'), r = rng(w.x * 7919 + w.y * 31), ri = (a, b) => Math.floor(a + r() * (b - a));
  const px = (x, y, col, ww = 1, hh = 1) => { g.fillStyle = col; g.fillRect(x, y, ww, hh); };
  const d = districtOf(w.x + w.w / 2, w.y + w.h / 2);
  if (w.k === 'b') {   // a gutted block: concrete, sandstone or slate (downtown is mostly concrete and slate, the ruins sandstone)
    const pals = [['#77716a', '#68625b', '#6a645d', '#837d74', '#4c4741'], ['#8a7a62', '#7a6b55', '#7c6d58', '#9a8a70', '#5a4e3e'], ['#62646a', '#55575d', '#585a60', '#6e7076', '#3e4046']];
    const pick = r(), [base, seam, dk, lt, face] = pals[d === 'ruins' ? (pick < 0.6 ? 1 : 0) : d === 'downtown' ? (pick < 0.55 ? 0 : 2) : pick < 0.5 ? 0 : pick < 0.75 ? 1 : 2];
    px(0, 0, '#1c1916', W, H); px(1, 1, base, W - 2, H - 2);
    for (let x = ri(4, 9); x < W - 2; x += ri(8, 14)) px(x, 1, seam, 1, H - 2);
    for (let i = 0; i < (W * H) / 60; i++) px(ri(1, W - 4), ri(1, H - 4), r() < 0.5 ? dk : lt, ri(1, 4), ri(1, 3));
    // the roof: vents and boxes, a puddle, a patch of moss
    for (let i = 0; i < (W * H) / 260; i++) { const x = ri(2, W - 6), y = ri(2, H - 6); if (r() < 0.6) { px(x, y, '#1c1916', 4, 3); px(x, y, lt, 3, 2); px(x + 1, y, '#9a948a', 1, 1); } else { px(x, y, '#2a3440', ri(3, 6), 2); px(x + 1, y, '#5a6a78'); } }
    for (let i = 0; i < 2; i++) if (r() < 0.6) { const x = ri(2, W - 6), y = ri(2, H - 5); for (let k = 0; k < 8; k++) px(x + ri(0, 5), y + ri(0, 3), r() < 0.5 ? '#4e6a30' : '#5e7a38'); }
    const holes = 1 + (W * H > 700 ? ri(1, 3) : 0);
    for (let i = 0; i < holes; i++) {
      const hw = ri(4, Math.max(5, W / 3)), hh = ri(3, Math.max(4, H / 3)), hx = ri(2, Math.max(3, W - hw - 2)), hy = ri(2, Math.max(3, H - hh - 2));
      px(hx - 1, hy - 1, '#4e4943', hw + 2, hh + 2); px(hx, hy, '#120f0d', hw, hh);
      for (let k = 0; k < 2; k++) px(hx - 1, hy + ri(0, hh), '#8a5434', hw + 2, 1);
    }
    for (let i = 0; i < 3; i++) { const cx = r() < 0.5 ? 0 : W - 3, cy = r() < 0.5 ? 0 : H - 3; g.clearRect(cx, cy, ri(2, 4), ri(1, 3)); }
    px(0, H, '#1c1916', W, F); px(1, H, face, W - 2, F - 1);
    vines(g, r, W, H + F);
    for (let x = 3; x < W - 4; x += 5) if (r() < 0.8) px(x, H + 1, r() < 0.15 ? '#6a4a30' : '#15120f', 2, 3);
    for (let i = 0; i < 2; i++) px(ri(1, W - 2), H, '#38342f', 1, ri(2, F));
  } else if (w.k === 'w') {   // a crumbling wall: red brick, or downtown's grey cinder block
    const cinder = d === 'downtown' ? r() < 0.5 : r() < 0.15, [base, mortar, face, line] = cinder ? ['#6e6a62', '#58544d', '#4a4640', '#3a3631'] : ['#7d5c46', '#5e4433', '#553e2f', '#43301f'];
    px(0, 0, '#1c1410', W, H); px(1, 1, base, W - 2, H - 2);
    if (cinder) { for (let y = 3; y < H - 1; y += 3) px(1, y, mortar, W - 2, 1); for (let y = 1; y < H - 1; y += 3) for (let x = 1 + ((y / 3) % 2) * 3; x < W - 1; x += 6) px(x, y, mortar, 1, 2); }
    else for (let y = 2; y < H - 1; y += 2) for (let x = 1 + ((y / 2) % 2) * 2; x < W - 1; x += 4) px(x, y, mortar);
    for (let i = 0; i < Math.max(W, H) / 24; i++) px(ri(1, W - 3), ri(1, H - 2), r() < 0.5 ? '#2e2420' : '#8a6a50', ri(1, 3), 1);   // scorch and chipped bricks
    for (let i = 0; i < Math.max(W, H) / 8; i++) g.clearRect(r() < 0.5 ? 0 : W - 2, ri(0, H), 2, ri(1, 3));
    px(0, H, '#1c1410', W, F); px(1, H, face, W - 2, F - 1);
    vines(g, r, W, H + F);
    for (let x = 2; x < W - 2; x += 4) px(x, H + 1, line, 2, 1);
  } else if (w.k === 's') {   // sandbags, stacked and sagging
    px(0, 0, '#1c160e', W, H); px(1, 1, '#a89060', W - 2, H - 2);
    const horiz = W >= H, L = horiz ? W : H, T = horiz ? H : W;
    for (let i = 1; i < L - 1; i += 4) for (let j = 1; j < T - 1; j += 3) { const o = (j / 3) % 2 ? 2 : 0;
      horiz ? px(i + o, j, '#7a6440', 1, 2) : px(j, i + o, '#7a6440', 2, 1); horiz ? px(i + o + 1, j, '#c4ac78') : px(j, i + o + 1, '#c4ac78'); }
    px(0, H, '#1c160e', W, F); px(1, H, '#6a5434', W - 2, F - 1);
  } else if (w.k === 't' && r() < 0.45) {   // a dead Visitor walker: a dark shell plated like a beetle, its eye gone dark, legs folded under
    const horiz = W > H, L = horiz ? W : H, T = horiz ? H : W, at = (i, j, col, a = 1, b = 1) => (horiz ? px(i, j, col, a, b) : px(j, i, col, b, a));
    px(0, 0, '#0b0f10', W, H); px(1, 1, '#34444a', W - 2, H - 2);
    for (let i = 3; i < L - 3; i += 6) at(i, 1, '#24303a', 1, T - 2);   // the plates
    for (let i = 2; i < L - 2; i += 5) { at(i, 0, '#161c1e', 2, 2); at(i + 1, T - 2, '#161c1e', 2, 2); }   // folded legs
    const ex = Math.floor(L * 0.7), ey = Math.floor(T / 2) - 2;
    at(ex - 1, ey - 1, '#161c1e', 6, 6); at(ex, ey, '#3a5a5e', 4, 4); at(ex + 1, ey + 1, '#0b0f10', 2, 2);   // the eye
    for (let i = 0; i < (W * H) / 40; i++) px(ri(1, W - 2), ri(1, H - 2), r() < 0.5 ? '#4a5a60' : '#1a2224', ri(1, 3), 1);
    px(0, H, '#0b0f10', W, F); px(1, H, '#24303a', W - 2, F - 1);
    vines(g, r, W, H + F);
  } else if (w.k === 't') {   // a dead tank: hull, tracks, the turret slewed off to one side
    const horiz = W > H;
    px(0, 0, '#10140c', W, H); px(1, 1, '#4a5a34', W - 2, H - 2);
    if (horiz) { px(1, 1, '#2a2e22', W - 2, 3); px(1, H - 4, '#2a2e22', W - 2, 3); for (let x = 2; x < W - 2; x += 3) { px(x, 2, '#5a5e50'); px(x, H - 3, '#5a5e50'); } }
    else { px(1, 1, '#2a2e22', 3, H - 2); px(W - 4, 1, '#2a2e22', 3, H - 2); for (let y = 2; y < H - 2; y += 3) { px(2, y, '#5a5e50'); px(W - 3, y, '#5a5e50'); } }
    const cx = Math.floor(W / 2), cy = Math.floor(H / 2), tr = Math.max(3, Math.floor(Math.min(W, H) / 4));
    px(cx - tr, cy - tr, '#1a2012', tr * 2, tr * 2); px(cx - tr + 1, cy - tr + 1, '#5e6e44', tr * 2 - 2, tr * 2 - 2);
    const len = Math.floor(Math.max(W, H) * 0.45), ang = r() * Math.PI * 2;
    for (let i = tr - 1; i < len; i++) { const x = Math.round(cx + Math.cos(ang) * i), y = Math.round(cy + Math.sin(ang) * i); if (x > 0 && y > 0 && x < W - 1 && y < H - 1) px(x, y, '#2e3826'); }
    for (let i = 0; i < (W * H) / 30; i++) px(ri(1, W - 2), ri(1, H - 2), r() < 0.5 ? '#8a4a24' : '#3a4628', ri(1, 3), 1);   // rust and scorch
    px(0, H, '#10140c', W, F); px(1, H, '#2e3826', W - 2, F - 1);
    vines(g, r, W, H + F);
  } else if (w.k === 'f') {   // chain-link: posts and a see-through mesh (you can see, and shoot, through it)
    const horiz = W >= H, L = horiz ? W : H;
    for (let i = 0; i < L; i++) for (let j = 0; j < (horiz ? H : W); j++) if ((i + j) % 3 === 0 || (i - j + 99) % 3 === 0) { if (r() < 0.75) horiz ? px(i, j, '#8a96a0') : px(j, i, '#8a96a0'); }
    for (let i = 0; i < L; i += 7) horiz ? px(i, 0, '#3a4048', 1, H + F) : px(0, i, '#3a4048', W, 1);
    horiz ? px(0, 0, '#a8b4bc', W, 1) : px(0, 0, '#a8b4bc', 1, H);
    c.see = true;
  } else {   // a burnt-out car: mostly rust, some still showing their old paint
    const horiz = W > H, paint = [['#8f4c28', '#a8603a'], ['#8f4c28', '#a8603a'], ['#4a6a8a', '#6a8aa8'], ['#a8a496', '#c4c0b2'], ['#5a6a3a', '#748452'], ['#8a2a22', '#a8443a']][Math.floor(r() * 6)];
    px(0, 0, '#1a1210', W, H); px(1, 1, paint[0], W - 2, H - 2); px(2, 1, paint[1], W - 4, 1);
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
  g.drawImage(raiderSpr('#ff5c5c', 0, false), 2, 7); g.drawImage(raiderSpr('#3ddbd9', 0, true, false, false, true), 61, 7);   // a human drone and a Visitor's
  canvasText(g, 'RUSTFALL', 38, 6, 1, '#e8b830', 'center', '#2a1004');
  g.fillStyle = '#c8641e'; g.fillRect(19, 14, 38, 1);
})();
// kept on the phone: your wins, your salvage stash (each launch's build costs some), your archive of relics (a full
// set unlocks a build or a perk for good), the plating you've bought, and your run of days with an extraction
let wins = 0, stash = 300, archive = [], plate = 0, streak = 0, lastDay = '', bonusDay = '', unlocked = new Set(['scavenger']);
// and the gear you last got out with: your next launch carries it in (lost if you go down; the build costs nothing then)
let carry = null;
const keepable = kit => { const k = {}; for (const sl of SLOTS) { const v = kit && kit[sl]; if (GEAR[v] && GEAR[v].slot === sl && !S.SIDEARMS.includes(v)) k[sl] = v; } return Object.keys(k).length ? k : null; };
const carryNames = () => carry ? SLOTS.map(sl => carry[sl] && GEAR[carry[sl]].name).filter(Boolean).join(' · ') : '';
const dayOf = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const today = () => dayOf(new Date()), yesterday = () => dayOf(new Date(Date.now() - 864e5));
try {
  document.getElementById('name').value = localStorage.rname || ''; wins = +localStorage.rwins || 0;
  if (localStorage.rstash !== undefined) stash = +localStorage.rstash || 0;
  const RENAMED = { 'A SLEEPING EGG': 'A WORN AIR FILTER' };   // relics the lore renamed: kept under the new name
  archive = JSON.parse(localStorage.rarchive || '[]').map(r => RENAMED[r] || r).filter(r => S.RELICS.includes(r));
  plate = Math.min(S.PLATING.length, +localStorage.rplate || 0);
  carry = keepable(JSON.parse(localStorage.rcarry || 'null'));
  streak = +localStorage.rstreak || 0; lastDay = localStorage.rday || ''; bonusDay = localStorage.rbonus || '';
  for (const id of JSON.parse(localStorage.runlocked || '[]')) if (S.BUILDS[id]) unlocked.add(id);   // unlocked with relics before the archive: kept
  if (+localStorage.rrelics > 0) stash += +localStorage.rrelics * S.DUPE_PAY;   // unnamed relics from before the archive: paid out as salvage, once
  delete localStorage.rrelics;
} catch {}
const rewards = () => S.rewardsOf(archive);
// each relic has two readings, the humans' and the Visitors' (LORE.md): getting one out opens the reading of the side you flew for
const read = new Set(); try { for (const k of JSON.parse(localStorage.rread || '[]')) read.add(k.replace('A SLEEPING EGG|', 'A WORN AIR FILTER|')); } catch {}
for (const r of archive) if (!read.has(r + '|human') && !read.has(r + '|visitor')) read.add(r + '|' + side0());   // relics from before readings: the side you fly now
function side0() { try { return localStorage.rside === 'visitor' ? 'visitor' : 'human'; } catch { return 'human'; } }
const isOpen = id => { const b = S.BUILDS[id], ids = b && b.twin ? [id, b.twin] : [id]; return (b && !b.cost) || ids.some(i => unlocked.has(i) || rewards().has(i)); };   // a build and its twin open together
const streakNow = () => (lastDay === today() || lastDay === yesterday() ? streak : 0);
const saveStash = () => { try { Object.assign(localStorage, { rstash: stash, rarchive: JSON.stringify(archive), rplate: plate, rstreak: streak, rday: lastDay, rbonus: bonusDay, runlocked: JSON.stringify([...unlocked]), rcarry: JSON.stringify(carry), rread: JSON.stringify([...read]) }); } catch {} };
// each part stays whole when the line wraps, and the dot stays with the part before it
const stashLine = () => [`Stash: ${stash} salvage`, carry && `Carrying in: ${carryNames()}`, `Archive ${archive.length}/${S.RELICS.length}`, streakNow() && `${streakNow()}-day streak`, wins && `Wins: ${wins}`]
  .filter(Boolean).map(t => t.replace(/ /g, '\u00a0')).join('\u00a0· ');
document.getElementById('stash').textContent = stashLine();
saveStash();

// operator logs, one shown while waiting for each launch: the world the drones fight over
// the operator log on the launch screen: your side's lines, and now and then one that reads either way (shared/lore.js)
const logFor = (n, sd) => { const own = L.LOGS[sd] || L.LOGS.human, all = [...own, ...L.LOGS.either]; return all[n % all.length]; };

// ---------- sound: ZzFX, tiny synthesized effects, no audio files ----------
const SFX = {   // ZzFX parameter lists: volume, randomness, frequency, attack, sustain, release, shape, curve, slide, ...
  pistol: [0.5, 0.05, 900, 0, 0.01, 0.07, 2, 1, -9, 0, 0, 0, 0, 0, 0, 0.1],
  rifle: [0.4, 0.05, 1300, 0, 0, 0.05, 2, 1, -14, 0, 0, 0, 0, 0, 0, 0.1],
  scatter: [0.7, 0.1, 380, 0, 0.02, 0.15, 4, 1, -3, 0, 0, 0, 0, 0.6],
  rail: [0.6, 0, 2200, 0.01, 0.05, 0.25, 1, 2, -40, 0, 0, 0, 0, 0, 2],
  hit: [0.4, 0, 1800, 0, 0, 0.05, 0],
  hurt: [0.7, 0, 170, 0, 0.03, 0.12, 2, 1, -5],
  wreck: [1, 0.1, 90, 0, 0.1, 0.45, 4, 1, 0, 0, 0, 0, 0, 1.2],
  pickup: [0.5, 0, 660, 0, 0.05, 0.12, 1, 1, 0, 0, 440, 0.05],
  lost: [0.9, 0, 120, 0, 0.25, 0.6, 4, 1, -2, 0, 0, 0, 0, 0.8],
  seal: [0.35, 0.02, 700, 0, 0.01, 0.07, 2, 2, -30],   // a sentry's shot: a dry electric snap
  lift: [0.5, 0, 330, 0.02, 0.2, 0.3, 1, 1, 0, 0, 220, 0.12, 0.25],   // a lift called: a rising two-tone
};
// Visitor tools hum: the same shot as a soft sine, higher, with a little warble (cutters and riveters, not guns)
for (const k of ['pistol', 'rifle', 'scatter', 'rail']) { const p = [...SFX[k]]; p[0] *= 0.8; p[2] *= 1.5; p[6] = 0; p[13] = 0; p[10] = 0; p[11] = 0; p[14] = 6; SFX['v' + k] = p; }
function sfx(name, vol = 1) {
  if (ZZFX.audioContext.state !== 'running') return;
  const p = [...SFX[name]]; p[0] *= vol; zzfx(...p);
}

// ---------- input: left thumb moves, right thumb aims and shoots (mouse aims and fires on a lock, WASD moves) ----------
// On touch screens the sticks are Rex virtual joysticks in the bottom corners (the Sticks scene below).
let aimA = null, aiming = false, mouseAim = false;
const selfAt = { x: 0, y: 0 };   // where your rig is on screen (CSS px): the camera leans ahead of it, so the mouse aims from here
// the aim stick has two zones: past DEAD (of its reach) you aim and see the line; past FIRE you shoot
const DEAD = 0.15, FIRE = 0.45;
// your trigger, sent with each step (a tap is one step's pull); the phone runs the server's cooldown on the same
// steps, so it knows which steps a shot's recoil slows (see S.RECOIL)
let fireHeld = false, tapShot = false, pull = false, cool = 0, recoilN = 0;
// with a mouse, no click needed: the gun fires on its own while your aim is locked on a rig or a sentry (in range,
// in sight: the brackets on the aim line). Firing at nothing would only tell the bots and the Seal where you are.
// A click or space still fires whenever you like
let autoFire = false;
const keys = {}, mv = { dx: 0, dy: 0 };   // the move stick, sent every step through the prediction input
const meState = () => room && me ? room.state.players.get(String(me)) : null;
// which way you face when not aiming: your own last firm push on the move stick, known here at once
// (and for a moment after you let go of the aim stick, where you last aimed: as the server does)
let face = null, aimHeldT = -1e9;
const facing = () => {
  const m = meState(), now = performance.now();
  if (aimA !== null) { face = aimA; aimHeldT = now; }
  else if (now - aimHeldT >= S.AIM_HOLD * 1000) face = S.faceOf(mv.dx, mv.dy, face ?? (m ? m.aim : 0));
  return face ?? (m ? m.aim : 0);
};
const TOUCH = navigator.maxTouchPoints > 0 || matchMedia('(any-pointer: coarse)').matches;   // any touch screen gets the sticks
function bindInput(canvas) {
  // with a mouse (as suroi and survev do it): aim from the middle of the screen, where your drone is; hold the button
  // to fire. Firing stops when the button comes up anywhere, or the pointer leaves the page; the right-click menu
  // (ctrl-click or a two-finger tap on a Mac) never opens over the game.
  let mouseDown = false;
  if (!TOUCH) {
    canvas.style.cursor = 'crosshair';
    canvas.addEventListener('contextmenu', e => e.preventDefault());
    canvas.addEventListener('pointerdown', e => { if (e.button !== 0 || e.ctrlKey) return; mouseAim = true; mouseDown = fireHeld = true; });
    addEventListener('pointermove', e => { if (!room) return; mouseAim = true; aimA = Math.atan2(e.clientY - selfAt.y, e.clientX - selfAt.x); if (mouseDown && !(e.buttons & 1)) mouseDown = fireHeld = false; });
    addEventListener('pointerup', () => { mouseDown = fireHeld = false; });
    document.documentElement.addEventListener('pointerleave', () => { mouseDown = fireHeld = false; });
  }
  // keys by where they are on the keyboard (e.code), so a modifier (shift, option) or another layout never leaves one
  // stuck down: WASD or the arrows walk, space fires
  const DIRS = { KeyW: 'u', ArrowUp: 'u', KeyS: 'd', ArrowDown: 'd', KeyA: 'l', ArrowLeft: 'l', KeyD: 'r', ArrowRight: 'r' };
  const keyInput = () => { mv.dx = (keys.r ? 1 : 0) - (keys.l ? 1 : 0); mv.dy = (keys.d ? 1 : 0) - (keys.u ? 1 : 0); };
  const releaseAll = () => { for (const k in keys) keys[k] = 0; keyInput(); mouseDown = fireHeld = false; };
  addEventListener('keydown', e => {
    if (e.target.tagName === 'INPUT' || e.metaKey) return;   // ⌘-shortcuts are the browser's (and a Mac sends no key-up under ⌘)
    if (e.code === 'Space') { e.preventDefault(); fireHeld = true; return; }
    const d = DIRS[e.code]; if (!d) return;
    e.preventDefault(); keys[e.code] = 1; keys[d] = 1; keyInput();
  });
  addEventListener('keyup', e => {
    if (e.code === 'Space') { if (!mouseDown) fireHeld = false; return; }
    if (e.key === 'Meta') { releaseAll(); return; }   // after a ⌘-shortcut, start clean
    const d = DIRS[e.code]; if (!d) return;
    keys[e.code] = 0; keys[d] = Object.keys(DIRS).some(c => DIRS[c] === d && keys[c]) ? 1 : 0; keyInput();   // W and ↑ both held: still up
  });
  // switching away (⌘-tab, another window, a hidden tab) lets go of everything, so you don't come back walking or firing
  addEventListener('blur', releaseAll);
  document.addEventListener('visibilitychange', () => { if (document.hidden) releaseAll(); });
}
// ---------- prediction: your own drone moves the moment you push the stick ----------
// Colyseus runs the same movement step as the server (shared/sim.js, Rapier against the walls) on
// every stick input, then checks it against the server's answer; everyone else is smoothed between updates.
let predict = null, moveInput = null, myDrone = null, phys = null, myCol = null;
const DEBUG = /[?&]debug\b/.test(location.search), corrections = [];
function buildPhysics(ws) { if (phys) phys.world.free(); phys = S.makeWorld(ws || []); myCol = S.addDrone(phys, 0, 0, null); }
function startPrediction() {
  predict = Predict.get(room, { mode: 'lerp', delay: 80 });
  predict.attachAll('players', { fields: ['x', 'y'], snap: 150 });
  moveInput = room.input({ mode: 'reliable' });
}
function predictSelf() {   // once your drone is in the state, its movement runs here too
  const self = meState();
  if (!self || myDrone) return;
  myDrone = predict.reconciler(self, {
    input: moveInput, fields: ['x', 'y'], snap: 150, smoothMs: 80,
    // with ?debug in the address, every reconcile's correction (how far the server's answer moved your
    // drone from where the phone had it) is kept in rustfall.corrections, for play tests
    ...(DEBUG ? { warnOnDivergence: 8, onReconcile: () => corrections.push(myDrone.lastCorrectionMag) } : {}),
    step: (ctx, state, cmd) => {
      const p = meState(); if (!p || p.s !== 'in' || !phys) return;
      const half = room.state.size / 2;
      let r = S.moveDrone(phys, myCol, state.x, state.y, cmd.dx, cmd.dy, S.speedOf(p, p.stim, cmd.s), ctx.dt, half);
      // then out of any drone it now overlaps, as the server does (other drones at their latest server positions)
      room.state.players.forEach(o => { if (o !== p && o.s === 'in') r = S.pushApart(phys, myCol, r, o, ctx.dt, half); });
      state.x = r.x; state.y = r.y;
    },
  });
}
function sendSteps() {   // one input per fixed step that's due
  predictSelf();
  const n = predict.tick(performance.now()), self = meState(), W = self && self.s === 'in' && GEAR[self.weapon];
  for (let i = 0; i < n; i++) {
    const f = fireHeld || tapShot || autoFire, slowed = recoilN > 0; tapShot = false; recoilN--;
    if (W) { pull = pull || f; cool -= S.STEP; if (pull && cool <= 0) { cool = 1 / W.rate; recoilN = S.RECOIL; pull = false; } }   // as the server's playerFire
    Object.assign(moveInput.data, { dx: mv.dx, dy: mv.dy, a: aimA ?? 0, aiming: aimA !== null, f, s: slowed });
    moveInput.send();
  }
}
// the screen's size in CSS pixels: the layout viewport, which a pinch zoom doesn't change (innerWidth does, on iPhone)
const screenW = () => document.documentElement.clientWidth, screenH = () => document.documentElement.clientHeight;
// no zooming the game: iPhone Safari ignores the page's no-zoom setting, so outside the join screen
// every touch's default (pinch, double-tap zoom, the magnifier) is cancelled before anything else sees it.
// The sticks and the Equip button run on pointer events, which still fire.
// Touches on the game's canvas are left to Phaser, which cancels them itself (and skips any touch already cancelled).
const noDefault = e => { if (!e.target.closest || !(e.target.closest('#join') || e.target.tagName === 'CANVAS')) e.preventDefault(); };
for (const ev of ['touchstart', 'touchmove', 'touchend', 'dblclick', 'gesturestart', 'gesturechange', 'gestureend']) addEventListener(ev, noDefault, { passive: false, capture: true });
// and if the phone zooms anyway, setting the viewport again snaps it back to 1x
const viewport = document.querySelector('meta[name=viewport]'), VIEW = viewport.content;
if (window.visualViewport) visualViewport.addEventListener('resize', () => {
  if (visualViewport.scale > 1.01) { viewport.content = VIEW + ',minimum-scale=1'; requestAnimationFrame(() => { viewport.content = VIEW; }); }
});

const shown = p => ({ x: predict.value(p, 'x'), y: predict.value(p, 'y') });   // where to draw a drone

// the starter builds: a button each, shown while you wait for a launch; your pick is kept on the phone
let build = 'scavenger'; try { if (S.BUILDS[localStorage.rbuild]) build = localStorage.rbuild; } catch {}
const buildBar = document.getElementById('builds');
// which side your drone flies for: humans or Visitors (its look and its builds; everyone fights everyone)
let side = 'human'; try { if (localStorage.rside === 'visitor') side = 'visitor'; } catch {}
const sides = {};
for (const [id, label] of [['human', 'HUMANS'], ['visitor', 'VISITORS']]) {
  const btn = sides[id] = document.createElement('button'); btn.className = 'side';
  btn.innerHTML = `<b>${label}</b>`;
  btn.addEventListener('pointerdown', e => { e.preventDefault(); pickSide(id); });
  buildBar.appendChild(btn);
}
function pickSide(id) {
  side = id; try { localStorage.rside = id; } catch {}
  for (const k in sides) sides[k].classList.toggle('on', k === id);
  if (room) room.send('side', { id });
  if (typeof pickBuild === 'function' && buildsReady) pickBuild(S.buildFor(build, id));   // each side has its own builds: the twin of your pick
}
let buildsReady = false;
pickSide(side);
for (const [id, b] of Object.entries(S.BUILDS)) {
  const btn = document.createElement('button'); btn.dataset.id = id; if (!b.cost) btn.className = 'scav';
  const arm = GEAR[S.STARTERS[b.side].weapon].name, extra = SLOTS.map(sl => b.kit[sl]).filter(k => k && !S.SIDEARMS.includes(k)).map(k => GEAR[k]);
  btn.innerHTML = `<b>${b.name}<i></i></b>${extra.length ? (S.SIDEARMS.includes(b.kit.weapon) ? arm + ' + ' : '') + extra.map(g => g.name).join(' + ') : arm}${b.trait ? '<br>' + b.trait : ''}`;
  btn.addEventListener('pointerdown', e => {   // a locked build shows the archive set that unlocks it
    e.preventDefault();
    if (!isOpen(id)) openArchive(); else pickBuild(id);
  });
  buildBar.appendChild(btn);
}
const canLaunch = id => isOpen(id) && (S.BUILDS[id].cost <= stash || !!carry);   // carrying gear in, any open build is free
// what you're carrying in, over the builds
const carryBar = document.createElement('div'); carryBar.className = 'carry'; buildBar.prepend(carryBar);
// the ARCHIVE button, under the builds
const archiveBtn = document.createElement('button'); archiveBtn.className = 'scav';
archiveBtn.addEventListener('pointerdown', e => { e.preventDefault(); openArchive(); });
buildBar.appendChild(archiveBtn);
// each card shows its price (or what unlocking it takes); one you can't use yet is dimmed, and picking it keeps your current pick
function pickBuild(id) {
  id = S.buildFor(id, side); const mine = S.buildFor(build, side);   // only your side's builds
  if (!canLaunch(id)) id = canLaunch(mine) ? mine : S.buildFor('scavenger', side);
  build = id; try { localStorage.rbuild = id; } catch {}
  for (const b of buildBar.children) if (b.dataset.id) {
    const d = S.BUILDS[b.dataset.id], open = isOpen(b.dataset.id), set = S.ARCHIVE.find(a => a.name === d.set);
    b.querySelector('i').textContent = !d.cost || (open && carry) ? 'FREE' : open ? `${d.cost} SALVAGE` : `${d.set} ${set.relics.filter(r => archive.includes(r)).length}/4`;
    b.classList.toggle('on', b.dataset.id === id);
    b.classList.toggle('locked', !open);
    b.classList.toggle('poor', open && !carry && d.cost > stash);
    b.style.display = d.side === side ? '' : 'none';   // the other side's builds are theirs
  }
  carryBar.style.display = carry ? 'block' : 'none';
  carryBar.innerHTML = carry ? `<b>CARRYING IN</b> ${carryNames()}<br><i>lost if you go down; any build is free</i>` : '';
  { const el = document.getElementById('stash'); if (el) el.textContent = stashLine(); }   // (the join screen, while it's there)
  archiveBtn.innerHTML = `<b>ARCHIVE ${archive.length}/${S.RELICS.length}</b>WANTED TODAY: ${S.wantedOn(today())}`;
  if (room) room.send('build', { id });
}
buildsReady = true;
pickBuild(build);

// ---------- the loot card ----------
// Every piece of gear within reach gets a tab; the picked one is shown against what you have in that slot, stat by
// stat, with bars (scaled to the best of that slot's gear) and an arrow where the new one is better or worse.
const card = document.getElementById('offer'), tabsEl = card.querySelector('.tabs'), equipBtn = card.querySelector(':scope > button:not(.x)'), closeBtn = card.querySelector('.x');
let lootIds = [], lootPick = 0, cardKey = '';
// closed (✕, Esc, or after you equip): the card stays away from the gear in reach then, and from what a swap puts
// down in the next moment, until you walk off or something new comes into reach
let hushed = null;   // { ids: Set, until: time a swap's drop still counts as part of it }
let fightT = -1e9;   // the last time you aimed or fired: the card stays out of the way in a fight, and a moment after
const REACH = 70;   // a little inside the server's 72 (GRAB in game.js), so the button never offers what the server would refuse
const statsOf = g => !g ? [] : g.slot === 'weapon'
  ? [['HIT', g.dmg * (g.pellets || 1) + (g.blast ? g.dmg * 0.5 : 0)], ['RATE', g.rate], ['RANGE', g.range], ['AIM', 1 - g.spread * 4], ['SPEED', 1 + (g.move || 0)]]   // HIT: one shot, every pellet (a blast counts a bit more: it hits a crowd)
  : g.slot === 'armor' ? [['ARMOR', g.ar], ['SPEED', 1 + (g.move || 0)]] : [];
const TOP = {};   // the best of each stat in each slot, for the bars
for (const g of Object.values(GEAR)) for (const [k, v] of statsOf(g)) TOP[g.slot + k] = Math.max(TOP[g.slot + k] || 0, v);
function gearCol(g, other, head) {
  const st = statsOf(g), ot = Object.fromEntries(statsOf(other));
  const rows = st.map(([k, v]) => {
    const top = TOP[g.slot + k], w = Math.max(4, Math.round(100 * Math.max(0, v) / top)), o = ot[k] ?? (k === 'SPEED' ? 1 : 0);
    const mark = head === 'NEW' && Math.abs(v - o) > top * 0.02 ? (v > o ? '<b class="up">▲</b>' : '<b class="dn">▼</b>') : '<b></b>';
    return `<div class="st">${k}<div class="bar"><i style="width:${w}%;background:${g.color}"></i></div>${mark}</div>`;
  }).join('');
  return `<div class="hd">${head}</div><div class="nm" style="color:${g ? g.color : '#6a6052'}">${g ? g.name : 'NOTHING'}</div><div class="ds">${g ? (g.make === 'visitor' ? 'VISITOR MAKE · ' : '') + g.desc : ''}</div>${rows}`;
}
function pickLoot(i) { lootPick = lootIds[(i + lootIds.length) % lootIds.length] || 0; cardKey = ''; }
function hush(swap) { hushed = { ids: new Set(lootIds), until: swap ? performance.now() + 800 : 0 }; card.style.display = 'none'; cardKey = ''; }
function equipLoot() { if (room && lootPick) { room.send('equip', { id: lootPick }); hush(true); } }
closeBtn.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); hush(false); });
equipBtn.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); equipLoot(); });
tabsEl.addEventListener('pointerdown', e => { const b = e.target.closest('button'); if (!b) return; e.preventDefault(); e.stopPropagation(); lootPick = +b.dataset.id; cardKey = ''; });
addEventListener('keydown', e => {   // on a keyboard: E takes it, Q looks at the next one
  if (e.target.tagName === 'INPUT' || e.metaKey || !lootIds.length || hushed) return;
  if (e.code === 'KeyE') { e.preventDefault(); equipLoot(); }
  if (e.code === 'KeyQ') { e.preventDefault(); pickLoot(lootIds.indexOf(lootPick) + 1); }
  if (e.code === 'Escape') { e.preventDefault(); hush(false); }
});
// what's in reach, and the card for it (rebuilt only when something on it changes)
function updateLoot(self, st, at) {
  const near = [];
  if (self.s === 'in') st.items.forEach((it, id) => { if (it.k === 'g' && GEAR[it.v] && Math.hypot(it.x - at.x, it.y - at.y) < REACH && !(phys && S.lineBlocked(phys, at, it))) near.push({ id: +id, v: it.v, d: Math.hypot(it.x - at.x, it.y - at.y) }); });
  near.sort((a, b) => a.d - b.d);
  const ids = near.map(n => n.id);
  if (ids.join() !== lootIds.join()) {   // the pick stays while it's in reach; else the server's offer (never what you just put down), else the nearest
    lootIds = ids;
    if (!ids.includes(lootPick)) lootPick = ids.includes(self.offer) ? self.offer : ids[0] || 0;
  }
  if (hushed) {
    if (!ids.length) hushed = null;   // walked off: next time, the card's back
    else if (performance.now() < hushed.until) ids.forEach(id => hushed.ids.add(id));   // what the swap just put down
    else if (ids.some(id => !hushed.ids.has(id))) hushed = null;   // something new in reach
  }
  if (aiming || fireHeld || tapShot) fightT = performance.now();
  if (!lootIds.length || hushed || performance.now() - fightT < 600) { if (card.style.display !== 'none') { card.style.display = 'none'; cardKey = ''; } return; }
  const kit = [self.weapon, self.armor, self.gadget], it = near.find(n => n.id === lootPick), g = GEAR[it.v], cur = GEAR[kit[SLOTS.indexOf(g.slot)]];
  const key = [lootIds.join(), lootPick, kit.join()].join('|');
  if (key === cardKey) return;
  cardKey = key;
  card.style.display = 'block'; card.style.borderColor = g.color;
  tabsEl.innerHTML = near.length > 1 ? near.map(n => `<button data-id="${n.id}" class="${n.id === lootPick ? 'on' : ''}" style="color:${GEAR[n.v].color}">${GEAR[n.v].name}</button>`).join('') : '';
  card.querySelector('.now').innerHTML = gearCol(cur, g, 'EQUIPPED');
  card.querySelector('.new').innerHTML = gearCol(g, cur, 'NEW');
  equipBtn.textContent = (cur ? 'SWAP FOR ' : 'EQUIP ') + g.name + (TOUCH ? '' : ' [E]');
}

// ---------- one texture for the world's sprites ----------
// Drones, guns, crates, loot and walls are all painted on canvases. Each used to be its own texture, and on a
// phone Phaser batches only sprites that share one (render.autoMobileTextures: one texture a draw), so a city
// cost ~450 draw calls a frame. They're packed into shared 2048-pixel pages instead: a whole street of walls and
// the drones between them is a handful of draws. A new sprite uploads only its own corner of the page.
const ATLAS = 2048, ATLAS_PAD = 2;   // (transparent pixels around each sprite, so a neighbour never bleeds in)
let atlasPages = 0;   // texture keys stay unique if the scene starts again
class Atlas {
  constructor(scene) { this.scene = scene; this.pages = []; this.frames = new Map(); }
  // the texture key and frame for a canvas, packed the first time its key is asked for
  get(key, canvas) {
    let f = this.frames.get(key); if (f) return f;
    const w = canvas.width + 2 * ATLAS_PAD, h = canvas.height + 2 * ATLAS_PAD;
    if (w > ATLAS || h > ATLAS || !canvas.width || !canvas.height) {   // too big to pack (or empty): a texture of its own
      if (!this.scene.textures.exists(key)) this.scene.textures.addCanvas(key, canvas);
      f = { tex: key, frame: undefined }; this.frames.set(key, f); return f;
    }
    let pg = this.pages[this.pages.length - 1];
    if (pg && pg.x + w > ATLAS) { pg.x = 0; pg.y += pg.row; pg.row = 0; }   // the next shelf
    if (!pg || pg.y + h > ATLAS) pg = this.page();
    const x = pg.x + ATLAS_PAD, y = pg.y + ATLAS_PAD;
    pg.ct.context.drawImage(canvas, x, y);
    pg.ct.add(key, 0, x, y, canvas.width, canvas.height);
    this.upload(pg, canvas, x, y);
    pg.x += w; pg.row = Math.max(pg.row, h); pg.used += w * h;
    f = { tex: pg.key, frame: key }; this.frames.set(key, f); return f;
  }
  page() {
    const key = `atlas${++atlasPages}`, ct = this.scene.textures.createCanvas(key, ATLAS, ATLAS);
    ct.refresh();
    const pg = { key, ct, x: 0, y: 0, row: 0, used: 0 }; this.pages.push(pg); return pg;
  }
  // just the new sprite's rectangle to the GPU (the whole page would be 16 MB a time). Phaser's canvas textures are
  // stored flipped, so the rectangle's y counts from the bottom; its own wrappers bind and set the unpack flags, so
  // what it thinks is bound stays true. Without WebGL the canvas renderer draws from the page canvas as it is.
  upload(pg, canvas, x, y) {
    const r = this.scene.game.renderer, gl = r.gl, tw = pg.ct.source[0].glTexture;
    if (!gl || !tw) return;
    if (!r.glTextureUnits || !r.glWrapper) { pg.ct.refresh(); return; }
    r.glTextureUnits.bind(tw, 0);
    r.glWrapper.updateTexturing({ texturing: { flipY: tw.flipY, premultiplyAlpha: tw.pma } });
    gl.texSubImage2D(gl.TEXTURE_2D, 0, x, tw.flipY ? ATLAS - y - canvas.height : y, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
  }
  // how full the pages are (0..n): a new city starts the atlas again once it's past a page or so of old walls
  get fill() { return this.pages.reduce((a, pg) => a + pg.used / (ATLAS * ATLAS), 0); }
  reset() {
    for (const pg of this.pages) this.scene.textures.remove(pg.key);
    for (const [k, f] of this.frames) if (f.frame === undefined) this.scene.textures.remove(k);
    this.pages = []; this.frames.clear();
  }
}

// ---------- the scene ----------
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
    this.decor = null;   // grass, flowers and old wrecks: an image, painted once per city (buildDecor)
    this.low = this.add.graphics().setDepth(-5e6); this.world.add(this.low);     // shadows on the ground
    this.top = this.add.graphics().setDepth(1e6); this.world.add(this.top);      // tracers, bars
    this.screen = this.add.graphics().setDepth(-1); this.hud.add(this.screen);    // screen-space dust, haze, markers (art px)
    this.ui = this.add.graphics().setDepth(1); this.hud.add(this.ui);             // HUD bars, panels and sticks
    this.vignette = null;

    // object pools, refilled every frame: images and text in each layer
    this.pools = { wimg: [], wtxt: [], htxt: [], wgfx: [] };
    this.wallImgs = []; this.wallU = 0; this.mapKey = '';
    this.atlas = new Atlas(this);
    this.camX = 0; this.camY = 0; this.camSet = false;
    this.seen = {}; this.shots = []; this.rings = []; this.decals = []; this.casings = []; this.flashT = {}; this.leadX = 0; this.leadY = 0; this.lastShot = {}; this.hitMark = 0; this.cutT = -1e9; this.cutLen = 1; this.cutLabel = ''; this.cutPow = 0; this.prevS = ''; this.kickT = -1e9; this.kickX = 0; this.kickY = 0; this.kickLen = 1; this.hurtT = -1e9;

    // sparks, dust and blood: Phaser particle emitters, fired in bursts
    const em = (tints, speed, life, scale = 1) => { const e = this.add.particles(0, 0, 'dot', { speed: { min: speed * 0.3, max: speed }, angle: { min: 0, max: 360 },
      lifespan: { min: life * 500, max: life * 1000 }, tint: tints.map(hex), scale, alpha: { start: 1, end: 0.3 }, emitting: false }); e.setDepth(1e6 - 1); this.world.add(e); return e; };
    this.fx = {
      h: em(['#fff4c0', '#ffb030', '#ff6a2a'], 40, 0.25), w: em(['#8a8278', '#5a544c'], 20, 0.3),
      x: em(['#c03028', '#6a1a14', '#3a2a20', '#8a7a5c'], 30, 0.7, 2), stim: em(['#ffd23f'], 2, 0.3),
    };


    const g = this.sys.game;
    bindInput(g.canvas);
    addEventListener('resize', () => this.resize());
    this.resize();
  }

  resize() {
    dpr = resOf();
    this.barTop = buildBar.style.display === 'grid' ? buildBar.getBoundingClientRect().top : screenH();
    const w = screenW(), h = screenH();
    this.scale.resize(Math.round(w * dpr), Math.round(h * dpr)); this.scale.setZoom(1 / dpr);
    this.cameras.main.setSize(this.scale.width, this.scale.height);
    this.hudCam.setSize(this.scale.width, this.scale.height).setZoom(dpr);
    // every screen sees the same: the short side spans S.VIEW.short world units, the long side at most S.VIEW.long
    // (anything past that is covered by dark bands), so a bigger screen never sees a rig a phone can't
    const zoom = Math.min(w, h) / S.VIEW.short;            // css px per world unit
    this.U = PX / zoom;                                    // world units per art pixel
    this.cameras.main.setZoom(PX * dpr);
    // the vignette, baked for this screen size
    const LW = Math.ceil(w / PX), LH = Math.ceil(h / PX), vc = document.createElement('canvas'); vc.width = LW; vc.height = LH;
    const vx = vc.getContext('2d'), vg = vx.createRadialGradient(LW / 2, LH / 2, Math.min(LW, LH) * 0.35, LW / 2, LH / 2, Math.max(LW, LH) * 0.75);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(10,5,0,0.55)'); vx.fillStyle = vg; vx.fillRect(0, 0, LW, LH);
    if (this.vignette) { this.vignette.destroy(); this.textures.remove('vignette'); }
    this.textures.addCanvas('vignette', vc);
    this.vignette = this.add.image(0, 0, 'vignette').setOrigin(0, 0).setScale(PX).setDepth(-2); this.hud.add(this.vignette);
  }

  // ---- pooled drawing helpers ----
  img(key, canvas, x, y, depth) {
    const f = this.atlas.get(key, canvas);
    const pool = this.pools.wimg; let o = pool[this.ni++];
    if (!o) { o = this.add.image(0, 0, f.tex, f.frame); this.world.add(o); pool.push(o); }
    if (o.texture.key !== f.tex || (f.frame !== undefined && o.frame.name !== f.frame)) o.setTexture(f.tex, f.frame);
    return o.setPosition(x, y).setOrigin(Math.round(canvas.width / 2) / canvas.width, 1).setDepth(depth).setVisible(true);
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
    this.wallU = 0; this.shots = []; this.decals = []; this.casings = [];   // a new city: last match's oil and shells are gone
  }
  onEvents(evs) {
    const U = this.U, near = (x, y) => Math.hypot(x - this.camX, y - this.camY) < 700;
    for (const e of evs || []) {
      const [k, x, y] = e;
      if (k === 'b') {   // a shot: [b, x, y, angle, speed, range, shooter]
        const [, , , a, speed, range, who] = e;
        const sh = room.state.players.get(String(who)), seal = !sh && room.state.sentries.has(String(who));   // a rig's shot, or a Seal sentry's
        const W = sh && GEAR[sh.weapon];
        this.shots.push({ x, y, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed, life: range / speed, beam: !!W && W.make === 'visitor', k: seal ? 'seal' : sh && sh.weapon, bounce: (W && W.bounce) || 0 });
        if (this.lastShot[who] !== this.time.now) {   // once a shot (a scatter blast is several pellets)
          this.lastShot[who] = this.time.now;
          if (seal && near(x, y)) sfx('seal', 0.5);
          if (seal && !near(x, y) && Math.hypot(x - this.camX, y - this.camY) < 1000) (this.heard ||= []).push({ x, y, t: this.time.now, seal: true });
          if (sh && near(x, y)) sfx(SFX[sh.weapon] ? sh.weapon : SND[sh.weapon] || 'pistol', who === me ? 1 : 0.4);
          // what you can hear you can see: a shot out of view flashes at the screen edge, toward it (the bots hear them too)
          if (sh && who !== me && (near(x, y) || (meState()?.gadget && S.does(meState().gadget) === 'ear' && Math.hypot(x - this.camX, y - this.camY) < 1400))) (this.heard ||= []).push({ x, y, t: this.time.now });   // a hull mic hears twice as far
          // your own shot jolts your view back, harder for heavier guns (only your screen: nobody else's view moves)
          if (who === me && sh) this.kick(-Math.cos(a), -Math.sin(a), SHAKE[sh.weapon] || 1, 110);
          // a spent shell flips out of the side of the gun and stays where it lands (Visitor guns fire beams: no shells)
          if (W && W.make !== 'visitor' && near(x, y)) {
            const side = Math.random() < 0.5 ? -1 : 1, v = 40 + Math.random() * 40;
            this.casings.push({ x, y, vx: -Math.sin(a) * side * v - Math.cos(a) * 15, vy: Math.cos(a) * side * v - Math.sin(a) * 15, z: 6, vz: 50 + Math.random() * 30, t: 0 });
          }
        }
      } else if (k === 'h') {   // a hit: [h, x, y, shooter, victim]
        this.fx.h.explode(6, x / U, y / U - 4);
        const i = this.shots.findIndex(s => Math.hypot(s.x - x, s.y - y) < 40 && s.k !== 'nailer'); if (i >= 0) this.shots.splice(i, 1);   // a nail flies on
        this.flashT[e[4]] = this.time.now;   // the rig hit flashes white
        this.splat(x, y, 2 + ((Math.random() * 2) | 0), 10);   // oil spatters the ground
        if (e[3] === me) { this.hitMark = this.time.now; sfx('hit'); }
        if (e[4] === me) {   // you were hit: a red flash at the edges and a small recoil away from the shooter (no random shake: on a phone it jitters)
          sfx('hurt'); this.hurtT = this.time.now;
          this.kickFrom(e[3], 2, 160, false);
        }
      } else if (k === 'B') {   // a frag shell going off: [B, x, y, radius, shooter]
        const i = this.shots.findIndex(s => s.k === 'frag' && Math.hypot(s.x - x, s.y - y) < 60); if (i >= 0) this.shots.splice(i, 1);
        this.fx.x.explode(18, x / U, y / U - 4); this.fx.h.explode(10, x / U, y / U - 4); this.shockwave(x, y); this.splat(x, y, 8, e[3] * 0.6);
        if (near(x, y)) { sfx('wreck', 0.7); const m = meState(); if (m && m.s === 'in' && Math.hypot(m.x - x, m.y - y) < 400) this.kick(m.x - x, m.y - y, 3, 220); }
      } else if (k === 'w') this.fx.w.explode(2, x / U, y / U - 4);
      else if (k === 'X') {   // a Seal sentry downed: [X, x, y, by, sentry]
        this.fx.x.explode(16, x / U, y / U - 4); this.splat(x, y, 6, 16); this.decals.push({ x, y, k: 'w' });
        if (near(x, y)) { sfx('wreck', 0.6); this.shockwave(x, y); }
        if (e[3] === me) this.floater('SENTRY DOWN', '#e8b830');
      }
      else if (k === 'k' && e[1] === me) {   // going down, the safe pocket kept one slot: [k, who, salvage, relics]
        const pk = bank(e[2], e[3] || [], (meState() || {}).side || side, true);
        this.pocket = [e[2] ? `SAFE POCKET KEPT ${e[2]} SALVAGE` : `SAFE POCKET KEPT ${(e[3] || [])[0]}`, ...pk.notes.map(n => n[0])].join(' · ');
      }
      else if (k === 'x') {   // a death: [x, x, y, killer, victim]
        this.fx.x.explode(22, x / U, y / U - 4);
        this.splat(x, y, 10, 22); this.decals.push({ x, y, k: 'w' });   // a pool of oil and the wreck stay till the match ends
        if (e[3] === me) this.kick(Math.random() - 0.5, Math.random() - 0.5, 3, 200);   // you got it: a thump
        if (near(x, y)) { sfx('wreck', 0.8); this.shockwave(x, y); }
        if (e[3] === me) { this.floater('RIG DOWN', '#ff5a3a'); stash += S.KILL_BOUNTY; saveStash(); pickBuild(build); }   // the bounty is yours at once
        if (e[4] === me) this.kickFrom(e[3], 4, 320);
      } else if (k === 'p' && e[1] === me) { this.floater(e[2], e[3]); sfx('pickup'); }
      else if (k === 'l' && e[1] === me) { if (!e[3]) stash = Math.max(0, stash - (S.BUILDS[e[2]] || { cost: 0 }).cost); carry = null; saveStash(); pickBuild(build); }   // launched: pay for the build (not when carrying gear in); the kept gear is in the field now
      else if (k === 'e' && e[1] === me) {   // you got out: [e, who, salvage, relics by name, the gear you got out with]
        carry = keepable(e[4]); saveStash();
        if (carry) this.floater(`KEPT FOR NEXT RUN: ${carryNames()}`, '#8ce36a');
        payout = bank(e[2], e[3] || [], (meState() || {}).side || side);
        for (const [t, c] of payout.notes) this.floater(t, c);
        this.cut(0.6, 'EXTRACTED', 0.6); sfx('pickup');
      }
    }
  }
  // a burst of static across the feed: hits, death, and switching between drones' feeds
  // the camera recoils up to px art pixels in direction (dx, dy) and eases back over ms; a new kick only
  // replaces a weaker or older one, so steady fire doesn't keep the view moving
  kick(dx, dy, px, ms) {
    const now = this.time.now, d = Math.hypot(dx, dy) || 1;
    if (fade(now, this.kickT, this.kickLen) * Math.hypot(this.kickX, this.kickY) > px * 0.5) return;
    this.kickT = now; this.kickLen = ms; this.kickX = (dx / d) * px; this.kickY = (dy / d) * px;
  }
  // a kick away from the drone that shot you; if it's gone from view, straight down, or none (orDown false)
  kickFrom(shooter, px, ms, orDown = true) {
    const sh = room.state.players.get(String(shooter)) || room.state.sentries.get(String(shooter)), m = meState();
    if (sh && m) this.kick(m.x - sh.x, m.y - sh.y, px, ms); else if (orDown) this.kick(0, 1, px, ms);
  }
  cut(len, label = '', pow = 1) { this.cutT = this.time.now; this.cutLen = len * 1000; this.cutLabel = label; this.cutPow = pow; }
  // a blast ring out from a wreck at world (x, y), drawn with the tracers (no camera filter: on iPhone those
  // could leave the view zoomed in and stuck)
  shockwave(x, y) { this.rings.push({ x, y, t0: this.time.now }); }
  // n drops of oil around (x, y), spread up to r world units; they stay on the ground (the oldest go past a few hundred)
  splat(x, y, n, r) {
    for (let i = 0; i < n; i++) { const a = Math.random() * Math.PI * 2, d = Math.random() * r; this.decals.push({ x: x + Math.cos(a) * d, y: y + Math.sin(a) * d, k: 'o', s: 1 + (Math.random() < 0.3) }); }
    if (this.decals.length > 600) this.decals.splice(0, this.decals.length - 600);
  }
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
    const half = size / 2, P = v => Math.round(v / U), M0 = P(-half), M1 = P(half), LW = Math.ceil(screenW() / PX) + 8, LH = Math.ceil(screenH() / PX) + 8;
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
    for (const o of this.wallImgs) o.destroy();
    if (this.atlas.fill > 0.6) {   // last cities' walls fill the pages: start them again (the pooled sprites pick theirs up again as they're drawn)
      for (const o of this.pools.wimg) o.setTexture('__DEFAULT').setVisible(false);
      this.atlas.reset();
    }
    this.wallN = (this.wallN || 0) + 1;   // (each build's walls are packed afresh: their colours follow the city's districts)
    this.wallImgs = walls.map((wl, i) => {
      const c = wallCanvas(wl, U), f = this.atlas.get(`wall${this.wallN}:${i}`, c);
      const o = this.add.image(Math.round(wl.x / U), Math.round(wl.y / U) - c.F, f.tex, f.frame).setOrigin(0, 0).setDepth((wl.y + wl.h) / U);
      this.world.add(o); return o;
    });
    this.wallU = U;
    this.buildDecor(U);
  }
  // what the war left and what grew back: grass, pale flowers, and the wrecks of human and Visitor drones.
  // Seeded from the city's walls, so every phone draws the same ruins.
  buildDecor(U) {
    const size = room ? room.state.size : 3000, half = size / 2;
    const r = rng(walls.reduce((h, w) => (h * 31 + w.x * 7 + w.y) | 0, 17)), P = v => Math.round(v / U);
    // painted on a canvas once, then shown as one image: thousands of little rectangles redrawn every frame cost a phone
    const M0 = P(-half) - 4, side = P(half) - M0 + 8, cv = document.createElement('canvas'); cv.width = cv.height = side;
    const cx = cv.getContext('2d'), g = {
      fillStyle(c, a = 1) { cx.fillStyle = `rgba(${(c >> 16) & 255},${(c >> 8) & 255},${c & 255},${a})`; },
      fillRect(x, y, w, h) { cx.fillRect(x - M0, y - M0, w, h); },
    };
    const open = (x, y, m) => !walls.some(w => x > w.x - m && x < w.x + w.w + m && y > w.y - m && y < w.y + w.h + m);
    const dots = (rows, pal, X, Y) => rows.forEach((row, j) => [...row].forEach((ch, i) => { if (pal[ch] !== undefined) { g.fillStyle(pal[ch], 1); g.fillRect(X + i, Y + j, 1, 1); } }));
    // each district's ground, under everything else: a wash of its colour (the edges frayed), then what it's paved with
    //   downtown: patched asphalt, manholes, faded lane paint     ruins: brick dust and rubble
    //   yard: concrete slabs, oil stains, tyre tracks              plaza: flagstones, weeds in the cracks
    // and everywhere: shell craters and rain puddles. Flat things only: nothing here looks like cover that isn't.
    const near = (x, y) => districtOf(x + (r() - 0.5) * 160, y + (r() - 0.5) * 160);
    const WASH = { downtown: [0x262a30, 0.22], ruins: [0x6a4a36, 0.16], yard: [0x4a4c42, 0.2], plaza: [0x7a6a4c, 0.16] };
    const C = Math.max(4, Math.round(36 / U));   // art pixels a wash cell
    for (let y = P(-half); y < P(half); y += C) for (let x = P(-half); x < P(half); x += C) {
      const k = near(x * U, y * U), w = WASH[k]; if (w) { g.fillStyle(w[0], w[1]); g.fillRect(x, y, C, C); }
    }
    const spots = n => Array.from({ length: Math.round(n) }, () => ({ x: (r() - 0.5) * size * 0.96, y: (r() - 0.5) * size * 0.96 }));
    for (const s of spots(size * size / 40000)) {
      const k = districtOf(s.x, s.y), X = P(s.x), Y = P(s.y);
      if (k === 'downtown') {
        if (r() < 0.5) { const w = 4 + Math.floor(r() * 10), h = 3 + Math.floor(r() * 6); g.fillStyle(0x24221f, 0.8); g.fillRect(X, Y, w, h); g.fillStyle(0x18161a, 0.9); for (let i = 0; i < w; i += 2) g.fillRect(X + i, Y + ((i * 7) % h), 1, 1); }   // a patch, cracking
        else if (r() < 0.4) { g.fillStyle(0x1a1816, 1); g.fillRect(X - 2, Y - 1, 5, 3); g.fillRect(X - 1, Y - 2, 3, 5); g.fillStyle(0x3a3631, 1); g.fillRect(X - 1, Y - 1, 3, 3); g.fillStyle(0x24211e, 1); g.fillRect(X - 1, Y, 3, 1); }   // a manhole
        else { g.fillStyle(0x8a7a52, 0.55); for (let i = 0; i < 3; i++) g.fillRect(X + i * 8, Y, 5, 1); }   // lane paint
      } else if (k === 'ruins') {
        g.fillStyle(0x5e5248, 0.5); g.fillRect(X - 3, Y - 2, 7, 5);   // dust
        for (let i = 0; i < 9; i++) { g.fillStyle([0x7d5c46, 0x5e4433, 0x9a7a5e, 0x77716a][Math.floor(r() * 4)], 1); g.fillRect(X + Math.round((r() - 0.5) * 9), Y + Math.round((r() - 0.5) * 6), 1 + (r() < 0.3), 1); }   // brick bits
      } else if (k === 'yard') {
        if (r() < 0.55) { const S2 = 10; g.fillStyle(0x56524a, 0.5); g.fillRect(X, Y, S2 * 2, S2 * 2); g.fillStyle(0x2a2724, 0.4); g.fillRect(X, Y + S2, S2 * 2, 1); g.fillRect(X + S2, Y, 1, S2 * 2); g.fillRect(X, Y, S2 * 2, 1); g.fillRect(X, Y, 1, S2 * 2); }   // concrete slabs
        else if (r() < 0.5) { g.fillStyle(0x110e0c, 0.7); g.fillRect(X - 2, Y - 1, 5, 3); g.fillRect(X - 1, Y - 2, 3, 5); g.fillStyle(0x2a3a4a, 0.5); g.fillRect(X, Y - 1, 1, 1); }   // an oil stain
        else { g.fillStyle(0x24201c, 0.6); for (let i = 0; i < 16; i += 2) { g.fillRect(X + i, Y, 1, 1); g.fillRect(X + i, Y + 4, 1, 1); } }   // tyre tracks
      } else if (k === 'plaza') {
        for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) if (r() < 0.8) { g.fillStyle(r() < 0.5 ? 0x5e5446 : 0x544a3e, 0.85); g.fillRect(X + i * 5, Y + j * 4, 4, 3); }   // flagstones
        g.fillStyle(0x5a6e34, 1); for (let i = 0; i < 4; i++) g.fillRect(X + 4 + Math.floor(r() * 3) * 5, Y + 3 + Math.floor(r() * 2) * 4, 1, 1);   // weeds in the cracks
      }
    }
    for (const s of spots(size * size / 450000)) {   // shell craters: scorched, a lip of thrown earth
      const X = P(s.x), Y = P(s.y), R2 = 3 + Math.floor(r() * 3);
      g.fillStyle(0x5a4a38, 0.6); g.fillRect(X - R2 - 1, Y - R2 + 1, R2 * 2 + 3, R2 * 2 - 1); g.fillRect(X - R2 + 1, Y - R2 - 1, R2 * 2 - 1, R2 * 2 + 3);
      g.fillStyle(0x1e1a16, 0.9); g.fillRect(X - R2, Y - R2 + 1, R2 * 2 + 1, R2 * 2 - 1); g.fillRect(X - R2 + 1, Y - R2, R2 * 2 - 1, R2 * 2 + 1);
      g.fillStyle(0x2c2620, 1); g.fillRect(X - R2 + 2, Y - R2 + 2, R2 * 2 - 3, R2 * 2 - 3);
    }
    for (const s of spots(size * size / 300000)) {   // rain puddles, the sky in them
      if (!open(s.x, s.y, 8)) continue;
      const X = P(s.x), Y = P(s.y), w = 4 + Math.floor(r() * 6);
      g.fillStyle(0x24303a, 0.9); g.fillRect(X, Y, w, 2); g.fillRect(X + 1, Y - 1, w - 2, 4);
      g.fillStyle(0x6a8aa0, 0.8); g.fillRect(X + 1, Y, 2, 1); if (w > 6) g.fillRect(X + w - 3, Y + 1, 1, 1);
    }
    for (let i = 0; i < (size * size) / 9000; i++) {   // tufts of grass, some by the walls where it's sheltered
      const x = (r() - 0.5) * size, y = (r() - 0.5) * size; if (!open(x, y, 4)) continue;
      if (districtOf(x, y) === 'downtown' && r() < 0.55) continue;   // paved: less grows downtown
      g.fillStyle(r() < 0.5 ? 0x5a6e34 : 0x6e8040, 1); const X = P(x), Y = P(y);
      g.fillRect(X, Y, 1, 2); g.fillRect(X + 1, Y - 1, 1, 3); if (r() < 0.5) g.fillRect(X + 2, Y, 1, 2);
    }
    for (let i = 0; i < (size * size) / 60000; i++) {   // small clusters of pale flowers
      const x = (r() - 0.5) * size, y = (r() - 0.5) * size; if (!open(x, y, 10)) continue;
      const col = [0xe8e0f0, 0xb8c8ff, 0xf0d8a0][Math.floor(r() * 3)];
      for (let k = 0; k < 4; k++) { const X = P(x) + Math.round((r() - 0.5) * 6), Y = P(y) + Math.round((r() - 0.5) * 4); g.fillStyle(0x4e6a30, 1); g.fillRect(X, Y + 1, 1, 1); g.fillStyle(col, 1); g.fillRect(X, Y, 1, 1); }
    }
    const HUSK = ['..kkk.......', '.kaaakkk....', 'kaeAakaak.kk', '.kaaakAAkkak', '..kkk.kkk.kk'];   // a fallen walker, on its side
    const SHELL = ['..kkkkk..', '.kAaaaAk.', 'kAaedeaAk', '.kAaaaAk.', 'k.kk.kk.k'];   // a Visitor shell, eye gone dark
    for (let i = 0; i < Math.round(size / 300); i++) {
      const x = (r() - 0.6) * size * 0.9, y = (r() - 0.5) * size * 0.9; if (!open(x, y, 24) || Math.abs(x) > half - 40 || Math.abs(y) > half - 40) continue;
      const X = P(x), Y = P(y), vis = r() < 0.5;
      g.fillStyle(0x000000, 0.25); g.fillRect(X - 1, Y + 4, vis ? 11 : 14, 2);
      dots(vis ? SHELL : HUSK, vis ? { k: 0x161c1e, a: 0x34444a, A: 0x24303a, e: 0x3a5a5e, d: 0x0b0f10 } : { k: 0x1a1816, a: 0x7c7a76, A: 0x5a5854, e: 0x4a3028 }, X, Y);
      g.fillStyle(0x5a6e34, 1); g.fillRect(X + 2, Y + 4, 2, 1); g.fillRect(X + 6, Y + 3, 1, 2);   // grass grows through it
    }
    if (this.decor) { const k = this.decor.texture.key; this.decor.destroy(); this.textures.remove(k); }
    const key = `decor${++this.decorN || (this.decorN = 1)}`; this.textures.addCanvas(key, cv);
    this.decor = this.add.image(M0, M0, key).setOrigin(0, 0).setDepth(-8e6); this.world.add(this.decor);
  }

  update(now, delta) {
    const dt = Math.min(0.05, delta / 1000);
    this.ni = this.nw = this.nh = this.ng = 0;
    this.low.clear(); this.top.clear(); this.screen.clear(); this.ui.clear();
    if (room && predict) sendSteps();
    if (room && room.state && room.state.pads && me) this.draw(now, dt);
    this.perf(delta);
    for (const o of this.pools.wimg.slice(this.ni)) o.setVisible(false);
    for (const o of this.pools.wtxt.slice(this.nw)) { o.sh.setVisible(false); o.tx.setVisible(false); }
    for (const o of this.pools.htxt.slice(this.nh)) { o.sh.setVisible(false); o.tx.setVisible(false); }
    for (const o of this.pools.wgfx.slice(this.ng)) o.setVisible(false);
  }

  // how the phone ran over one life in the field: frame rate (median and the slowest 5%), long frames, ping.
  // Sent when the life ends, for the server's log (tools/logs.js); window.rustfall.perf has the running numbers.
  perf(delta) {
    const self = room && room.state && room.state.players && room.state.players.get(String(me)), inField = !!self && self.s === 'in';
    const P = this.pf ||= { frames: [], pings: [], at: 0 };
    if (inField) {
      P.frames.length < 20000 && P.frames.push(delta);
      if (this.time.now - P.at > 5000) { P.at = this.time.now; room.ping(ms => P.pings.length < 500 && P.pings.push(ms)); }
      return;
    }
    if (!P.frames.length) return;
    const f = [...P.frames].sort((a, b) => a - b), q = (a, k) => a[Math.min(a.length - 1, Math.floor(k * a.length))] || 0;
    const pg = [...P.pings].sort((a, b) => a - b), secs = f.reduce((a, v) => a + v, 0) / 1000;
    const d = { fps: +(1000 / Math.max(1, q(f, 0.5))).toFixed(1), low: +(1000 / Math.max(1, q(f, 0.95))).toFixed(1), long: +(f.filter(v => v > 50).length / f.length).toFixed(3),
      ping: Math.round(q(pg, 0.5)), w: innerWidth | 0, h: innerHeight | 0, secs: +secs.toFixed(1) };
    window.rustfall && (window.rustfall.perf = d);
    if (secs > 5) room.send('perf', d);
    P.frames = []; P.pings = [];
  }

  draw(now, dt) {
    const st = room.state, w = screenW(), h = screenH(), U = this.U, P = v => Math.round(v / U);
    const LW = Math.ceil(w / PX), LH = Math.ceil(h / PX);
    const players = [...st.players.values()], self = st.players.get(String(me)) || { x: 0, y: 0, s: 'spec', hp: 100 };
    const kitOf = p => [p.weapon, p.armor, p.gadget];
    const half = st.size / 2;
    this.buildMap(st.size, U); this.buildWalls(U);

    for (const p of players) {   // where each drone shows: predicted (you) or smoothed (everyone else)
      const s = this.seen[p.id] || (this.seen[p.id] = { rx: p.x, ry: p.y, moving: 0, walk: 0, vx: 0, vy: 1 }), r = shown(p);
      const mx = r.x - s.rx, my = r.y - s.ry, md = Math.hypot(mx, my);
      if (md > 0.3 && md < 60) { s.moving = now; s.walk += md; s.vx = s.vx * 0.7 + mx * 0.3; s.vy = s.vy * 0.7 + my * 0.3; }   // which way it's heading, smoothed
      s.rx = r.x; s.ry = r.y;
      if (p.id === me && st.phase === 'over' && p.place === 1 && wonMatch < 0) { wonMatch = 1; wins++; try { localStorage.rwins = wins; } catch {} }
    }
    if (st.phase === 'live') wonMatch = -1;
    const pos = p => this.seen[p.id] || p;
    // the camera follows you, or once you're out, whoever got you
    if (self.s === 'in' || !this.camSet) {   // on you, leaning ahead the way you aim (never past what the room sends: see VIEW in server.js)
      const s = pos(self), L = Math.min(140, Math.min(w, h) * 0.16 * U / PX), on = self.s === 'in' && aimA !== null;
      const k = Math.min(1, dt * 6);
      this.leadX += ((on ? Math.cos(aimA) * L : 0) - this.leadX) * k; this.leadY += ((on ? Math.sin(aimA) * L : 0) - this.leadY) * k;
      this.camX = s.rx + this.leadX; this.camY = s.ry + this.leadY; this.camSet = true;
    }
    else {
      const live = players.filter(p => p.s === 'in');
      const f = live.find(p => p.name === self.killer) || live.find(p => p.id === watchId) || live.find(p => !p.bot) || live[0];
      if (f && f.id !== watchId) {   // cut to another drone's feed
        if (watchId && this.time.now - this.cutT > this.cutLen) this.cut(0.35, 'SWITCHING FEED', 0.8);
        watchId = f.id; this.camX = pos(f).rx; this.camY = pos(f).ry;
      }
      if (f) { this.camX += (pos(f).rx - this.camX) * Math.min(1, dt * 8); this.camY += (pos(f).ry - this.camY) * Math.min(1, dt * 8); }
    }
    if (this.prevS === 'in' && self.s !== 'in') this.leftT = now;   // downed or extracted: the big message shows a moment, then gets out of the way
    if (this.prevS === 'in' && self.s === 'dead') { this.cut(0.9, '', 1); sfx('lost'); }
    if (this.prevS && this.prevS !== 'in' && self.s === 'in') { this.cut(0.45, 'FEED ONLINE', 0.8); watchId = 0; payout = null; this.pocket = ''; }
    this.prevS = self.s;
    const kk = fade(now, this.kickT, this.kickLen) ** 2;   // the recoil, easing out
    this.cameras.main.centerOn(Math.round(this.camX / U + this.kickX * kk), Math.round(this.camY / U + this.kickY * kk));
    { const s = pos(self); selfAt.x = w / 2 + (s.rx - this.camX) / U * PX; selfAt.y = h / 2 + (s.ry - this.camY) / U * PX; }
    const blink = Math.floor(now / 250) % 2 === 0;
    const lo = this.low, top = this.top;

    // what fights leave on the ground: oil, wrecks, spent shells (only what's near the screen is drawn)
    const vx0 = this.camX - (w / 2 + 40) * U / PX, vx1 = this.camX + (w / 2 + 40) * U / PX, vy0 = this.camY - (h / 2 + 40) * U / PX, vy1 = this.camY + (h / 2 + 40) * U / PX;
    for (const d of this.decals) {
      if (d.x < vx0 || d.x > vx1 || d.y < vy0 || d.y > vy1) continue;
      const X = P(d.x), Y = P(d.y);
      if (d.k === 'o') { lo.fillStyle(0x0e0b08, 0.8); lo.fillRect(X, Y, d.s, d.s); }
      else if (d.k === 'c') { lo.fillStyle(0xc8a040, 1); lo.fillRect(X, Y, 1, 1); }
      else { lo.fillStyle(0x1a1714, 1); lo.fillRect(X - 4, Y - 1, 9, 4); lo.fillStyle(0x4a4440, 1); lo.fillRect(X - 3, Y - 2, 3, 2); lo.fillRect(X + 1, Y, 3, 2); lo.fillStyle(0x7a2a1a, 1); lo.fillRect(X, Y - 1, 1, 1); }
    }
    this.casings = this.casings.filter(c => {   // in the air: a little arc, then it lands and stays
      c.t += dt; c.x += c.vx * dt; c.y += c.vy * dt; c.vz -= 320 * dt; c.z += c.vz * dt;
      if (c.z > 0) { top.fillStyle(0xe8c060, 1); top.fillRect(P(c.x), P(c.y) - Math.round(c.z / U) - 3, 1, 1); return true; }
      if (this.decals.length < 600) this.decals.push({ x: c.x, y: c.y, k: 'c' }); return false;   // (shells stop piling up past the cap; oil and wrecks still trim the oldest)
    });

    // loot on the ground
    let near = null, nd = 130;   // only the nearest piece of gear shows its name
    { const sp = pos(self);   // (gear in reach is named on the loot card instead)
      st.items.forEach((it, id) => { const d = Math.hypot(it.x - sp.rx, it.y - sp.ry); if (it.k === 'g' && d > REACH && d < nd) { nd = d; near = id; } }); }
    st.items.forEach((it, id) => {
      const X = P(it.x), Y = P(it.y) + Math.round(Math.sin(now / 250 + it.x) * 0.8);
      lo.fillStyle(0, 0.45); lo.fillRect(X - 3, P(it.y) + 1, 7, 1);
      const c = ITEMS[it.k](it.v); this.img(c.key, c, X, Y, -4e6);
      if (it.k === 'g') {
        if ((now + it.x * 7) % 1400 < 120) { top.fillStyle(0xffffff, 1); top.fillRect(X + 2, Y - 6, 1, 1); }   // a glint draws the eye
        if (near === id && GEAR[it.v]) this.text('w', GEAR[it.v].name, X, Y + 5, 1, GEAR[it.v].color, 'center');
      }
    });
    // wall shadows
    lo.fillStyle(0, 0.3);
    for (const wl of walls) if (wl.x < vx1 && wl.x + wl.w > vx0 && wl.y < vy1 && wl.y + wl.h > vy0) lo.fillRect(P(wl.x) + 2, P(wl.y) + 2, Math.round(wl.w / U), Math.round(wl.h / U));   // (on screen only)

    // extraction pads: a dotted ring, grey until it opens, then pulsing green
    // (a called lift: bright and fast, counting down; a shut pad: dark red)
    st.pads.forEach((d, i) => {
      const X = P(d.x), Y = P(d.y), r = PAD_R / U, n = Math.round(r * 3), on = d.open && !d.shut, col = d.call ? 0xbff8ff : d.shut ? 0x7a2a1a : on ? 0x8ce36a : 0x8a8070;
      if (d.call && !(this.calls ||= {})[i]) { this.calls[i] = 1; if (Math.hypot(d.x - this.camX, d.y - this.camY) < 1400) sfx('lift', 0.6); } else if (!d.call && this.calls) this.calls[i] = 0;
      lo.fillStyle(col, d.call ? 0.25 + 0.12 * Math.sin(now / 90) : on ? 0.18 + 0.06 * Math.sin(now / 200) : 0.1); lo.fillCircle(X, Y, r);
      lo.fillStyle(col, on ? 0.6 + 0.3 * Math.sin(now / 200) : 0.6);
      for (let i = 0; i < n; i += 2) { const a = (i / n) * Math.PI * 2 + (on ? now / (d.call ? 300 : 1500) : 0); lo.fillRect(Math.round(X + Math.cos(a) * r), Math.round(Y + Math.sin(a) * r), 1, 1); }
      lo.fillStyle(col, 0.8); lo.fillRect(X - 2, Y, 5, 1); lo.fillRect(X, Y - 2, 1, 5);
      const mine = d.call && self.s === 'in' && self.ext > 0 && Math.hypot(d.x - self.x, d.y - self.y) < PAD_R + 10;   // the one you're holding: the HUD counts it
      if (!mine) this.text('w', d.call ? `LIFT IN ${d.call}` : d.shut ? 'SHUT' : d.open ? 'CALL LIFT' : `OPENS ${d.in}`, X, Y + Math.round(r) + 3, 1, d.call ? '#bff8ff' : d.shut ? '#c86a4a' : d.open ? '#8ce36a' : '#c8bca0', 'center');
    });

    // crates and raiders sort by depth with the walls, so nearer things overlap farther ones
    st.crates.forEach(c => {
      const cs = (c.v ? vaultSpr : crateSpr)(c.open); this.img(cs.key, cs, P(c.x), P(c.y) + 3, c.y / U);
      if (!c.open && c.t > 0) { top.fillStyle(0x0b0a08, 1); top.fillRect(P(c.x) - 5, P(c.y) - 8, 11, 3); top.fillStyle(c.v ? 0xbfe8ff : 0xe8b830, 1); top.fillRect(P(c.x) - 4, P(c.y) - 7, Math.round(9 * Math.min(1, c.t)), 1); }
      if (c.v && !c.open) this.text('w', 'VAULT', P(c.x), P(c.y) + 6, 1, '#bfe8ff', 'center');
    });
    for (const p of players) if (p.s === 'in') {
      const s = pos(p), X = Math.round(s.rx / U), Y = Math.round(s.ry / U);
      if (p.stim && Math.random() < 0.6) this.fx.stim.explode(1, X + (Math.random() - 0.5) * 4, Y - 2);
      const aim = p.id === me ? facing() : p.aim;   // your own aim shows instantly
      // a moving drone faces the way it's going (legs stepping with the ground it covers); a still one faces its aim
      const moving = now - s.moving < 150, frame = moving ? 1 + (Math.floor(s.walk / 9) % 4) : 0;
      const flip = moving ? (Math.abs(s.vx) > 0.05 ? s.vx < 0 : !!s.flip) : Math.cos(aim) < 0; s.flip = flip;
      const back = moving && s.vy < 0 && Math.abs(s.vy) > Math.abs(s.vx) * 1.2, gunBehind = back ? Math.sin(aim) > 0 : Math.sin(aim) < 0;
      const bob = p.side !== 'visitor' && (frame === 2 || frame === 4) ? 1 : 0;   // the body rises as a foot lifts (Visitors hover)
      lo.fillStyle(0, 0.5); lo.fillRect(X - 4, Y + 3, 9, 2);
      if (p.ext > 0) {   // extracting: everyone sees a ring fill around the drone
        top.fillStyle(0x8ce36a, 1);
        for (let i = 0; i < 24 * p.ext / 100; i++) { const a = -Math.PI / 2 + (i / 24) * Math.PI * 2; top.fillRect(Math.round(X + Math.cos(a) * 9), Math.round(Y - 2 + Math.sin(a) * 9), 1, 1); }
      }
      const spr = raiderSpr(p.color, frame, flip, p.hurt || now - (this.flashT[p.id] ?? -1e9) < 90, false, p.side === 'visitor', back);   // a bot looks like anyone else
      this.img(spr.key, spr, X, Y + 4 - bob, s.ry / U);
      const gg = this.gfx(s.ry / U + (gunBehind ? -0.01 : 0.01));   // the gun, pointing where they aim
      const shotAgo = now - (this.lastShot[p.id] ?? -1e9), rk = shotAgo < 50 ? 2 : shotAgo < 100 ? 1 : 0;   // the gun kicks back after a shot
      const ca = Math.cos(aim), sa = Math.sin(aim), gx = X + (ca < 0 ? -2 : 2) - Math.round(ca * rk), gy = Y - 3 - bob - Math.round(sa * rk);
      for (let i = 2; i < 8; i++) { gg.fillStyle(i === 7 ? hex((GEAR[p.weapon] || {}).color || '#cccccc') : 0x1e1c1a, 1); gg.fillRect(Math.round(gx + ca * i), Math.round(gy + sa * i), 1, 1); }
      if (shotAgo < 60) {   // muzzle flash: a hot core and a burst ahead of the barrel
        const fx = Math.round(gx + ca * 10), fy = Math.round(gy + sa * 10), big = p.weapon === 'scatter' || p.weapon === 'rail';
        gg.fillStyle(0xffb030, 1); for (const j of [-1, 0, 1]) gg.fillRect(Math.round(fx + Math.cos(aim + j * 0.6) * (big ? 4 : 3)), Math.round(fy + Math.sin(aim + j * 0.6) * (big ? 4 : 3)), 1, 1);
        gg.fillStyle(0xfff4c0, 1); gg.fillRect(fx - 1, fy - 1, big ? 3 : 2, big ? 3 : 2);
      }
    }

    // the Seal's sentries: hovering, a lens sweeping the way it looks (red when it has a rig in its sights)
    const sents = [];
    st.sentries.forEach((q, id) => {
      const k = 's' + id, s = this.seen[k] || (this.seen[k] = { rx: q.x, ry: q.y });
      const f = Math.min(1, dt * 10); s.rx += (q.x - s.rx) * f; s.ry += (q.y - s.ry) * f;
      const o = (this.sobj ||= {})[k] || (this.sobj[k] = { id: k }); Object.assign(o, { x: q.x, y: q.y, s: 'in' }); sents.push(o);
      const X = Math.round(s.rx / U), Y = Math.round(s.ry / U), bob = Math.round(Math.sin(now / 300 + X) * 1);
      lo.fillStyle(0, 0.45); lo.fillRect(X - 4, Y + 3, 9, 2);
      const spr = sentrySpr(q.on, q.hurt || now - (this.flashT[+id] ?? -1e9) < 90); this.img(spr.key, spr, X, Y - 1 + bob, s.ry / U);
      top.fillStyle(q.on ? 0xff3a2a : 0xffc040, q.on ? 0.7 : 0.3);   // its lens sweeping
      const sw = q.on ? 0 : Math.sin(now / 700 + X) * 0.6;
      for (let i = 6; i < (q.on ? 40 : 26); i += 3) top.fillRect(Math.round(X + Math.cos(q.a + sw) * i), Math.round(Y - 5 + bob + Math.sin(q.a + sw) * i), 1, 1);
      this.text('w', 'SEAL', X, Y - 17 + bob, 1, q.on ? '#ff7a5a' : '#e8b830', 'center');
      if (q.hp < 255) { top.fillStyle(0x0b0a08, 1); top.fillRect(X - 5, Y - 12, 11, 3); top.fillStyle(0xe8b830, 1); top.fillRect(X - 4, Y - 11, Math.max(1, Math.round(9 * q.hp / 280)), 1); }
    });
    // your aim line while you aim: a dotted line out to your gun's range
    // with aim assist, the line bends onto the drone your shots will lock to, and brackets mark it
    if (aimA === null) this.lock = null;
    if (!(self.s === 'in' && aimA !== null && GEAR[self.weapon])) autoFire = false;
    if (self.s === 'in' && aimA !== null && GEAR[self.weapon]) {
      const W = GEAR[self.weapon], s = pos(self), X = Math.round(s.rx / U), Y = Math.round(s.ry / U) - 3;
      const lock = phys && S.assistTarget(self, aimA, W.range + S.RAIDER_R, [...players.filter(p => p.s === 'in' && p.id !== me), ...sents], (a, b) => S.lineBlocked(phys, a, b), { prev: this.lock && this.lock.s === 'in' ? this.lock : null });
      this.lock = lock;   // the same sticky lock the server keeps, so the brackets match where your shots go
      autoFire = !TOUCH && mouseAim && !!lock;
      let a = aimA, rr = W.range / U;
      if (lock) {
        const t = pos(lock), TX = Math.round(t.rx / U), TY = Math.round(t.ry / U) - 3;
        a = Math.atan2(TY - Y, TX - X); rr = Math.hypot(TX - X, TY - Y) - 6;
        const k = 7 + (Math.floor(now / 120) % 2), col = 0xff5a3a;   // corner brackets that pulse
        top.fillStyle(col, 1);
        for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { top.fillRect(TX + sx * k - (sx > 0 ? 2 : 0), TY + sy * k - (sy > 0 ? 0 : 0), 3, 1); top.fillRect(TX + sx * k - (sx > 0 ? 0 : 0), TY + sy * k - (sy > 0 ? 2 : 0), 1, 3); }
      }
      top.fillStyle(lock ? 0xffb090 : 0xfff0c8, fireHeld ? 0.75 : 0.35);   // faint while you only aim, solid while you fire
      for (let i = 8; i < rr; i += 4) top.fillRect(Math.round(X + Math.cos(a) * i), Math.round(Y + Math.sin(a) * i), 1, 1);
    }
    // blast rings from wrecks: a pixel ring that grows and fades
    this.rings = this.rings.filter(r => now - r.t0 < 450);
    for (const r of this.rings) {
      const k = (now - r.t0) / 450, rad = 4 + 36 * (1 - (1 - k) * (1 - k)), cx = P(r.x), cy = P(r.y) - 4, n = Math.ceil(rad * 2);
      top.fillStyle(k < 0.4 ? 0xfff0c0 : 0xff8a3a, 0.9 * (1 - k));
      for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; top.fillRect(Math.round(cx + Math.cos(a) * rad), Math.round(cy + Math.sin(a) * rad), 1, 1); }
    }
    // shots: tracers moved along from the shot events, stopped by walls
    this.shots = this.shots.filter(b => {
      b.life -= dt;
      const nx = b.x + b.vx * dt, ny = b.y + b.vy * dt;
      const inW = (x, y) => Math.abs(x) > half || Math.abs(y) > half || walls.some(wl => x > wl.x && x < wl.x + wl.w && y > wl.y && y < wl.y + wl.h);
      if (b.life <= 0) return false;
      if (inW(nx, ny)) {   // a ricochet flips off the wall the way the server's does; anything else stops
        if (!(b.bounce > 0)) return false;
        b.bounce--; const fx = inW(nx, b.y), fy = inW(b.x, ny);
        if (fx || !fy) b.vx = -b.vx; if (fy || !fx) b.vy = -b.vy;
        return true;
      }
      b.x = nx; b.y = ny; return true;
    });
    for (const b of this.shots) {
      const X = P(b.x), Y = P(b.y) - 3, l = Math.hypot(b.vx, b.vy) || 1;
      if (b.k === 'frag') { top.fillStyle(0x1a1410, 1); top.fillRect(X - 1, Y - 1, 3, 3); top.fillStyle(Math.floor(now / 80) % 2 ? 0xff5a3a : 0xffd27a, 1); top.fillRect(X, Y, 1, 1); continue; }   // a frag shell, its fuse blinking
      const tc = b.k === 'seal' ? [0x701010, 0xff3a2a, 0xffd0c0] : b.k === 'nailer' ? [0x50586a, 0xb0b8c8, 0xf0f4ff] : b.k === 'bouncer' ? [0x1a6a4a, 0x5ad8a0, 0xd8ffe8] : b.beam ? [0x1a6a70, 0x3ddbd9, 0xd8ffff] : [0xa05a1a, 0xe8a040, 0xffe27a];   // Visitor guns fire teal beams
      for (let i = 3; i > 0; i--) { top.fillStyle(tc[3 - i], 1); top.fillRect(Math.round(X - (b.vx / l) * (i - 1) * 2), Math.round(Y - (b.vy / l) * (i - 1) * 2), 1, 1); }
      top.fillStyle(tc[2], 1); top.fillRect(X, Y, 2, 2);   // a chunky bright head
    }
    // names and health above raiders
    for (const p of players) if (p.s === 'in') {
      const s = pos(p), X = Math.round(s.rx / U), Y = Math.round(s.ry / U);
      this.text('w', p.name, X, Y - 22, 1, p.id === me ? '#ffffff' : p.color, 'center');
      top.fillStyle(0x0b0a08, 1); top.fillRect(X - 7, Y - 16, 15, 4); top.fillStyle(0x3a0c10, 1); top.fillRect(X - 6, Y - 15, 13, 2);
      top.fillStyle(p.hp < 30 && blink ? 0xff8a8a : 0xd8232e, 1); top.fillRect(X - 6, Y - 15, Math.max(1, Math.round(13 * p.hp / 100)), 2);
      if (p.ar) { top.fillStyle(0x7ab8ff, 1); top.fillRect(X - 6, Y - 15, Math.max(1, Math.round(13 * p.ar / 100)), 1); }
    }
    // ---------- screen space, in art pixels (drawn PX times bigger on the HUD camera) ----------
    const sc = this.screen, rect = (x, y, ww, hh, col, a = 1) => { sc.fillStyle(col, a); sc.fillRect(x * PX, y * PX, ww * PX, hh * PX); };
    // the crop: past S.VIEW.long world units the long side is dark, the same for everyone (art px)
    const bx = Math.max(0, Math.floor((LW - S.VIEW.long / U) / 2)), by = Math.max(0, Math.floor((LH - S.VIEW.long / U) / 2));
    if (bx) { rect(0, 0, bx, LH, 0x0b0a08); rect(LW - bx, 0, bx, LH, 0x0b0a08); rect(bx, 0, 1, LH, 0x3a342a); rect(LW - bx - 1, 0, 1, LH, 0x3a342a); }
    if (by) { rect(0, 0, LW, by, 0x0b0a08); rect(0, LH - by, LW, by, 0x0b0a08); rect(0, by, LW, 1, 0x3a342a); rect(0, LH - by - 1, LW, 1, 0x3a342a); }
    rect(0, 0, LW, LH, 0xff8c3c, 0.07);   // dusk haze and drifting dust
    for (let i = 0; i < 24; i++) { const sx = ((i * 97 + now / (40 + i)) % (LW + 20)) - 10, sy = (i * 53 + Math.sin(now / 900 + i) * 6 + now / 300) % LH; rect(Math.round(sx), Math.round(sy), 1, 1, 0xe8c896, 0.35); }
    // the last seconds before the gates close: the feed starts to break up
    const closing = st.phase === 'live' && self.s === 'in' && st.gates <= 10;
    if (closing) for (let i = 0; i < 60; i++) rect(Math.round((i * 131 + now / 3) % LW), Math.round((i * 71 + now / 5 + i * i) % LH), 2, 1, i % 2 ? 0xff7832 : 0x78280f, i % 2 ? 0.5 : 0.6);
    { // hit: a red glow at the screen's edges that fades in a quarter second
      const hk = fade(now, this.hurtT, 260);
      if (hk > 0) for (let i = 0; i < 4; i++) { const t = 2 + i * 2, a = 0.22 * hk * (1 - i / 4);
        rect(0, 0, LW, t, 0xd8232e, a); rect(0, LH - t, LW, t, 0xd8232e, a); rect(0, t, t, LH - 2 * t, 0xd8232e, a); rect(LW - t, t, t, LH - 2 * t, 0xd8232e, a); }
    }
    // static: a little as the gates close, a lot when the feed cuts
    const cutK = fade(now, this.cutT, this.cutLen), amt = Math.max(closing ? 0.22 : 0, cutK * this.cutPow, linkDown ? 0.75 : 0);   // the signal lost: mostly static
    if (amt > 0) {
      if (amt > 0.5) rect(0, 0, LW, LH, 0x0b0a08, (amt - 0.5) * 1.4);
      for (let i = 0; i < amt * 380; i++) { const v = 60 + ((Math.random() * 170) | 0); rect((Math.random() * LW) | 0, (Math.random() * LH) | 0, 1 + ((Math.random() * 5) | 0), 1, (v << 16) | (v << 8) | v, 0.3 + 0.5 * amt); }
      for (let i = 0; i < 3; i++) rect(0, (Math.random() * LH) | 0, LW, 1 + ((Math.random() * 2) | 0), 0xd8d0c0, 0.2 * amt);
    }
    const X0 = bx, X1 = LW - bx, Y1 = LH - by;   // what's in view
    const ox = LW / 2 - this.camX / U, oy = LH / 2 - this.camY / U;   // world (art px) to screen (art px)
    const BOT = Math.min(Y1, TOUCH ? Math.floor((stickAt(w, h).top - 12) / PX) : LH);   // edge markers stay above the thumb sticks
    // a point off screen gets a marker at the edge: where (or null when it's in view); lo/hi keep the marker's size inside
    const edge = (X, Y, lo, hi) => (X > X0 + 3 && X < X1 - 3 && Y > Math.max(20, by + 3) && Y < Y1 - 3 ? null
      : [Math.round(Math.max(X0 + lo, Math.min(X1 - hi, X))), Math.round(Math.max(Math.max(30, by) + lo, Math.min(BOT - hi, Y)))]);
    const lab = (mx, m) => Math.max(X0 + m, Math.min(X1 - m, mx)) * PX;   // a marker's label, kept in view
    { // the nearest extraction pad (announced or open), when it's out of view
      const d = self.s === 'in' && [...st.pads].filter(p => !p.shut).sort((a, b) => (b.call ? 1 : 0) - (a.call ? 1 : 0) || Math.hypot(a.x - self.x, a.y - self.y) - Math.hypot(b.x - self.x, b.y - self.y))[0];   // a called lift first
      const X = d && P(d.x) + ox, Y = d && P(d.y) + oy;
      const at = d && edge(X, Y, 6, 7);
      if (at) {
        const [mx, my] = at;
        rect(mx - 4, my - 4, 9, 9, 0x0b0a08); rect(mx - 3, my - 3, 7, 7, d.call ? (blink ? 0xbff8ff : 0x3ddbd9) : d.open ? 0x8ce36a : 0x8a8070); rect(mx - 1, my - 3, 1, 7, 0x0b0a08); rect(mx - 3, my - 1, 7, 1, 0x0b0a08);
        this.text('h', d.call ? `LIFT IN ${d.call}` : d.open ? 'CALL LIFT' : `OPENS ${d.in}`, lab(mx, 20), (my < LH / 2 ? my + 7 : my - 12) * PX, PX, d.call ? '#bff8ff' : d.open ? '#8ce36a' : '#c8bca0', 'center');
      }
    }
    if (self.s === 'in') st.vaults.forEach(v => {   // vaults not yet cracked, at the screen edge; one being cracked blinks
      if (v.open) return;
      const at = edge(P(v.x) + ox, P(v.y) + oy, 5, 6); if (!at) return;
      const [mx, my] = at, hot = v.t > 0;
      rect(mx - 3, my - 3, 7, 7, 0x0b0a08); rect(mx - 2, my - 2, 5, 5, hot && blink ? 0xff5a3a : 0x6a86a8); rect(mx, my - 1, 1, 3, 0xbfe8ff);
      if (hot) this.text('h', 'VAULT!', lab(mx, 12), (my < LH / 2 ? my + 6 : my - 11) * PX, PX, '#ff7a5a', 'center');   // the label only while someone's at it
    });
    if (self.s === 'in' && S.does(self.gadget) === 'scanner') for (const p of players) {   // scanner: raiders nearby but out of view show at the edge
      if (p.s !== 'in' || p.id === me || Math.hypot(p.x - self.x, p.y - self.y) > 700) continue;
      const X = P(p.x) + ox, Y = P(p.y) + oy;
      const at = edge(X, Y, 4, 5); if (!at) continue;
      const [mx, my] = at;
      rect(mx - 3, my - 3, 7, 7, blink ? 0xff3a2a : 0x7a1a10); rect(mx - 1, my - 1, 3, 3, hex(p.color));
    }

    if (self.s === 'in' && this.heard?.length) {   // gunshots heard out of view: a flash at the edge, fading
      this.heard = this.heard.filter(n => now - n.t < 900);
      for (const n of this.heard) {
        const at = edge(P(n.x) + ox, P(n.y) + oy, 4, 5); if (!at) continue;
        const [mx, my] = at, k = 1 - (now - n.t) / 900, a = Math.atan2(P(n.y) + oy - my, P(n.x) + ox - mx);
        const c = Math.cos(a), s = Math.sin(a);
        for (let i = -2; i <= 2; i++) rect(Math.round(mx + c * 2 - s * i * 1.5), Math.round(my + s * 2 + c * i * 1.5), 2, 2, n.seal ? 0xff3a2a : 0xffb03a, 0.9 * k);   // an arc facing the shot (red: a sentry)
        rect(Math.round(mx + c * 4) - 1, Math.round(my + s * 4) - 1, 3, 3, 0xfff3cf, k);
      }
    }

    // the loot card: every piece of gear in reach, against what you have (from where your rig shows: it's predicted)
    { const sp = pos(self); updateLoot(self, st, { x: sp.rx, y: sp.ry }); }

    const waiting = st.phase !== 'live';   // the build picker: before a launch and on the results, not over a feed you're watching
    if ((buildBar.style.display === 'grid') !== waiting) { buildBar.style.display = waiting ? 'grid' : 'none'; this.barTop = waiting ? buildBar.getBoundingClientRect().top : h; }
    const canLeave = self.s !== 'in';   // never mid-fight: only watching, on the results, or waiting for a launch
    if ((leaveBtn.style.display === 'block') !== canLeave) leaveBtn.style.display = canLeave ? 'block' : 'none';

    // ---------- HUD (screen pixels) ----------
    const ui = this.ui, live = self.s === 'in';
    if (st.phase === 'live') { this.ui.fillStyle(0x0b0a08, 0.45); this.ui.fillRect(w / 2 - 74, 6, 148, 42); }   // a plate under the title: world labels pass behind it
    if (st.phase !== 'lobby') this.text('h', `${st.alive} ${st.alive === 1 ? 'RIG' : 'RIGS'} LEFT`, w / 2, 10, 3, '#e8dcc0', 'center');
    if (st.phase === 'live') {
      // the gates: always counting down; orange in the last minute, flashing red in the last 30 s
      const g = st.gates, late = g <= 30;
      this.text('h', g > 0 ? `GATES CLOSE ${Math.floor(g / 60)}:${String(g % 60).padStart(2, '0')}` : 'GATES CLOSED', w / 2, 32, 2,
        late ? (blink ? '#ff5a3a' : '#ffd27a') : g <= 60 ? '#ff9a5a' : '#c8bca0', 'center');
    }
    if (live) {
      ui.fillStyle(0x0b0a08, 1); ui.fillRect(10, 10, 84, 10); ui.fillStyle(0x3a0c10, 1); ui.fillRect(12, 12, 80, 6);
      ui.fillStyle(self.hp < 30 && blink ? 0xff8a8a : 0xd8232e, 1); ui.fillRect(12, 12, Math.round(80 * self.hp / 100), 6);
      if (self.ar) { ui.fillStyle(0x7ab8ff, 1); ui.fillRect(12, 12, Math.round(80 * self.ar / 100), 2); }
      const kitRows = kitOf(self).filter(v => GEAR[v]);
      kitRows.forEach((v, i) => this.text('h', GEAR[v].name, 10, 26 + i * 9, 1, GEAR[v].color));
      // the bag: a box a slot (relics first, then stacks of salvage, the last one part full); the first is the safe pocket
      const by0 = 28 + kitRows.length * 9, used = S.bagUsed(self.salvage, self.relics), full = used >= S.BAG;
      for (let i = 0; i < S.BAG; i++) {
        const x = 10 + i * 12; ui.fillStyle(i === 0 ? 0x8ce36a : 0x5a5248, 1); ui.fillRect(x, by0, 10, 10); ui.fillStyle(0x0b0a08, 1); ui.fillRect(x + 1, by0 + 1, 8, 8);
        if (i < self.relics) { ui.fillStyle(0xbfe8ff, 1); ui.fillRect(x + 3, by0 + 2, 4, 6); ui.fillRect(x + 2, by0 + 3, 6, 4); }
        else if (i < used) { const left = self.salvage - (i - self.relics) * S.STACK, f = Math.min(1, left / S.STACK); ui.fillStyle(0xe8b830, 1); ui.fillRect(x + 2, by0 + 2 + Math.round(6 * (1 - f)), 6, Math.max(1, Math.round(6 * f))); }
      }
      this.text('h', full ? 'BAG FULL: GET OUT' : `SALVAGE ${self.salvage}`, 10, by0 + 14, 1, full ? (blink ? '#ff9f1c' : '#ffd27a') : '#e8b830');
      this.text('h', `SCORE ${self.score || 0}`, 10, by0 + 23, 1, '#f0ece0');   // bounties banked so far
      if (self.ext > 0) {   // on a called lift: the countdown, once, and what to do
        ui.fillStyle(0x0b0a08, 0.7); ui.fillRect(w / 2 - 66, Math.round(h * 0.3) - 5, 132, 44);   // on a plate: sentries' and rigs' labels pass behind it
        this.text('h', `LIFT IN ${Math.ceil(EXTRACT * (1 - self.ext / 100))}`, w / 2, Math.round(h * 0.3), 3, '#bff8ff', 'center', 2);
        this.text('h', 'STAY ON THE PAD', w / 2, Math.round(h * 0.3) + 26, 2, '#8ce36a', 'center');
      }
      if (now - this.hitMark < 160) {   // hit marker: your shot landed
        const cx = w / 2, cy = h / 2; ui.fillStyle(0xffffff, 0.9);
        for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) for (let k = 5; k < 10; k++) ui.fillRect(cx + dx * k - 1, cy + dy * k - 1, 2, 2);
      }
    }
    if (st.phase !== 'lobby') this.text('h', `KILLS ${self.kills || 0}`, w - 10, 10, 2, '#c8bca0', 'right');
    { // the feed readout: which drone's camera you're looking through
      const fp = self.s === 'in' ? self : st.players.get(String(watchId));
      if (fp) {
        const x = this.text('h', `FEED ${String(fp.id).padStart(2, '0')}  ${clean(fp.name)}`, 22, h - 22, 1, '#d8d0c0');
        if (blink) { ui.fillStyle(0xff3a2a, 1); ui.fillRect(10, h - 22, 5, 5); }
      }
    }
    if (linkDown) { this.text('h', 'SIGNAL LOST', w / 2, Math.round(h * 0.42), 4, '#f0ece0', 'center', 3); this.text('h', 'RECONNECTING', w / 2, Math.round(h * 0.42) + 30, 2, blink ? '#c8bca0' : '#8a8070', 'center', 3); }
    else if (now - this.cutT < this.cutLen && this.cutLabel) this.text('h', this.cutLabel, w / 2, Math.round(h * 0.62), 3, '#f0ece0', 'center', 3);
    const STRIP_Y = 44, STRIP_H = 30;   // the watching strip under the HUD; the feed moves below it while you watch
    if (st.phase !== 'over') {   // the last few messages, wrapped so none runs into the rigs-left / gates readout in the middle
      const fit = Math.max(16, Math.floor((w / 2 - 82) / 4)), lines = [];   // characters a line has, right of the middle (4 px a character)
      for (const f of st.feed.toArray().slice(-4)) {
        let cur = '';
        for (const word of String(f).split(' ')) { if (cur && (cur + " " + word).length > fit) { lines.push(cur); cur = word; } else cur = cur ? cur + ' ' + word : word; }
        if (cur) lines.push(cur);
      }
      const y0 = st.phase === 'live' && self.s !== 'in' ? STRIP_Y + STRIP_H + 8 : 28;
      lines.slice(-7).forEach((t, i) => this.text('h', t, w - 10, y0 + i * 9, 1, '#d8c8a8', 'right'));
    }

    // big messages on a dark band
    // the band's top (the results start high, to fit every row above the build picker); each line takes 24 px, plus 24 of padding
    const bandY = st.phase === 'over' ? 46 : Math.max(46, h / 2 - 170);
    const msg = lines => {
      const y0 = bandY, hh = 24 + lines.length * 24;
      ui.fillStyle(0x0e0a06, 0.82); ui.fillRect(0, y0, w, hh); ui.fillStyle(0x6a3a14, 1); ui.fillRect(0, y0, w, 2); ui.fillRect(0, y0 + hh - 2, w, 2);
      lines.forEach(([s, size, c], i) => this.text('h', s, w / 2, y0 + 12 + i * 24 + (i ? 6 : 0), size, c, 'center', 2));
    };
    // while you watch a match you're out of: one small strip under the HUD, so the feed stays visible
    const strip = (head, col) => {
      const fp = players.find(p => p.id === watchId && p.s === 'in'), y0 = STRIP_Y;
      ui.fillStyle(0x0e0a06, 0.72); ui.fillRect(0, y0, w, STRIP_H); ui.fillStyle(0x6a3a14, 1); ui.fillRect(0, y0 + STRIP_H - 2, w, 2);
      this.text('h', head + (fp ? `  WATCHING ${clean(fp.name)}` : ''), w / 2, y0 + 5, 1, col, 'center', 2);
      this.text('h', st.next > 0 ? `NEXT LAUNCH IN ${st.next}` : 'WATCHING RIG FEEDS', w / 2, y0 + 17, 1, '#a89f8e', 'center', 2);
    };
    const settled = st.phase === 'live' && self.s !== 'in' && (self.s === 'spec' || now - (this.leftT ?? -1e9) > 2500);
    const soon = st.next > 0 ? [[`NEXT LAUNCH IN ${st.next}`, 2, '#a89f8e']] : [['WATCHING RIG FEEDS', 1, '#a89f8e']];
    if (st.phase === 'lobby') {   // (the flavour line only if it clears the build picker)
      const ls = [['MATCHMAKING', 3, '#e8b830'], [`LAUNCH IN ${st.next}`, 2, '#ffd27a'], [`STASH: ${stash} SALVAGE  ARCHIVE ${archive.length}/${S.RELICS.length}`, 1, '#bfe8ff']];
      if (bandY + 24 + 4 * 24 + 6 < (this.barTop ?? h) - 6) ls.push([logFor(st.match, self.side), 1, '#a89f8e']);
      msg(ls);
    }
    else if (st.phase === 'over') {
      // as many rows as fit above the build picker; you're always on it
      const lines = Math.floor(((this.barTop ?? h) - bandY - 24) / 24), fit = Math.max(2, Math.min(8, lines - 2));   // less the title and footer
      const ranked = players.filter(p => p.place).sort((a, b) => b.score - a.score || a.place - b.place);   // by score: bounties plus salvage got out
      let shownRows = ranked.slice(0, fit);
      if (!shownRows.some(p => p.id === me) && ranked.some(p => p.id === me)) shownRows = [...ranked.slice(0, fit - 1), ranked.find(p => p.id === me)];
      const rows = shownRows
        .map(p => [`${ranked.indexOf(p) + 1}. ${clean(p.name)}  ${p.score}  ${p.kills}K`, 2, p.id === me ? '#ffffff' : p.color]);
      const top = ranked[0] && ranked[0].score > 0 ? ranked[0] : null;
      msg([[top && top.id === me ? 'TOP SCORE!' : top ? `${clean(top.name)} TOPS IT` : 'MATCH OVER', 3, top && top.id === me ? '#8ce36a' : '#e8b830'], ...rows, [`NEXT LAUNCH IN ${st.over}`, 2, '#a89f8e']]);
    } else if (settled) strip(self.s === 'dead' ? `SIGNAL LOST  SCORE ${self.score}` : self.s === 'out' ? `EXTRACTED  +${self.salvage}` : 'RIGS IN THE FIELD', self.s === 'dead' ? '#ff5a3a' : self.s === 'out' ? '#8ce36a' : '#e8b830');
    else if (self.s === 'dead') msg([['SIGNAL LOST', 4, '#ff5a3a'], [`SCORE ${self.score}  ${self.kills} ${self.kills === 1 ? 'KILL' : 'KILLS'}`, 2, '#ffd27a'], [`DOWNED BY ${clean(self.killer)}`, 2, '#e8dcc0'], ['WHAT IT CARRIED LIES IN THE RUINS NOW', 1, '#a89f8e'], ...(this.pocket ? [[this.pocket, 1, '#8ce36a']] : []), ...soon]);
    else if (self.s === 'out') msg([['EXTRACTED', 4, '#8ce36a'], [`SCORE ${self.score}  +${payout ? payout.pay : self.salvage} TO STASH`, 2, '#e8b830'],
      ...(payout ? payout.notes.map(([t, c]) => [t, 1, c]) : []),
      ...soon]);
    else if (self.s === 'spec') msg([['RIGS IN THE FIELD', 3, '#e8b830'], ...soon]);

    // a crosshair on the aim stick while it's at rest, so it reads as the fire button
    if (live && TOUCH && !aiming && aimA === null) {
      const { rx: bx, y: by } = stickAt(w, h);
      ui.fillStyle(0xfff3cf, 1); ui.fillRect(bx - 9, by - 1, 7, 2); ui.fillRect(bx + 3, by - 1, 7, 2); ui.fillRect(bx - 1, by - 9, 2, 7); ui.fillRect(bx - 1, by + 3, 2, 7);
    }
  }
}

// ---------- the sticks: two Rex virtual joysticks, fixed in the bottom corners, drawn over the game ----------
// Their own scene, whose camera shows screen (CSS) pixels, so a thumb's position needs no converting.
// Left: move (how far you push is how fast). Right: drag to aim and fire; a tap fires the way you face.
const STICK_R = 56, STICK_IN = 24, STICK_UP = 40;   // stick radius; its gap from the side and from the bottom
const stickAt = (w, h) => ({ lx: STICK_IN + STICK_R, rx: w - STICK_IN - STICK_R, y: h - STICK_UP - STICK_R, top: h - STICK_UP - 2 * STICK_R });
// a circle (filled or not) with a stroke centred on its edge, painted once as an image. Phaser traces a stroked circle
// again every frame, and the five on screen cost a phone more than every wall in view. Painted pixel by pixel,
// unsmoothed, like the shape it stands in for (fill: null for a bare ring)
function ring(scene, r, fill, fa, lw, stroke, sa) {
  const key = `ring${r}-${fill}-${fa}-${lw}-${stroke}-${sa}`;
  if (!scene.textures.exists(key)) {
    const S = 2 * Math.ceil(r + lw) + 2, c = document.createElement('canvas'); c.width = c.height = S;
    const g = c.getContext('2d'), im = g.createImageData(S, S), d = im.data, rgb = v => [(v >> 16) & 255, (v >> 8) & 255, v & 255];
    const F = rgb(fill || 0), T = rgb(stroke);
    for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
      const at = Math.hypot(i + 0.5 - S / 2, j + 0.5 - S / 2);
      let a = 0, col = F;
      if (fill !== null && at <= r) a = fa;
      if (Math.abs(at - r) <= lw / 2) { const na = sa + a * (1 - sa); col = T.map((v, k) => (v * sa + F[k] * a * (1 - sa)) / na); a = na; }   // the stroke over the fill
      const o = (j * S + i) * 4; d[o] = col[0]; d[o + 1] = col[1]; d[o + 2] = col[2]; d[o + 3] = Math.round(a * 255);
    }
    g.putImageData(im, 0, 0); scene.textures.addCanvas(key, c);
  }
  return scene.add.image(0, 0, key);
}

class Sticks extends Phaser.Scene {
  constructor() { super({ key: 'sticks', active: true }); }
  create() {
    if (!TOUCH) return;
    const stick = (fill, thumb) => new VirtualJoyStick(this, { radius: STICK_R, forceMin: 0,
      base: ring(this, STICK_R, fill, 0.16, 3, fill, 0.4), thumb: ring(this, 24, thumb, 0.4, 3, thumb, 0.9) });   // see-through: a sentry or rig under your thumb still shows
    this.move = stick(0xe8c896, 0xe8b830);
    this.move.on('update', () => {
      const t = this.move.touchCursor, f = Math.min(1, t.force / STICK_R);
      mv.dx = t.force ? Math.cos(t.rotation) * f : 0; mv.dy = t.force ? Math.sin(t.rotation) * f : 0;
    });
    this.fireRing = ring(this, Math.round(STICK_R * FIRE), null, 0, 2, 0xff7850, 0.45);   // past this ring, the aim stick fires
    this.aim = stick(0xff7850, 0xff5a3a);
    this.aim.on('pointerdown', () => { aiming = false; });
    this.aim.on('update', () => {
      const t = this.aim.touchCursor;
      // a drag aims; past the ring it fires too (back inside the ring stops firing, still aiming)
      if (t.pointer && t.force / STICK_R > DEAD) { aiming = true; aimA = t.rotation; fireHeld = t.force / STICK_R > FIRE; }
    });
    this.aim.on('pointerup', () => {   // a tap fires once the way you're facing; letting go of an aim fires nothing more
      if (!aiming) tapShot = true; else facing();   // (facing() notes when you let go)
      aiming = false; fireHeld = false; aimA = null;
    });
    this.place(); this.scale.on('resize', () => this.place());
  }
  place() {   // after the game's own resize: the camera shows CSS pixels, the sticks sit in the corners
    const w = screenW(), h = screenH(), dpr = resOf();
    this.cameras.main.setSize(this.scale.width, this.scale.height).setOrigin(0, 0).setZoom(dpr).setScroll(0, 0);
    const at = stickAt(w, h); this.move.setPosition(at.lx, at.y); this.aim.setPosition(at.rx, at.y); this.fireRing.setPosition(at.rx, at.y);
  }
  update() {   // only while your drone is in the field (the build picker and results need the screen)
    if (!this.move) return;
    const self = meState(), on = !!(self && self.s === 'in');
    if (this.move.visible !== on) { this.move.visible = on; this.aim.visible = on; this.fireRing.visible = on; if (!on) { mv.dx = mv.dy = 0; aimA = null; aiming = false; fireHeld = false; } }
  }
}

// ---------- the archive: what you got out, what it pays, what it unlocks ----------
let payout = null;   // what your last extraction paid, for the EXTRACTED screen
// you got out with salvage and relics: into the stash and the archive. A relic you have pays salvage instead, the
// day's wanted relic pays extra, the first extraction each day pays double, and DEEP POCKETS pays a quarter more
function bank(salvage, got, flew = side, pocket = false) {   // pocket: kept by the safe pocket going down (no daily double, no streak)   // flew: the side you got them out as (the reading you open)
  const notes = [], had = rewards(); let pay = salvage;
  if (had.has('pockets')) pay = Math.round(pay * S.PERKS.pockets.pay);
  if (!pocket && bonusDay !== today() && pay) { bonusDay = today(); pay *= 2; notes.push(['FIRST OUT TODAY: SALVAGE X2', '#ffd27a']); }
  for (const r of got) {
    const key = r + '|' + flew, fresh = !read.has(key); read.add(key);
    if (archive.includes(r)) { pay += S.DUPE_PAY; notes.push([fresh ? `${r}: ${flew === 'visitor' ? 'VISITOR' : 'HUMAN'} READING, +${S.DUPE_PAY}` : `${r}: HAVE IT, +${S.DUPE_PAY}`, '#bfe8ff']); }
    else {
      archive.push(r); notes.push([`NEW IN ARCHIVE: ${r}`, '#bfe8ff']);
      const set = S.ARCHIVE.find(a => a.relics.includes(r));
      if (set.relics.every(x => archive.includes(x))) notes.push([`SET ${set.name} DONE: ${rewardName(set.reward)} UNLOCKED`, '#8ce36a']);
    }
    if (r === S.wantedOn(today())) { pay += S.DUPE_PAY * S.WANTED_PAY; notes.push([`WANTED TODAY! +${S.DUPE_PAY * S.WANTED_PAY}`, '#ffd27a']); }
  }
  if (!pocket && lastDay !== today()) { streak = lastDay === yesterday() ? streak + 1 : 1; lastDay = today(); if (streak > 1) notes.push([`${streak}-DAY STREAK`, '#e8b830']); }
  stash += pay; saveStash(); pickBuild(build);
  if (room && got.length) room.send('have', { relics: archive });
  return { pay, notes };
}
const rewardName = id => { const b = S.BUILDS[id]; return b ? (b.twin ? `${b.name} / ${S.BUILDS[b.twin].name}` : b.name) : S.PERKS[id].name; };   // a build unlocks with its twin
const archiveEl = document.getElementById('archive');
const esc = t => t.replace(/&/g, '&amp;').replace(/</g, '&lt;');
// a relic you have: its name, and under it each reading you've opened (tap to read); the other side's waits for a run on that side
const relicNote = r => `<details><summary>${esc(r)}</summary>${['human', 'visitor'].map(sd => read.has(r + '|' + sd)
  ? `<p class="rd"><b>${sd === 'visitor' ? 'VISITORS' : 'HUMANS'}:</b> ${esc(L.RELIC_NOTES[r][sd])}</p>`
  : `<p class="rd no"><b>${sd === 'visitor' ? 'VISITORS' : 'HUMANS'}:</b> ? ? ? (get one out as ${sd === 'visitor' ? 'a Visitor' : 'a human'})</p>`).join('')}</details>`;
function openArchive() {
  const want = S.wantedOn(today());
  const next = S.PLATING[plate];
  archiveEl.innerHTML = `<button class="x">✕</button><h2>ARCHIVE ${archive.length}/${S.RELICS.length}</h2>
    <p>Relics come only from vaults. Each set of four unlocks something for good. One you already have pays ${S.DUPE_PAY} salvage. Each relic has two readings, the humans' and the Visitors': get it out as each side to read both. Tap a relic to read it.</p>
    <p class="want">WANTED TODAY: ${esc(want)} (+${S.DUPE_PAY * S.WANTED_PAY} salvage)</p>
    <p>Stash ${stash} salvage${streakNow() ? ` · ${streakNow()}-day streak` : ''}${bonusDay !== today() ? ' · first extraction today pays double' : ''}</p>
    ${S.ARCHIVE.map(a => { const n = a.relics.filter(r => archive.includes(r)).length, done = n === 4;
      return `<div class="set${done ? ' done' : ''}"><b>${a.name} ${n}/4</b><i>${done ? 'UNLOCKED' : 'UNLOCKS'}: ${rewardName(a.reward)}${S.PERKS[a.reward] ? ' (' + S.PERKS[a.reward].desc + ')' : ''}</i>
        ${a.relics.map(r => archive.includes(r) ? relicNote(r) : '<span class="no">? ? ?</span>').join('')}</div>`; }).join('')}
    <div class="set"><b>PLATING ${plate}/${S.PLATING.length}</b><i>YOUR RIG STARTS WITH ${S.platingAr(plate)} ARMOR</i>
      ${next ? `<button class="buy"${stash < next.cost ? ' disabled' : ''}>+${next.ar - S.platingAr(plate)} ARMOR: ${next.cost} SALVAGE</button>` : '<span>FULLY PLATED</span>'}</div>`;
  archiveEl.style.display = 'block';
  archiveEl.querySelector('.x').addEventListener('pointerdown', e => { e.preventDefault(); archiveEl.style.display = 'none'; });
  const buy = archiveEl.querySelector('.buy');
  if (buy) buy.addEventListener('pointerdown', e => {
    e.preventDefault();
    if (!next || stash < next.cost) return;
    stash -= next.cost; plate++; saveStash(); pickBuild(build);
    if (room) room.send('plate', { lvl: plate });
    openArchive();
  });
}
document.getElementById('open-archive').addEventListener('click', openArchive);

// leaving: out of the room and back to the join screen (the page reloads when the room is gone)
const leaveBtn = document.getElementById('leave');
let leaving = false;
const leave = () => { leaving = true; leaveBtn.style.display = 'none'; if (room) room.leave(true); else location.reload(); };
leaveBtn.addEventListener('pointerdown', e => { e.preventDefault(); leave(); });
addEventListener('keydown', e => { if (e.code === 'Escape' && leaveBtn.style.display === 'block') leave(); });

// ---------- joining: Colyseus finds (or makes) a room with space and keeps its state in sync ----------
document.getElementById('go').onclick = async () => {
  const name = document.getElementById('name').value.trim() || 'Raider';
  try { localStorage.rname = name; } catch {}
  document.getElementById('join').remove();
  const game = phaserGame = new Phaser.Game({
    type: Phaser.AUTO, parent: 'game', backgroundColor: '#16130f', pixelArt: true, roundPixels: true, banner: false,
    scale: { mode: Phaser.Scale.NONE, width: Math.round(screenW() * dpr), height: Math.round(screenH() * dpr), zoom: 1 / dpr },
    input: { keyboard: false, mouse: false, touch: TOUCH, gamepad: false, activePointers: 3 },   // touch: the Rex sticks
    scene: [Battle, Sticks],
  });
  try {
    ZZFX.audioContext.resume();   // sound can start now: this is a tap
    await S.initPhysics();
    const client = new Client(location.origin);
    let anon = '', first = '';   // for the play log: a random id made up on this phone and the day it first played, nothing else
    try { anon = localStorage.ranon || (localStorage.ranon = Math.random().toString(36).slice(2, 14).padEnd(10, '0')); first = localStorage.rfirst || (localStorage.rfirst = today()); } catch {}
    room = await client.joinOrCreate('battle', { name, build, side, have: archive, plate, carry, anon, first, touch: TOUCH });   // your picks come with you, in case you drop straight in
    startPrediction();
  } catch (e) { console.error(e); setTimeout(() => location.reload(), 2000); return; }
  const scene = () => game.scene.getScene('battle');
  room.onMessage('you', d => { me = d.id; });
  pickBuild(build); pickSide(side);   // tell the room the build and side you picked last time
  let wallsOf = -1;   // the city comes with the state: a new match number means new walls
  room.onStateChange(st => {
    if (st.match === wallsOf) return;
    wallsOf = st.match;
    const ws = st.walls.toArray().map(w => ({ x: w.x, y: w.y, w: w.w, h: w.h, k: w.k }));
    districts = st.districts ? st.districts.toArray().map(d => ({ x: d.x, y: d.y, k: d.k })) : [];
    buildPhysics(ws); const s = scene(); if (s && s.U) s.onWalls(ws); else walls = ws;
  });
  room.onMessage('ev', evs => { const s = scene(); if (s && s.U) s.onEvents(evs); });
  // you left (or the connection couldn't be got back): straight back to the join screen, once there's a network to load it from
  room.onLeave(() => setTimeout(() => { if (navigator.onLine === false) addEventListener('online', () => location.reload(), { once: true }); else location.reload(); }, leaving ? 0 : 1000));
  // the connection dropped (the phone put away, a tunnel): the SDK tries again for about as long as the server keeps
  // your rig (RECONNECT in server.js), and the feed shows the signal lost meanwhile. If it can't, onLeave above.
  room.reconnection.maxRetries = 10;
  room.onDrop(() => { linkDown = true; });
  room.onReconnect(() => { linkDown = false; heard = performance.now(); });
  room.onStateChange(() => { heard = performance.now(); });
};

// iOS freezes a page that's put away, and it can come back to a connection that's dead without having said so:
// nothing arrives and nothing works. While the page shows, the room is pinged every second; with no answer for a few
// seconds the connection is treated as dropped, the same way the SDK treats the phone going offline (it reconnects)
let heard = performance.now(), linkDown = false;
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) { heard = performance.now(); return; }   // (a grace period on coming back)
  // put away: let go of the sticks here, and tell the room, or your rig would keep walking (and firing) the last way you pushed
  mv.dx = mv.dy = 0; aimA = null; aiming = false; fireHeld = false; tapShot = false; autoFire = false;
  if (room && !linkDown) try { room.send('away', {}); } catch {}
});
setInterval(() => {
  if (!room || document.hidden || linkDown || leaving || !room.connection) return;
  if (performance.now() - heard > 4000) { linkDown = true; room.connection.close(4010); return; }   // 4010: CloseCode.MAY_TRY_RECONNECT
  room.ping(() => { heard = performance.now(); });
}, 1000);

// for tests and the console: the room, which drone is yours, and where you're aiming
let phaserGame = null;
window.rustfall = { get scene() { return phaserGame && phaserGame.scene.getScene('battle'); }, get room() { return room; }, get me() { return me; }, get aim() { return aimA; }, setAim(a, f) { aimA = a; fireHeld = !!f; },   // play tests hold the aim stick this way
   get predict() { return predict; }, corrections,
  get sticks() { const s = phaserGame && phaserGame.scene.getScene('sticks'); return s && s.move ? { r: STICK_R, move: { x: s.move.x, y: s.move.y }, aim: { x: s.aim.x, y: s.aim.y } } : null; } };
