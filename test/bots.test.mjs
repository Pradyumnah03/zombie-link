// Bots shouldn't get stuck: over whole matches of bots only, count the 2-second windows where a bot
// is trying to walk somewhere (not fighting) but has barely moved. Run: npm test
import { test } from 'node:test';
import assert from 'node:assert';
import G from '../game.js';

await G.init();

test('bots rarely get stuck walking around the ruins', () => {
  let windows = 0, stuck = 0, ms = 0, ticks = 0;
  for (let m = 0; m < 6; m++) {
    const g = G.createMatch(); g.syncBots(); g.newMatch(); const last = {};
    for (let i = 0; i < 30 * 120 && g.phase === 'live'; i++) {
      const t0 = performance.now(); g.update(); ms += performance.now() - t0; ticks++;
      if (i % 60) continue;
      for (const b of Object.values(g.players)) {
        if (b.state !== 'in') continue;
        const h = last[b.id], walking = Math.hypot(b.dx, b.dy) > 0.5 && !(b.foe && b.foe.state === 'in');
        if (h && walking && h.walking) { windows++; if (Math.hypot(b.x - h.x, b.y - h.y) < 8) stuck++; }
        last[b.id] = { x: b.x, y: b.y, walking };
      }
    }
  }
  const rate = stuck / windows;
  console.log(`stuck in ${stuck} of ${windows} windows (${(rate * 100).toFixed(1)}%), ${(ms / ticks).toFixed(2)} ms a tick`);
  assert.ok(rate < 0.05, `stuck ${(rate * 100).toFixed(1)}% of the time`);
});
