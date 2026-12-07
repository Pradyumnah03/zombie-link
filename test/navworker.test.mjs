// A new city's navigation mesh built on a worker thread (as the server does) plays out exactly like one built in place.
// Run: npm test
import { test } from 'node:test';
import assert from 'node:assert';
import G from '../game.js';
import N from '../navworker.js';

await G.init();
test('a city built with the navmesh worker plays the same as one built in place', async () => {
  const pool = N.navPool(1);
  const play = async buildNav => {
    const m = G.createMatch({ seed: 11, buildNav }); m.syncBots(); m.newMatch(); m.startLobby();
    const seen = [];
    for (let i = 0, live = 0; live < 30 * 8 && i < 30 * 200; i++) {
      m.update(); if (m.phase === 'live') live++;
      const s = JSON.stringify(Object.values(m.players).map(p => [p.id, Math.round(p.x), Math.round(p.y), p.hp, p.state])) + m.phase;
      if (s !== seen[seen.length - 1]) seen.push(s);
      if (buildNav && m.phase !== 'live') await new Promise(r => setTimeout(r, 2));   // the worker's answer comes on a later turn
    }
    return seen;
  };
  const here = await play(null), there = await play(pool);
  assert.ok(there.length > 30, 'the match started');
  assert.deepStrictEqual(there.slice(0, 200), here.slice(0, 200));
});
