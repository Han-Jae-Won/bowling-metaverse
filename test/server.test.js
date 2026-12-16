const test = require('node:test');
const assert = require('node:assert');
const WebSocket = require('ws');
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
    next: (pred, ms = 2000) => {
      const i = inbox.findIndex(pred);
      if (i >= 0) return Promise.resolve(inbox.splice(i, 1)[0]);
      return new Promise((resolve, reject) => {
        const w = { pred, resolve };
        waiters.push(w);
        setTimeout(() => reject(new Error('timeout')), ms);
      });
    },
  };
}

test('뷰어가 방을 만들고, 컨트롤러가 들어와 던지면 방 전체에 전달', async (t) => {
  const srv = await start({ port: 0, httpsPort: 0, quiet: true });
  t.after(() => srv.close());

  const viewer = client(srv.httpPort);
  await viewer.open();
  viewer.send({ type: 'hello', role: 'viewer' });
  const w = await viewer.next((m) => m.type === 'welcome');
  assert.match(w.room, /^[A-Z0-9]{4}$/);

  const phone = client(srv.httpPort);
  await phone.open();
  phone.send({ type: 'hello', role: 'controller', room: w.room.toLowerCase(), name: '재원<script>' });
  const pw = await phone.next((m) => m.type === 'welcome');
  assert.equal(pw.room, w.room);
  assert.equal(pw.name, '재원script');
  const roomMsg = await viewer.next((m) => m.type === 'room' && m.players.length === 1);
  assert.equal(roomMsg.players[0].name, '재원script');

  phone.send({ type: 'aim', aim: 5 });
  assert.equal((await viewer.next((m) => m.type === 'aim')).aim, 1);

  phone.send({ type: 'throw', data: { speed: 7.2, angle: 3, spin: 250, aim: 0.2, duration: 900, evil: 'x' } });
  const th = await viewer.next((m) => m.type === 'throw');
  assert.equal(th.data.speed, 7.2);
  assert.equal(th.data.evil, undefined);
  assert.equal(th.n, 1);
  await phone.next((m) => m.type === 'throw'); // 던진 사람에게도 확인용으로 옴

  // 너무 빨리 연속 투구는 거절
  phone.send({ type: 'throw', data: { speed: 5 } });
  assert.equal((await phone.next((m) => m.type === 'error')).code, 'too-fast');

  // 나중에 들어온 뷰어는 기록을 받는다
  const v2 = client(srv.httpPort);
  await v2.open();
  v2.send({ type: 'hello', role: 'viewer', room: w.room });
  const w2 = await v2.next((m) => m.type === 'welcome');
  assert.equal(w2.history.length, 1);

  for (const c of [viewer, phone, v2]) c.ws.close();
});

test('없는 방, 잘못된 메시지 처리', async (t) => {
  const srv = await start({ port: 0, httpsPort: 0, quiet: true });
  t.after(() => srv.close());
  const c = client(srv.httpPort);
  await c.open();
  c.send({ type: 'throw', data: { speed: 5 } });
  assert.equal((await c.next((m) => m.type === 'error')).code, 'no-hello');
  c.send({ type: 'hello', role: 'controller', room: 'ZZZZ' });
  assert.equal((await c.next((m) => m.type === 'error')).code, 'no-room');
  c.ws.send('not json');
  assert.equal((await c.next((m) => m.type === 'error')).code, 'bad-json');
  c.ws.close();
});

test('방이 비면 지워진다, 정적 파일/QR 제공', async (t) => {
  const srv = await start({ port: 0, httpsPort: 0, quiet: true });
  t.after(() => srv.close());
  const v = client(srv.httpPort);
  await v.open();
  v.send({ type: 'hello', role: 'viewer', room: 'AB23' });
  await v.next((m) => m.type === 'welcome');
  assert.ok(srv.rooms.rooms.has('AB23'));
  v.ws.close();
  await new Promise((r) => setTimeout(r, 100));
  assert.ok(!srv.rooms.rooms.has('AB23'));

  const base = `http://127.0.0.1:${srv.httpPort}`;
  assert.equal((await fetch(`${base}/`)).status, 200);
  assert.equal((await fetch(`${base}/swing.js`)).status, 200);
  assert.equal((await fetch(`${base}/../server.js`)).status, 404);
  assert.equal((await fetch(`${base}/..%2fserver.js`)).status, 403);
  const qr = await fetch(`${base}/qr.svg?room=AB23`);
  assert.equal(qr.status, 200);
  assert.match(await qr.text(), /<svg/);
});

test('차례, 먼저 온 뷰어 결과로 점수, 결과가 안 오면 서버가 계산', async (t) => {
  const srv = await start({ port: 0, httpsPort: 0, quiet: true, resultTimeout: 300 });
  t.after(() => srv.close());
  const join = async (hello) => {
    const c = client(srv.httpPort);
    await c.open();
    c.send({ type: 'hello', ...hello });
    c.welcome = await c.next((m) => m.type === 'welcome');
    return c;
  };
  const host = await join({ role: 'viewer' });
  const room = host.welcome.room;
  const v2 = await join({ role: 'viewer', room });
  const a = await join({ role: 'controller', room, name: '가' });
  const b = await join({ role: 'controller', room, name: '가' });
  assert.equal(b.welcome.name, '가2');
  assert.equal(a.welcome.game.current.name, '가');

  b.send({ type: 'throw', data: { speed: 7 } });
  const err = await b.next((m) => m.type === 'error');
  assert.equal(err.code, 'not-your-turn');
  assert.match(err.message, /가님 차례/);

  a.send({ type: 'throw', data: { speed: 7 } });
  const th = await host.next((m) => m.type === 'throw');
  assert.deepEqual([th.frame, th.ball], [1, 1]);
  assert.equal(th.rack.filter(Boolean).length, 10);

  // 먼저 온 결과(두 번째 화면)를 쓰고, 늦게 온 결과는 무시
  const standing = new Array(10).fill(false); standing[6] = true; standing[9] = true;
  v2.send({ type: 'result', throwId: th.id, standing });
  const g = await a.next((m) => m.type === 'game' && m.game.last);
  host.send({ type: 'result', throwId: th.id, standing: new Array(10).fill(false) });
  assert.equal(g.game.last.knocked, 8);
  assert.deepEqual(g.game.current, { id: a.welcome.id, name: '가', frame: 1, ball: 2 });
  assert.deepEqual(g.game.rack, standing);

  // 아무 화면도 결과를 안 보내면 서버가 같은 물리로 계산해서 진행
  await new Promise((r) => setTimeout(r, 850));
  a.send({ type: 'throw', data: { speed: 7, angle: 0, spin: 0, aim: -0.5 } });
  const th2 = await host.next((m) => m.type === 'throw');
  assert.equal(th2.ball, 2);
  const g2 = await host.next((m) => m.type === 'game' && m.game.last && m.game.last.throwId === th2.id, 15000);
  assert.ok(g2.game.last.knocked >= 0 && g2.game.last.knocked <= 2);
  assert.equal(g2.game.last.by, 'server');
  assert.equal(g2.game.current.name, '가2');

  // 새 게임
  host.send({ type: 'newGame' });
  const g3 = await b.next((m) => m.type === 'game' && m.game.number === 2);
  assert.equal(g3.game.players[0].total, 0);
  for (const c of [host, v2, a, b]) c.ws.close();
});

test('서버 계산을 끄면 결과가 안 올 때 투구 무효', async (t) => {
  const srv = await start({ port: 0, httpsPort: 0, quiet: true, resultTimeout: 200, noServerSim: true });
  t.after(() => srv.close());
  const v = client(srv.httpPort);
  await v.open();
  v.send({ type: 'hello', role: 'viewer', room: 'VD23' });
  await v.next((m) => m.type === 'welcome');
  const a = client(srv.httpPort);
  await a.open();
  a.send({ type: 'hello', role: 'controller', room: 'VD23', name: '가' });
  await a.next((m) => m.type === 'welcome');
  a.send({ type: 'throw', data: { speed: 7 } });
  assert.equal((await a.next((m) => m.type === 'error')).code, 'result-timeout');
  const g = await v.next((m) => m.type === 'game' && m.game.phase === 'ready' && !m.game.pending);
  assert.equal(g.game.current.ball, 1);
  for (const c of [v, a]) c.ws.close();
});

test('스윙 기록: 컨트롤러가 올리고 게임 화면이 받는다', async (t) => {
  const srv = await start({ port: 0, httpsPort: 0, quiet: true });
  t.after(() => srv.close());
  const v = client(srv.httpPort);
  await v.open();
  v.send({ type: 'hello', role: 'viewer', room: 'LG23' });
  await v.next((m) => m.type === 'welcome');
  const base = `http://127.0.0.1:${srv.httpPort}`;
  assert.equal((await fetch(`${base}/api/swing-log?room=ZZZZ`, { method: 'POST', body: '{}' })).status, 404);
  assert.equal((await fetch(`${base}/api/swing-log?room=LG23`, { method: 'POST', body: 'nope' })).status, 400);
  const big = JSON.stringify({ motion: 'x'.repeat(300 * 1024) });
  assert.equal((await fetch(`${base}/api/swing-log?room=LG23`, { method: 'POST', body: big }).catch(() => ({ status: 400 }))).status >= 400, true);
  const r = await fetch(`${base}/api/swing-log?room=lg23`, { method: 'POST', body: JSON.stringify({ name: '재원', motion: [[1, [1, 2, 3], null, null]] }) });
  assert.equal(r.status, 204);
  assert.equal((await v.next((m) => m.type === 'swingLogs')).count, 1);
  const got = await (await fetch(`${base}/api/swing-logs?room=LG23`)).json();
  assert.equal(got.logs.length, 1);
  assert.equal(got.logs[0].name, '재원');
  v.ws.close();
});
