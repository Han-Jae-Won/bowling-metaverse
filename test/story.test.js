'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { PARTY } = require('../src/party');

const STORY_KINDS = ['knight', 'space', 'heist', 'zombie', 'pirate', 'escape', 'wizard', 'cyber'];

function makeGame(kind) {
  let t = 1000;
  let seed = 1337;
  const random = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  const fx = [];
  const Cls = PARTY[kind];
  assert.ok(Cls, `${kind} should be registered in PARTY`);
  const g = new Cls({ now: () => t, emit: (m) => fx.push(m), random });
  return {
    g,
    fx,
    step: (ms = 50) => { t += ms; g.tick(); },
    advance: (ms) => { t += ms; },
  };
}

test('스토리 게임 8종: 1인 시작 시 NPC 동료 자동 투입 + 3장 스토리 구성 확인', () => {
  for (const kind of STORY_KINDS) {
    const { g, fx, step } = makeGame(kind);
    g.join('p1', '영웅');
    assert.equal(g.start(), null, `${kind} solo start`);
    step(4000); // countdown -> play
    assert.equal(g.phase, 'play', `${kind} enters play`);
    assert.equal(g.cards.length, 2, `${kind} spawns NPC ally when solo`);
    assert.equal(g.cards[1].bot, true, `${kind} second card is NPC bot`);
    assert.equal(g.chapter, 1);
    assert.equal(g.cfg.chapters.length, 3);
    assert.ok(fx.some((m) => m.fx === 'story' && m.chapter === 1), `${kind} emits chapter 1 story fx`);

    const snap = g.snapshot();
    assert.equal(snap.kind, kind);
    assert.equal(snap.chapter, 1);
    assert.equal(snap.totalChapters, 3);
    assert.ok(snap.storyTitle && snap.storyBanner);
    assert.ok(snap.buttons && snap.buttons.A && snap.buttons.B);
  }
});

test('스토리 게임 8종: A/B 고유 스킬 동작 및 1장 → 2장 → 3장 클리어 후 에필로그 승리', () => {
  for (const kind of STORY_KINDS) {
    const { g, fx, step, advance } = makeGame(kind);
    g.join('p1', '플레이어1');
    g.join('p2', '플레이어2');
    assert.equal(g.start(), null);
    step(4000);
    assert.equal(g.phase, 'play');

    // A / B 스킬 실행 확인
    const p1 = g.card('p1');
    g.input('p1', { type: 'button', b: 'A' });
    g.input('p1', { type: 'button', b: 'B' });
    assert.ok(p1.readyA > 0, `${kind} A skill triggers cooldown`);
    assert.ok(p1.readyB > 0, `${kind} B skill triggers cooldown`);

    // 1장 → 2장 → 3장 순차 클리어
    for (let chNum = 1; chNum <= 3; chNum++) {
      assert.equal(g.chapter, chNum, `${kind} should be on chapter ${chNum}`);
      const ch = g.chapterCfg();
      if (ch.type === 'defeat') {
        const goal = ch.goal || 6;
        for (let k = 0; k < goal; k++) {
          if (!g.enemies.length) g.spawnEnemy(ch.enemyKind || 'grunt', g.now());
          const e = g.enemies[0];
          g.damageEnemy(e, e.hp, p1, g.now());
          g.enemies = g.enemies.filter((x) => x.hp > 0);
        }
      } else if (ch.type === 'collect') {
        const goal = ch.goal || 6;
        for (let k = 0; k < goal && g.chapter === chNum && g.phase === 'play'; k++) {
          if (!g.items.length) g.spawnItem(false);
          p1.x = g.items[0].x;
          p1.z = g.items[0].z;
          step(40);
        }
      } else if (ch.type === 'escape') {
        assert.ok(g.exitZone, `${kind} escape chapter has exitZone`);
        p1.x = g.exitZone.x;
        p1.z = g.exitZone.z;
        step(40);
      } else if (ch.type === 'boss') {
        const boss = g.enemies.find((e) => e.boss);
        assert.ok(boss, `${kind} boss chapter spawns boss`);
        const snap = g.snapshot();
        assert.ok(snap.boss && snap.boss.hp === boss.hp, `${kind} snapshot includes boss HP`);
        g.damageEnemy(boss, boss.hp, p1, g.now());
      }
      if (g.chapter === chNum && g.phase === 'play') {
        advance(50);
        g.tick();
      }
    }

    assert.equal(g.phase, 'result', `${kind} finishes after chapter 3`);
    assert.ok(g.message && g.message.includes(g.cfg.epilogue), `${kind} shows epilogue in result message`);
    assert.ok(fx.filter((m) => m.fx === 'chapterClear').length === 2, `${kind} emits chapterClear twice`);
  }
});

test('knight 근접 검격 및 heist 연막탄 스턴·escape 점프 무적 동작 확인', () => {
  // Knight melee slash
  {
    const { g, step } = makeGame('knight');
    g.join('p1', '기사');
    g.start();
    step(4000);
    const p1 = g.card('p1');
    const e = g.enemies[0];
    p1.x = 0; p1.z = 0; p1.h = 0;
    e.x = 0; e.z = 1.5;
    const hpBefore = e.hp;
    g.input('p1', { type: 'button', b: 'A' });
    assert.ok(e.hp < hpBefore, 'knight melee damages enemy in front');
  }
  // Heist smoke stun
  {
    const { g, step } = makeGame('heist');
    g.join('p1', '괴도');
    g.start();
    step(4000);
    const p1 = g.card('p1');
    const e = g.enemies[0];
    p1.x = 0; p1.z = 0; p1.h = 0;
    e.x = 0; e.z = 2.0;
    g.input('p1', { type: 'button', b: 'A' });
    assert.ok(g.hazards.some((h) => h.kind === 'smoke'), 'heist spawns smoke cloud');
    assert.ok(e.stunUntil > g.now(), 'heist smoke stuns nearby guard');
  }
  // Escape jump invulnerability
  {
    const { g, step } = makeGame('escape');
    g.join('p1', '탐험가');
    g.start();
    step(4000);
    const p1 = g.card('p1');
    p1.invUntil = 0;
    g.input('p1', { type: 'button', b: 'A' });
    assert.ok(p1.jumpUntil > g.now(), 'escape A activates jump');
    assert.ok(p1.invUntil > g.now(), 'escape jump grants brief invulnerability');
  }
});
