const test = require('node:test');
const assert = require('node:assert');
const { PARTY } = require('../src/party');
const W = require('../public/snake-world.js');
const R = W.RULES;

function play(n = 2) {
  const clock = { t: 1000 };
  const fx = [];
  const g = new PARTY.snake({ emit: (m) => fx.push(m), now: () => clock.t, random: () => 0.37 });
  const run = (ms, step = 50) => { for (let i = 0; i < ms; i += step) { clock.t += step; g.tick(); } };
  for (let i = 0; i < n; i++) g.join(`p${i + 1}`, `뱀${i + 1}`);
  assert.equal(g.start(), null);
  run(3000);
  assert.equal(g.phase, 'play');
  return { g, run, fx, clock };
}
/** 뱀을 (x,z)에서 h 방향을 보게 일자로 놓는다 */
function lay(c, x, z, h, len = R.START_LEN) {
  c.h = h; c.seg = [];
  for (let i = 0; i < len; i++) c.seg.push({ x: x - Math.sin(h) * R.SPACING * i, z: z - Math.cos(h) * R.SPACING * i });
  c.ghostUntil = 0; c.alive = true; c.grow = 0;
}

test('뱀: 멈추지 않고 기어가고, 방향키 쪽으로 머리를 돌린다', () => {
  const { g, run } = play(1);
  const [a] = g.cards;
  g.foods = [];
  lay(a, -3, 8, Math.PI / 2); // 동쪽
  g.input('p1', { type: 'pad', x: 0, y: 1 }); // 위(북, -z)
  run(1000);
  assert.ok(Math.abs(Math.abs(a.h) - Math.PI) < 0.2, `북쪽을 봄 h=${a.h}`);
  assert.ok(a.seg[0].z < 7, '위로 갔다');
  assert.equal(a.seg.length, R.START_LEN);
});

test('뱀: 알을 먹으면 한 마디, 딱정벌레는 세 마디 길어진다', () => {
  const { g, run } = play(1);
  const [a] = g.cards;
  g.foods = [];
  lay(a, -6, 6.5, Math.PI / 2);
  g.foods.push({ id: 900, t: 'egg', x: -5.5, z: 6.5 }, { id: 901, t: 'beetle', x: -4.5, z: 6.5 });
  run(600);
  assert.equal(a.seg.length + a.grow, R.START_LEN + 4);
});

test('뱀: 다른 뱀 몸에 머리를 박으면 탈락하고 몸이 조각이 된다, 3초 뒤 다시 시작', () => {
  const { g, run, fx } = play(2);
  const [a, b] = g.cards;
  g.foods = [];
  lay(b, 2, 8, Math.PI / 2, 14);     // b는 동쪽으로 기어감(z=8 줄)
  lay(a, 0, 6.6, 0);                 // a는 남쪽으로 내려와 b 몸통에 박는다
  g.input('p2', { type: 'pad', x: 1, y: 0 });
  run(600);
  assert.equal(a.alive, false);
  assert.equal(b.kills, 1);
  assert.ok(g.foods.filter((f) => f.t === 'morsel').length >= 4);
  assert.ok(fx.some((m) => m.fx === 'die' && m.player === 'p1' && m.by === 'p2'));
  run(3100);
  assert.equal(a.alive, true);
});

test('뱀: 담에 박으면 탈락', () => {
  const { g, run } = play(1);
  const [a] = g.cards;
  lay(a, W.RADIUS - 1.5, 3, Math.PI / 2);
  run(800);
  assert.equal(a.alive, false);
});

test('뱀: 독에 맞으면 마비, 빨리 기면 몸이 줄고 조각을 남긴다', () => {
  const { g, run } = play(2);
  const [a, b] = g.cards;
  g.foods = [];
  lay(a, -2.5, 9, Math.PI / 2, 14);
  lay(b, -1, 11.5, Math.PI / 2 + 0.0001, 10); // b는 a 앞쪽 아래
  b.h = -Math.PI; // b가 위(북)를 보게 해서 a 쪽으로 쏜다
  b.seg = []; for (let i = 0; i < 10; i++) b.seg.push({ x: -4, z: 11 + R.SPACING * i });
  g.input('p2', { type: 'button', b: 'B' });
  run(250);
  assert.ok(a.stunUntil > 0, '마비');
  const len = b.seg.length;
  lay(b, -7, -6.2, Math.PI / 2, 14);
  g.input('p2', { type: 'pad', x: 0, y: 0 });
  g.input('p2', { type: 'button', b: 'A' });
  run(1200);
  assert.ok(b.alive, '살아 있음');
  assert.ok(b.seg.length < 14, `줄었다 ${b.seg.length} (전 ${len})`);
  assert.ok(g.foods.some((f) => f.t === 'morsel'));
});

test('뱀: 시간 종료 시 대기 중인 grow도 최종 점수에 포함되고 조각 먹이는 상한을 넘지 않는다', () => {
  const { g } = play(1);
  const [a] = g.cards;
  g.foods = [];
  for (let i = 0; i < 80; i++) g.spawnFood({ x: 3, z: 3 }, 'morsel');
  assert.ok(g.foods.filter((f) => f.t === 'morsel').length <= 60, 'morsel 상한 유지');
  a.grow = 3;
  const expected = a.seg.length + 3;
  g.onTimeUp();
  assert.equal(a.score, expected);
});
