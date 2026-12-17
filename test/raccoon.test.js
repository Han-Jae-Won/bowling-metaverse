const test = require('node:test');
const assert = require('node:assert');
const { PARTY } = require('../src/party');

/** 가짜 시계와 고정 난수로 게임을 만든다 */
function make(kind, rnd = 0.5) {
  const clock = { t: 1000 };
  const fx = [];
  const g = new PARTY[kind]({ emit: (m) => fx.push(m), now: () => clock.t, random: () => rnd });
  const run = (ms, step = 100) => { for (let i = 0; i < ms; i += step) { clock.t += step; g.tick(); } };
  return { g, clock, fx, run };
}
const startPlay = (ctx) => { assert.equal(ctx.g.start(), null); ctx.run(3000); assert.equal(ctx.g.phase, 'play'); };

test('공통: 아무도 없으면 시작 못 하고, 대기실에서 나가면 빠진다', () => {
  const { g } = make('raccoon');
  assert.match(g.start(), /한 명 이상/);
  g.join('p1', '가');
  g.leave('p1');
  assert.equal(g.cards.length, 0);
});

test('너구리: 방향키로 움직이고, 먹이를 먹고, 쓰레기통을 뒤지고, 개에게 잡힌다', () => {
  const ctx = make('raccoon', 0.4);
  const { g } = ctx;
  g.join('p1', '가'); g.join('p2', '나');
  startPlay(ctx);
  const a = g.cards[0];
  const z0 = a.z;
  g.input('p1', { type: 'pad', x: 0, y: 1 }); // 위(집 쪽)
  ctx.run(1000, 50);
  assert.ok(a.z < z0 - 2, '앞으로 갔다');
  // 먹이 바로 옆에 두면 먹는다
  g.input('p1', { type: 'pad', x: 0, y: 0 });
  ctx.run(500, 50);
  g.foods.push({ id: 999, t: 'fish', x: a.x, z: a.z });
  const before = a.score;
  ctx.run(50, 50);
  assert.equal(a.score, before + 3);
  assert.ok(ctx.fx.some((m) => m.fx === 'eat' && m.pts === 3));
  // 쓰레기통 앞에서 B
  const W = require('../public/raccoon-world.js');
  const can = W.CANS[0];
  a.x = can.x; a.z = can.z + 0.9;
  const n = g.foods.length;
  g.input('p1', { type: 'button', b: 'B' });
  assert.ok(g.foods.length >= n + 1, '먹이가 쏟아짐');
  assert.equal(g.snapshot().cans[0], 1);
  // 대시 쿨다운
  g.input('p1', { type: 'button', b: 'A' });
  assert.ok(a.dashUntil > ctx.clock.t);
  const until = a.dashUntil;
  g.input('p1', { type: 'button', b: 'A' });
  assert.equal(a.dashUntil, until);
  // 개 바로 앞에 두면 쫓다가 잡는다
  a.score = 10;
  g.foods = [];
  const d = g.dog;
  d.mode = 'patrol';
  a.x = d.x + 1.5; a.z = d.z;
  g.input('p1', { type: 'pad', x: 0, y: 0 });
  g.cards[1].x = 15; g.cards[1].z = 12;
  ctx.run(1500, 50);
  assert.ok(ctx.fx.some((m) => m.fx === 'caught'), '잡힘');
  assert.equal(a.score, 7);
  assert.ok(g.snapshot().players[0].stun);
  // 2분 뒤 끝
  ctx.run(125000, 50);
  assert.equal(g.phase, 'result');
});

test('너구리: 장애물과 마당 밖으로는 못 간다', () => {
  const W = require('../public/raccoon-world.js');
  for (const o of W.OBSTACLES) {
    const p = W.resolve(o.x + 0.01, o.z, 0.38);
    assert.ok(Math.hypot(p.x - o.x, p.z - o.z) >= o.r + 0.38 - 1e-6);
  }
  const p = W.resolve(100, -100, 0.38);
  assert.ok(p.x <= W.BOUNDS.maxX && p.z >= W.BOUNDS.minZ);
});

test('모든 게임: 아무도 없는 대기실에서도 상태를 만들 수 있다', () => {
  for (const kind of Object.keys(PARTY)) {
    const { g } = make(kind);
    assert.doesNotThrow(() => g.snapshot(), kind);
    g.join('p1', '가');
    assert.doesNotThrow(() => g.snapshot(), kind);
  }
});

// ---------------- 서버 통합 ----------------
const WebSocket = require('ws');
const http = require('http');
const { start } = require('../server.js');

function client(port) {
  const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
  const inbox = [];
  const waiters = [];
  ws.on('message', (raw) => {
    const m = JSON.parse(raw);
    const i = waiters.findIndex((w) => w.pred(m));
    if (i >= 0) waiters.splice(i, 1)[0].resolve(m); else inbox.push(m);
  });
  return {
    ws,
    open: () => new Promise((r) => ws.once('open', r)),
    send: (m) => ws.send(JSON.stringify(m)),
    next: (pred, ms = 8000) => {
      const i = inbox.findIndex(pred);
      if (i >= 0) return Promise.resolve(inbox.splice(i, 1)[0]);
      return new Promise((resolve, reject) => {
        waiters.push({ pred, resolve });
        setTimeout(() => reject(new Error('timeout')), ms);
      });
    },
  };
}
const get = (port, path) => new Promise((res, rej) => http.get(`http://127.0.0.1:${port}${path}`, (r) => {
  let b = ''; r.on('data', (c) => (b += c)); r.on('end', () => res({ status: r.statusCode, body: b }));
}).on('error', rej));

test('서버: 너구리 방을 만들고 게임패드로 움직인다', async (t) => {
  const srv = await start({ port: 0, httpsPort: 0, quiet: true });
  t.after(() => srv.close());
  const viewer = client(srv.httpPort);
  await viewer.open();
  viewer.send({ type: 'hello', role: 'viewer' });
  const w = await viewer.next((m) => m.type === 'welcome');
  assert.equal(w.kind, 'raccoon');
  assert.equal(w.game.phase, 'lobby');
  const u = JSON.parse((await get(srv.httpPort, `/api/controller-url?room=${w.room}`)).body).url;
  assert.match(u, /\/pad\.html\?room=/);
  // 없는 게임 종류로 같은 방을 열면 알려 준다
  const v2 = client(srv.httpPort);
  await v2.open();
  v2.send({ type: 'hello', role: 'viewer', room: w.room, game: 'tetris' });
  assert.equal((await v2.next((m) => m.type === 'welcome')).kind, 'raccoon');

  const phone = client(srv.httpPort);
  await phone.open();
  phone.send({ type: 'hello', role: 'controller', room: w.room.toLowerCase(), name: '재원<b>' });
  const pw = await phone.next((m) => m.type === 'welcome');
  assert.equal(pw.name, '재원b');
  phone.send({ type: 'ping', t: 1 });
  assert.ok((await phone.next((m) => m.type === 'pong')).st > 0);
  // 뷰어는 방향키를 못 보낸다
  viewer.send({ type: 'pad', x: 1, y: 0 });
  assert.equal((await viewer.next((m) => m.type === 'error')).code, 'bad-role');

  phone.send({ type: 'start' });
  await phone.next((m) => m.type === 'game' && m.game.phase === 'play', 6000);
  const z0 = (await phone.next((m) => m.type === 'game')).game.players[0].z;
  phone.send({ type: 'pad', x: 0, y: 1 });
  // 위로 1m 넘게 간 상태가 곧 온다
  const g = await phone.next((m) => m.type === 'game' && m.game.players[0].z < z0 - 1, 3000);
  assert.ok(Array.isArray(g.game.foods) && g.game.foods.length > 0);
  for (const c of [viewer, v2, phone]) c.ws.close();
});

test('서버: 없는 방, 잘못된 메시지', async (t) => {
  const srv = await start({ port: 0, httpsPort: 0, quiet: true });
  t.after(() => srv.close());
  const c = client(srv.httpPort);
  await c.open();
  c.send({ type: 'pad', x: 1, y: 0 });
  assert.equal((await c.next((m) => m.type === 'error')).code, 'no-hello');
  c.send({ type: 'hello', role: 'controller', room: 'ZZZZ' });
  assert.equal((await c.next((m) => m.type === 'error')).code, 'no-room');
  c.ws.send('not json');
  assert.equal((await c.next((m) => m.type === 'error')).code, 'bad-json');
  // 잘못된 URL 인코딩은 500이 아니라 400
  const bad = await get(srv.httpPort, '/%E0%A4%A');
  assert.equal(bad.status, 400);
  c.ws.close();
});

test('서버: 게임별 기본 닉네임과 방·요청 제한', async (t) => {
  const srv = await start({ port: 0, httpsPort: 0, quiet: true });
  t.after(() => srv.close());
  const tv = client(srv.httpPort);
  await tv.open();
  tv.send({ type: 'hello', role: 'viewer', game: 'tank' });
  const tw = await tv.next((m) => m.type === 'welcome');
  assert.equal(tw.kind, 'tank');

  const tp = client(srv.httpPort);
  await tp.open();
  tp.send({ type: 'hello', role: 'controller', room: tw.room });
  const tpw = await tp.next((m) => m.type === 'welcome');
  assert.equal(tpw.name, '탱크1');

  // RoomManager 방 개수 제한·요청 빈도 제한 단위 확인
  const { RoomManager } = require('../src/rooms');
  const rm = new RoomManager({ maxRooms: 1, maxMsgPerSec: 2 });
  const makeFakeWs = () => {
    const handlers = {};
    const sent = [];
    return {
      readyState: 1,
      sent,
      on: (ev, fn) => { handlers[ev] = fn; },
      send: (s) => sent.push(JSON.parse(s)),
      emit: (ev, arg) => handlers[ev] && handlers[ev](arg),
      terminate: () => {},
    };
  };
  const w1 = makeFakeWs(), w2 = makeFakeWs();
  rm.connect(w1); rm.connect(w2);
  w1.emit('message', JSON.stringify({ type: 'hello', role: 'viewer', room: 'AAAA' }));
  w2.emit('message', JSON.stringify({ type: 'hello', role: 'viewer', room: 'BBBB' }));
  assert.ok(w2.sent.some((m) => m.type === 'error' && m.code === 'too-many-rooms'));
  // 요청 빈도 제한(초당 2개 초과)
  w1.emit('message', JSON.stringify({ type: 'ping', t: 1 }));
  w1.emit('message', JSON.stringify({ type: 'ping', t: 2 }));
  assert.ok(w1.sent.some((m) => m.type === 'error' && m.code === 'rate-limit'));
  rm.closeAll();

  for (const c of [tv, tp]) c.ws.close();
});

test('너구리: 서로 밀어도 마당 경계와 장애물 안으로 들어가지 않는다', () => {
  const ctx = make('raccoon', 0.5);
  const { g } = ctx;
  const W = require('../public/raccoon-world.js');
  g.join('p1', '가'); g.join('p2', '나');
  startPlay(ctx);
  const [a, b] = g.cards;
  a.x = W.BOUNDS.maxX - W.RULES.RADIUS; a.z = 0;
  b.x = a.x - 0.1; b.z = 0;
  ctx.run(50, 50);
  assert.ok(a.x <= W.BOUNDS.maxX - W.RULES.RADIUS + 1e-6);
  assert.ok(b.x <= W.BOUNDS.maxX - W.RULES.RADIUS + 1e-6);
});

test('공통: 자발적 게임 나가기는 플레이어를 제거하고, 모두 나가면 대기실로 돌아간다', () => {
  const ctx = make('raccoon', 0.5);
  const { g } = ctx;
  g.join('p1', '가'); g.join('p2', '나');
  startPlay(ctx);
  // 단순 연결 끊김(voluntary=false)은 재접속을 위해 카드를 남긴다
  g.leave('p1', false);
  assert.equal(g.cards.length, 2);
  assert.equal(g.cards[0].connected, false);
  g.join('p1b', '가');
  assert.equal(g.cards[0].connected, true);

  // 자발적 나가기(voluntary=true)는 카드를 제거하고 남은 플레이어는 계속 진행
  g.leave('p1b', true);
  assert.equal(g.cards.length, 1);
  assert.equal(g.phase, 'play');

  // 마지막 플레이어까지 자발적 나가기 시 대기실로 복귀
  g.leave('p2', true);
  assert.equal(g.cards.length, 0);
  assert.equal(g.phase, 'lobby');
});

test('공통: 결과 화면에서 나가기도 플레이어를 빼고, 아무도 없으면 대기실로 돌아간다', () => {
  const ctx = make('raccoon', 0.5);
  const { g } = ctx;
  g.join('p1', '가'); g.join('p2', '나');
  startPlay(ctx);
  g.finish();
  assert.equal(g.phase, 'result');
  g.leave('p1', true);
  assert.deepEqual(g.cards.map((c) => c.name), ['나']);
  assert.equal(g.phase, 'result');
  g.leave('p2', true);
  assert.equal(g.cards.length, 0);
  assert.equal(g.phase, 'lobby');
});

test('서버: 컨트롤러가 leave 메시지로 방에서 나가면 left 응답을 받고 제거된다', async (t) => {
  const srv = await start({ port: 0, httpsPort: 0, quiet: true });
  t.after(() => srv.close());
  const viewer = client(srv.httpPort);
  await viewer.open();
  viewer.send({ type: 'hello', role: 'viewer' });
  const w = await viewer.next((m) => m.type === 'welcome');

  const phone = client(srv.httpPort);
  await phone.open();
  phone.send({ type: 'hello', role: 'controller', room: w.room, name: '테스터' });
  await phone.next((m) => m.type === 'welcome');

  phone.send({ type: 'leave' });
  const left = await phone.next((m) => m.type === 'left');
  assert.equal(left.room, w.room);
  const roomSummary = await viewer.next((m) => m.type === 'room' && m.players.length === 0);
  assert.equal(roomSummary.players.length, 0);

  // /api/rooms 게임별 방 목록 조회 검증
  const allRooms = JSON.parse((await get(srv.httpPort, '/api/rooms')).body).rooms;
  assert.ok(allRooms.some((r) => r.code === w.room && r.kind === 'raccoon'));
  const filtered = JSON.parse((await get(srv.httpPort, '/api/rooms?game=alggagi')).body).rooms;
  assert.equal(filtered.length, 0);

  // 방장(뷰어)이 나가면 컨트롤러에게 room-closed를 알리고 방 목록에서도 즉시 사라진다
  const phone2 = client(srv.httpPort);
  await phone2.open();
  phone2.send({ type: 'hello', role: 'controller', room: w.room, name: '참가자2' });
  await phone2.next((m) => m.type === 'welcome');

  viewer.send({ type: 'leave' });
  assert.equal((await viewer.next((m) => m.type === 'left')).room, w.room);
  assert.equal((await phone2.next((m) => m.type === 'error')).code, 'room-closed');
  const afterClose = JSON.parse((await get(srv.httpPort, '/api/rooms')).body).rooms;
  assert.equal(afterClose.length, 0, '방장 퇴장 후 열린 방 즉시 제거');

  for (const c of [viewer, phone, phone2]) c.ws.close();
});

test('1인 플레이 시 너구리·탱크·뱀 모두 NPC가 자동 투입되고, 플레이어가 나가면 대기실로 복귀한다', () => {
  for (const kind of ['raccoon', 'tank', 'snake']) {
    const ctx = make(kind, 0.45);
    const { g } = ctx;
    g.join('p1', '솔로');
    startPlay(ctx);
    const bots = g.cards.filter((c) => c.bot);
    assert.equal(bots.length, 2, `${kind} NPC 2명 투입`);
    ctx.run(500, 50);
    // 사람 플레이어가 자발적으로 나가면 NPC만 남지 않고 대기실로 복귀
    g.leave('p1', true);
    assert.equal(g.phase, 'lobby', `${kind} 사람 퇴장 시 대기실 복귀`);
    assert.equal(g.cards.length, 0, `${kind} NPC 정리`);
  }
});
