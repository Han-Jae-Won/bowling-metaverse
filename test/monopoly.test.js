const test = require('node:test');
const assert = require('node:assert');
const { MonopolyGame } = require('../src/party/monopoly');

function play(n = 2, rnd = 0.0) {
  const clock = { t: 1000 };
  const fx = [];
  const g = new MonopolyGame({ emit: (m) => fx.push(m), now: () => clock.t, random: () => rnd });
  const run = (ms, step = 50) => { for (let i = 0; i < ms; i += step) { clock.t += step; g.tick(); } };
  for (let i = 0; i < n; i++) g.join(`p${i + 1}`, `사장${i + 1}`);
  assert.equal(g.start(), null);
  run(3000);
  assert.equal(g.phase, 'play');
  return { g, run, fx, clock };
}

test('미니 부동산: 주사위 굴려 도시 도착 후 A로 매입하고, 상대가 밟으면 통행료를 낸다', () => {
  // rnd=0 → 주사위 [1,1]=2 → 2번 칸(제주, 220G)
  const { g, run, fx } = play(2, 0.0);
  g.input('p1', { type: 'button', b: 'A' });
  run(1100);
  assert.equal(g.roster[0].pos, 2);
  assert.equal(g.stage, 'decide');
  g.input('p1', { type: 'button', b: 'A' });
  assert.equal(g.owners[2].owner, 'p1');
  assert.equal(g.owners[2].level, 1);

  run(700);
  assert.equal(g.cur().id, 'p2');
  const p2CashBefore = g.roster[1].cash;
  g.input('p2', { type: 'button', b: 'A' });
  run(1100);
  assert.equal(g.roster[1].pos, 2);
  assert.ok(g.roster[1].cash < p2CashBefore, '통행료 지불');
  assert.ok(fx.some((m) => m.fx === 'toll' && m.player === 'p2' && m.by === 'p1'));
});
