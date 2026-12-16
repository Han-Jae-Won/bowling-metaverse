const test = require('node:test');
const assert = require('node:assert');
const { PARTY } = require('../src/party');
const W = require('../public/tank-world.js');

function make(rnd = 0.5) {
  const clock = { t: 1000 };
  const fx = [];
  const g = new PARTY.tank({ emit: (m) => fx.push(m), now: () => clock.t, random: () => rnd });
  const run = (ms, step = 50) => { for (let i = 0; i < ms; i += step) { clock.t += step; g.tick(); } };
  return { g, clock, fx, run };
}
function play(n = 2) {
  const ctx = make();
  for (let i = 0; i < n; i++) ctx.g.join(`p${i + 1}`, `탱크${i + 1}`);
  assert.equal(ctx.g.start(), null);
  ctx.run(3000);
  assert.equal(ctx.g.phase, 'play');
  return ctx;
}
/** 탱크를 빈 곳에 세운다 */
function place(c, x, z, h) { c.x = x; c.z = z; c.h = h; c.v = 0; c.invUntil = 0; }

test('탱크: 출발점이 서로 떨어져 있고, 방향키 쪽으로 돌아서 달린다', () => {
  const { g, run } = play(3);
  const [a, b, c] = g.cards;
  assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > 8 && Math.hypot(a.x - c.x, a.z - c.z) > 8);
  place(a, -15, -1, 0); // 아래(화면 쪽)를 보고 있음
  g.input('p1', { type: 'pad', x: 0, y: 1 }); // 위로 가라
  run(1500);
  assert.ok(Math.abs(Math.abs(a.h) - Math.PI) < 0.2, `위를 봄 h=${a.h}`);
  assert.ok(a.z < -3, `위로 갔다 z=${a.z}`);
});

test('탱크: 포탄이 맞으면 체력이 줄고 세 번이면 격파, 쏜 사람 +1, 3초 뒤 부활', () => {
  const { g, run, fx } = play(2);
  const [a, b] = g.cards;
  for (let i = 0; i < 3; i++) {
    place(a, -15, -1, 0); place(b, -15, 4, 0); // a가 b를 정면으로 본다(남쪽 +z)
    g.input('p1', { type: 'button', b: 'A' });
    run(700);
  }
  assert.equal(a.score, 1);
  assert.equal(b.alive, false);
  assert.ok(fx.some((m) => m.fx === 'kill' && m.player === 'p2' && m.by === 'p1'));
  run(3100);
  assert.equal(b.alive, true);
  assert.equal(b.hp, W.RULES.HP);
});

test('탱크: 포탄은 벽에 한 번 튕기고, 나무 상자는 부서진다', () => {
  const { g, run, fx } = play(1);
  const [a] = g.cards;
  place(a, -15, 0, Math.PI / 2); // 동쪽(+x) → 방벽(-6.5,0)
  g.input('p1', { type: 'button', b: 'A' });
  run(1000);
  assert.ok(fx.some((m) => m.fx === 'bounce'), '튕김');
  // 상자 #0 (-14.2,-9) 쪽으로 쏜다
  place(a, -14.2, -5.5, Math.PI); // 위(-z)
  run(700);
  g.input('p1', { type: 'button', b: 'A' });
  run(500);
  assert.equal(g.crates[0].alive, false);
  assert.ok(fx.some((m) => m.fx === 'crate' && m.id === 0));
});

test('탱크: 지뢰는 잠시 뒤 작동하고 밟으면 2 피해', () => {
  const { g, run } = play(2);
  const [a, b] = g.cards;
  place(a, 12, -8, 0); place(b, 15, 6, 0);
  g.input('p1', { type: 'button', b: 'B' });
  assert.equal(g.mines.length, 1);
  const m = g.mines[0];
  run(1300);
  place(b, m.x, m.z, 0);
  run(100);
  assert.equal(g.mines.length, 0);
  assert.equal(b.hp, W.RULES.HP - 2);
});

test('탱크: 어떤 출발점도 장애물과 겹치지 않는다', () => {
  for (const [x, z] of W.SPAWNS) {
    const p = W.resolve(x, z, W.RULES.TANK_R);
    assert.ok(Math.hypot(p.x - x, p.z - z) < 1e-6, `${x},${z}`);
  }
});
