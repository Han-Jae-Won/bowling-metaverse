const test = require('node:test');
const assert = require('node:assert');
const { YutGame } = require('../src/party/yut');
const W = require('../public/yut-world.js');

function play(n = 2, rnd = 0.2) {
  const clock = { t: 1000 };
  const fx = [];
  const g = new YutGame({ emit: (m) => fx.push(m), now: () => clock.t, random: () => rnd });
  const run = (ms, step = 50) => { for (let i = 0; i < ms; i += step) { clock.t += step; g.tick(); } };
  for (let i = 0; i < n; i++) g.join(`p${i + 1}`, `도령${i + 1}`);
  assert.equal(g.start(), null);
  run(3000);
  assert.equal(g.phase, 'play');
  return { g, run, fx, clock };
}

test('윷놀이: 지름길(5→21, 10→26, 23→28)과 빽도(-1) 경로가 정확하다', () => {
  assert.equal(W.traceMove(5, 3).to, 23, '북동 모서리에서 걸 → 중앙 방');
  assert.equal(W.traceMove(5, 4).to, 24, '북동 모서리에서 윷 → 중앙 통과 직진');
  assert.equal(W.traceMove(23, 3).to, 20, '중앙 방에서 걸 → 참먹이(20)');
  assert.equal(W.traceMove(23, 4).to, W.GOAL, '중앙 방에서 윷 → 완주');
  assert.equal(W.traceMove(10, 2).to, 27, '북서 모서리에서 개 → 27');
  assert.equal(W.traceMove(1, -1).to, 20, '1에서 빽도 → 참먹이(20)');
  assert.equal(W.traceMove(-1, -1), null, '대기 말은 빽도 불가');
});

test('윷놀이: 윷이 나오면 한 번 더 던지고, 상대 말을 잡으면 홈으로 보내고 추가 던지기', () => {
  // rnd=0.2 (<0.55) → sticks 모두 1 → 윷(4)
  const { g, run, fx } = play(2, 0.2);
  g.input('p1', { type: 'button', b: 'A' });
  assert.equal(g.lastRoll, 4, '윷(4)');
  assert.equal(g.throwsLeft, 1, '윷이라 한 번 더 던지기');
  run(1200);
  assert.equal(g.stage, 'throw');

  // 상대 말을 4번 칸에 두고 p1의 말 이동으로 잡기 검증
  const enemyPiece = g.pieces.find((p) => p.owner === 'p2');
  enemyPiece.pos = 4;
  g.throwsLeft = 0;
  g.rolls = [4];
  g.stage = 'select';
  g.input('p1', { type: 'button', b: 'A' });
  assert.equal(enemyPiece.pos, -1, '상대 말 잡혀서 대기석 복귀');
  assert.equal(g.throwsLeft, 1, '잡기 보너스 1회');
  assert.ok(fx.some((m) => m.fx === 'capture' && m.player === 'p1'));
});

test('윷놀이: 말 3개를 모두 완주시키면 즉시 승리한다', () => {
  const { g } = play(2, 0.2);
  const mine = g.pieces.filter((p) => p.owner === 'p1');
  mine[0].pos = W.GOAL;
  mine[1].pos = 20;
  mine[2].pos = 20; // 두 말이 참먹이에 업혀 있음
  g.throwsLeft = 0;
  g.rolls = [1];
  g.stage = 'select';
  g.doMove(0, g.now());
  assert.equal(g.phase, 'result');
  assert.equal(g.cards[0].score, 3);
});
