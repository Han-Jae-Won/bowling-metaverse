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
