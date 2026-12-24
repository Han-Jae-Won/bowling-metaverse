'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { RoomManager } = require('../src/rooms');
const { POOL, POINTS } = require('../src/party-mode');
const { PARTY } = require('../src/party');
const { ProfileStore } = require('../src/profile');

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, what, ms = 4000) {
  const end = Date.now() + ms;
  while (Date.now() < end) { const v = fn(); if (v) return v; await wait(5); }
  assert.fail(`기다렸지만 안 됨: ${what}`);
}

/** 소켓 흉내: 서버가 보낸 메시지를 모아 둔다 */
function connect(mgr, hello) {
  const h = {};
  const ws = { readyState: 1, on: (e, f) => { h[e] = f; }, got: [], send(s) { this.got.push(JSON.parse(s)); }, terminate() {}, ping() {} };
  mgr.connect(ws);
  const c = {
    ws,
    send: (m) => h.message(JSON.stringify(m)),
    drop: () => h.close(),
    last: (type) => ws.got.filter((m) => m.type === type).at(-1),
    all: (type) => ws.got.filter((m) => m.type === type),
  };
  c.send({ type: 'hello', ...hello });
  return c;
}
const FAST = { vote: 400, voted: 10, picked: 10, ready: 60000, result: 15, standings: 15 };

test('파티 모드: 한 번 들어온 휴대폰으로 5판을 이어 하고 합산 점수로 끝난다', async () => {
  const mgr = new RoomManager({ partyOpts: { times: FAST } });
  let tv = connect(mgr, { role: 'viewer', game: 'party' });
  const code = tv.last('welcome').room;
  const a = connect(mgr, { role: 'controller', room: code, name: '가' });
  const b = connect(mgr, { role: 'controller', room: code, name: '나' });
  const idA = a.last('welcome').id;
  const room = mgr.rooms.get(code);
  a.send({ type: 'start' });
  const seen = new Set();
  for (let r = 1; r <= 5; r++) {
    const p = a.last('party').party;
    assert.equal(p.stage, 'vote');
    assert.equal(p.options.length, 4);
    const kind = p.options[1].kind;
    a.send({ type: 'vote', kind: 'nope' }); // 없는 게임은 무시
    a.send({ type: 'vote', kind }); b.send({ type: 'vote', kind });
    const go = await until(() => tv.all('goto').at(-1), '게임 화면 이동');
    assert.equal(go.kind, kind, '표를 받은 게임');
    assert.ok(!seen.has(kind), '했던 게임은 다시 안 나온다');
    seen.add(kind);
    // 화면이 새 페이지로 옮겨 가며 끊겼다 다시 들어온다
    tv.drop();
    tv = connect(mgr, { role: 'viewer', room: code, game: kind });
    assert.equal(tv.last('welcome').kind, kind);
    assert.equal(room.game.cards.length, 2, '휴대폰은 그대로 참가해 있다');
    assert.ok(room.game.card(idA));
    a.send({ type: 'start' });
    assert.equal(room.game.phase, 'countdown');
    room.game.phase = 'play';
    room.game.rankValue = (c) => (c.name === '가' ? 5 : 3);
    room.game.finish('끝');
    await until(() => ['vote', 'final'].includes(a.last('party').party.stage), '다음 단계');
  }
  const end = a.last('party').party;
  assert.equal(end.stage, 'final');
  assert.deepEqual(end.totals.map((t) => [t.name, t.pts, t.rank]), [['가', POINTS[0] * 5, 1], ['나', POINTS[1] * 5, 2]]);
  a.send({ type: 'start' });
  assert.equal(a.last('party').party.stage, 'vote');
  assert.equal(a.last('party').party.totals.length, 0, '새 파티는 0점부터');
  mgr.closeAll();
});

test('파티 모드: 동점은 같은 등수, NPC는 등수에서 빼고, 건너뛰면 점수 없이 다시 투표', async () => {
  const mgr = new RoomManager({ partyOpts: { times: FAST } });
  const tv = connect(mgr, { role: 'viewer', game: 'party' });
  const code = tv.last('welcome').room;
  const pads = ['가', '나', '다'].map((name) => connect(mgr, { role: 'controller', room: code, name }));
  pads[0].send({ type: 'start' });
  await until(() => tv.last('goto'), '아무도 투표 안 해도 시간이 되면 진행');
  tv.send({ type: 'newGame' });
  assert.equal(tv.last('party').party.stage, 'vote');
  assert.equal(tv.last('party').party.round, 0);
  const n = tv.all('goto').length;
  await until(() => tv.all('goto').length > n, '두 번째 게임');
  const { game } = mgr.rooms.get(code);
  pads[0].send({ type: 'start' });
  game.phase = 'play';
  game.addBot('🤖');
  game.rankValue = (c) => (c.bot ? 99 : c.name === '다' ? 1 : 7);
  game.finish('끝');
  const st = await until(() => tv.all('party').find((m) => m.party.stage === 'standings'), '합산 순위');
  assert.deepEqual(st.party.totals.map((t) => [t.name, t.pts]), [['가', 10], ['나', 10], ['다', 5]]);
  mgr.closeAll();
});

test('파티 투표 목록의 게임은 모두 있고 화면 파일과 그림도 있다', () => {
  const fs = require('fs'), path = require('path');
  for (const g of POOL) {
    assert.ok(PARTY[g.kind], g.kind);
    for (const f of [`${g.kind}.html`, `thumbs/${g.kind}.jpg`]) assert.ok(fs.existsSync(path.join(__dirname, '../public', f)), f);
  }
});

test('손패는 본인 휴대폰에만 간다(포커·원카드·마작)', async () => {
  for (const kind of ['poker', 'onecard', 'mahjong']) {
    const mgr = new RoomManager();
    const tv = connect(mgr, { role: 'viewer', game: kind });
    const code = tv.last('welcome').room;
    const a = connect(mgr, { role: 'controller', room: code, name: '가' });
    const b = connect(mgr, { role: 'controller', room: code, name: '나' });
    const room = mgr.rooms.get(code);
    a.send({ type: 'start' });
    room.game.countdownTo = 0;
    const pa = await until(() => a.last('private')?.data, `${kind} 내 패`);
    const pb = await until(() => b.last('private')?.data, `${kind} 상대 패`);
    const hand = (id) => { const c = room.game.card(id); return c.hole || c.hand; };
    assert.deepEqual(pa.hand, hand(a.last('welcome').id));
    assert.deepEqual(pb.hand, hand(b.last('welcome').id));
    assert.equal(tv.all('private').length, 0, '큰 화면에는 안 간다');
    // 모두가 받는 상태에는 손패가 한 장도 없어야 한다
    const pub = a.last('game').game;
    assert.equal(pub.viewHand ?? pub.viewHole ?? null, null);
    for (const p of pub.players) { assert.equal(p.hand ?? null, null); assert.equal(p.hole ?? null, null); }
    mgr.closeAll();
  }
});

test('원카드·마작·포커: 휴대폰 터치로 내기', () => {
  const mk = (kind) => {
    let t = 1000;
    const g = new PARTY[kind]({ now: () => t, random: () => 0.37 });
    g.join('p1', '가'); g.join('p2', '나');
    g.start(); t += 4000; g.tick();
    return g;
  };
  const o = mk('onecard');
  const me = o.card('p1');
  o.discard = [{ s: 'S', r: '5' }]; o.activeSuit = 'S'; o.attackStack = 0; o.turnIdx = 0;
  me.hand = [{ s: 'H', r: '9' }, { s: 'D', r: '7' }, { s: 'S', r: '3' }];
  o.input('p2', { type: 'act', a: 'play', i: 0, k: 'H9' });
  assert.equal(me.hand.length, 3, '남의 차례에는 못 낸다');
  o.input('p1', { type: 'act', a: 'play', i: 0, k: 'H9' });
  o.input('p1', { type: 'act', a: 'play', i: 1, k: 'S3' });
  assert.equal(me.hand.length, 3, '못 내는 카드, 번호와 다른 카드는 무시');
  o.input('p1', { type: 'act', a: 'play', i: 1, k: 'D7', suit: 'C' });
  assert.equal(me.hand.length, 2);
  assert.equal(o.activeSuit, 'C', '7은 고른 문양으로');

  const m = mk('mahjong');
  const mj = m.card('p1');
  m.turnIdx = 0;
  mj.hand = ['1m', '2m', '3m', '4m', '5m', '6m', '7m', '8m', '9m', '5z', '5z', '5z', '7z', '9p'];
  assert.deepEqual(m.secret(mj).riichiIdx, [12, 13]);
  m.input('p1', { type: 'act', a: 'riichi', i: 0, k: '1m' });
  assert.equal(mj.riichi, false);
  m.input('p1', { type: 'act', a: 'riichi', i: 13, k: '9p' });
  assert.equal(mj.riichi, true);
  assert.equal(mj.discards.at(-1), '9p');

  const p = mk('poker');
  const pot = p.pot;
  p.input('p1', { type: 'act', a: 'raise' });
  assert.equal(p.pot, pot + 40);
  p.input('p2', { type: 'act', a: 'fold' });
  assert.equal(p.card('p2').folded, true);
});

// ---------- 너구리 도둑 찾기 ----------
function thiefGame(n = 4) {
  const clock = { t: 1000 };
  const fx = [];
  const g = new PARTY.thief({ now: () => clock.t, random: () => 0.3, emit: (m) => fx.push(m) });
  for (let i = 1; i <= n; i++) g.join(`p${i}`, `너${i}`);
  const run = (ms, step = 50) => { for (let i = 0; i < ms; i += step) { clock.t += step; g.tick(); } };
  g.start(); run(3000);
  g.dog.mode = 'rest'; g.dog.until = Infinity;
  const W = require('../public/raccoon-world.js');
  for (const c of g.cards) { c.x = W.STORE.x + 1.5; c.z = W.STORE.z; }
  g.foods = [];
  return { g, clock, fx, run };
}

test('도둑 찾기: 정체와 훔친 개수는 모두가 받는 상태에 드러나지 않는다', () => {
  const { g, fx } = thiefGame();
  const thief = g.thief, other = g.cards.find((c) => c !== thief);
  other.carry = 3;
  g.input(other.clientId, { type: 'button', b: 'A' });
  assert.equal(g.stash, 3);
  const before = JSON.stringify(g.snapshot()), nfx = fx.length;
  g.input(thief.clientId, { type: 'button', b: 'B' });
  g.input(other.clientId, { type: 'button', b: 'B' });
  assert.equal(g.stash, 1);
  assert.equal(thief.stolen, 2);
  assert.equal(JSON.stringify(g.snapshot()), before, '빼돌려도 공개 상태는 그대로');
  assert.equal(fx.length, nfx, '효과도 없다');
  assert.equal(g.secret(thief).thief, true);
  assert.match(g.secret(other).note, /1개 있어요.*2개가 사라/);
  assert.deepEqual(Object.keys(g.snapshot().players[0]), Object.keys(g.snapshot().players[1]));
});

test('도둑 찾기: 점검으로 사라진 개수를 알리고, 투표로 잡거나 놓친다', () => {
  for (const catchIt of [true, false]) {
    const { g, run, fx } = thiefGame();
    const thief = g.thief, rest = g.cards.filter((c) => c !== thief);
    g.stash = g.totalIn = 12;
    for (let i = 0; i < 3; i++) { g.input(thief.clientId, { type: 'button', b: 'B' }); run(9100); }
    assert.equal(thief.stolen, 6);
    run(90000 - 27300);
    assert.equal(g.stage, 'vote');
    assert.equal(fx.filter((m) => m.fx === 'check').length, 3);
    assert.equal(g.lastCheck.missing, 6);
    rest.forEach((c) => g.input(c.clientId, { type: 'act', a: 'vote', i: (catchIt ? thief : rest.find((o) => o !== c)).vid }));
    g.input(thief.clientId, { type: 'act', a: 'vote', i: thief.vid }); // 자기 자신에게는 투표 못 함
    assert.equal(thief.vote, null);
    g.input(thief.clientId, { type: 'act', a: 'vote', i: rest[0].vid });
    run(1600);
    assert.equal(g.stage, 'reveal');
    assert.equal(g.outcome.caught, catchIt);
    run(7100);
    assert.equal(g.phase, 'result');
    assert.equal(g.ranked()[0] === thief, !catchIt);
  }
});

test('도둑 찾기: 혼자 시작하면 NPC와 끝까지 진행되고, 도둑이 나가면 바로 끝난다', () => {
  const { g, run } = thiefGame(1);
  assert.equal(g.cards.length, 4);
  run(135000);
  assert.equal(g.phase, 'result');
  const t = thiefGame(5);
  t.g.leave(t.g.thief.clientId, true);
  assert.equal(t.g.stage, 'reveal');
  t.run(7100);
  assert.equal(t.g.phase, 'result');
});

// ---------- 기록 보존 ----------
test('프로필 DB: 읽기 전에는 저장하지 않고, 저장에 실패하면 다시 저장한다', async () => {
  const saved = new Map([['u1', { ...new ProfileStore().getOrCreate('u1', '옛이름'), level: 9, coins: 777 }]]);
  let loads = 0, saves = 0;
  const db = {
    load: async () => { if (++loads === 1) throw new Error('자는 중'); return [...saved].map(([k, v]) => [k, structuredClone(v)]); },
    save: async (list) => { if (++saves === 1) throw new Error('끊김'); for (const p of list) saved.set(p.id, structuredClone(p)); },
    close: async () => {},
  };
  const err = console.error; console.error = () => {};
  const store = new ProfileStore(null, { db, retryMs: 20 });
  await store.connectDb();
  store.getOrCreate('u1', '새손님'); // DB를 못 읽은 동안 들어온 사람
  store.getOrCreate('u2', '둘');
  await store.flush();
  assert.equal(saves, 0);
  assert.equal(saved.get('u1').level, 9, '옛 기록을 덮어쓰지 않는다');
  await until(() => store.dbReady, '다시 연결');
  assert.equal(store.getOrCreate('u1').coins, 777);
  await until(() => saved.has('u2'), '실패한 저장 다시 하기');
  store.settleMatch('tank', [{ clientId: 'c', profileId: 'u1', name: '옛이름' }]);
  await store.close();
  assert.ok(saved.get('u1').coins > 777, '끄기 전에 밀린 저장을 끝낸다');
  console.error = err;
});

test('프로필 DB: 진짜 Postgres에 저장하고 다시 읽는다', { skip: !process.env.TEST_DATABASE_URL && 'TEST_DATABASE_URL 없음' }, async () => {
  const { ProfileDb } = require('../src/profile-db');
  const id = `t_${Date.now()}`;
  const a = new ProfileStore(null, { db: new ProfileDb(process.env.TEST_DATABASE_URL) });
  await a.connectDb();
  a.getOrCreate(id, "따옴표'\"");
  a.settleMatch('tank', [{ clientId: 'c', profileId: id, name: "따옴표'\"" }]);
  const want = structuredClone(a.map.get(id));
  await a.close();
  const b = new ProfileStore(null, { db: new ProfileDb(process.env.TEST_DATABASE_URL) });
  await b.connectDb();
  assert.deepEqual(b.map.get(id), want);
  await b.db.pool.query('delete from bowling_profiles where id = $1', [id]);
  await b.close();
});
