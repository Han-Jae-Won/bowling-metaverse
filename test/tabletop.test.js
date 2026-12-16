'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { PARTY } = require('../src/party');
const { evaluateBest } = require('../src/party/poker');
const { isWinningHand, scoreMahjongWin, isTenpai } = require('../src/party/mahjong');
const { scoreDart, BOARD_R } = require('../src/party/darts');

function makeGame(kind) {
  let t = 1000;
  let seed = 7777;
  const random = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  const fx = [];
  const g = new PARTY[kind]({ now: () => t, emit: (m) => fx.push(m), random });
  return { g, fx, step: (ms = 50) => { t += ms; g.tick(); } };
}

test('카드·마작·볼링·다트 5종: 1인 시작 시 NPC 자동 투입 및 정상 스냅샷', () => {
  for (const kind of ['onecard', 'poker', 'mahjong', 'bowling', 'darts']) {
    const { g, step } = makeGame(kind);
    g.join('p1', '플레이어');
    assert.equal(g.start(), null, `${kind} solo start`);
    step(4000);
    assert.equal(g.phase, 'play', `${kind} enters play`);
    assert.ok(g.cards.length >= 2, `${kind} spawns NPC`);
    const snap = g.snapshot();
    assert.equal(snap.tableMode, kind);
  }
});

test('원카드: 공격 카드(2/A) 누적 및 마지막 카드 내면 즉시 승리', () => {
  const { g, step } = makeGame('onecard');
  g.join('p1', '카드왕');
  g.start();
  step(4000);
  const p1 = g.card('p1');
  g.discard = [{ s: 'S', r: '5' }];
  g.activeSuit = 'S';
  p1.hand = [{ s: 'S', r: '2' }, { s: 'H', r: 'K' }];
  p1.cursor = 0;
  g.turnIdx = 0;
  g.input('p1', { type: 'button', b: 'A' });
  assert.equal(g.attackStack, 2, '2 card adds +2 attack stack');

  // 마지막 1장 내면 승리
  g.turnIdx = 0;
  g.attackStack = 0;
  g.activeSuit = 'H';
  p1.hand = [{ s: 'H', r: '9' }];
  p1.cursor = 0;
  g.input('p1', { type: 'button', b: 'A' });
  assert.equal(g.phase, 'result', 'emptying hand wins onecard');
});

test('텍사스 홀덤 포커: 7장 최강 5장 족보 판정(풀하우스 > 플러시 > 스트레이트 > 원페어)', () => {
  const fh = evaluateBest([
    { s: 'S', v: 14 }, { s: 'H', v: 14 }, { s: 'D', v: 14 },
    { s: 'C', v: 13 }, { s: 'S', v: 13 }, { s: 'H', v: 2 }, { s: 'D', v: 7 },
  ]);
  const fl = evaluateBest([
    { s: 'H', v: 14 }, { s: 'H', v: 11 }, { s: 'H', v: 9 },
    { s: 'H', v: 5 }, { s: 'H', v: 2 }, { s: 'S', v: 13 }, { s: 'D', v: 13 },
  ]);
  const st = evaluateBest([
    { s: 'S', v: 10 }, { s: 'H', v: 9 }, { s: 'D', v: 8 },
    { s: 'C', v: 7 }, { s: 'S', v: 6 }, { s: 'H', v: 2 }, { s: 'D', v: 2 },
  ]);
  assert.equal(fh.name, '풀하우스');
  assert.equal(fl.name, '플러시');
  assert.equal(st.name, '스트레이트');
  assert.ok(fh.score > fl.score && fl.score > st.score);
});

test('전통 마작: 4면자+1머리, 칠대자 화료 판정 및 역(청일색·탕야오·역패) 계산 + 쯔모 승리', () => {
  // 청일색 + 탕야오 (만수 2~8만)
  const chinitsu = ['2m','3m','4m', '3m','4m','5m', '5m','6m','7m', '6m','7m','8m', '4m','4m'];
  const win1 = scoreMahjongWin(chinitsu, { tsumo: true, riichi: true });
  assert.ok(win1 && win1.han >= 8 && win1.pts === 12000, 'chinitsu + tanyao + riichi + tsumo');

  // 칠대자 (7쌍)
  const chiitoi = ['1m','1m','9m','9m','2p','2p','8p','8p','3s','3s','5z','5z','7z','7z'];
  assert.equal(isWinningHand(chiitoi).form, 'chiitoi');
  const win2 = scoreMahjongWin(chiitoi);
  assert.ok(win2 && win2.yaku.some((y) => y.includes('칠대자')));

  // 텐파이 확인 (13장 -> 1m 오면 화료)
  assert.equal(isTenpai(['1m','2m','3m','4m','5m','6m','7m','8m','9m','5z','5z','5z','7z']), true);

  // 실제 게임 내 쯔모 선언
  const { g, step } = makeGame('mahjong');
  g.join('p1', '작사');
  g.start();
  step(4000);
  const p1 = g.card('p1');
  g.turnIdx = 0;
  p1.hand = [...chinitsu];
  const before = p1.score;
  g.input('p1', { type: 'button', b: 'B' });
  assert.ok(p1.score > before, 'tsumo declaration awards points');
});

test('볼링 스트라이크/스페어 점수 계산 및 다트 불스아이·트리플20·더블 판정', () => {
  const { g } = makeGame('bowling');
  // 스트라이크(10) + 스페어(7,3) + 5,2 = (10+7+3) + (10+5) + 7 = 42
  assert.equal(g.calcBowlingScore([10, 7, 3, 5, 2]), 42);

  // 다트 정밀 섹터 판정
  assert.equal(scoreDart(0, 0).pts, 50, 'center is bullseye 50');
  assert.equal(scoreDart(0, BOARD_R * 0.12).pts, 25, 'outer bull is 25');
  assert.equal(scoreDart(0, BOARD_R * 0.60).pts, 60, 'top triple ring is T20 = 60');
  assert.equal(scoreDart(0, BOARD_R * 0.95).pts, 40, 'top double ring is D20 = 40');
  assert.equal(scoreDart(BOARD_R * 1.2, 0).pts, 0, 'outside board is miss');
});
