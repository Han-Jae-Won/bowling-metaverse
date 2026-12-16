const test = require('node:test');
const assert = require('node:assert');
const { AlggagiGame } = require('../src/party/alggagi');

function play(n = 2) {
  const clock = { t: 1000 };
  const fx = [];
  const g = new AlggagiGame({ emit: (m) => fx.push(m), now: () => clock.t, random: () => 0.5 });
  const run = (ms, step = 50) => { for (let i = 0; i < ms; i += step) { clock.t += step; g.tick(); } };
  for (let i = 0; i < n; i++) g.join(`p${i + 1}`, `기사${i + 1}`);
  assert.equal(g.start(), null);
  run(3000);
  assert.equal(g.phase, 'play');
  return { g, run, fx, clock };
}

test('알까기: 1명 참가 시 AI 사범과 1:1 배치되고, B로 돌 변경·A 두 번으로 튕긴다', () => {
  const { g, run, fx } = play(1);
  assert.equal(g.roster.length, 2);
  assert.equal(g.roster[1].ai, true);
  assert.equal(g.turnOwner || g.currentOwner().id, 'p1');
  const firstId = g.selectedId;
  g.input('p1', { type: 'button', b: 'B' });
  assert.notEqual(g.selectedId, firstId, 'B로 다른 돌 선택');
  g.input('p1', { type: 'pad', x: 0, y: 1 }); // 북쪽 조준
  assert.ok(Math.abs(Math.abs(g.aim) - Math.PI) < 0.05);
  g.input('p1', { type: 'button', b: 'A' });
  assert.equal(g.stage, 'charge');
  run(400);
  g.input('p1', { type: 'button', b: 'A' });
  assert.equal(g.stage, 'moving');
  assert.ok(fx.some((m) => m.fx === 'flick' && m.player === 'p1'));
});

test('알까기: 상대 돌을 충돌시켜 보드 밖으로 떨어뜨리면 득점하고 마지막 생존자가 승리한다', () => {
  const { g, run, fx } = play(2);
  // 각자 1개씩만 남기고 정면 대치
  const s1 = g.stones.find((s) => s.owner === 'p1');
  const s2 = g.stones.find((s) => s.owner === 'p2');
  for (const s of g.stones) if (s !== s1 && s !== s2) s.alive = false;
  s1.x = 0; s1.z = 2.0; s1.vx = 0; s1.vz = 0;
  s2.x = 0; s2.z = -4.2; s2.vx = 0; s2.vz = 0;
  g.selectedId = s1.id;
  g.stage = 'aim';
  g.aim = Math.PI; // 북쪽(-z) 직선
  g.shoot(1.0, g.now());
  run(3000);
  assert.equal(s2.alive, false, '상대 돌 추락');
  assert.ok(fx.some((m) => m.fx === 'clack'));
  assert.ok(fx.some((m) => m.fx === 'fall' && m.player === 'p2'));
  assert.equal(g.phase, 'result');
  assert.ok(g.cards[0].score >= 3, '격추 1점 + 생존 보너스 2점');
});

test('알까기: 진행 중 플레이어가 나가면 로스터와 돌이 정리되고 다음 차례로 넘어간다', () => {
  const { g } = play(2);
  assert.equal(g.currentOwner().id, 'p1');
  g.leave('p1', true);
  assert.equal(g.roster.length, 1);
  assert.equal(g.currentOwner().id, 'p2', '나간 뒤 즉시 p2 차례로 이동');
  assert.equal(g.aliveStones('p1').length, 0, '나간 플레이어 돌 정리');
});
