const test = require('node:test');
const assert = require('node:assert');
const { OthelloGame } = require('../src/party/othello');
const W = require('../public/othello-world.js');

function play(n = 2) {
  const clock = { t: 1000 };
  const fx = [];
  const g = new OthelloGame({ emit: (m) => fx.push(m), now: () => clock.t, random: () => 0.3 });
  const run = (ms, step = 50) => { for (let i = 0; i < ms; i += step) { clock.t += step; g.tick(); } };
  for (let i = 0; i < n; i++) g.join(`p${i + 1}`, `기사${i + 1}`);
  assert.equal(g.start(), null);
  run(3000);
  assert.equal(g.phase, 'play');
  return { g, run, fx, clock };
}

test('오델로: 초기 4돌 배치 후 유효 칸에 돌을 놓으면 상대 돌이 뒤집히고 차례가 넘어간다', () => {
  const { g, fx } = play(2);
  assert.equal(g.countSlot(0), 2);
  assert.equal(g.countSlot(1), 2);
  const moves = W.validMoves(g.board, 0);
  assert.equal(moves.length, 4);
  g.input('p1', { type: 'button', b: 'A' });
  assert.equal(g.countSlot(0), 4, '놓기 1 + 뒤집기 1 = 4돌');
  assert.equal(g.countSlot(1), 1);
  assert.equal(g.cur().id, 'p2');
  assert.ok(fx.some((m) => m.fx === 'flip' && m.player === 'p1'));
});
