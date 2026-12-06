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
const STORM = G.STAGES.reduce((t, [hold, shrink]) => t + hold + shrink, 0);   // seconds until the storm has closed completely

G.init().then(() => {
  const checks = [30, 60, 90, 120, 150, 180], lens = [], firstKill = [], stageAtEnd = [];
  const aliveAt = Object.fromEntries(checks.map(t => [t, []]));
  const atPad = { downed: 0, out: 0 }, out = { extracted: 0, won: 0, downed: 0 }, banked = [], how = { gun: 0, storm: 0 }, byWeapon = {}, wins = {}, held = {}, placeBy = {};   // placeBy: gear -> places of drones that had it
  for (let m = 0; m < N; m++) {
    const g = G.createMatch({ seed: SEED + m }); g.syncBots(); g.newMatch();
    let fk = null, ticks = 0;
    while (g.phase === 'live' && g.time < STORM + 60) {
      g.update(); ticks++;
      for (const e of g.events) if (e[0] === 'x') {   // a drone went down: e[3] is who shot it (0 for the storm)
        const killer = e[3] && g.players[e[3]];
        if (g.pads.some(d => d.open && Math.hypot(d.x - e[1], d.y - e[2]) < G.PAD_R * 2)) atPad.downed++;   // on or next to an open pad
        if (killer) { how.gun++; inc(byWeapon, killer.kit.weapon); fk ??= g.time; } else how.storm++;
      }
      if (ticks % HZ === 0 && aliveAt[ticks / HZ]) aliveAt[ticks / HZ].push(g.info().alive);
    }
    for (const t of checks) if (aliveAt[t].length <= m) aliveAt[t].push(t <= g.time ? g.info().alive : 0);   // the match ended before then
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
  process.exit(0);
});
