const test = require('node:test');
const assert = require('node:assert');
const { IceGame } = require('../src/party/ice');
const W = require('../public/ice-world.js');

function play(n = 2) {
  const clock = { t: 1000 };
  const fx = [];
  const g = new IceGame({ emit: (m) => fx.push(m), now: () => clock.t, random: () => 0.4 });
  const run = (ms, step = 50) => { for (let i = 0; i < ms; i += step) { clock.t += step; g.tick(); } };
  for (let i = 0; i < n; i++) g.join(`p${i + 1}`, `펭귄${i + 1}`);
  assert.equal(g.start(), null);
  run(3000);
  assert.equal(g.phase, 'play');
  return { g, run, fx, clock };
}

test('빙산 얼음 깨기: 61개 육각 타일이 생성되고, 1명일 때 AI 펭귄 2마리가 투입된다', () => {
  assert.equal(W.TILES.length, 61);
  const { g } = play(1);
  assert.equal(g.bots.length, 2);
  assert.equal(g.snapshot().tiles.length, 61);
});

test('빙산 얼음 깨기: B로 앞쪽 얼음을 깨서 상대를 빠뜨리면 +3점, 물고기를 먹으면 득점, A로 점프한다', () => {
  const { g, run, fx } = play(2);
  const [a, b] = g.cards;
  // 보호 시간 지나도록 진행
  a.safeUntil = 0; b.safeUntil = 0;
  // 중앙 타일(q=0,r=0)과 그 앞 타일 찾기
  const center = W.TILES.find((t) => t.q === 0 && t.r === 0);
  const ahead = W.tileAt(center.x, center.z + W.RULES.STOMP_DIST);
  assert.ok(center && ahead && center.id !== ahead.id);

  a.x = center.x; a.z = center.z; a.h = 0; a.tileId = center.id; // 남쪽(+z) 바라봄
  b.x = ahead.x; b.z = ahead.z; b.tileId = ahead.id;
  g.input('p1', { type: 'button', b: 'B' });
  assert.equal(g.tiles[ahead.id].hp, 0, '앞쪽 타일 즉시 침몰');
  run(100);
  assert.equal(b.alive, false, '상대 펭귄 입수');
  assert.equal(a.score, W.RULES.KO_PTS, '빠뜨리기 +3점');
  assert.ok(fx.some((m) => m.fx === 'splash' && m.player === 'p2' && m.by === 'p1'));

  // A 점프 & 물고기 먹기
  g.fish.push({ id: 999, t: 'salmon', tileId: center.id, x: a.x, z: a.z });
  run(50);
  assert.equal(a.score, W.RULES.KO_PTS + 3, '황금 연어 +3점');

  g.input('p1', { type: 'button', b: 'A' });
  assert.ok(a.jumpUntil > g.now());
  assert.ok(fx.some((m) => m.fx === 'jump' && m.player === 'p1'));

  // 3초 뒤 b 부활
  run(3000);
  assert.equal(b.alive, true);
});
