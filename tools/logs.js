// Play log: reads the server's 'stat' lines (one JSON line per join, leave and life in the field, see stat() in
// server.js) and reports how real people play: do they come back, play again, quit, get stomped, find fights, loot.
//
//   node tools/logs.js [--days 7]            from the live service's logs on Render (at most the last 30 days)
//   node tools/logs.js --file server.log     from a saved log, e.g. node tools/playtest.js --log server.log
//   --since <version>                        only lines from that deploy on (the first 7 characters of its commit)
//
// It ends with suggestions: each one a number out of its target range, and the tune setting (game.js T) that
// moves it. Change one thing at a time, deploy, then compare (lines carry the deploy's version, v).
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
let ev = [];
for (const l of raw) { const i = l.indexOf('stat {'); if (i < 0) continue; try { ev.push(JSON.parse(l.slice(i + 5))); } catch {} }
ev = ev.filter(e => typeof e.at === 'string');   // (lift lines from before callT overwrote the time with theirs)
ev.sort((a, b) => a.at.localeCompare(b.at));
const SINCE = arg('since', '');
if (SINCE) { const i = ev.findIndex(e => (e.v || '').startsWith(SINCE)); ev = i < 0 ? [] : ev.slice(i); }
const joins = ev.filter(e => e.t === 'join'), leaves = ev.filter(e => e.t === 'leave'), lives = ev.filter(e => e.t === 'life'), games = ev.filter(e => e.t === 'match'), liftsLog = ev.filter(e => e.t === 'lift'), perfs = ev.filter(e => e.t === 'perf');
if (!lives.length && !joins.length) { console.log(`no play logged ${FILE ? 'in ' + FILE : `in the last ${DAYS} days`}`); process.exit(0); }

const md = a => (a.length ? pct(a, 0.5) : '-');   // a median, or '-' when there's nothing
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

// loot, where people go down, how close to the gates they cut it
const got = l => l.outcome === 'out' || l.outcome === 'won', has = (a, k) => a.filter(l => l[k] !== null && l[k] !== undefined).map(l => l[k]);
console.log(`  first crate     median ${fmt(pct(has(lives, 'firstCrate'), 0.5))} into a life, never opened one ${share(lives, l => !l.crates)}; first gear swap median ${fmt(pct(has(lives, 'firstEquip'), 0.5))}, never swapped ${share(lives, l => !l.equips)}`);
console.log(`  the gates       got out with median ${pct(has(lives.filter(got), 'gates'), 0.5)} s to spare; caught when they closed ${share(lives, l => l.by === 'gates')}`);
// was the loot found? the share of each match's crates opened (target 75-95%: most of it, but not every last box)
const found = games.filter(g => g.crates).map(g => g.opened / g.crates);
if (games.length) console.log(`  loot found      ${games.length} matches: median ${(100 * pct(found, 0.5)).toFixed(0)}% of crates opened (people ${(100 * pct(games.filter(g => g.crates).map(g => g.byPeople / g.crates), 0.5)).toFixed(0)}%), vaults ${(100 * sum(games, g => g.vaultsOpened) / Math.max(1, sum(games, g => g.vaults))).toFixed(0)}%; median ${pct(games.map(g => g.gearLeft), 0.5)} pieces of gear left lying`);
// the bag, the Seal, the lift and the safe pocket, per life (lines from before these were logged have no 'full')
const bagged = lives.filter(l => 'full' in l);
if (bagged.length) {
  const filledUp = bagged.filter(l => l.full !== null), downs2 = bagged.filter(l => l.outcome === 'down');
  console.log(`  the bag         filled ${share(bagged, l => l.full !== null)} of lives, at median ${fmt(pct(filledUp.map(l => l.full), 0.5))}; left salvage in a crate for want of room ${share(bagged, l => l.spilled > 0)}; picked salvage off the ground ${share(bagged, l => l.looted > 0)}`);
  console.log(`  vaults          opened at least one ${share(bagged, l => l.vaults > 0)} of lives`);
  console.log(`  the Seal        hurt by a sentry ${share(bagged, l => l.sealTaken > 0)} of lives (median ${md(bagged.filter(l => l.sealTaken > 0).map(l => l.sealTaken))} damage); downed a sentry ${share(bagged, l => l.sentries > 0)}`);
  console.log(`  lifts           called one ${share(bagged, l => l.called > 0)} of lives; held a called pad median ${md(bagged.filter(l => l.held > 0).map(l => l.held))} s`);
  if (downs2.length) console.log(`  safe pocket     of lives downed: kept a relic ${share(downs2, l => l.pocket === 'relic')}, kept salvage ${share(downs2, l => l.pocket > 0)} (median ${md(downs2.filter(l => l.pocket > 0).map(l => l.pocket))}), nothing ${share(downs2, l => !l.pocket)}`);
}
// does it run well? the server's step time per match, and each phone's frame rate and ping over a life
const ticked = games.filter(g => g.tick);
if (ticked.length) console.log(`  server step     median ${pct(ticked.map(g => g.tick.p50), 0.5)} ms, worst match's 99th ${Math.max(...ticked.map(g => g.tick.p99))} ms, slowest ${Math.max(...ticked.map(g => g.tick.max))} ms (budget ${ticked[0].tick.budget}); steps over budget ${(100 * Math.max(...ticked.map(g => g.tick.over))).toFixed(1)}% in the worst match`);
{ const drops = ev.filter(e => e.t === 'drop'), backs = ev.filter(e => e.t === 'back');   // a phone's connection lost (put away, a tunnel), and got back within the 30 s
  if (drops.length) console.log(`  dropped         ${drops.length} times (${share(drops, d => d.phase === 'live')} mid-match); came back to their rig ${share(drops, (d, i) => backs.some(b => b.anon === d.anon && b.at >= d.at && Date.parse(b.at) - Date.parse(d.at) < 31e3))}`); }
if (perfs.length) console.log(`  phones          ${perfs.length} lives: frame rate median ${pct(perfs.map(p => p.fps), 0.5)} fps, slowest 5% of frames median ${pct(perfs.map(p => p.low), 0.5)} fps; under 45 fps ${share(perfs, p => p.fps < 45)}; frames over 50 ms median ${(100 * pct(perfs.map(p => p.long), 0.5)).toFixed(1)}%; ping median ${pct(perfs.map(p => p.ping), 0.5)} ms (90% ${pct(perfs.map(p => p.ping), 0.9)})`);
if (liftsLog.length) { console.log('  the lift (lifts a person held)'); for (const l of require('./lift').liftReport(liftsLog, '    ')) console.log(l); }
const downs = lives.filter(l => l.outcome === 'down' && l.by !== 'gates'), tally = (a, f) => { const o = {}; for (const l of a) { const k = f(l) || '?'; o[k] = (o[k] || 0) + 1; } return Object.entries(o).sort((x, y) => y[1] - x[1]).map(([k, v]) => `${k} ${(100 * v / a.length).toFixed(0)}%`).join(', '); };
if (downs.length) {
  console.log(`  downed where    ${tally(downs, l => l.where)}`);
  console.log(`  downed by gun   ${tally(downs, l => l.foeGun)}; from median ${pct(has(downs, 'range'), 0.5)} away; the killer had median ${pct(has(downs, 'foeHp'), 0.5)} hp+armor left`);
}

// by deploy: the headline numbers for each version, to see what a change did
const vs = [...new Set(lives.map(l => l.v || '?'))];
if (vs.length > 1) {
  console.log('  by deploy (oldest first)');
  for (const v of vs) { const a = lives.filter(l => (l.v || '?') === v);
    console.log(`    ${v.padEnd(8)} ${String(a.length).padStart(4)} lives   got out ${share(a, got).padStart(4)}   stomped ${share(a, l => l.outcome === 'down' && l.life < 30).padStart(4)}   by bots ${share(a, l => l.by === 'bot').padStart(4)}   quit ${share(a, l => l.outcome === 'left').padStart(4)}   life ${fmt(pct(a.map(l => l.life), 0.5))}`); }
}

// carried in: lives launched with gear kept from an extraction, against the rest (does kept gear snowball?)
const carriedIn = lives.filter(l => l.carried), notCarried = lives.filter(l => 'carried' in l && !l.carried);
if (carriedIn.length) console.log(`  carried in      ${share(lives.filter(l => 'carried' in l), l => l.carried)} of lives carried gear in: got out ${share(carriedIn, got)} vs ${share(notCarried, got)} without; kills per life ${(sum(carriedIn, l => l.kills) / carriedIn.length).toFixed(2)} vs ${(sum(notCarried, l => l.kills) / Math.max(1, notCarried.length)).toFixed(2)}`);

// builds
const by = {}; for (const l of lives) (by[l.build] ??= []).push(l);
console.log('  builds');
for (const [b, a] of Object.entries(by).sort((x, y) => y[1].length - x[1].length))
  console.log(`    ${b.padEnd(10)} ${String(a.length).padStart(4)} lives   got out ${share(a, l => l.outcome === 'out' || l.outcome === 'won').padStart(4)}   place ${(sum(a, l => l.place || l.of) / a.length).toFixed(1)}`);

// ---------- suggestions: a number out of range, and the setting that moves it ----------
const rate = (a, f) => (a.length ? a.filter(f).length / a.length : 0);
const N = lives.length, tips = [];
const tip = (cond, what, knob) => { if (cond) tips.push(`  - ${what}\n      try: ${knob}`); };
if (N < 20) console.log(`\nsuggestions: too few lives (${N}) to call anything yet; wait for 20 or more`);
else {
  const downsAll = lives.filter(l => l.outcome === 'down'), getOut = rate(lives, got);
  tip(rate(lives, l => l.outcome === 'down' && l.life < 30) > 0.15, `${(100 * rate(lives, l => l.outcome === 'down' && l.life < 30)).toFixed(0)}% are downed in their first 30 s (target under 15%): people get no time to loot`,
    'longer bot calm (BOT_CALM, e.g. [110, 140]), or bots notice people later while calm (VS_HUMAN.calmSight lower)');
  tip(downsAll.length > 10 && rate(downsAll, l => l.by === 'bot') > 0.75, `bots do ${(100 * rate(downsAll, l => l.by === 'bot')).toFixed(0)}% of the downing (target under 75%): bots outgun people`,
    'bots aim worse at people (VS_HUMAN.spread up, e.g. 0.14) or react slower (VS_HUMAN.acquire up, e.g. 0.9)');
  tip(getOut < 0.2, `only ${(100 * getOut).toFixed(0)}% get out (target 25-50%): looting feels pointless`, 'pads earlier (PADS), more of them, or the gates later (GATES)');
  tip(getOut > 0.6, `${(100 * getOut).toFixed(0)}% get out (target 25-50%): little risk`, 'pads later (PADS) or fewer, or bots greedier for pads (BOT_GREED lower: they camp them sooner)');
  tip(rate(lives, l => l.by === 'gates') > 0.15, `${(100 * rate(lives, l => l.by === 'gates')).toFixed(0)}% are caught by the gates (target under 15%): the end comes as a surprise`, 'more warning (GATE_WARN), the last pad earlier (PADS), or the gates later (GATES)');
  const seenMed = pct(has(lives, 'seen'), 0.5);
  tip(rate(lives, l => l.seen === null) > 0.25 || seenMed > 40, `first rig seen at median ${fmt(seenMed)}, ${(100 * rate(lives, l => l.seen === null)).toFixed(0)}% never see one (target 0:15-0:30, under 25%): the city is empty`, 'a smaller map (sizeFor in game.js) or a denser city (FILL up)');
  tip(seenMed < 10, `first rig seen at median ${fmt(seenMed)} (target 0:15-0:30): no quiet time to loot`, 'a bigger map (sizeFor in game.js) or spawns farther apart (deploy)');
  tip(pct(has(lives, 'firstCrate'), 0.5) > 20, `first crate at median ${fmt(pct(has(lives, 'firstCrate'), 0.5))} (target under 0:20)`, 'more crates (CRATE_AREA lower)');
  if (found.length >= 5) {
    tip(pct(found, 0.5) < 0.75, `only ${(100 * pct(found, 0.5)).toFixed(0)}% of crates get opened (target 75-95%): most of the loot is never found`, 'fewer crates (CRATE_AREA higher)');
    tip(pct(found, 0.5) > 0.95 && pct(has(lives, 'firstCrate'), 0.5) < 5, `${(100 * pct(found, 0.5)).toFixed(0)}% of crates get opened and the first in ${fmt(pct(has(lives, 'firstCrate'), 0.5))} (target 75-95%): the city runs dry`, 'more crates (CRATE_AREA lower)');
  }
  tip(rate(lives, l => !l.equips) > 0.5, `${(100 * rate(lives, l => !l.equips)).toFixed(0)}% never swap gear (target under 50%): loot doesn't matter`, 'more crates (CRATE_AREA lower) or better gear in them (the gear bag in game.js)');
  const hit = sum(lives, l => l.hits) / Math.max(1, sum(lives, l => l.shots));
  tip(hit < 0.15, `people hit ${(100 * hit).toFixed(0)}% of shots (target over 15%): aiming on glass is too hard`, 'wider aim assist (assistTarget in shared/sim.js)');
  const ended2 = lives.filter(l => l.anon && l.outcome === 'down');
  tip(ended2.length > 10 && rate(ended2, next) < 0.4, `only ${(100 * rate(ended2, next)).toFixed(0)}% play again after going down (target over 40%): losing stings too much`, 'keep more on a loss (a share of carried salvage), or cheaper plating (PLATING) so the next run starts stronger');
  tip(rate(lives, l => l.outcome === 'left') > 0.1, `${(100 * rate(lives, l => l.outcome === 'left')).toFixed(0)}% quit mid-match (target under 10%)`, 'look at when: life median of the quits is ' + fmt(pct(lives.filter(l => l.outcome === 'left').map(l => l.life), 0.5)));
  if (perfs.length >= 10) {
    tip(pct(perfs.map(p => p.fps), 0.5) < 50, `phones run at median ${pct(perfs.map(p => p.fps), 0.5)} fps (target 55+): the game stutters`, 'fewer things drawn (shadows, ivy, particles in client.js), or a lower resolution');
    tip(pct(perfs.map(p => p.ping), 0.5) > 150, `ping median ${pct(perfs.map(p => p.ping), 0.5)} ms (target under 150): far from the server`, 'a server region nearer the players (render.yaml)');
  }
  if (ticked.length) tip(Math.max(...ticked.map(g => g.tick.over)) > 0.01, `the server ran over its step budget in ${(100 * Math.max(...ticked.map(g => g.tick.over))).toFixed(1)}% of steps in its worst match (target under 1%): the game hitches for everyone`, 'profile game.js update (bot thinking, navmesh, views in server.js)');
  const avgOut = getOut;
  for (const [b, a] of Object.entries(by)) if (a.length >= 15) {
    const r = rate(a, got);
    tip(Math.abs(r - avgOut) > 0.15, `the ${b} build gets out ${(100 * r).toFixed(0)}% vs ${(100 * avgOut).toFixed(0)}% overall`, `${r > avgOut ? 'weaken' : 'strengthen'} its kit or trait (BUILDS in shared/sim.js), or its cost`);
  }
  const fl = firsts.length >= 10 ? rate(firsts, l => l.outcome === 'down') : 0;
  tip(fl > 0.7, `${(100 * fl).toFixed(0)}% of people's first life ends downed (target under 70%): new players bounce`, 'go easier on new players: bots slower against people with an empty archive');
  console.log(`\nsuggestions (${N} lives)${tips.length ? '' : ': everything is in range'}`);
  if (tips.length) console.log(tips.join('\n'));
}
