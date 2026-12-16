const test = require('node:test');
const assert = require('node:assert');
const { BomberGame } = require('../src/party/bomber');
const W = require('../public/bomber-world.js');

function play(n = 2) {
  const clock = { t: 1000 };
  const fx = [];
  const g = new BomberGame({ emit: (m) => fx.push(m), now: () => clock.t, random: () => 0.3 });
  const run = (ms, step = 50) => { for (let i = 0; i < ms; i += step) { clock.t += step; g.tick(); } };
  for (let i = 0; i < n; i++) g.join(`p${i + 1}`, `폭파범${i + 1}`);
  assert.equal(g.start(), null);
  run(3000);
  assert.equal(g.phase, 'play');
  return { g, run, fx, clock };
}

test('폭탄 대전: 폭탄 설치 후 폭발하면 십자 화염으로 상대를 격파하고 3초 뒤 부활한다', () => {
  const { g, run, fx } = play(2);
  const [a, b] = g.cards;
  a.invUntil = 0; b.invUntil = 0;
  // p1이 (1,1)에 폭탄을 놓고 멀리 피하고, p2를 (2,1)에 둠
  const p1Pos = W.toWorld(1, 1), p2Pos = W.toWorld(2, 1), safePos = W.toWorld(1, 3);
  a.x = p1Pos.x; a.z = p1Pos.z;
  b.x = p2Pos.x; b.z = p2Pos.z;
  g.input('p1', { type: 'button', b: 'A' });
  assert.equal(g.bombs.length, 1);
  a.x = safePos.x; a.z = safePos.z;
  run(2300);
  assert.equal(b.alive, false, '화염에 피격');
  assert.equal(a.score, 1, '격파 +1');
  assert.ok(fx.some((m) => m.fx === 'kill' && m.player === 'p2' && m.by === 'p1'));
  run(3100);
  assert.equal(b.alive, true, '3초 뒤 부활');
});
