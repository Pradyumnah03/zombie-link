// The lift scorecard: how called lifts went, against targets. Read by the balance tool (bot matches) and the play log
// (lifts a person held). One record a call (game.js endCall): held (rigs that stood on the pad during the countdown),
// rode (rigs it took out), hits (shots landing on a rig on the pad), firstHit (seconds in), downed (rigs that went down
// on the pad), seal (seconds in when a sentry got in range of the pad, or null), gaveUp (rigs that stepped off and
// lived), gates (the gates closed on it).
// The targets: a lift should usually work, but be a fight. Holding it is risky without being a death trap, sentries
// answer a good share of calls, and few people give up on the wait.
const TARGETS = {
  success: [0.6, 0.75],    // calls where at least one rig rode out
  contested: [0.4, 0.6],   // calls where a rig on the pad was shot during the countdown
  downed: [0.15, 0.3],     // of the rigs that held a pad, the share that went down on it
  riders: [1.2, 1.5],      // rigs out per successful lift
  seal: [0.3, 0.5],        // calls a sentry reached (in range of the pad) before the lift came
  gaveUp: [0, 0.2],        // of the rigs that held a pad, the share that stepped off and lived
};
function liftScores(calls) {
  const n = calls.length, held = calls.reduce((s, c) => s + c.held, 0) || 1, ok = calls.filter(c => c.rode > 0);
  return {
    n, perMatch: 0,
    success: ok.length / (n || 1),
    contested: calls.filter(c => c.hits > 0).length / (n || 1),
    downed: calls.reduce((s, c) => s + c.downed, 0) / held,
    riders: ok.reduce((s, c) => s + c.rode, 0) / (ok.length || 1),
    seal: calls.filter(c => c.seal !== null).length / (n || 1),
    gaveUp: calls.reduce((s, c) => s + c.gaveUp, 0) / held,
  };
}
// the report: one line per score, with its target and a mark when it's outside it
// bots: the calls are from bot matches, where nobody shares a lift (a bot fights whoever is on the pad), so riders is only
// judged in the play log
function liftReport(calls, indent = '  ', bots = false) {
  const sc = liftScores(calls), f = (k, v) => (k === 'riders' ? v.toFixed(2) : `${(100 * v).toFixed(0)}%`);
  const label = { success: 'lift success', contested: 'contested', downed: 'downed holding', riders: 'riders a lift', seal: 'sentries came', gaveUp: 'gave up' };
  const lines = [`${indent}${calls.length} lifts called`];
  for (const k of Object.keys(TARGETS)) {
    const [lo, hi] = TARGETS[k], v = sc[k], mark = bots && k === 'riders' ? '  (bots never share: judged on people)' : v < lo ? '  LOW' : v > hi ? '  HIGH' : '';
    lines.push(`${indent}${label[k].padEnd(16)}${f(k, v).padStart(6)}   (target ${f(k, lo)}-${f(k, hi)})${mark}`);
  }
  const hits = calls.filter(c => c.firstHit !== null).map(c => c.firstHit).sort((a, b) => a - b);
  if (hits.length) lines.push(`${indent}first shot at the pad  median ${hits[Math.floor(hits.length / 2)]} s into the countdown`);
  return lines;
}
module.exports = { TARGETS, liftScores, liftReport };
