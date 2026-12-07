// Play test: scripted phones (iPhone 13, real touch on the Rex move stick) play real matches against the server,
// the way a person would: pick a build in the lobby, loot what beats their kit, head for a pad before the gates close,
// shoot the nearest drone in range, and walk to an open pad to extract.
// It starts its own server (so TUNE and SEED apply), then prints one line per phone per match and a summary.
//
//   node tools/playtest.js [--phones 1] [--matches 1] [--build scavenger|assault|...] [--side human|visitor]
//                          [--stash 1000] [--seed n] [--tune '{"LOBBY":3}'] [--shots dir] [--port 3100] [--greed 150]
//                          [--raiders 8] [--verbose] [--log file]
//
// --raiders: drones in each match, bots filling in around the phones (the server's RAIDERS).
// --build mix / --side mix: phones take turns through the builds and sides.
// --greed: salvage the phone wants before it heads for a pad (it also goes once a pad is open and it's hurt).
// --verbose: print each phone's state every couple of seconds (position, hp, goal, pad distance, extract progress).
// --log: write the server's whole output to a file (its play log can be read with node tools/logs.js --file <file>).
// --shots: save screenshots of the first phone at 1, 2 and 3 minutes, on a pad, and at the end.
// --every n: with --shots, also one every n seconds of the match.  --shotphones n: screenshot the first n phones.
const { spawn } = require('child_process');
const path = require('path'), fs = require('fs');
const { chromium, devices } = require('playwright');
const S = require('../shared/sim');

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const PHONES = +arg('phones', 1), MATCHES = +arg('matches', 1), PORT = +arg('port', 3100 + (process.pid % 500));
const BUILD = arg('build', 'scavenger'), SIDE = arg('side', 'human'), STASH = +arg('stash', 1000), GREED = +arg('greed', 150);
const VERBOSE = process.argv.includes('--verbose'), SHOTS = arg('shots', ''), SEED = arg('seed', ''), TUNE = arg('tune', process.env.TUNE || '');
const EVERY = +arg('every', 0), SHOTPHONES = +arg('shotphones', 1);
const SIDES = ['human', 'visitor'], BUILDS = Object.keys(S.BUILDS);
const buildOf = n => (BUILD === 'mix' ? BUILDS[(n - 1) % BUILDS.length] : BUILD), sideOf = n => (SIDE === 'mix' ? SIDES[(n - 1) % 2] : SIDE);
if (BUILD !== 'mix' && !BUILDS.includes(BUILD)) throw new Error(`unknown build ${BUILD}: ${BUILDS.join(' ')}`);
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const SCORE = Object.fromEntries(Object.entries(S.GEAR).map(([k, g]) => [k, g.score]));
const SLOT = Object.fromEntries(Object.entries(S.GEAR).map(([k, g]) => [k, ['weapon', 'armor', 'gadget'].indexOf(g.slot)]));
const fmt = s => `${Math.floor(s / 60)}:${String(Math.round(s) % 60).padStart(2, '0')}`;

function startServer() {
  const env = { ...process.env, PORT };
  if (arg('raiders')) env.RAIDERS = arg('raiders');
  if (SEED) env.SEED = SEED; if (TUNE) env.TUNE = TUNE;
  const srv = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], { env });
  let log = '';
  return new Promise((ok, fail) => {
    const t = setTimeout(() => fail(new Error('server did not start:\n' + log)), 30000);
    const on = d => { log += d; if (/running on/.test(log)) { clearTimeout(t); ok({ srv, log: () => log }); } };
    srv.stdout.on('data', on); srv.stderr.on('data', on);
    srv.on('exit', c => fail(new Error(`server exited ${c}:\n${log}`)));
  });
}

async function phone(browser, n, results) {
  const c = await browser.newContext({ ...devices['iPhone 13'] });
  await c.addInitScript(([b, s, r, name]) => { if (!sessionStorage.pt) { sessionStorage.pt = 1; Object.assign(localStorage, { rbuild: b, rside: s, rstash: r, rname: name, rrelics: 0, runlocked: JSON.stringify(['assault', 'brawler', 'scout', 'mechanic']) }); } },
    [buildOf(n), sideOf(n), STASH, `TEST${n}`]);
  const p = await c.newPage(), errors = [];
  p.on('pageerror', e => errors.push(e.message));
  p.on('console', msg => { if (msg.type() === 'error' || (msg.type() === 'warning' && !/GPU|WebGL|AudioContext/i.test(msg.text()))) errors.push(`console ${msg.type()}: ${msg.text().slice(0, 200)}`); });
  await p.goto(`http://localhost:${PORT}`); await p.tap('#go');
  await p.waitForFunction(() => window.rustfall && rustfall.room && rustfall.me && rustfall.room.state.players.get(String(rustfall.me)) && rustfall.sticks, null, { timeout: 30000 });
  const cdp = await c.newCDPSession(p);
  // right thumb: every 50 ms aim at the nearest drone within 260 and hold the trigger (the message the aim stick sends)
  await p.evaluate(() => { window.pt = { shots: 0, aimOn: 0, ticks: 0 };
    rustfall.room.onMessage('ev', evs => { for (const e of evs) if (e[0] === 'b' && e[6] === rustfall.me) pt.shots++; });
    setInterval(() => {
      const st = rustfall.room.state, me = st.players.get(String(rustfall.me)); if (!me || me.s !== 'in') return;
      const v = (o, k) => rustfall.predict.value(o, k), mx = v(me, 'x'), my = v(me, 'y'); let best = null, bd = 260;
      st.players.forEach((o, k) => { if (k === String(rustfall.me) || o.s !== 'in') return; const d = Math.hypot(v(o, 'x') - mx, v(o, 'y') - my); if (d < bd) { bd = d; best = { x: v(o, 'x'), y: v(o, 'y') }; } });
      pt.ticks++; if (best) pt.aimOn++;
      best ? rustfall.setAim(Math.atan2(best.y - my, best.x - mx), 1) : rustfall.setAim(null, 0);
    }, 50); });
  // the move stick's middle (Rex joysticks sit fixed in the bottom corners; a touch has to start on one)
  const L = await p.evaluate(() => rustfall.sticks.move), shot = async name => { if (SHOTS && n <= SHOTPHONES) await p.screenshot({ path: path.join(SHOTS, name.replace(/^p1/, 'p' + n) + '.png') }); };
  const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map((q, i) => ({ x: q.x, y: q.y, id: i + 1 })) });
  const read = () => p.evaluate(([SCORE, SLOT]) => {
    const st = rustfall.room.state, me = st.players.get(String(rustfall.me)), goals = [];
    const kit = [me.weapon, me.armor, me.gadget], better = v => SCORE[v] > (SCORE[kit[SLOT[v]]] || 0);
    st.crates.forEach(cr => { if (!cr.open) goals.push({ x: cr.x, y: cr.y }); });
    st.items.forEach(it => { if (it.k !== 'g' || better(it.v)) goals.push({ x: it.x, y: it.y }); });
    const off = me.offer && st.items.get(String(me.offer)), card = document.getElementById('offer');
    if (off && better(off.v) && card.style.display === 'block') card.querySelector(':scope > button:not(.x)').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    let up = 0; st.players.forEach(o => { if (o.s === 'in') up++; });
    return { pads: [...st.pads].map(d => ({ x: d.x, y: d.y, open: d.open })), goals, kit: kit.filter(Boolean).join('+'), s: me.s, hp: me.hp, ar: me.ar,
      kills: me.kills, place: me.place, salvage: me.salvage, relics: me.relics, ext: me.ext, ph: st.phase, t: st.t, x: me.x, y: me.y,
      gates: st.gates, up, stash: +localStorage.rstash || 0, bank: JSON.parse(localStorage.rarchive || '[]').length, build: me.build, perf: rustfall.perf || null, ...pt };
  }, [SCORE, SLOT]);
  let left = false, i = 0, trail = [], detour = 0, side = 1;
  for (let m = 0; m < MATCHES; m++) {
    let r = await read(), lobby = r, start = null, shots = {};
    let seenLobby = false;
    while (!(r.ph === 'live' && r.s === 'in')) {
      if (r.ph === 'lobby' && !seenLobby) { seenLobby = true; await shot(`p1-m${m + 1}-lobby`); }
      lobby = r; await p.waitForTimeout(300); r = await read();
    }   // the lobby, or watching the last match
    start = r; const t0 = Date.now();
    while (r.ph === 'live' && r.s === 'in' && Date.now() - t0 < 10 * 60e3) {
      for (const s of [60, 120, 180]) if (r.t >= s && !shots[s]) { shots[s] = 1; await shot(`p1-m${m + 1}-${s / 60}min`); }
      if (EVERY && r.t >= (shots.next || EVERY)) { shots.next = (Math.floor(r.t / EVERY) + 1) * EVERY; await shot(`p1-m${m + 1}-t${String(Math.floor(r.t)).padStart(3, '0')}`); }
      const open = r.pads.filter(d => d.open).sort((a, b) => Math.hypot(a.x - r.x, a.y - r.y) - Math.hypot(b.x - r.x, b.y - r.y))[0];
      const leave = open && (r.salvage >= GREED || r.hp < 50 || r.up <= 3 || r.gates < 45);   // (or the gates are closing)
      let g = null, gd = 600;
      if (leave) g = open; else for (const o of r.goals) { const d = Math.hypot(o.x - r.x, o.y - r.y); if (d < gd) { gd = d; g = o; } }
      const dg = g ? Math.hypot(g.x - r.x, g.y - r.y) : 0, onPad = leave && dg < 26;
      if (VERBOSE && i % 16 === 0) console.log(`  p${n} t ${r.t.toFixed(1)} at ${r.x | 0},${r.y | 0} hp ${r.hp | 0}+${r.ar | 0} salvage ${r.salvage} ${leave ? 'to pad' : g ? 'to loot' : 'wandering'} ${g ? `${dg | 0} away` : ''} ext ${r.ext}% up ${r.up}${detour ? ' (unsticking)' : ''}`);
      if (onPad && !shots.pad) { shots.pad = 1; await shot(`p1-m${m + 1}-pad`); }
      const mv = g ? Math.atan2(g.y - r.y, g.x - r.x) + (leave ? 0 : Math.sin(i / 6) * 0.4)
        : Math.atan2(-r.y, -r.x) + Math.sin(i / 25) * 1.2 + (Math.hypot(r.x, r.y) < 500 && i % 40 > 25 ? Math.PI : 0);   // nothing near: wander, drifting toward the middle
      // stuck on a wall (barely moved in the last second): sidestep along it for a while
      trail.push({ x: r.x, y: r.y }); if (trail.length > 8) trail.shift();
      if (!detour && !onPad && trail.length === 8 && Math.hypot(trail[0].x - r.x, trail[0].y - r.y) < 12) { detour = 12; side = -side; }
      if (detour) detour--;
      const push = leave ? Math.min(45, 10 + dg) : 45;   // ease off near the pad so it doesn't overshoot
      if (onPad) { if (left) { await touch('touchEnd', []); left = false; } }
      else { if (!left) { await touch('touchStart', [L]); left = true; } await touch('touchMove', [{ x: L.x + Math.cos(mv + (detour ? side * 1.6 : 0)) * (detour ? 45 : push), y: L.y + Math.sin(mv + (detour ? side * 1.6 : 0)) * (detour ? 45 : push) }]); }
      await p.waitForTimeout(120); i++; r = await read();
    }
    if (left) { await touch('touchEnd', []); left = false; } trail = []; detour = 0;
    await p.waitForTimeout(1500); const end = await read();   // (the phone's frame rate over the life: rustfall.perf, set when the life ends) await shot(`p1-m${m + 1}-end`);
    if (end.ph === 'live') { await p.waitForTimeout(5000); await shot(`p1-m${m + 1}-watching`); }
    const how = end.s === 'out' && end.place === 1 ? 'LAST STANDING' : end.s === 'out' ? 'extracted' : end.s === 'in' ? 'alive at end' : 'downed';
    const res = { phone: n, match: m + 1, build: start.build, how, life: end.t - start.t, kills: end.kills, kit: end.kit,
      stash: end.stash - start.stash, relics: end.bank - lobby.bank, aim: Math.round(100 * (end.aimOn - start.aimOn) / Math.max(1, end.ticks - start.ticks)), shots: end.shots - start.shots, perf: end.perf };
    results.push(res);
    console.log(`phone ${n} match ${m + 1}  ${res.build.padEnd(9)} ${how.padEnd(13)} at ${fmt(end.t)}  life ${fmt(res.life)}  kills ${res.kills}  stash +${res.stash}  relics ${res.relics >= 0 ? '+' : ''}${res.relics}  kit ${res.kit}  aiming ${res.aim}%${res.perf ? `  ${res.perf.fps} fps (slowest 5% ${res.perf.low}), ping ${res.perf.ping} ms` : ''}`);
  }
  if (errors.length) console.log(`phone ${n} page errors:\n  ` + errors.join('\n  '));
  await c.close();
}

(async () => {
  const { srv, log } = await startServer();
  const browser = await chromium.launch(), results = [];
  try {
    console.log(`${PHONES} phone(s), ${MATCHES} match(es), build ${BUILD}${SEED ? `, seed ${SEED}` : ''}${TUNE ? `, tune ${TUNE}` : ''}`);
    await Promise.all(Array.from({ length: PHONES }, (_, k) => phone(browser, k + 1, results)));
    const med = a => [...a].sort((x, y) => x - y)[a.length >> 1];
    const count = k => results.filter(r => r.how === k).length;
    console.log(`summary  median life ${fmt(med(results.map(r => r.life)))}  extracted ${count('extracted')}  last standing ${count('LAST STANDING')}  downed ${count('downed')}  of ${results.length}`
      + `  median stash +${med(results.map(r => r.stash))}  kills ${results.reduce((s, r) => s + r.kills, 0)}`);
    console.log('server:\n  ' + log().split('\n').filter(l => /seed|rror/.test(l)).join('\n  '));
    if (arg('log', '')) fs.writeFileSync(arg('log', ''), log());
  } finally { await browser.close(); srv.kill(); }
})().catch(e => { console.error(e); process.exit(1); });
