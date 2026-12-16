'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const http = require('http');
const { ProfileStore, xpForLevel, tierOf } = require('../src/profile');
const { PARTY } = require('../src/party');
const { start } = require('../server');

test('프로필: XP 획득·레벨업 보너스·연승·레이팅 티어·일일 미션 정산 및 리더보드 정렬', () => {
  const store = new ProfileStore(null);
  const p1 = store.getOrCreate('u_hero', '챔피언');
  const p2 = store.getOrCreate('u_rival', '도전자');
  assert.equal(p1.level, 1);
  assert.equal(p1.coins, 120);
  assert.equal(tierOf(1000).id, 'bronze');
  assert.equal(tierOf(1250).id, 'gold');

  // 1판 승리 -> 미션 '1등 우승' 완료 + XP/코인/레이팅 증가 + 레벨업
  const r1 = store.settleMatch('racing', [
    { clientId: 'c1', profileId: 'u_hero', name: '챔피언', bot: false },
    { clientId: 'c2', profileId: 'u_rival', name: '도전자', bot: false },
  ]);
  assert.ok(r1.c1.gainXp >= 170, '1st place + win1 mission XP');
  assert.equal(r1.c1.leveledUp, true, 'levels up from Lv.1 to Lv.2+');
  assert.ok(r1.c1.rating > 1000 && r1.c2.rating < 1000);
  assert.equal(p1.streak, 1);

  // 2판째 다른 게임으로 승리 -> '서로 다른 게임 2종' 미션 완료 + 2연승 보너스
  const r2 = store.settleMatch('mahjong', [
    { clientId: 'c1', profileId: 'u_hero', name: '챔피언', bot: false },
    { clientId: 'c2', profileId: 'u_rival', name: '도전자', bot: false },
  ]);
  assert.equal(p1.streak, 2);
  assert.ok(r2.c1.missionDone.some((m) => m.includes('2종')));

  const lb = store.leaderboard(10);
  assert.equal(lb[0].id, 'u_hero');
  assert.equal(lb[0].rank, 1);
  assert.equal(lb[1].id, 'u_rival');
  assert.ok(xpForLevel(2) > xpForLevel(1));
});

test('꾸미기 상점: 코인 구매 · 레벨 제한 · 장착 및 3D 코스메틱 해석', () => {
  const store = new ProfileStore(null);
  const p = store.getOrCreate('u_style', '패셔니스타');

  // Lv.1에서 Lv.2 전용 왕관 구매 시도 -> 레벨 부족 거절
  const locked = store.buy('u_style', 'hat', 'crown');
  assert.equal(locked.ok, false);

  // Lv.1 가능 실크햇 (80코인) 구매 & 자동 장착
  const bought = store.buy('u_style', 'hat', 'tophat');
  assert.equal(bought.ok, true);
  assert.equal(bought.profile.coins, 40);
  assert.equal(bought.profile.resolvedCosmetics.hat, 'tophat');

  // 코인 부족 시 구매 거절
  const poor = store.buy('u_style', 'aura', 'gold');
  assert.equal(poor.ok, false);

  // 레벨·코인 지급 후 왕관 구매 & 장착
  p.level = 3;
  p.coins = 300;
  const crown = store.buy('u_style', 'hat', 'crown');
  assert.equal(crown.ok, true);
  assert.equal(crown.profile.resolvedCosmetics.hat, 'crown');
});

test('서버 HTTP API: /api/profile, /api/profile/buy, /api/leaderboard 동작', async () => {
  const srv = await start({ port: 0, httpsPort: 0, quiet: true, profileFile: null });
  const base = `http://127.0.0.1:${srv.httpPort}`;
  try {
    const reqJson = (method, p, body) => new Promise((res, rej) => {
      const data = body ? JSON.stringify(body) : null;
      const req = http.request(base + p, {
        method,
        headers: data ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) } : {},
      }, (r) => {
        let buf = '';
        r.on('data', (c) => { buf += c; });
        r.on('end', () => res({ status: r.statusCode, json: JSON.parse(buf) }));
      });
      req.on('error', rej);
      if (data) req.write(data);
      req.end();
    });

    const g1 = await reqJson('GET', '/api/profile?id=u_api1&name=API유저');
    assert.equal(g1.status, 200);
    assert.equal(g1.json.profile.name, 'API유저');
    assert.ok(g1.json.catalog.hat.length >= 6);

    const b1 = await reqJson('POST', '/api/profile/buy', { id: 'u_api1', slot: 'color', itemId: 'cyber' });
    assert.equal(b1.status, 200);
    assert.equal(b1.json.profile.resolvedCosmetics.color, '#22d3ee');

    const lb = await reqJson('GET', '/api/leaderboard');
    assert.equal(lb.status, 200);
    assert.ok(lb.json.leaderboard.some((r) => r.id === 'u_api1'));
  } finally {
    await srv.close();
  }
});

test('전체 46종 게임: 종료(result) → 보상 정산 → 한 판 더(start) → 대기실(newGame) 무멈춤 전환', () => {
  const store = new ProfileStore(null);
  for (const [kind, Cls] of Object.entries(PARTY)) {
    let t = 1000;
    const g = new Cls({ now: () => t, emit: () => {}, random: () => 0.42 });
    g.join('p1', '테스터', { profileId: 'u_all46', level: 2, tier: tierOf(1100), cosmetics: { hat: 'crown', aura: 'gold', color: '#38bdf8' } });
    assert.equal(g.start(), null, `${kind} start`);
    t += 4000; g.tick();
    assert.equal(g.phase, 'play', `${kind} play`);
    g.finish('경기 종료!');
    g.matchRewards = store.settleMatch(kind, g.ranked());
    const snapEnd = g.snapshot();
    assert.equal(snapEnd.phase, 'result', `${kind} result snapshot`);
    assert.ok(snapEnd.matchRewards && snapEnd.matchRewards.p1, `${kind} includes matchRewards`);
    // 한 판 더
    assert.equal(g.start(), null, `${kind} rematch start`);
    t += 4000; g.tick();
    assert.equal(g.phase, 'play', `${kind} rematch play`);
    // 대기실로 복귀
    g.newGame();
    assert.equal(g.phase, 'lobby', `${kind} back to lobby`);
    assert.ok(g.snapshot(), `${kind} lobby snapshot`);
  }
});
