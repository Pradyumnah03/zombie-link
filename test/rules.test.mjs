// The match rules, driven directly: shooting, loot, the gates, winning, late joiners.
// Run: npm test
import { test } from 'node:test';
import assert from 'node:assert';
import G from '../game.js';

await G.init();
const makeMatch = G.createMatch; G.createMatch = (o = {}) => makeMatch({ withSeal: false, ...o });   // the rules, without the Seal's sentries (they have their own tests)
const g = G.createMatch();
const ok = (c, m) => test(m, () => assert.ok(c, m));   // checked now, reported in order
const a = g.addPlayer('A', false), b = g.addPlayer('B', false), c = g.addPlayer('C', false);
ok(g.phase === 'lobby' && a.state === 'spec', 'a new room starts with matchmaking');
for (const p of [a, b, c]) p.build = '';   // no build: the plain arm pistol, for the shooting tests
const park = (p, x, y) => Object.assign(p, { x, y, dx: 0, dy: 0, lx: x, ly: y });
const run = (s, f) => { for (let i = 0; i < 30 * s; i++) { f && f(); g.update(); } };
function fresh() { g.newMatch(); g.walls = []; g.crates = []; g.items = []; }
fresh();
ok([a, b, c].every(p => p.state === 'in' && p.kit.weapon === 'pistol' && p.ar === 0), 'a new match drops everyone in with a pistol');
// shooting is manual
park(a, 0, 0); park(b, 150, 0); park(c, -900, 900); a.hp = b.hp = 100;
run(1, () => { park(a, 0, 0); park(b, 150, 0); park(c, -900, 900); });
ok(b.hp === 100 && a.hp === 100, 'nobody fires without pulling the trigger');
a.aimA = Math.PI; a.trig = true; run(1, () => { park(a, 0, 0); park(b, 150, 0); park(c, -900, 900); });
ok(b.hp === 100 && g.bullets.length + 0 >= 0 && Math.cos(a.aim) < -0.9, 'aiming away from someone misses them');
a.aimA = 0; run(1.5, () => { park(a, 0, 0); park(b, 150, 0); park(c, -900, 900); });
ok(b.hp < 100, `holding the trigger while aiming at someone hits them (B hp ${b.hp | 0})`);
a.trig = false; a.aimA = null; b.hp = 100; run(1, () => { park(a, 0, 0); park(b, 150, 0); park(c, -900, 900); });
const hp0 = b.hp; a.aim = 0; a.pull = true; run(0.5, () => { park(a, 0, 0); park(b, 150, 0); park(c, -900, 900); });
ok(b.hp === hp0 - G.GEAR.pistol.dmg * G.TUNE.DMG, `a tap fires one shot the way you face (${hp0} -> ${b.hp | 0})`);
// Killer identity must survive duplicate display names, and reserved names cannot impersonate game actors.
fresh();
g.input(a, 'name', { name: 'same' }); g.input(c, 'name', { name: 'same' });
g.damageRaider(b, 999, c);
ok(b.killer === 'same' && b.killerId === c.id && b.killerId !== a.id, 'a death records the killer ID even when names match');
for (const name of ['rook', 'THE STORM', 'the gates', 'A SEAL SENTRY']) {
  g.input(a, 'name', { name });
  ok(a.name === 'Raider', 'reserved name cannot impersonate a game actor');
}
g.input(a, 'name', { name: 'A' }); g.input(c, 'name', { name: 'C' });
fresh();
ok(b.killerId === 0, 'a new match clears the previous killer ID');
// loot
fresh(); park(a, 0, 0); park(b, 900, 900); park(c, -900, 900);
g.crates = [{ x: 0, y: 0, open: false, t: 0 }];
run(1.2, () => { park(a, 0, 0); park(b, 900, 900); park(c, -900, 900); });
ok(g.crates[0].open && g.items.some(i => i.k === 'g'), 'searching a crate for 1s drops gear');
g.items = [{ id: 9001, x: 0, y: 0, k: 'g', v: 'plate' }]; g.update();
ok(a.offer && a.offer.id === 9001 && a.kit.armor === '', 'standing on gear offers it without equipping it');
g.equip(a, g.items[0]);
ok(a.kit.armor === 'plate' && a.ar === 60, 'equipping bulwark plating gives 60 armor');
// going down
g.damageRaider(b, 999, c);
ok(b.state === 'dead' && b.killer === 'C' && b.place === 3, `going down places you by how many are still up (#${b.place})`);
// last one standing
const sv = a.salvage; g.damageRaider(c, 999, a); g.update();
ok(g.phase === 'live' && a.state === 'in' && a.salvage === sv + G.TUNE.LAST_BONUS && c.place === 2, 'a person left standing alone gets the bonus and plays on: they still have to get out');
g.pads.push({ x: 0, y: 0, open: true, at: 0 });
run(G.EXTRACT + G.TUNE.DONE_GRACE + 0.5, () => park(a, 0, 0));
ok(g.phase === 'over' && a.state === 'out' && a.place === 1 && a.banked >= sv + G.TUNE.LAST_BONUS && a.kills === 1, 'the last one standing wins by getting out');
// after the results comes matchmaking, then everyone drops in together with their build
run(G.BETWEEN + 0.5);
ok(g.phase === 'lobby' && [a, b, c].every(p => p.state === 'spec'), 'after the results, matchmaking: nobody is in the field');
g.input(a, 'build', { id: 'brawler' }); g.input(b, 'build', { id: 'scout' }); g.input(c, 'build', { id: 'nope' });
run(G.LOBBY + 0.5);
ok(g.phase === 'live' && a.state === 'in' && a.kit.weapon === 'scatter' && b.kit.armor === 'rig' && b.ar === 35 && c.kit.weapon === 'pistol',
  'when the countdown ends everyone drops in with the build they picked');
const early = g.addPlayer('F', false);
ok(early.state === 'in' && g.phase === 'live', 'joining early in a match drops you straight in');
g.removePlayer(early);
run(G.JOIN_WINDOW + 1, () => { for (const p of [a, b, c]) { p.hp = 100; } });
const mid = g.addPlayer('D', false);
ok(mid.state === 'in' && g.phase === 'live', 'joining mid-match still drops you in');
g.removePlayer(mid);
run(G.LATE_JOIN - G.JOIN_WINDOW, () => { for (const p of [a, b, c]) { p.hp = 100; } });
const late = g.addPlayer('D', false);
ok(late.state === 'spec' && g.phase === 'live', 'joining near the end of a match means waiting for the next launch');
const bot = g.addPlayer('Y', true); g.deploy(bot); park(bot, 2000, 2000);
for (const p of [a, b, c]) g.damageRaider(p, 999, null);
run(6, () => park(bot, 0, 0));
ok(g.phase === 'over', 'with every human out, the match ends a few seconds later');
run(G.BETWEEN + G.LOBBY + 1); for (const p of [a, b, c, late]) g.damageRaider(p, 999, null);
const solo = g.addPlayer('E', false);
ok(g.phase === 'live' && solo.state === 'in', 'joining early in a match only bots are in drops you straight in');

// aim assist (always on): a shot aimed close to a drone bends onto it; it never fires for you
const S = (await import('../shared/sim.js')).default;
{
  const g2 = G.createMatch(), A = g2.addPlayer('A', false), B = g2.addPlayer('B', false);
  const setup = () => { g2.newMatch(); g2.walls = []; g2.crates = []; g2.items = []; };
  const hold = () => { Object.assign(A, { x: 0, y: 0, dx: 0, dy: 0, lx: 0, ly: 0 }); Object.assign(B, { x: 150, y: 0, dx: 0, dy: 0, lx: 150, ly: 0 }); };
  const shoot = (aim, f = 1) => { setup(); hold(); B.hp = 100; B.ar = 0; g2.input(A, 'aim', { a: aim, f }); for (let i = 0; i < 30; i++) { hold(); g2.update(); } g2.input(A, 'aim', { a: null, f: 0 }); for (let i = 0; i < 20; i++) { hold(); g2.update(); } return B.hp; };
  ok(shoot(0.18) < 100, 'aiming 10 degrees off a drone still hits');
  ok(shoot(0.6) === 100, 'aim assist does not reach a drone far off your aim');
  ok(shoot(0.05, 0) === 100, 'aim assist never fires for you');
  setup(); hold(); B.hp = 100; A.face = Math.PI;
  g2.input(A, 'aim', { a: Math.PI, f: 1 }); g2.input(A, 'aim', { a: null, f: 0 }); for (let i = 0; i < 20; i++) { hold(); g2.update(); }
  ok(B.hp === 100, 'a tap facing away from a drone misses it');
  // the gun follows a firm push on the move stick, ignores a thumb lifting off, and comes back after a shot
  setup(); hold(); A.dx = 0, A.dy = 1; g2.update(); hold(); A.dx = 0.1; A.dy = -0.1; g2.update();
  ok(Math.abs(A.aim - Math.PI / 2) < 1e-6, 'a light touch on the move stick does not swing the gun');
  g2.input(A, 'aim', { a: 0.05, f: 1 }); g2.input(A, 'aim', { a: null, f: 0 }); for (let i = 0; i < 5; i++) { hold(); g2.update(); }
  ok(Math.abs(A.aim - Math.PI / 2) < 1e-6, 'after a shot the gun points back the way you walked');
  // letting go of the aim stick keeps that aim a moment, then the gun turns back to your walk
  setup(); hold(); g2.input(A, 'aim', { a: 1, f: 0 }); g2.update(); g2.input(A, 'aim', { a: null, f: 0 });
  for (let i = 0; i < 30 * S.AIM_HOLD * 0.6; i++) { hold(); A.dx = 0; A.dy = -1; g2.update(); }
  ok(Math.abs(A.aim - 1) < 1e-6, 'just after you let go of the aim stick, the gun keeps that aim');
  for (let i = 0; i < 30 * S.AIM_HOLD; i++) { hold(); A.dx = 0; A.dy = -1; g2.update(); }
  ok(Math.abs(A.aim + Math.PI / 2) < 1e-6, 'a moment later it turns back to the way you walk');
  // firing slows you a little: a drone holding the trigger covers less ground than one that isn't
  const run = f => { setup(); Object.assign(A, { x: 0, y: -400, lx: 0, ly: -400 }); Object.assign(B, { x: 3000, y: 3000, lx: 3000, ly: 3000 }); g2.input(A, 'aim', { a: Math.PI / 2, f });
    for (let i = 0; i < 30; i++) { A.dx = 1; A.dy = 0; g2.update(); } g2.input(A, 'aim', { a: null, f: 0 }); return A.x; };
  const still = run(0), firing = run(1);
  ok(firing < still * 0.95 && firing > still * 0.6, `firing slows you, a little (${still | 0} vs ${firing | 0} px in a second)`);
  // a phone's step carries its aim and trigger: the shot goes on that very step
  setup(); hold(); A.cool = 0; const fired0 = g2.events.length;
  g2.input(A, 'input', { dx: 0, dy: 0, a: 0, aiming: true, f: true }); g2.update();
  ok(g2.events.some(e => e[0] === 'b' && e[6] === A.id) && A.recoilN === S.RECOIL, 'a step with the trigger held fires on that step, and starts the recoil');
  g2.input(A, 'input', { dx: 0, dy: 0, a: 0, aiming: true, f: false }); g2.update();
  ok(!A.trig, 'the next step without the trigger lets go');
  const blocked = (a, b) => S.lineBlocked(g2.phys, a, b);
  g2.walls = [{ x: 60, y: -40, w: 30, h: 80, k: 'w' }]; hold();
  ok(S.assistTarget(A, 0, 300, [B], blocked) === null, 'aim assist does not lock onto a drone behind a wall');
  const open = () => false, near = { x: 60, y: 0 }, far = { x: 290, y: 0 };
  ok(S.assistTarget(A, 0.4, 300, [near], open) === near && S.assistTarget(A, 0.4, 300, [far], open) === null,
    'aim assist is forgiving up close and needs a steadier aim far away');
  const one = { x: 200, y: 20 }, two = { x: 200, y: -20 };
  ok(S.assistTarget(A, -0.08, 300, [one, two], open, { prev: one }) === one, 'once locked on, the lock holds against a drone just as close to your aim');
  ok(S.assistTarget(A, 0.7, 300, [one], open, { tap: true }) === one, 'a tap fires at a drone you are roughly facing');
}

// extraction: salvage from crates and wrecks; stand on an open pad to get out with it
{
  const g3 = G.createMatch(), A = g3.addPlayer('A', false), B = g3.addPlayer('B', false), C = g3.addPlayer('C', false);
  for (const p of [A, B, C]) p.build = '';
  g3.newMatch(); g3.walls = []; g3.items = [];
  const at = (p, x, y) => Object.assign(p, { x, y, dx: 0, dy: 0, lx: x, ly: y });
  const hold = () => { at(A, 0, 0); at(B, 600, 0); at(C, -600, 0); };
  const step = (s, f = hold) => { for (let i = 0; i < 30 * s; i++) { f(); g3.update(); } };
  g3.crates = [{ x: 0, y: 0, open: false, t: 0 }]; step(1.2);
  ok(A.salvage >= 15, `searching a crate gives salvage (A carries ${A.salvage})`);
  B.salvage = 120; g3.damageRaider(B, 999, C); const kept = g3.events.find(e => e[0] === 'k' && e[1] === B.id); g3.update();
  ok(B.salvage === 0 && g3.items.some(i => i.k === 's' && i.v === 70), 'a downed drone drops the salvage it carried');
  ok(kept && kept[2] === 50, 'but its safe pocket keeps one stack (50), sent to the phone for the stash');
  const s0 = C.salvage, drop = g3.items.find(i => i.k === 's'), dv = drop.v; step(0.2, () => { at(A, 0, 0); at(C, drop.x, drop.y); });
  ok(C.salvage === s0 + dv, 'walking over salvage picks it up');
  g3.pads.push({ x: 0, y: 0, open: true, at: 0 });
  step(0.5); ok(!g3.feed.some(f => /CALLED THE LIFT/.test(f.text)), 'walking across a pad doesn\'t call the lift');
  step(G.CALL_ARM); ok(g3.feed.some(f => /CALLED THE LIFT/.test(f.text)), 'standing on an open pad a moment calls the lift, and everyone is told');
  step(G.EXTRACT / 2); g3.damageRaider(A, 1, C); step(1);
  ok(A.state === 'in' && A.ext > G.EXTRACT / 2, 'a hit doesn\'t stop a called lift: hold the pad');
  const carried = A.salvage; step(G.EXTRACT / 2);
  ok(A.state === 'out' && A.banked === carried && g3.phase === 'live' && C.state === 'in', `still on the pad when the lift comes (${G.EXTRACT}s) gets you out with your salvage (and the match goes on for whoever's still in)`);
  ok(C.alone && C.salvage >= G.TUNE.LAST_BONUS, 'the last person left gets the bonus to carry');
  { const at2 = (p, x, y) => Object.assign(p, { x, y, dx: 0, dy: 0, lx: x, ly: y }); step(G.TUNE.GATES - g3.time + 0.5, () => at2(C, -600, 0)); }
  ok(g3.phase !== 'live' && C.state !== 'in' && C.place === 2 && C.banked === 0, `caught by the gates alone is still a loss: the carried salvage is gone, and no win (${g3.phase} ${C.state} place ${C.place} banked ${C.banked} t ${g3.time | 0})`);
}

// a seed replays a match: the same city, the same loot, the same bots' choices
{
  const play = () => { const m = G.createMatch({ seed: 7 }); m.syncBots(); m.newMatch(); for (let i = 0; i < 30 * 40; i++) m.update();
    const r = JSON.stringify([m.walls.length, m.walls[3], m.items.map(i => i.v), Object.values(m.players).map(p => [p.x | 0, p.y | 0, p.hp | 0])]); m.dispose(); return r; };
  ok(play() === play(), 'the same seed replays the same match');
}

// relics: found in the ruins, dropped by downed drones, banked on extraction; launching with a build is announced so the phone pays
{
  const g4 = G.createMatch({ seed: 3 }), A = g4.addPlayer('A', false), B = g4.addPlayer('B', false), C = g4.addPlayer('C', false);
  A.build = 'scout';
  g4.newMatch();
  const launched = g4.events.find(e => e[0] === 'l' && e[1] === A.id);
  ok(launched && launched[2] === 'scout' && A.kit.armor === 'rig', 'launching with a build is announced to the phone, which pays for it from its salvage stash');
  g4.walls = []; g4.crates = []; g4.items = [];
  const at = (p, x, y) => Object.assign(p, { x, y, dx: 0, dy: 0, lx: x, ly: y });
  const step = (s, f) => { for (let i = 0; i < 30 * s; i++) { f(); g4.update(); } };
  g4.items.push({ id: 9100, x: 0, y: 0, k: 'r', v: 'A PAPER CRANE' }); step(0.2, () => { at(A, 0, 0); at(B, 600, 0); at(C, -600, 0); });
  ok(A.relics.length === 1 && A.relics[0] === 'A PAPER CRANE' && !g4.items.length, 'walking over a relic picks it up');
  A.relics.unshift('A DOOR KEY');   // the first relic goes in the safe pocket
  g4.damageRaider(A, 999, B); const kept4 = g4.events.find(e => e[0] === 'k' && e[1] === A.id); g4.update();
  ok(kept4 && kept4[3][0] === 'A DOOR KEY' && kept4[2] === 0, 'the safe pocket keeps a relic first');
  ok(A.relics.length === 0 && g4.items.filter(i => i.k === 'r' && i.v === 'A PAPER CRANE').length === 1, 'a downed drone drops its relics, by name');
  const r = g4.items.find(i => i.k === 'r'); step(0.2, () => { at(B, r.x, r.y); at(C, -600, 0); });
  g4.pads.push({ x: B.x, y: B.y, open: true, at: 0 }); const bx = B.x, by = B.y;
  step(G.EXTRACT + G.CALL_ARM + 0.5, () => { at(B, bx, by); at(C, -600, 0); });
  ok(B.state === 'out' && B.bankedRelics === 1, 'extracting banks the relics you carry');
}
{ // vaults: the only relics; slow to crack, loud, and they hand out what you're missing; the archive's sets unlock things
  const g7 = G.createMatch({ seed: 8 }), A = g7.addPlayer('A', false, [['have', { relics: S.RELICS.slice(0, -1) }]]), B = g7.addPlayer('B', false);
  g7.syncBots(); g7.newMatch();
  const vaults = g7.crates.filter(c => c.vault);
  ok(vaults.length >= 3 && vaults.length <= 4, `each map has 3 or 4 vaults (${vaults.length})`);
  ok(Object.values(g7.players).every(p => p.relics.length === 0), 'nobody drops in carrying a relic');
  const at = (p, x, y) => Object.assign(p, { x, y, dx: 0, dy: 0, lx: x, ly: y });
  const others = Object.values(g7.players).filter(p => p !== A);
  const hold = () => others.forEach((p, i) => at(p, -1400 + i * 40, -1400));
  const crate = g7.crates.find(c => !c.vault && c !== vaults[0]);
  for (let i = 0; i < 30 * 1.2; i++) { at(A, crate.x, crate.y); hold(); g7.update(); }
  ok(crate.open && !g7.items.some(i => i.k === 'r'), 'an ordinary crate opens in about a second and holds no relic');
  const v = vaults[0]; let loud = false;
  for (let i = 0; i < 30 * 2; i++) { at(A, v.x, v.y); hold(); g7.update(); loud = loud || g7.feed.some(f => /CRACKING A VAULT/.test(f.text)); }
  ok(!v.open && loud, 'a vault takes longer, and everyone hears it being cracked');
  for (let i = 0; i < 30 * 2.5 && !v.open; i++) { at(A, v.x, v.y); hold(); g7.update(); }
  const r = g7.items.find(i => i.k === 'r');   // (it lands at the vault's foot: A may have picked it up already)
  if (r) for (let i = 0; i < 3; i++) { at(A, r.x, r.y); hold(); g7.update(); }
  ok(v.open && A.relics.length === 1 && S.RELICS.includes(A.relics[0]), `a cracked vault drops a relic, named when it's picked up (${A.relics[0]})`);
  // with all but one, the one still missing turns up far more often than chance
  let hits = 0; for (let i = 0; i < 200; i++) { A.relics = []; g7.items.push({ id: 9900 + i, x: A.x, y: A.y, k: 'r', v: '?' }); g7.update(); hits += A.relics[0] === S.RELICS.at(-1); }
  ok(hits > 100, `a vault relic is usually one you're missing (${hits}/200)`);
  ok(S.rewardsOf(S.RELICS.slice(0, 4)).has('scout') && !S.rewardsOf(S.RELICS.slice(0, 3)).size, 'a full set of four unlocks its reward');
  g7.input(A, 'have', { relics: S.ARCHIVE.find(a => a.reward === 'quick').relics });
  ok(A.perks.has('quick'), 'the VISITORS set gives QUICK HANDS');
  g7.input(A, 'plate', { lvl: 2 }); g7.deploy(A);
  ok(A.ar === S.PLATING[1].ar && G.armorOf(A) === S.PLATING[1].ar, `plating: the rig starts with armor (${A.ar})`);
  ok(S.wantedOn('2026-12-07') === S.wantedOn('2026-12-07') && S.RELICS.includes(S.wantedOn('2027-01-01')), 'each day has one wanted relic');
  g7.dispose();
}
{ // a kill pays a bounty at once, kept if the killer goes down; the score adds what you extract
  const g6 = G.createMatch({ seed: 6 }), A = g6.addPlayer('A', false), B = g6.addPlayer('B', false), C = g6.addPlayer('C', false); g6.newMatch();
  g6.damageRaider(B, 999, A);
  ok(A.bounty === S.KILL_BOUNTY && g6.events.some(e => e[0] === 'p' && e[1] === A.id), 'a kill pays its bounty at once');
  g6.damageRaider(A, 999, C);
  ok(A.bounty === S.KILL_BOUNTY, 'the bounty is kept when the killer goes down');
  ok(S.EXTRACT <= 15 && G.TUNE.PADS[0][1] <= 60, 'extraction: the first pad opens by 1:00, and a called lift comes within 15 seconds');
  g6.dispose();
}
{ // every person out, bots still fighting: the match ends, and the bots left standing leave together, tied
  const g5 = G.createMatch({ seed: 5 }); const h = g5.addPlayer('H', false); g5.syncBots(); g5.newMatch();
  for (let i = 0; i < 30 && g5.phase === 'live'; i++) g5.update();
  g5.damageRaider(h, 999, null);
  for (let i = 0; i < 30 * 6 && g5.phase === 'live'; i++) g5.update();
  const rest = Object.values(g5.players).filter(p => p !== h);
  const places = new Set(rest.filter(p => p.state === 'out').map(p => p.place));
  ok(g5.phase === 'over' && rest.every(p => p.state !== 'in') && places.size === 1 && !places.has(1),
    `with no person left the match ends and the bots still up leave tied (places ${[...places]})`);
  g5.dispose();
}
{ // bots don't get stuck: none stands still for 3 s unless it's searching a crate, on a pad, in a fight or camping
  const stuck = [];
  for (const seed of [4, 10, 12, 23]) {
    const m = G.createMatch({ seed }); m.syncBots(); m.newMatch();
    const seen = {};
    for (let i = 0; m.phase === 'live' && m.time < 300; i++) {
      m.update();
      if (i % 15) continue;   // every half second; stuck: within 20 of where it was, the whole of the last 3 s
      for (const b of Object.values(m.players)) {
        const h = (seen[b.id] ??= []); h.push({ x: b.x, y: b.y, act: b.act }); if (h.length > 7) h.shift();
        const onPad = m.pads.some(d => Math.hypot(d.x - b.x, d.y - b.y) < G.PAD_R), busy = h.some(s => ['search', 'fight', 'camp'].includes(s.act));
        if (b.state === 'in' && h.length === 7 && !onPad && !busy && h.every(s => Math.hypot(s.x - b.x, s.y - b.y) < 20)) stuck.push(`seed ${seed} ${b.name} @${m.time | 0}s ${b.act}`);
      }
    }
    m.dispose();
  }
  ok(stuck.length === 0, `no bot stands still for 3 s with nothing to do (${stuck.slice(0, 3).join(', ') || 'none'})`);
}

{ // the guns with tricks: ricochets come off walls, nails go through a rig, frag shells blast an area (never the shooter)
  const g8 = G.createMatch({ seed: 9 }), A = g8.addPlayer('A', false), B = g8.addPlayer('B', false), C = g8.addPlayer('C', false), D = g8.addPlayer('D', false);
  g8.newMatch();
  const wall = { x: 100, y: -200, w: 40, h: 400, k: 'w' };   // (a ricochet gun reaches 380: out 100, back 220)
  g8.walls = [wall]; g8.crates = []; g8.items = [];
 
  const at = (p, x, y) => Object.assign(p, { x, y, dx: 0, dy: 0, lx: x, ly: y });
  const kit = (p, w) => { p.kit.weapon = w; p.hp = 100; p.ar = 0; };
  const step = (sec, f) => { for (let i = 0; i < 30 * sec; i++) { f(); g8.update(); } };
  const place = () => { at(A, 0, 0); at(B, 100, 0); at(C, 160, 0); at(D, -900, 900); };
  // a ricochet off the wall to A's right comes back and hits B, standing behind A
  kit(A, 'bouncer');
  A.aimA = 0; A.trig = true; step(1.2, () => { at(A, 0, 0); at(B, -120, 0); at(C, -900, -900); at(D, -900, 900); }); A.trig = false;
  ok(B.hp < 100, `a ricochet comes back off a wall (B hp ${B.hp | 0})`);
  // a nail goes through B and hits C behind (and with no pierce, C would be untouched)
  kit(A, 'nailer'); B.hp = C.hp = 100; B.ar = C.ar = 0; A.cool = 0; A.pull = true; A.aim = 0; A.aimA = null;
  step(0.5, () => { at(A, 0, 400); at(B, 60, 400); at(C, 120, 400); at(D, -900, 900); });   // (below the wall)
  ok(B.hp < 100 && C.hp < 100, `a nail goes through one rig into the next (B ${B.hp | 0}, C ${C.hp | 0})`);
  // a frag shell on B hurts C beside it, not A who fired it
  kit(A, 'frag'); for (const p of [A, B, C]) { p.hp = 100; p.ar = 0; } A.cool = 0; A.pull = true; A.aim = 0;
  step(0.8, () => { at(A, 0, 400); at(B, 100, 400); at(C, 100, 440); at(D, -900, 900); });
  ok(B.hp < 100 && C.hp < 100 && A.hp === 100, `a frag shell blasts everyone near it but the shooter (A ${A.hp | 0}, B ${B.hp | 0}, C ${C.hp | 0})`);
  g8.dispose();
}

{ // the gates: every pad opens before they close; when they close every pad shuts and anyone still in the city goes down
  const g9 = G.createMatch({ seed: 3 }), A = g9.addPlayer('A', false), B = g9.addPlayer('B', false);
  g9.newMatch(); g9.crates = []; g9.items = [];
  const hold = () => { for (const [p, x] of [[A, -300], [B, 300]]) Object.assign(p, { x, y: 0, dx: 0, dy: 0, lx: x, ly: 0 }); };
  for (let i = 0; i < 30 * (G.PADS[G.PADS.length - 1][1] + 1); i++) { hold(); A.hp = B.hp = 100; g9.update(); }
  ok(g9.pads.length === G.PADS.length && g9.pads.every(d => d.open), 'every pad is open before the gates close');
  ok(g9.gates > 0 && g9.gates <= G.GATES - G.PADS[G.PADS.length - 1][1], `the gates count down (${g9.gates | 0} s left)`);
  for (let i = 0; g9.phase === 'live' && i < 30 * G.GATES; i++) { hold(); A.hp = B.hp = 100; g9.update(); }
  ok(A.state === 'dead' && B.state === 'dead' && A.killer === 'THE GATES' && A.place === B.place, 'when the gates close everyone still in the city goes down, tied');
  ok(g9.pads.every(d => !d.open) && g9.phase === 'over', 'and every pad shuts');
  g9.dispose();
}

{ // the play log: each match's end says how much of its loot was found
  const m = G.createMatch({ seed: 5 }); m.syncBots(); m.newMatch();
  while (m.phase === 'live' && m.time < 400) m.update();
  const [r] = m.takeMatches();
  ok(r && r.crates > 0 && r.opened > 0 && r.opened <= r.crates && r.byPeople === 0 && m.takeMatches().length === 0,
    `a match's end records the crates opened (${r && r.opened} of ${r && r.crates}, gear left ${r && r.gearLeft})`);
  m.dispose();
}

{ // reach: you search, scoop up and equip things a step away, but never through a wall
  const g = G.createMatch(), A = g.addPlayer('A', false), B = g.addPlayer('B', false);
  for (const p of [A, B]) p.build = '';
  g.newMatch(); g.walls = []; g.items = [];
  const at = (p, x, y) => Object.assign(p, { x, y, dx: 0, dy: 0, lx: x, ly: y });
  const step = (s, f) => { for (let i = 0; i < 30 * s; i++) { f(); g.update(); } };
  const hold = () => { at(A, 0, 0); at(B, 900, 900); };
  g.crates = [{ x: 40, y: 0, open: false, t: 0 }]; step(1.2, hold);
  ok(g.crates[0].open, 'a crate 40 away gets searched');
  g.crates = []; g.items = [{ id: 9101, x: 0, y: 36, k: 's', v: 20 }, { id: 9102, x: -65, y: 0, k: 'g', v: 'rifle' }]; const s0 = A.salvage; step(0.2, hold);
  ok(A.salvage === s0 + 20 && A.offer && A.offer.id === 9102, 'salvage 36 away is scooped up, and gear 65 away is offered');
  g.input(A, 'equip', { id: 9102 }); step(0.1, hold);
  ok(A.kit.weapon === 'rifle', 'and gear 65 away can be equipped');
  g.walls = [{ x: 20, y: -40, w: 12, h: 80, k: 'w' }]; g.items = [{ id: 9103, x: 50, y: 0, k: 'g', v: 'smg' }]; g.crates = [{ x: 42, y: 30, open: false, t: 0 }]; step(1.5, hold);
  ok(!A.offer && !g.crates[0].open, 'nothing is reached through a wall');
  g.dispose();
}

{ // carrying gear in: what you got out with is your next launch's kit (the build fills the rest, free); going down loses it
  const g = G.createMatch(), A = g.addPlayer('A', false), B = g.addPlayer('B', false);
  A.build = 'scout'; B.build = '';
  g.newMatch(); g.walls = []; g.items = []; g.crates = [];
  const at = (p, x, y) => Object.assign(p, { x, y, dx: 0, dy: 0, lx: x, ly: y });
  const step = (s, f) => { for (let i = 0; i < 30 * s; i++) { f(); g.update(); } };
  A.kit.weapon = 'rail'; A.kit.gadget = 'stim'; A.kit.armor = ''; g.pads.push({ x: 0, y: 0, open: true, at: 0 });
  const seen = []; step(G.EXTRACT + G.CALL_ARM + 0.5, () => { seen.push(...g.events); at(A, 0, 0); at(B, 900, 900); }); seen.push(...g.events);
  const ev = seen.find(e => e[0] === 'e' && e[1] === A.id);
  ok(A.state === 'out' && A.carry && A.carry.weapon === 'rail' && A.carry.gadget === 'stim' && A.carry.armor === undefined && ev && ev[4] && ev[4].weapon === 'rail',
    'extracting keeps the gear you got out with (and tells the phone)');
  g.newMatch();
  const l = g.events.find(e => e[0] === 'l' && e[1] === A.id);
  ok(A.kit.weapon === 'rail' && A.kit.gadget === 'stim' && A.kit.armor === 'rig' && l && l[3] === 1 && !A.carry,
    'the next launch carries it in, the build fills the empty slot, and the launch is free');
  g.damageRaider(A, 999, B); g.update();
  ok(!A.carry, 'going down loses it: nothing is kept for the launch after');
  g.input(A, 'carry', { kit: { weapon: 'nope', armor: 'rail', gadget: 'medic' } });
  ok(A.carry && A.carry.gadget === 'medic' && !A.carry.weapon && !A.carry.armor, 'gear the phone says it kept is checked: only real gear, in its own slot');
  g.input(A, 'carry', { kit: { weapon: 'pistol' } });
  ok(A.carry === null, 'the arm pistol is never "kept": everyone has it');
  g.dispose();
}

{ // the Visitors' own arsenal: same roles as the human gear, each with a twist; both makes lie on the ground
  const g = G.createMatch(), A = g.addPlayer('A', false), B = g.addPlayer('B', false);
  g.input(A, 'side', { id: 'visitor' }); A.build = 'scout'; B.build = '';
  g.newMatch(); g.walls = []; g.items = []; g.crates = [];
  ok(A.build === 'drifter' && A.kit.weapon === 'swarm' && A.kit.armor === 'veil', 'a Visitor who picks a human build launches with its Visitor twin');
  ok(B.kit.weapon === 'pistol', 'a human with no build has the arm pistol');
  A.build = ''; g.newMatch(); g.walls = []; g.items = []; g.crates = [];
  ok(A.kit.weapon === 'thorn', 'a Visitor with no build has the thorn spitter');
  const kinds = new Set(); for (let i = 0; i < 400; i++) kinds.add(G.GEAR[G.LOOT[Math.floor(Math.random() * G.LOOT.length)]].make);
  ok(kinds.has('visitor') && kinds.has('human') && !G.LOOT.includes('thorn') && !G.LOOT.includes('pistol'), 'crates hold both makes (never a sidearm)');
  ok(Object.values(G.BUILDS).every(b => b.twin && G.BUILDS[b.twin].twin === Object.keys(G.BUILDS).find(k => G.BUILDS[k] === b) && G.BUILDS[b.twin].side !== b.side), 'every build has a twin on the other side');
  // shred: the hull stitcher tears armor twice as fast
  B.ar = 40; B.hp = 100; g.damageRaider(B, 10, A, 2);
  ok(B.ar === 20 && B.hp === 100, `shred: a 10 hit strips 20 armor (ar ${B.ar}, hp ${B.hp})`);
  // drain: a thorn hit heals the shooter a little
  A.hp = 50; B.ar = 0; B.hp = 100; A.kit.weapon = 'thorn';
  const at = (p, x, y) => Object.assign(p, { x, y, dx: 0, dy: 0, lx: x, ly: y });
  A.aim = 0; A.pull = true;
  for (let i = 0; i < 15; i++) { at(A, 0, 0); at(B, 150, 0); g.update(); }
  ok(B.hp < 100 && A.hp > 50, `drain: hitting with the thorn spitter heals you (A ${A.hp.toFixed(1)}, B ${B.hp | 0})`);
  // regrow: a seed husk grows back out of a fight
  A.kit.armor = 'husk'; A.ar = 10; A.hurtT = -99;
  for (let i = 0; i < 60; i++) { at(A, 0, 0); at(B, 900, 900); g.update(); }
  ok(A.ar > 10, `regrow: a seed husk grows back out of a fight (ar ${A.ar | 0})`);
  g.input(A, 'carry', { kit: { weapon: 'thorn' } });
  ok(A.carry === null, 'the thorn spitter is a sidearm: never "kept" either');
  g.dispose();
}

{ // the lore (LORE.md, through shared/lore.js): every relic has both readings, and the named operators fly for their own side
  const { createRequire } = await import('node:module'); const req = createRequire(import.meta.url);
  const L = req('../shared/lore.js'), S = req('../shared/sim.js');
  ok(S.RELICS.every(r => L.RELIC_NOTES[r] && L.RELIC_NOTES[r].human && L.RELIC_NOTES[r].visitor), 'every relic has a human reading and a Visitor reading');
  ok(L.LOGS.human.length && L.LOGS.visitor.length && [...L.LOGS.human, ...L.LOGS.visitor, ...L.LOGS.either].every(l => l.startsWith('LOG: ')), 'each side has its own operator logs');
  const g = G.createMatch();
  for (const n of ['Kade', 'Juno', 'Ixil', 'Thessa']) { const p = g.addPlayer(n, true); ok(p.side === L.LORE_SIDES[n], `${n} flies for ${p.side}s`); }
  g.dispose();
}

{ // the Seal's sentries: patrol, come to what they hear, shoot any rig, drop salvage when downed
  const g = makeMatch({ seed: 5 }), A = g.addPlayer('A', false), B = g.addPlayer('B', false);
  g.newMatch();
  ok(g.sentries.length >= 3 && g.sentries.every(t => t.state === 'in'), `the city has the Seal's sentries (${g.sentries.length})`);
  { const vs = g.crates.filter(c => c.vault); ok(vs.every(v => g.sentries.some(t => t.post === v && Math.hypot(t.x - v.x, t.y - v.y) < 120)), 'every vault has a sentry on guard beside it'); }
  ok(g.sentries.every(t => t.post && !t.post.open), 'the rest guard crates');
  g.walls = []; g.crates = []; g.items = [];
  const [t] = g.sentries; g.sentries = [t];   // one, to watch
  const at = (p, x, y) => Object.assign(p, { x, y, dx: 0, dy: 0, lx: x, ly: y });
  Object.assign(t, { x: 0, y: 0, lx: 0, ly: 0, home: { x: 0, y: 0 } }); t.col.setTranslation({ x: 0, y: 0 });
  const step = (s, f) => { for (let i = 0; i < 30 * s; i++) { f(); g.update(); } };
  A.hp = 100; A.ar = 0;
  step(3, () => { at(A, 180, 0); at(B, -1500, -1500); });
  ok(A.hp < 100, `a sentry fires on a rig it sees (A hp ${A.hp | 0})`);
  at(A, 1500, 1500); t.tgt = null; t.alert = null; step(0.5, () => { at(A, 1500, 1500); at(B, -1500, -1500); });
  B.aimA = 0; B.trig = true; at(B, 320, 200);
  step(0.5, () => at(B, 320, 200)); B.trig = false; at(B, -1500, -1500);
  ok(t.alert && Math.hypot(t.alert.x - 320, t.alert.y - 200) < 40, 'a sentry goes to look at a gunshot it hears near its post');
  step(1.2, () => at(B, -1500, -1500)); t.alert = null; t.tgt = null; B.trig = true; at(B, 900, 0); step(0.5, () => at(B, 900, 0)); B.trig = false; at(B, -1500, -1500);
  ok(!t.alert, 'but not one far from its post: it stays on guard');
  g.items = [];
  t.hp = 1; const bx = t.x + 100, by = t.y; B.trig = true;
  step(1.5, () => { at(B, bx, by); B.aimA = Math.atan2(t.y - by, t.x - bx); });
  B.trig = false;
  ok(t.state === 'dead' && g.items.some(i => i.k === 's'), 'a downed sentry drops salvage');
  ok(!B.kills, 'downing a sentry is not a kill (no bounty)');
  g.dispose();
}
{ // nobody launches into a sentry's sights: a launch can't end before you can move
  const near = [];
  for (const seed of [1, 2, 3, 4, 5]) {
    const g = makeMatch({ seed }); g.syncBots(); g.newMatch();
    for (const p of Object.values(g.players)) for (const t of g.sentries) { const d = Math.hypot(t.x - p.x, t.y - p.y); if (d < G.TUNE.SEAL.sight) near.push(`seed ${seed} ${p.name} ${d | 0}`); }
    g.dispose();
  }
  ok(!near.length, `no rig starts within a sentry's sight (${near.join(', ') || 'none'})`);
}
{ // a called lift is loud: a sentry a long way off comes to see
  const g = makeMatch({ seed: 9 }), A = g.addPlayer('A', false);
  g.newMatch(); g.walls = []; g.crates = []; g.items = [];
  const [t] = g.sentries; g.sentries = [t];
  Object.assign(t, { x: 850, y: 0, lx: 850, ly: 0, home: { x: 850, y: 0 }, tgt: null, alert: null }); t.col.setTranslation({ x: 850, y: 0 });
  const at = (p, x, y) => Object.assign(p, { x, y, dx: 0, dy: 0, lx: x, ly: y });
  g.pads.push({ x: 0, y: 0, open: true, at: 0 });
  for (let i = 0; i < 45; i++) { at(A, 0, 0); g.update(); }
  ok(t.alert && Math.hypot(t.alert.x, t.alert.y) < 30 && t.x < 850, `the Seal hears a called lift from far off, and comes (sentry at ${t.x | 0})`);
  g.dispose();
}
{ // the bag: slots of 50 salvage or one relic. Full is full
  const g = G.createMatch(), A = g.addPlayer('A', false), B = g.addPlayer('B', false);
  g.newMatch(); g.walls = []; g.crates = []; g.items = [];
  const at = (p, x, y) => Object.assign(p, { x, y, dx: 0, dy: 0, lx: x, ly: y });
  const step = (s, f) => { for (let i = 0; i < 30 * s; i++) { f(); g.update(); } };
  A.salvage = (S.BAG - 1) * S.STACK - 20; A.relics = ['A DOOR KEY'];
  g.items = [{ id: 9500, x: 0, y: 0, k: 's', v: 60 }, { id: 9501, x: 0, y: 10, k: 'r', v: 'A BUS PASS' }];
  step(0.3, () => { at(A, 0, 5); at(B, 900, 900); });
  ok(A.salvage === (S.BAG - 1) * S.STACK, `salvage fills the bag and no more (${A.salvage}: a relic and the rest salvage)`);
  ok(g.items.some(i => i.k === 's' && i.v === 40) && g.items.some(i => i.k === 'r') && A.relics.length === 1, 'what doesn\'t fit stays on the ground (and a relic needs a free slot)');
  g.dispose();
}

// a phone that has dropped (server.js onDrop) isn't deployed into a new match: no rig without a phone
{
  const m = G.createMatch({ seed: 9 }), A = m.addPlayer('A', false), B = m.addPlayer('B', false);
  m.syncBots(); B.dropped = true; m.newMatch();
  ok(A.state === 'in' && B.state !== 'in', 'a dropped phone sits out the next match');
  B.dropped = false; m.startLobby(); m.newMatch();
  ok(B.state === 'in', 'and is deployed again once it is back');
}
