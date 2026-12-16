const test = require('node:test');
const assert = require('node:assert');
const { TowerGame } = require('../src/party/tower');
const W = require('../public/tower-world.js');

function play(n = 2, rnd = 0.4) {
  const clock = { t: 1000 };
  const fx = [];
  const g = new TowerGame({ emit: (m) => fx.push(m), now: () => clock.t, random: () => rnd });
  const run = (ms, step = 50) => { for (let i = 0; i < ms; i += step) { clock.t += step; g.tick(); } };
  for (let i = 0; i < n; i++) g.join(`p${i + 1}`, `등반가${i + 1}`);
  assert.equal(g.start(), null);
  run(3000);
  assert.equal(g.phase, 'play');
  return { g, run, fx, clock };
}

test('타워 레이스: 사다리 칸(3)에 도착하면 14층으로 급상승하고, B 방해 번개로 선두를 2칸 민다', () => {
  // rnd=0.4 → die = 1 + floor(2.4) = 3 → 사다리 3→14
  const { g, run, fx } = play(2, 0.4);
  g.input('p1', { type: 'button', b: 'A' });
  run(1000);
  assert.equal(g.roster[0].pos, W.LADDERS[3]);
  assert.ok(fx.some((m) => m.fx === 'ladder' && m.to === 14));

  run(800);
  assert.equal(g.cur().id, 'p2');
  g.input('p2', { type: 'button', b: 'B' });
  assert.equal(g.roster[0].pos, 12, '방해 번개로 2층 후퇴');
  assert.ok(fx.some((m) => m.fx === 'zap' && m.player === 'p1'));
});
