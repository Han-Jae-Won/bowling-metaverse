'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { PARTY } = require('../src/party');

const NEW_20 = [
  'racing', 'soccer', 'hockey', 'golf', 'sumo', 'volley',
  'rhythm', 'cooking', 'fishing', 'farm', 'delivery',
  'dodgeball', 'fall', 'tag', 'paint', 'king',
  'defense', 'breakout', 'pinball', 'memory',
];

function makeGame(kind) {
  let t = 1000;
  let seed = 4242;
  const random = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  const fx = [];
  const Cls = PARTY[kind];
  assert.ok(Cls, `${kind} registered in PARTY`);
  const g = new Cls({ now: () => t, emit: (m) => fx.push(m), random });
  return {
    g, fx,
    step: (ms = 50) => { t += ms; g.tick(); },
    run: (ticks, ms = 50) => { for (let i = 0; i < ticks; i++) { t += ms; g.tick(); } },
  };
}

test('신규 20종 장르 게임: 1인 시작 시 NPC 자동 합류 + 정상 스냅샷 + A/B 입력 동작', () => {
  for (const kind of NEW_20) {
    const { g, step, run } = makeGame(kind);
    g.join('p1', '테스터');
    assert.equal(g.start(), null, `${kind} solo start`);
    step(4000);
    assert.equal(g.phase, 'play', `${kind} enters play`);
    assert.ok(g.cards.length >= 2, `${kind} spawns NPC opponents/allies`);
    assert.ok(g.cards.some((c) => c.bot), `${kind} has at least one bot`);

    g.input('p1', { type: 'pad', x: 0.7, y: 0.7 });
    g.input('p1', { type: 'button', b: 'A' });
    g.input('p1', { type: 'button', b: 'B' });
    run(10, 50);

    const snap = g.snapshot();
    assert.equal(snap.kind, kind);
    assert.ok(snap.genreMode, `${kind} snapshot includes genreMode`);
    assert.ok(snap.buttons && snap.buttons.A && snap.buttons.B);
  }
});

test('스포츠·레이싱: 풋살 골 득점, 미니골프 홀인, 스모 링아웃 동작 확인', () => {
  // Soccer goal
  {
    const { g, step } = makeGame('soccer');
    g.join('p1', '손');
    g.start();
    step(4000);
    g.ball.x = 12.2; g.ball.z = 0; g.ball.vx = 5;
    step(50);
    assert.equal(g.teamScore[0], 1, 'soccer team 0 scores on right goal');
  }
  // Golf hole-in
  {
    const { g, step } = makeGame('golf');
    g.join('p1', '타이거');
    g.start();
    step(4000);
    const p1 = g.card('p1');
    p1.x = g.holePos.x; p1.z = g.holePos.z; p1.vx = 0; p1.vz = 0;
    step(50);
    assert.equal(p1.holeDone, true, 'golf marks player holeDone');
    assert.ok(p1.score > 0, 'golf awards hole score');
  }
  // Sumo ring-out
  {
    const { g, step } = makeGame('sumo');
    g.join('p1', '천하장사');
    g.start();
    step(4000);
    const bot = g.cards.find((c) => c.bot);
    bot.lastHitBy = 'p1';
    bot.x = 12; bot.z = 0;
    step(50);
    assert.equal(bot.alive, false, 'sumo rings out opponent');
    assert.equal(g.card('p1').score, 3, 'sumo awards +3 for ring-out');
  }
});

test('시뮬레이션: 리듬 PERFECT 판정, 요리 조리→서빙, 낚시 입질→챔질, 농장 심기→수확, 택배 배송', () => {
  // Rhythm
  {
    const { g, step } = makeGame('rhythm');
    g.join('p1', 'DJ');
    g.start();
    step(4000);
    const p1 = g.card('p1');
    p1.x = -4.5;
    g.notes.push({ id: 999, lane: 0, z: 7.5, hitBy: [] });
    g.input('p1', { type: 'button', b: 'A' });
    assert.ok(p1.score >= 3 && p1.combo === 1, 'rhythm PERFECT hit');
  }
  // Cooking full loop
  {
    const { g, step } = makeGame('cooking');
    g.join('p1', '셰프');
    g.start();
    step(4000);
    const p1 = g.card('p1');
    const ing = g.stations.find((s) => s.kind === 'ingredient');
    const stove = g.stations.find((s) => s.kind === 'stove');
    const serve = g.stations.find((s) => s.kind === 'serve');
    p1.x = ing.x; p1.z = ing.z;
    g.input('p1', { type: 'button', b: 'A' });
    assert.equal(p1.carrying, 'raw');
    step(350);
    p1.x = stove.x; p1.z = stove.z;
    g.input('p1', { type: 'button', b: 'A' });
    assert.equal(stove.item, 'cooking');
    step(2200);
    assert.equal(stove.item, 'ready');
    g.input('p1', { type: 'button', b: 'A' });
    assert.equal(p1.carrying, 'dish');
    step(350);
    p1.x = serve.x; p1.z = serve.z;
    g.input('p1', { type: 'button', b: 'A' });
    assert.equal(p1.score, 10, 'cooking serve awards +10');
  }
  // Fishing
  {
    const { g, step } = makeGame('fishing');
    g.join('p1', '강태공');
    g.start();
    step(4000);
    const p1 = g.card('p1');
    g.input('p1', { type: 'button', b: 'A' });
    assert.equal(p1.fishState, 'cast');
    p1.fishAt = g.now();
    step(50);
    assert.equal(p1.fishState, 'bite');
    step(300);
    g.input('p1', { type: 'button', b: 'A' });
    assert.ok(p1.score >= 5, 'fishing catch awards score');
  }
  // Farm
  {
    const { g, step } = makeGame('farm');
    g.join('p1', '농부');
    g.start();
    step(4000);
    const p1 = g.card('p1');
    const plot = g.plots[0];
    p1.x = plot.x; p1.z = plot.z;
    g.input('p1', { type: 'button', b: 'A' });
    assert.equal(plot.stage, 1);
    step(2800);
    assert.equal(plot.stage, 3);
    g.input('p1', { type: 'button', b: 'A' });
    assert.ok(p1.score >= 4, 'farm harvest awards score');
  }
  // Delivery
  {
    const { g, step } = makeGame('delivery');
    g.join('p1', '파일럿');
    g.start();
    step(4000);
    const p1 = g.card('p1');
    const depot = g.stations.find((s) => s.kind === 'depot');
    const drop = g.stations.find((s) => s.kind === 'drop');
    p1.x = depot.x; p1.z = depot.z;
    g.input('p1', { type: 'button', b: 'A' });
    assert.equal(p1.carrying, 'box');
    step(350);
    p1.x = drop.x; p1.z = drop.z;
    g.input('p1', { type: 'button', b: 'A' });
    assert.equal(p1.score, 10, 'delivery drop awards +10');
  }
});

test('서바이벌 & 클래식: 페인트 칠하기, 타워 디펜스 포탑, 벽돌 깨기, 기억 서바이벌 판정', () => {
  // Paint
  {
    const { g, step } = makeGame('paint');
    g.join('p1', '화가');
    g.start();
    step(4000);
    g.input('p1', { type: 'button', b: 'B' });
    step(50);
    assert.ok(g.card('p1').score >= 5, 'paint bomb colors multiple tiles');
  }
  // Defense
  {
    const { g, step } = makeGame('defense');
    g.join('p1', '수호자');
    g.start();
    step(4000);
    const before = g.turrets.length;
    g.input('p1', { type: 'button', b: 'A' });
    assert.equal(g.turrets.length, before + 1, 'defense builds turret for 20G');
  }
  // Memory
  {
    const { g, step } = makeGame('memory');
    g.join('p1', '천재');
    g.start();
    step(4000);
    assert.equal(g.memPhase, 'show');
    const safeIdx = g.memSafe.findIndex((v) => v);
    const p1 = g.card('p1');
    p1.x = (safeIdx % 4) * 3.6 - 5.4;
    p1.z = Math.floor(safeIdx / 4) * 3.6 - 5.4;
    step(2500); // -> run
    assert.equal(g.memPhase, 'run');
    step(3700); // -> drop
    assert.equal(g.memPhase, 'drop');
    assert.equal(p1.alive, true, 'memory player on safe tile survives');
    assert.ok(p1.score > 0, 'memory awards survival score');
  }
});

test('신규 재미 기믹: 스모 거대화 주먹밥, 타워 디펜스 포탑 업그레이드, 핀볼 잭팟 타겟, 낚시 물고기 군집', () => {
  // Sumo giant riceball
  {
    const { g, step } = makeGame('sumo');
    g.join('p1', '장사');
    g.start();
    step(4000);
    const p1 = g.card('p1');
    g.pickups.push({ id: 99, kind: 'rice', x: p1.x, z: p1.z });
    step(50);
    assert.ok(p1.giantUntil > g.now(), 'sumo riceball activates giant mode');
  }
  // Defense turret upgrade Lv.1 -> Lv.2
  {
    const { g, step } = makeGame('defense');
    g.join('p1', '엔지니어');
    g.start();
    step(4000);
    const p1 = g.card('p1');
    p1.gold = 60;
    g.input('p1', { type: 'button', b: 'A' });
    assert.equal(g.turrets[0].lv, 1);
    step(800);
    g.input('p1', { type: 'button', b: 'A' });
    assert.equal(g.turrets[0].lv, 2, 'defense upgrades nearby turret to Lv.2');
  }
  // Pinball 3-target jackpot
  {
    const { g, step } = makeGame('pinball');
    g.join('p1', '잭팟');
    g.start();
    step(4000);
    const p1 = g.card('p1');
    const b = g.balls[0];
    b.last = 'p1';
    for (const tg of g.targets) {
      b.x = tg.x; b.z = tg.z;
      step(40);
    }
    assert.ok(p1.score >= 48, 'pinball awards 3 targets + 30pt cosmic jackpot');
  }
  // Fishing visible fish pool
  {
    const { g, step } = makeGame('fishing');
    g.join('p1', '어부');
    g.start();
    step(4000);
    assert.ok(g.fishPool.length >= 4, 'fishing spawns visible swimming fish');
  }
});
