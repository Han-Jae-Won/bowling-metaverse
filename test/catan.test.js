const test = require('node:test');
const assert = require('node:assert');
const { CatanGame } = require('../src/party/catan');
const W = require('../public/catan-world.js');

function play(n = 2) {
  const clock = { t: 1000 };
  const fx = [];
  const g = new CatanGame({ emit: (m) => fx.push(m), now: () => clock.t, random: () => 0.4 });
  const run = (ms, step = 50) => { for (let i = 0; i < ms; i += step) { clock.t += step; g.tick(); } };
  for (let i = 0; i < n; i++) g.join(`p${i + 1}`, `개척자${i + 1}`);
  assert.equal(g.start(), null);
  run(3000);
  assert.equal(g.phase, 'play');
  return { g, run, fx, clock };
}

test('헥스 섬 개척: 19개 타일이 생성되고, 주사위 수확 후 자원으로 인접 섬에 마을을 건설한다', () => {
  assert.equal(W.TILES.length, 19);
  const { g, run, fx } = play(2);
  g.roster[0].res = 3;
  g.input('p1', { type: 'button', b: 'A' });
  run(1000);
  assert.equal(g.stage, 'build');
  g.input('p1', { type: 'button', b: 'A' });
  assert.equal(g.roster[0].pts, 2, '초기 1점 + 마을 건설 1점 = 2점');
  assert.ok(fx.some((m) => m.fx === 'build' && m.player === 'p1'));
});
