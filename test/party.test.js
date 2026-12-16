const test = require('node:test');
const assert = require('node:assert');
const { PARTY } = require('../src/party');
const { judge } = require('../src/party/batting');
const { punchPower } = require('../src/party/punch');
const MotionDetector = require('../public/motion.js');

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
  const { g } = make('race');
  assert.match(g.start(), /한 명 이상/);
  g.join('p1', '가');
  g.leave('p1');
  assert.equal(g.cards.length, 0);
});

test('야구: 타이밍 판정표', () => {
  assert.equal(judge(0).code, 'HR');
  assert.equal(judge(-44).code, 'HR');
  assert.equal(judge(60).code, '3B');
  assert.equal(judge(-90).code, '2B');
  assert.equal(judge(140).code, '1B');
  assert.equal(judge(-200).code, 'F');
  assert.equal(judge(400).code, 'K');
});

test('야구: 공이 올 때 휘두르면 홈런, 안 휘두르면 스트라이크, 5구 뒤 타자 교대', () => {
  const ctx = make('batting');
  const { g, clock, fx, run } = ctx;
  g.join('p1', '가'); g.join('p2', '나');
  startPlay(ctx);
  run(700);
  const s = g.snapshot();
  assert.ok(s.pitch, '공을 던짐');
  assert.equal(s.pitch.batter, 'p1');
  // 다른 사람이 휘두르면 무시
  g.swing('p2', { at: s.pitch.arriveAt, power: 2 });
  // 공 놓기 전 연습 스윙도 무시
  g.swing('p1', { at: s.pitch.startAt - 100, power: 2 });
  assert.ok(g.pitch && !g.pitch.swing);
  g.swing('p1', { at: s.pitch.arriveAt + 10, power: 2 });
  const bat = fx.find((m) => m.fx === 'bat');
  assert.equal(bat.code, 'HR');
  assert.equal(g.cards[0].score, 4);
  // 나머지 4구는 가만히 → 스트라이크
  for (let i = 0; i < 300 && g.cards[0].marks.length < 5; i++) run(100);
  assert.deepStrictEqual(g.cards[0].marks, ['HR', 'S', 'S', 'S', 'S']);
  run(3000);
  assert.equal(g.snapshot().batter, 'p2');
  // 끝까지: 한 사람당 10구
  run(200000);
  assert.equal(g.phase, 'result');
  assert.equal(g.cards[0].marks.length, 10);
  assert.equal(g.cards[1].marks.length, 10);
  assert.equal(g.ranked()[0].name, '가');
  void clock;
});

test('야구: 타자가 나가면 다음 사람으로', () => {
  const ctx = make('batting');
  ctx.g.join('p1', '가'); ctx.g.join('p2', '나');
  startPlay(ctx);
  ctx.run(700);
  ctx.g.leave('p1');
  ctx.run(4000);
  assert.equal(ctx.g.snapshot().pitch.batter, 'p2');
});

test('펀치: 지금! 때만 세고, 라운드마다 가장 센 한 방', () => {
  const ctx = make('punch');
  ctx.g.join('p1', '가');
  startPlay(ctx);
  ctx.g.swing('p1', { acc: 30, rot: 800 }); // 준비 중 → 무시
  assert.equal(ctx.g.cards[0].cur, 0);
  ctx.run(2300);
  assert.equal(ctx.g.stage, 'go');
  ctx.g.swing('p1', { acc: 20, rot: 500 });
  ctx.g.swing('p1', { acc: 30, rot: 800 });
  ctx.g.swing('p1', { acc: 10, rot: 100 });
  assert.equal(ctx.g.cards[0].cur, punchPower({ acc: 30, rot: 800 }));
  ctx.run(30000);
  assert.equal(ctx.g.phase, 'result');
  assert.equal(ctx.g.cards[0].rounds.length, 3);
  assert.equal(punchPower({ tap: true, acc: 99 }), 50);
  assert.equal(punchPower({ acc: 1000, rot: 99999 }), 999);
});

test('달리기: 흔든 횟수만큼 가고, 다 들어오면 끝', () => {
  const ctx = make('race');
  ctx.g.join('p1', '가'); ctx.g.join('p2', '나');
  startPlay(ctx);
  for (let i = 0; i < 70; i++) { ctx.clock.t += 100; ctx.g.swing('p1', {}); if (i % 2) ctx.g.swing('p2', {}); }
  assert.ok(ctx.g.cards[0].time > 0, '가 골인');
  assert.equal(ctx.g.phase, 'play');
  // 너무 빠른 흔들기는 한 번으로
  const before = ctx.g.cards[1].steps;
  ctx.clock.t += 100;
  ctx.g.swing('p2', {}); ctx.g.swing('p2', {});
  assert.equal(ctx.g.cards[1].steps, before + 1);
  ctx.run(50000);
  assert.equal(ctx.g.phase, 'result');
  assert.equal(ctx.g.ranked()[0].name, '가');
});

test('줄다리기: 혼자면 컴퓨터 팀, 많이 흔든 팀이 이김', () => {
  const ctx = make('tug');
  ctx.g.join('p1', '가');
  startPlay(ctx);
  assert.equal(ctx.g.cpu, 'red');
  assert.equal(ctx.g.cards[0].team, 'blue');
  for (let i = 0; i < 400 && ctx.g.phase === 'play'; i++) { ctx.clock.t += 100; ctx.g.swing('p1', {}); ctx.g.tick(); }
  assert.equal(ctx.g.phase, 'result');
  assert.equal(ctx.g.winner, 'blue');
  assert.equal(ctx.g.cards[0].score, 1);
});

test('줄다리기: 두 명이면 청/홍으로 나뉘고 컴퓨터 없음', () => {
  const ctx = make('tug');
  ctx.g.join('p1', '가'); ctx.g.join('p2', '나');
  startPlay(ctx);
  assert.equal(ctx.g.cpu, null);
  assert.deepStrictEqual(ctx.g.cards.map((c) => c.team), ['blue', 'red']);
  ctx.clock.t += 200; ctx.g.swing('p2', {});
  assert.ok(ctx.g.rope > 0);
});

test('낚시: 던지기 → 입질 → 낚아채기 → 감기 → 잡음', () => {
  const ctx = make('fishing', 0.3);
  const c = () => ctx.g.cards[0];
  ctx.g.join('p1', '가');
  startPlay(ctx);
  ctx.g.swing('p1', { power: 2 });
  assert.equal(c().st, 'waiting');
  ctx.run(4000);
  assert.equal(c().st, 'bite');
  ctx.g.swing('p1', {});
  assert.equal(c().st, 'reeling');
  const need = c().fish.need;
  for (let i = 0; i < need; i++) { ctx.clock.t += 120; ctx.g.swing('p1', {}); }
  assert.equal(c().st, 'idle');
  assert.equal(c().catches.length, 1);
  assert.ok(c().score > 0);
  assert.ok(ctx.fx.some((m) => m.fx === 'catch'));
});

test('낚시: 기다릴 때 당기면 놓치고, 입질 놓치면 다시', () => {
  const ctx = make('fishing', 0.3);
  const c = () => ctx.g.cards[0];
  ctx.g.join('p1', '가');
  startPlay(ctx);
  ctx.g.swing('p1', {});
  ctx.run(1000);
  ctx.g.swing('p1', {});
  assert.equal(c().st, 'idle');
  assert.match(c().note, /일찍/);
  ctx.g.swing('p1', {});
  ctx.run(8000);
  assert.equal(c().st, 'idle');
  assert.match(c().note, /놓쳤/);
});

test('움직임 감지: 한 번 휘두르면 한 번, 가장 센 순간의 시각', () => {
  const d = new MotionDetector();
  const got = [];
  d.onSwing = (s) => got.push(s);
  const rot = (v) => ({ alpha: v, beta: 0, gamma: 0 });
  let t = 0;
  const feed = (vals) => { for (const v of vals) d.add({ t: (t += 16), rot: rot(v), acc: { x: 0, y: 0, z: 0 } }); };
  feed([0, 50, 100, 400, 800, 1200, 900, 600, 300, 100, 0, 0, 0]);
  assert.equal(got.length, 1);
  assert.equal(got[0].rot, 1200);
  assert.equal(got[0].t, 16 * 6);
  // 흔들기 5번 → 5번
  for (let k = 0; k < 5; k++) feed([600, 900, 500, 200, 50, 0, 0, 0, 0]);
  assert.equal(got.length, 6);
  // 약한 움직임은 무시
  feed([100, 200, 300, 200, 100]);
  assert.equal(got.length, 6);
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

test('서버: 야구 방을 만들고 휴대폰이 휘두르면 판정이 온다', async (t) => {
  const srv = await start({ port: 0, httpsPort: 0, quiet: true });
  t.after(() => srv.close());
  const viewer = client(srv.httpPort);
  await viewer.open();
  viewer.send({ type: 'hello', role: 'viewer', game: 'batting' });
  const w = await viewer.next((m) => m.type === 'welcome');
  assert.equal(w.kind, 'batting');
  assert.equal(w.game.phase, 'lobby');

  // 컨트롤러 주소는 공용 컨트롤러(play.html)
  const u = JSON.parse((await get(srv.httpPort, `/api/controller-url?room=${w.room}`)).body).url;
  assert.match(u, /\/play\.html\?room=/);

  // 같은 방 코드로 다른 게임 화면을 열면 알려 준다
  const v2 = client(srv.httpPort);
  await v2.open();
  v2.send({ type: 'hello', role: 'viewer', room: w.room, game: 'race' });
  const e = await v2.next((m) => m.type === 'error');
  assert.equal(e.code, 'wrong-game');
  assert.equal(e.kind, 'batting');

  const phone = client(srv.httpPort);
  await phone.open();
  phone.send({ type: 'hello', role: 'controller', room: w.room, name: '타자' });
  const pw = await phone.next((m) => m.type === 'welcome');
  assert.equal(pw.kind, 'batting');
  phone.send({ type: 'ping', t: 1 });
  assert.ok((await phone.next((m) => m.type === 'pong')).st > 0);

  phone.send({ type: 'start' });
  const g = await phone.next((m) => m.type === 'game' && m.game.pitch, 9000);
  // 실제처럼 공이 올 때 휘두른다
  await new Promise((r) => setTimeout(r, Math.max(0, g.game.pitch.arriveAt - 20 - Date.now())));
  phone.send({ type: 'swing', at: Date.now(), power: 2, acc: 20, rot: 800 });
  const bat = await viewer.next((m) => m.type === 'fx' && m.fx === 'bat');
  assert.equal(bat.code, 'HR');
  assert.equal(bat.name, '타자');
  for (const c of [viewer, v2, phone]) c.ws.close();
});

test('서버: 볼링 방은 그대로(기본값)', async (t) => {
  const srv = await start({ port: 0, httpsPort: 0, quiet: true });
  t.after(() => srv.close());
  const viewer = client(srv.httpPort);
  await viewer.open();
  viewer.send({ type: 'hello', role: 'viewer' });
  const w = await viewer.next((m) => m.type === 'welcome');
  assert.equal(w.kind, 'bowling');
  const u = JSON.parse((await get(srv.httpPort, `/api/controller-url?room=${w.room}`)).body).url;
  assert.match(u, /\/controller\.html\?room=/);
  viewer.ws.close();
});
