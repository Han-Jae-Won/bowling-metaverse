const test = require('node:test');
const assert = require('node:assert');
const { BlokusGame } = require('../src/party/blokus');
const W = require('../public/blokus-world.js');

function play(n = 2) {
  const clock = { t: 1000 };
  const fx = [];
  const g = new BlokusGame({ emit: (m) => fx.push(m), now: () => clock.t, random: () => 0.3 });
  const run = (ms, step = 50) => { for (let i = 0; i < ms; i += step) { clock.t += step; g.tick(); } };
  for (let i = 0; i < n; i++) g.join(`p${i + 1}`, `빌더${i + 1}`);
  assert.equal(g.start(), null);
  run(3000);
  assert.equal(g.phase, 'play');
  return { g, run, fx, clock };
}

test('블로커스: 첫 블록은 모서리 칸을 포함해 배치되고, B로 회전·A로 내려놓는다', () => {
  const { g, fx } = play(2);
  const firstRot = g.rot;
  g.input('p1', { type: 'button', b: 'B' });
  assert.equal(g.rot, (firstRot + 1) % 4);
  // 원래 유효 위치로 복구해 놓기
  const v = W.findFirstValid(g.board, 0, g.roster[0].hand, true);
  g.curShapeIdx = g.roster[0].hand.indexOf(v.shapeId);
  g.rot = v.rot; g.cursor = { x: v.x, y: v.y };
  g.input('p1', { type: 'button', b: 'A' });
  assert.ok(g.countSlot(0) > 0, '블록 배치 성공');
  assert.equal(g.cur().id, 'p2', '다음 차례 이동');
  assert.ok(fx.some((m) => m.fx === 'place' && m.player === 'p1'));
});
