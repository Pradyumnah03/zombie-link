// Play log: reads the server's 'stat' lines (one JSON line per join, leave and life in the field, see stat() in
// server.js) and reports how real people play: do they come back, play again, quit, get stomped, find fights, loot.
//
//   node tools/logs.js [--days 7]            from the live service's logs on Render (at most the last 30 days)
//   node tools/logs.js --file server.log     from a saved log, e.g. node tools/playtest.js --log server.log
//
// Render: the service id and owner below; the API key comes from RENDER_API_KEY (or a proxy that adds it).
// Nothing in the log says who anyone is: a person is a random id their phone made up.
const { execFileSync } = require('child_process');
const fs = require('fs');
const S = require('../shared/sim');

const SERVICE = 'srv-dcahvi0jo6nc73bf0fa0', OWNER = 'tea-cspv7jggph6c73d096tg';
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const DAYS = Math.min(30, +arg('days', 7)), FILE = arg('file', '');

function fromRender() {
  const lines = [], start = new Date(Date.now() - DAYS * 864e5 + 60e3).toISOString();
  let end = new Date().toISOString();
  for (let page = 0; page < 500; page++) {
    const q = new URLSearchParams({ ownerId: OWNER, resource: SERVICE, text: 'stat {', limit: 100, direction: 'backward', startTime: start, endTime: end });
    const args = ['-s', '--fail-with-body', `https://api.render.com/v1/logs?${q}`];
    if (process.env.RENDER_API_KEY) args.push('-H', `Authorization: Bearer ${process.env.RENDER_API_KEY}`);
    const r = JSON.parse(execFileSync('curl', args, { encoding: 'utf8', maxBuffer: 64e6 }));
    if (!r.logs) throw new Error(JSON.stringify(r));
    for (const l of r.logs) lines.push(l.message);
    if (!r.hasMore) break;
    end = r.nextEndTime;
  }
  return lines;
}

const raw = FILE ? fs.readFileSync(FILE, 'utf8').split('\n') : fromRender();
const ev = [];
for (const l of raw) { const i = l.indexOf('stat {'); if (i < 0) continue; try { ev.push(JSON.parse(l.slice(i + 5))); } catch {} }
ev.sort((a, b) => a.at.localeCompare(b.at));
const joins = ev.filter(e => e.t === 'join'), leaves = ev.filter(e => e.t === 'leave'), lives = ev.filter(e => e.t === 'life');
if (!lives.length && !joins.length) { console.log(`no play logged ${FILE ? 'in ' + FILE : `in the last ${DAYS} days`}`); process.exit(0); }

const pct = (a, p) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(p * s.length))] : NaN; };
const share = (a, f) => (a.length ? (100 * a.filter(f).length / a.length).toFixed(0) + '%' : '-');
const sum = (a, f) => a.reduce((s, v) => s + f(v), 0);
const fmt = s => { if (!isFinite(s)) return '-'; s = Math.round(s); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const day = at => at.slice(0, 10), addDay = (d, n) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10);
const people = [...new Set(joins.map(j => j.anon).filter(Boolean))];

console.log(`play log ${FILE || `last ${DAYS} days`}: ${people.length} people, ${joins.length} sessions, ${lives.length} lives in the field` +
  `, ${lives.length ? `${[...new Set(lives.map(l => l.room + l.match))].length} matches` : ''}`);
console.log(`  devices         ${share(joins, j => j.touch)} touch`);

// coming back: of the people whose first day is in the window (and not today), how many played again on a later day
const firstOf = {}, days = {};
for (const j of joins) if (j.anon) { firstOf[j.anon] ??= j.first || day(j.at); (days[j.anon] ??= new Set()).add(day(j.at)); }
const today = new Date().toISOString().slice(0, 10), from = addDay(today, -DAYS);
const fresh = people.filter(a => firstOf[a] >= from && firstOf[a] < today);
const back = n => { const c = fresh.filter(a => addDay(firstOf[a], n) < today || n === 1); return `${share(c, a => [...days[a]].some(d => d >= addDay(firstOf[a], n)))} (of ${c.length})`; };
console.log(`  new people      ${fresh.length + people.filter(a => firstOf[a] === today).length} in the window; came back a later day: ${back(1)}, a week on: ${back(7)}`);

// sessions: one join to its leave
const mins = leaves.map(l => l.mins);
const per = {}; for (const l of lives) if (l.anon) per[l.anon] = (per[l.anon] || 0) + 1;
console.log(`  session         median ${pct(mins, 0.5)} min (90% ${pct(mins, 0.9)}); lives per person median ${pct(Object.values(per), 0.5)}`);
console.log(`  left in a lobby ${share(leaves, l => l.phase !== 'live')} of leaves were between matches`);

// playing again: a life that ended, then another by the same person within 4 minutes
const next = l => lives.some(o => o !== l && o.anon === l.anon && o.at > l.at && Date.parse(o.at) - Date.parse(l.at) < 4 * 60e3 + (o.life || 0) * 1e3);
const ended = lives.filter(l => l.anon && l.outcome !== 'left');
console.log(`  played again    ${share(ended, next)} of lives were followed by another   ` +
  ['out', 'won', 'down'].map(o => `after ${o === 'out' ? 'extracting' : o === 'won' ? 'winning' : 'going down'} ${share(ended.filter(l => l.outcome === o), next)}`).join(', '));
console.log(`  quit mid-match  ${share(lives, l => l.outcome === 'left')} of lives`);

// how lives end
const O = k => share(lives, l => l.outcome === k);
console.log(`  outcomes        extracted ${O('out')}, last standing ${O('won')}, downed ${O('down')} (by bots ${share(lives, l => l.by === 'bot')}, people ${share(lives, l => l.by === 'person')}, caught by the gates ${share(lives, l => l.by === 'gates')}), tied ${O('tied')}, left ${O('left')}`);
console.log(`  stomped         ${share(lives, l => l.outcome === 'down' && l.life < 30)} downed in their first 30 s`);
console.log(`  close calls     ${share(lives.filter(l => l.outcome === 'out' || l.outcome === 'won'), l => l.low < 30)} of the ones who got out were under 30 hp`);
const firsts = joins.filter(j => j.anon && (j.first || day(j.at)) === day(j.at)).map(j => lives.find(l => l.anon === j.anon && l.at >= j.at)).filter(Boolean);
console.log(`  first life      ${firsts.length} people's first: extracted or won ${share(firsts, l => l.outcome === 'out' || l.outcome === 'won')}, downed ${share(firsts, l => l.outcome === 'down')}, left ${share(firsts, l => l.outcome === 'left')}`);

// what a life is like
console.log(`  life            median ${fmt(pct(lives.map(l => l.life), 0.5))}; first rig on screen median ${fmt(pct(lives.filter(l => l.seen !== null).map(l => l.seen), 0.5))}, never saw one ${share(lives, l => l.seen === null)}`);
console.log(`  shooting        hit ${(100 * sum(lives, l => l.hits) / Math.max(1, sum(lives, l => l.shots))).toFixed(0)}% of shots; damage dealt / taken ${(sum(lives, l => l.dealt) / Math.max(1, sum(lives, l => l.taken))).toFixed(2)}; never landed a hit ${share(lives, l => !l.hits)}; kills per life ${(sum(lives, l => l.kills) / lives.length).toFixed(2)}`);
console.log(`  looting         crates per life median ${pct(lives.map(l => l.crates), 0.5)}, gear swaps median ${pct(lives.map(l => l.equips), 0.5)}; moving ${(100 * sum(lives, l => l.walked) / Math.max(1, sum(lives, l => l.life * S.SPEED))).toFixed(0)}% of the time`);
console.log(`  salvage out     median ${pct(lives.filter(l => l.outcome === 'out' || l.outcome === 'won').map(l => l.salvage), 0.5)}; lost when downed median ${pct(lives.filter(l => l.outcome === 'down').map(l => l.salvage), 0.5)}`);

// builds
const by = {}; for (const l of lives) (by[l.build] ??= []).push(l);
console.log('  builds');
for (const [b, a] of Object.entries(by).sort((x, y) => y[1].length - x[1].length))
  console.log(`    ${b.padEnd(10)} ${String(a.length).padStart(4)} lives   got out ${share(a, l => l.outcome === 'out' || l.outcome === 'won').padStart(4)}   place ${(sum(a, l => l.place || l.of) / a.length).toFixed(1)}`);
