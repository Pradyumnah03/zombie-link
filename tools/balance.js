// Balance test: plays whole matches of bots (no people) as fast as the CPU allows and reports how long
// matches last, how many drones are still up over time, how drones go down, and which gear wins.
// Run: node tools/balance.js [matches]
const G = require('../game');
const N = +process.argv[2] || 40;
const pct = (a, p) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };
const fmt = s => { s = Math.round(s); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };

G.init().then(() => {
  const lens = [], firstKill = [], aliveAt = { 30: [], 60: [], 90: [], 120: [], 150: [], 180: [] };
  const how = { gun: 0, storm: 0 }, byWeapon = {}, wins = {}, held = {}, stageAtEnd = [], placeBy = {};   // placeBy: gear -> places of drones that had it
  for (let m = 0; m < N; m++) {
    const g = G.createMatch(); g.syncBots(); g.newMatch();
    let fk = null; const seen = new Set();
    while (g.phase === 'live' && g.time < 400) {
      g.update();
      for (const e of g.events) if (e[0] === 'x' && !seen.has(e[4])) {
        seen.add(e[4]);
        const killer = e[3] && g.players[e[3]];
        if (killer) { how.gun++; byWeapon[killer.kit.weapon] = (byWeapon[killer.kit.weapon] || 0) + 1; if (fk === null) fk = g.time; } else how.storm++;
      }
      const t = Math.round(g.time * 30) / 30;
      if (aliveAt[t] && Number.isInteger(t)) aliveAt[t].push(g.info().alive);
    }
    for (const k in aliveAt) if (aliveAt[k].length <= m) aliveAt[k].push(g.phase === 'live' ? g.info().alive : (+k <= g.time ? g.info().alive : 0));
    lens.push(g.time); firstKill.push(fk ?? g.time); stageAtEnd.push(g.zone.stage);
    for (const p of Object.values(g.players)) if (p.place) for (const k of [p.kit.weapon, p.kit.armor || 'no armor', p.kit.gadget || 'no gadget']) (placeBy[k] = placeBy[k] || []).push(p.place);
    const w = Object.values(g.players).find(p => p.place === 1);
    if (w) { const k = `${w.kit.weapon}${w.kit.armor ? '+' + w.kit.armor : ''}`; wins[k] = (wins[k] || 0) + 1; held[w.kit.weapon] = (held[w.kit.weapon] || 0) + 1; }
  }
  const total = how.gun + how.storm;
  console.log(`${N} matches of ${Object.keys(G.createMatch().players).length || 8} bots`);
  console.log(`match length   median ${fmt(pct(lens, 0.5))}  (10% ${fmt(pct(lens, 0.1))}, 90% ${fmt(pct(lens, 0.9))})`);
  console.log(`first kill     median ${fmt(pct(firstKill, 0.5))}`);
  console.log(`still up       ` + Object.entries(aliveAt).map(([t, a]) => `${fmt(+t)}: ${(a.reduce((s, v) => s + v, 0) / a.length).toFixed(1)}`).join('   '));
  console.log(`storm stage at the end (0-4): median ${pct(stageAtEnd, 0.5)}`);
  console.log(`downed by      guns ${(100 * how.gun / total).toFixed(0)}%, storm ${(100 * how.storm / total).toFixed(0)}%`);
  console.log(`gun kills by   ` + Object.entries(byWeapon).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${(100 * v / how.gun).toFixed(0)}%`).join(', '));
  console.log(`winner's gun   ` + Object.entries(held).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(', '));
  console.log(`winner's kit   ` + Object.entries(wins).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k, v]) => `${k} ${v}`).join(', '));
  console.log('gear, by the average place of drones that had it when they went down or won (1 is best):');
  for (const [k, a] of Object.entries(placeBy).sort((x, y) => x[1].reduce((s, v) => s + v, 0) / x[1].length - y[1].reduce((s, v) => s + v, 0) / y[1].length))
    console.log(`  ${k.padEnd(10)} place ${(a.reduce((s, v) => s + v, 0) / a.length).toFixed(1)}   wins ${(100 * a.filter(v => v === 1).length / a.length).toFixed(0).padStart(3)}%   (${a.length} drones)`);
  process.exit(0);
});
