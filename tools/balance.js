// Balance test: plays whole matches of bots (no people) as fast as the CPU allows and reports how long
// matches last, how many drones are still up over time, how drones go down, and which gear wins.
// Run: node tools/balance.js [matches] [first seed]   (match m uses seed + m, so any match can be replayed)
// Tune without editing code: TUNE='{"BOT_CALM":[90,120]}' node tools/balance.js; '{"PEOPLE":true}' approximates a room of people.
const G = require('../game');
const N = +process.argv[2] || 40, SEED = +process.argv[3] || 1;
const pct = (a, p) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };
const avg = a => a.reduce((s, v) => s + v, 0) / a.length;
const inc = (o, k) => { o[k] = (o[k] || 0) + 1; };
const top = (o, show, n = Infinity) => Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => `${k} ${show(v)}`).join(', ');
const fmt = s => { s = Math.round(s); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const HZ = Math.round(1000 / G.TICK);   // steps a second (TICK is ms per step)
const S = require('../shared/sim');
const NEAR = Math.min(S.VIEW.short, S.VIEW.long) / 2;   // a rig this close is on screen on every device
const REACH = Math.max(...Object.values(G.GEAR).filter(g => g.slot === 'weapon').map(g => g.range));   // the longest gun
const STORM = G.STAGES.reduce((t, [hold, shrink]) => t + hold + shrink, 0);   // seconds until the storm has closed completely

G.init().then(() => {
  const checks = [30, 60, 90, 120, 150, 180], lens = [], firstKill = [], stageAtEnd = [];
  const aliveAt = Object.fromEntries(checks.map(t => [t, []]));
  const card = { rays: [], first: [], contact: [], crates: 0, samples: 0, cross: [], ttk: [] };   // the space scorecard
  const atPad = { downed: 0, out: 0 }, out = { extracted: 0, won: 0, downed: 0 }, banked = [], how = { gun: 0, storm: 0 }, byWeapon = {}, wins = {}, held = {}, placeBy = {};   // placeBy: gear -> places of drones that had it
  for (let m = 0; m < N; m++) {
    const g = G.createMatch({ seed: SEED + m }); g.syncBots(); g.newMatch();
    let fk = null, ticks = 0;
    { // sightlines: from open ground, 16 directions, to the first wall or the map edge
      const half = g.size / 2, inW = (x, y) => g.walls.some(w => x > w.x && x < w.x + w.w && y > w.y && y < w.y + w.h);
      let r = (SEED + m) * 9301 % 233280; const rand = () => (r = (r * 9301 + 49297) % 233280) / 233280;
      card.cross.push(g.size / S.SPEED);
      for (let i = 0; i < 200; i++) {
        const x = (rand() * 2 - 1) * half * 0.9, y = (rand() * 2 - 1) * half * 0.9; if (inW(x, y)) continue;
        for (let k = 0; k < 16; k++) { const a = k / 16 * Math.PI * 2; let d = 0; while (d < 1500) { d += 10; const px = x + Math.cos(a) * d, py = y + Math.sin(a) * d; if (Math.abs(px) > half || Math.abs(py) > half || inW(px, py)) break; } card.rays.push(d); }
      }
    }
    const met = {}, near = {}, fight = {};   // fight: victim -> [first hit, last hit] of the current exchange, by anyone
    while (g.phase === 'live' && g.time < STORM + 60) {
      g.update(); ticks++;
      for (const e of g.events) if (e[0] === 'h' && e[3]) {   // a hit: a new exchange if nobody had hit this victim for 3 s
        const k = e[4], f = fight[k];
        if (!f || g.time - f[1] > 3) fight[k] = [g.time, g.time]; else f[1] = g.time;
      }
      for (const e of g.events) if (e[0] === 'x') {
        if (e[3] && fight[e[4]]) card.ttk.push(g.time - fight[e[4]][0]);   // first hit to downed   // a drone went down: e[3] is who shot it (0 for the storm)
        const killer = e[3] && g.players[e[3]];
        if (g.pads.some(d => d.open && Math.hypot(d.x - e[1], d.y - e[2]) < G.PAD_R * 2)) atPad.downed++;   // on or next to an open pad
        if (killer) { how.gun++; inc(byWeapon, killer.kit.weapon); fk ??= g.time; } else how.storm++;
      }
      if (ticks % 6 === 0) {   // every 6 steps: who has company, and who has nothing to do
        const rs = Object.values(g.players).filter(p => p.state === 'in');
        for (const p of rs) {
          const close = (x, y) => Math.abs(x - p.x) < NEAR && Math.abs(y - p.y) < NEAR;
          const rig = rs.some(o => o !== p && close(o.x, o.y));
          if (rig) { near[p.id] = (near[p.id] || 0) + 6 / HZ; met[p.id] ??= g.time; }
          card.samples++;
          card.crates += g.crates.filter(c => !c.open && close(c.x, c.y)).length;
        }
      }
      if (ticks % HZ === 0 && aliveAt[ticks / HZ]) aliveAt[ticks / HZ].push(g.info().alive);
    }
    for (const t of checks) if (aliveAt[t].length <= m) aliveAt[t].push(t <= g.time ? g.info().alive : 0);   // the match ended before then
    for (const id in g.players) { card.first.push(met[id] ?? g.time); card.contact.push(near[id] || 0); }
    lens.push(g.time); firstKill.push(fk ?? g.time); stageAtEnd.push(g.zone.stage);
    for (const p of Object.values(g.players)) if (p.place) for (const k of [p.kit.weapon, p.kit.armor || 'no armor', p.kit.gadget || 'no gadget']) (placeBy[k] ??= []).push(p.place);
    for (const p of Object.values(g.players)) {   // how each drone's match ended
      if (p.state === 'out' && p.place !== 1) atPad.out++;
      if (p.place === 1) out.won++; else if (p.state === 'out') out.extracted++; else out.downed++;
      if (p.state === 'out') banked.push(p.banked);
    }
    const w = Object.values(g.players).find(p => p.place === 1);
    if (w) { inc(wins, `${w.kit.weapon}${w.kit.armor ? '+' + w.kit.armor : ''}`); inc(held, w.kit.weapon); }
    g.dispose();   // frees the match's physics world and navmesh
  }
  console.log(`${N} matches of ${G.RAIDERS} bots, seeds ${SEED}-${SEED + N - 1}${process.env.TUNE ? `, tune ${process.env.TUNE}` : ''}`);
  console.log(`match length   median ${fmt(pct(lens, 0.5))}  (10% ${fmt(pct(lens, 0.1))}, 90% ${fmt(pct(lens, 0.9))})`);
  const drones = out.extracted + out.won + out.downed;
  console.log(`drones         extracted ${(100 * out.extracted / drones).toFixed(0)}%, last standing ${(100 * out.won / drones).toFixed(0)}%, downed ${(100 * out.downed / drones).toFixed(0)}%   salvage out: median ${pct(banked, 0.5)}`);
  console.log(`at the pads     ${atPad.out} drones got out, ${atPad.downed} went down on or next to an open pad`);
  console.log(`first kill     median ${fmt(pct(firstKill, 0.5))}`);
  console.log(`still up       ` + checks.map(t => `${fmt(t)}: ${avg(aliveAt[t]).toFixed(1)}`).join('   '));
  console.log(`storm stage at the end (0-${G.STAGES.length - 1}): median ${pct(stageAtEnd, 0.5)}`);
  console.log(`downed by      guns ${(100 * how.gun / (how.gun + how.storm)).toFixed(0)}%, storm ${(100 * how.storm / (how.gun + how.storm)).toFixed(0)}%`);
  console.log(`gun kills by   ` + top(byWeapon, v => `${(100 * v / how.gun).toFixed(0)}%`));
  console.log(`winner's gun   ` + top(held, v => v));
  console.log(`winner's kit   ` + top(wins, v => v, 6));
  console.log('gear, by the average place of drones that had it when they went down or won (1 is best):');
  for (const [k, a, place] of Object.entries(placeBy).map(([k, a]) => [k, a, avg(a)]).sort((x, y) => x[2] - y[2]))
    console.log(`  ${k.padEnd(10)} place ${place.toFixed(1)}   wins ${(100 * a.filter(v => v === 1).length / a.length).toFixed(0).padStart(3)}%   (${a.length} drones)`);
  const share = (a, f) => (100 * a.filter(f).length / a.length).toFixed(0);
  console.log(`space (on screen = within ${NEAR} on both axes, longest gun ${REACH}):`);
  console.log(`  crossing the map   ${pct(card.cross, 0.5).toFixed(0)} s of walking`);
  console.log(`  first rig seen     median ${fmt(pct(card.first, 0.5))}   (target 0:15-0:30)`);
  console.log(`  rigs on screen     median ${pct(card.contact, 0.5).toFixed(0)} s a match`);
  console.log(`  shut crates        ${(card.crates / card.samples).toFixed(1)} on screen on average`);
  console.log(`  time to kill      median ${pct(card.ttk, 0.5).toFixed(1)} s from the first hit of the exchange to downed (10% ${pct(card.ttk, 0.1).toFixed(1)}, 90% ${pct(card.ttk, 0.9).toFixed(1)})   (target 0.5-1.5)`);
  const paper = hp => Object.entries(G.GEAR).filter(([, w]) => w.slot === 'weapon').map(([k, w]) => {   // every shot lands, every pellet too
    const per = w.dmg * G.TUNE.DMG * (w.pellets || 1); return `${k} ${((Math.ceil(hp / per) - 1) / w.rate).toFixed(1)}`; }).join(', ');
  console.log(`  on paper (s)      no armor: ${paper(100)}`);
  console.log(`                    +30 armor: ${paper(130)}`);
  console.log(`  sightlines         median ${pct(card.rays, 0.5)}; under 190: ${share(card.rays, v => v < 190)}%; past the longest gun: ${share(card.rays, v => v > REACH)}%`);
  process.exit(0);
});
