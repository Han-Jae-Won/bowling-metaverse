const test = require('node:test');
const assert = require('node:assert');
const { TreasureGame } = require('../src/party/treasure');

function play(n = 2) {
  const clock = { t: 1000 };
  const fx = [];
  const g = new TreasureGame({ emit: (m) => fx.push(m), now: () => clock.t, random: () => 0.4 });
  const run = (ms, step = 50) => { for (let i = 0; i < ms; i += step) { clock.t += step; g.tick(); } };
  for (let i = 0; i < n; i++) g.join(`p${i + 1}`, `탐험가${i + 1}`);
  assert.equal(g.start(), null);
  run(3000);
  assert.equal(g.phase, 'play');
  return { g, run, fx, clock };
}

test('보물섬 치킨게임: 1명 시 AI 2명 투입, 캠프 귀환(B)으로 보석을 안전하게 보관한다', () => {
  const { g } = play(1);
  assert.equal(g.bots.length, 2);
  g.cards[0].bag = 8;
  g.cards[0].inCave = true;
  g.enterChoose(g.now());
  g.input('p1', { type: 'button', b: 'B' });
  assert.equal(g.cards[0].inCave, false);
  assert.ok(g.cards[0].score >= 8, '주머니 보석 캠프 보관');
});

test('보물섬 치킨게임: 같은 함정이 2번 나오면 동굴 안 탐험가 주머니가 0이 된다', () => {
  const { g } = play(2);
  g.cards[0].bag = 12; g.cards[0].inCave = true;
  g.cards[1].bag = 5; g.cards[1].inCave = false;
  g.path = [{ id: 1, kind: 'hazard', key: 'lava', label: '용암 분출', icon: '🌋', rem: 0 }];
  g.deck = [{ kind: 'hazard', key: 'lava', label: '용암 분출', icon: '🌋' }];
  g.flipNext(g.now());
  assert.equal(g.cards[0].bag, 0, '동굴에 남은 플레이어는 보석 상실');
  assert.equal(g.stage, 'roundEnd');
});
