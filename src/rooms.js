'use strict';
/*
 * 방(room) 관리와 메시지 프로토콜. 게임 진행(차례·점수)은 src/game.js(볼링), src/party/*.js(파티 게임).
 * 방마다 게임 종류(kind)가 하나: 게임 화면이 방을 만들 때 정한다(hello.game, 기본 'bowling').
 *   bowling | batting(야구 타격) | punch(펀치 파워) | race(흔들어 달리기) | tug(줄다리기) | fishing(낚시)
 *
 * 클라이언트 → 서버
 *   { type:'hello', role:'viewer'|'controller', room?, name?, game? }
 *   { type:'aim', aim }                      컨트롤러, 잡기 전 조준(-1~1)
 *   { type:'state', state:'idle'|'gripping'} 컨트롤러 상태
 *   { type:'throw', data:{ speed, angle, spin, aim, ... } }   자기 차례일 때만
 *   { type:'result', throwId, standing:[10 bool] }  뷰어, 물리 결과(투구 뒤 서 있는 핀). 먼저 온 것 하나만 씀
 *   { type:'newGame' }                       뷰어, 점수 초기화(파티 게임은 대기실로)
 *   { type:'swing', at, power, acc, rot, tap? }  파티 게임 컨트롤러: 휘두름/흔들기 한 번(at = 서버 시각 ms)
 *   { type:'start' }                         파티 게임: 시작(뷰어나 컨트롤러 누구나)
 *   { type:'ping', t }
 * 서버 → 클라이언트
 *   { type:'welcome', id, role, room, kind, name, history, game, host }
 *   { type:'room', room, players:[{id,name,throws}], viewers }
 *   { type:'aim'|'state', player, ... }      뷰어에게만
 *   { type:'throw', id, player, name, n, at, data, frame, ball, rack }  방 전체
 *   { type:'game', game:{ phase, current, rack, pending, last, players:[{name,frames,total}] }, host }
 *        host = 대표 뷰어 id(참고용). 결과는 어느 뷰어든 먼저 보낸 것을 쓰고, 25초 안에 없으면 서버가 계산
 *   { type:'fx', fx, ... }                    파티 게임의 순간 효과(타격, 입질, 골인 등)
 *   { type:'error', code, message }
 *   { type:'pong', t, st }                    st = 서버 시각(시계 맞추기용)
 */

const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // 헷갈리는 글자(0,O,1,I,L) 제외
const CODE_RE = /^[A-Z0-9]{4}$/;
const MAX_PLAYERS = 8;
const MAX_PARTY_PLAYERS = 12;
const MAX_HISTORY = 50;
const THROW_MIN_INTERVAL_MS = 800;
const AIM_MIN_INTERVAL_MS = 40;
const RESULT_TIMEOUT_MS = 25000; // 게임 화면이 이 시간 안에 결과를 안 보내면 서버가 대신 계산
const SERVER_SIM_TIMEOUT_MS = 15000;

const path = require('path');
const { Worker } = require('worker_threads');

const { Game } = require('./game');
const { PARTY } = require('./party');

const KINDS = ['bowling', ...Object.keys(PARTY)];
const PARTY_TICK_MS = 100;
const SWING_MIN_INTERVAL_MS = 60;

function clampNum(v, lo, hi, def = 0) {
  const n = Number(v);
  if (!Number.isFinite(n)) return def;
  return Math.max(lo, Math.min(hi, n));
}

function cleanName(name, fallback) {
  const s = String(name || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 16);
  return s || fallback;
}

/** 투구 데이터 검증·정리. 이상한 값이 들어와도 게임이 깨지지 않게 범위를 자른다. */
function sanitizeThrow(d) {
  if (!d || typeof d !== 'object') return null;
  const speed = Number(d.speed);
  if (!Number.isFinite(speed) || speed <= 0) return null;
  return {
    speed: clampNum(speed, 0, 15),
    angle: clampNum(d.angle, -30, 30),
    spin: clampNum(d.spin, -3000, 3000),
    aim: clampNum(d.aim, -1, 1),
    peakAcc: clampNum(d.peakAcc, 0, 500),
    duration: clampNum(d.duration, 0, 60000),
    heading: d.heading == null ? null : clampNum(d.heading, -180, 180),
    source: d.source === 'test' ? 'test' : 'sensor',
  };
}

function gameFields(room) {
  const m = room.gameMsg();
  return { game: m.game, host: m.host };
}

/** 같은 방에 같은 이름이 접속해 있으면 뒤에 숫자를 붙인다(점수판을 이름으로 이어받기 때문) */
function uniqueName(room, name) {
  const used = new Set([...room.players.values()].map((c) => c.name));
  if (!used.has(name)) return name;
  for (let i = 2; ; i++) if (!used.has(`${name}${i}`)) return `${name}${i}`;
}

class Room {
  constructor(code, opts = {}) {
    this.code = code;
    this.kind = KINDS.includes(opts.kind) ? opts.kind : 'bowling';
    this.party = this.kind !== 'bowling';
    if (this.party) {
      this.game = new PARTY[this.kind]({ emit: (m) => this.broadcast(m) });
      this.ticker = setInterval(() => { if (this.game.tick()) this.broadcastGame(); }, opts.tickMs || PARTY_TICK_MS);
      if (this.ticker.unref) this.ticker.unref();
    } else {
      this.game = new Game();
    }
    this.resultTimeout = opts.resultTimeout || RESULT_TIMEOUT_MS;
    this.noServerSim = !!opts.noServerSim;
    this.resultTimer = null;
    this.swingLogs = [];
    this.players = new Map(); // id -> client
    this.viewers = new Set();
    this.history = [];
    this.throwSeq = 0;
  }

  get empty() { return this.players.size === 0 && this.viewers.size === 0; }

  summary() {
    return {
      type: 'room',
      room: this.code,
      players: [...this.players.values()].map((c) => ({ id: c.id, name: c.name, throws: c.throws })),
      viewers: this.viewers.size,
    };
  }

  /** 물리 결과를 책임지는 뷰어(가장 먼저 들어온 뷰어) */
  get host() { return this.viewers.values().next().value || null; }

  gameMsg() { return { type: 'game', game: this.game.snapshot(), host: this.host ? this.host.id : null }; }

  broadcastGame() { this.broadcast(this.gameMsg()); }

  broadcast(msg, { viewersOnly = false } = {}) {
    const str = JSON.stringify(msg);
    for (const c of this.viewers) c.sendRaw(str);
    if (!viewersOnly) for (const c of this.players.values()) c.sendRaw(str);
  }

  addThrow(client, data) {
    const turn = this.game.startThrow(client.id, this.throwSeq + 1);
    const entry = {
      type: 'throw',
      id: ++this.throwSeq,
      player: client.id,
      name: client.name,
      n: ++client.throws,
      at: Date.now(),
      data,
      frame: turn.frame,
      ball: turn.ball,
      rack: turn.rack,
    };
    this.history.push(entry);
    if (this.history.length > MAX_HISTORY) this.history.shift();
    this.broadcast(entry);
    this.broadcast(this.summary());
    this.broadcastGame();
    clearTimeout(this.resultTimer);
    this.resultTimer = setTimeout(() => this.serverSimulate(entry), this.resultTimeout);
    if (this.resultTimer.unref) this.resultTimer.unref();
    return entry;
  }

  /**
   * 게임 화면에서 결과가 안 왔을 때: 서버가 같은 물리(public/physics.mjs)를 워커에서 돌려 결과를 낸다.
   * 그것도 실패하면 그 투구는 무효.
   */
  serverSimulate(entry) {
    if (!this.game.pending || this.game.pending.throwId !== entry.id) return;
    const voidIt = () => {
      if (this.game.pending && this.game.pending.throwId === entry.id && this.game.voidPending()) {
        this.broadcast({ type: 'error', code: 'result-timeout', message: '결과를 계산하지 못해 이번 투구는 무효예요. 다시 던져 주세요.' });
        this.broadcastGame();
      }
    };
    if (this.noServerSim) return voidIt();
    let worker;
    try {
      worker = new Worker(path.join(__dirname, 'sim-worker.mjs'), { workerData: { data: entry.data, rack: entry.rack } });
    } catch (e) {
      console.error(e);
      return voidIt();
    }
    this.worker = worker;
    const kill = setTimeout(() => { worker.terminate(); voidIt(); }, SERVER_SIM_TIMEOUT_MS);
    worker.once('message', (m) => {
      clearTimeout(kill);
      worker.terminate();
      if (m && m.standing) this.applyResult(null, { throwId: entry.id, standing: m.standing, source: 'server' });
      else voidIt();
    });
    worker.once('error', (e) => { clearTimeout(kill); console.error(e); voidIt(); });
  }

  /** 첫 결과를 쓴다. 게임 화면이 여러 개여도 먼저 끝난 화면(또는 서버) 결과 하나로 점수가 정해진다. */
  applyResult(viewer, msg) {
    const r = this.game.applyResult(Number(msg.throwId), msg.standing);
    if (!r) return;
    r.by = viewer ? 'viewer' : 'server';
    clearTimeout(this.resultTimer);
    this.broadcastGame();
  }

  close() {
    clearTimeout(this.resultTimer);
    clearInterval(this.ticker);
    if (this.worker) this.worker.terminate();
  }

  addSwingLog(log) {
    this.swingLogs.push({ at: Date.now(), ...log });
    if (this.swingLogs.length > 30) this.swingLogs.shift();
    this.broadcast({ type: 'swingLogs', count: this.swingLogs.length }, { viewersOnly: true });
  }
}

class Client {
  constructor(ws, id) {
    this.ws = ws;
    this.id = id;
    this.role = null;
    this.room = null;
    this.name = null;
    this.throws = 0;
    this.alive = true;
    this.lastThrowAt = 0;
    this.lastAimAt = 0;
  }
  sendRaw(str) { if (this.ws.readyState === 1) this.ws.send(str); }
  send(msg) { this.sendRaw(JSON.stringify(msg)); }
  error(code, message, extra) { this.send({ type: 'error', code, message, ...extra }); }
}

class RoomManager {
  constructor(opts = {}) {
    this.opts = opts;
    this.rooms = new Map();
    this.nextId = 1;
    this.clients = new Set();
  }

  static isValidCode(code) { return CODE_RE.test(code || ''); }

  newCode() {
    for (let i = 0; i < 1000; i++) {
      let c = '';
      for (let j = 0; j < 4; j++) c += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
      if (!this.rooms.has(c)) return c;
    }
    throw new Error('no free room code');
  }

  getOrCreate(code, kind) {
    let r = this.rooms.get(code);
    if (!r) { r = new Room(code, { ...this.opts, kind }); this.rooms.set(code, r); }
    return r;
  }

  connect(ws) {
    const client = new Client(ws, `p${this.nextId++}`);
    this.clients.add(client);
    ws.on('pong', () => { client.alive = true; });
    ws.on('message', (raw) => {
      let msg;
      try { msg = JSON.parse(raw.toString()); } catch { return client.error('bad-json', 'JSON 형식이 아니에요'); }
      if (!msg || typeof msg.type !== 'string') return client.error('bad-msg', 'type이 없어요');
      try { this.handle(client, msg); } catch (e) { console.error(e); client.error('server', '서버 오류'); }
    });
    ws.on('close', () => this.leave(client));
    ws.on('error', () => {});
    return client;
  }

  handle(client, msg) {
    if (msg.type === 'ping') return client.send({ type: 'pong', t: msg.t ?? null, st: Date.now() });
    if (msg.type === 'hello') return this.hello(client, msg);
    if (!client.room) return client.error('no-hello', '먼저 방에 들어가야 해요');

    const room = client.room;
    if (room.party) return this.handleParty(client, room, msg);
    if (client.role === 'viewer') {
      if (msg.type === 'result') return room.applyResult(client, msg);
      if (msg.type === 'newGame') {
        if (room.game.pending) return client.error('rolling', '공이 굴러가는 중에는 새 게임을 시작할 수 없어요');
        room.game.newGame();
        return room.broadcastGame();
      }
      return client.error('bad-role', '컨트롤러만 보낼 수 있어요');
    }

    switch (msg.type) {
      case 'aim': {
        const now = Date.now();
        if (now - client.lastAimAt < AIM_MIN_INTERVAL_MS) return;
        client.lastAimAt = now;
        return room.broadcast({ type: 'aim', player: client.id, aim: clampNum(msg.aim, -1, 1) }, { viewersOnly: true });
      }
      case 'state': {
        const state = msg.state === 'gripping' ? 'gripping' : 'idle';
        return room.broadcast({ type: 'state', player: client.id, state }, { viewersOnly: true });
      }
      case 'throw': {
        const now = Date.now();
        if (now - client.lastThrowAt < THROW_MIN_INTERVAL_MS) return client.error('too-fast', '너무 빨리 던졌어요');
        const data = sanitizeThrow(msg.data);
        if (!data) return client.error('bad-throw', '투구 값이 올바르지 않아요');
        const why = room.game.canThrow(client.id);
        if (why) return client.error('not-your-turn', why);
        client.lastThrowAt = now;
        return room.addThrow(client, data);
      }
      default:
        return client.error('unknown', `모르는 메시지: ${msg.type}`);
    }
  }

  handleParty(client, room, msg) {
    const game = room.game;
    if (msg.type === 'start') {
      const why = game.start();
      if (why) return client.error('cant-start', why);
      return room.broadcastGame();
    }
    if (msg.type === 'newGame') {
      if (client.role !== 'viewer') return client.error('bad-role', '게임 화면에서만 할 수 있어요');
      game.newGame();
      return room.broadcastGame();
    }
    if (client.role !== 'controller') return client.error('bad-role', '컨트롤러만 보낼 수 있어요');
    if (msg.type === 'swing') {
      const now = Date.now();
      if (now - client.lastThrowAt < SWING_MIN_INTERVAL_MS) return;
      client.lastThrowAt = now;
      // 시계가 크게 틀린 값은 받은 시각으로 대신
      let at = Number(msg.at);
      if (!Number.isFinite(at) || Math.abs(at - now) > 3000) at = now;
      game.swing(client.id, {
        at, power: clampNum(msg.power, 0, 50, 1), acc: clampNum(msg.acc, 0, 300), rot: clampNum(msg.rot, 0, 5000), tap: !!msg.tap,
      });
      if (game.dirty) { game.dirty = false; room.broadcastGame(); }
      return;
    }
    if (msg.type === 'aim' || msg.type === 'state') return;
    return client.error('unknown', `모르는 메시지: ${msg.type}`);
  }

  hello(client, msg) {
    if (client.room) return client.error('already', '이미 방에 들어와 있어요');
    const role = msg.role === 'controller' ? 'controller' : msg.role === 'viewer' ? 'viewer' : null;
    if (!role) return client.error('bad-role', 'role은 viewer 또는 controller');

    let code = String(msg.room || '').toUpperCase().trim();
    let room;
    if (role === 'viewer') {
      if (!code) code = this.newCode();
      if (!RoomManager.isValidCode(code)) return client.error('bad-room', '방 코드는 4글자예요');
      const kind = KINDS.includes(msg.game) ? msg.game : 'bowling';
      const existing = this.rooms.get(code);
      if (existing && existing.kind !== kind) {
        return client.error('wrong-game', `방 ${code}은 다른 게임(${existing.kind}) 방이에요`, { kind: existing.kind });
      }
      room = existing || this.getOrCreate(code, kind);
      room.viewers.add(client);
    } else {
      room = this.rooms.get(code);
      if (!room) return client.error('no-room', `방 ${code || '(없음)'}을 찾을 수 없어요. 게임 화면을 먼저 열어 주세요.`);
      if (!room.party && room.players.size >= MAX_PLAYERS) return client.error('room-full', `방이 꽉 찼어요 (최대 ${MAX_PLAYERS}명)`);
      client.name = uniqueName(room, cleanName(msg.name, `플레이어${room.players.size + 1}`));
      if (room.party && room.players.size >= MAX_PARTY_PLAYERS) return client.error('room-full', `방이 꽉 찼어요 (최대 ${MAX_PARTY_PLAYERS}명)`);
      room.players.set(client.id, client);
      room.game.join(client.id, client.name);
    }
    client.role = role;
    client.room = room;
    client.send({ type: 'welcome', id: client.id, role, room: room.code, kind: room.kind, name: client.name, history: room.history, ...gameFields(room) });
    room.broadcast(room.summary());
    room.broadcastGame();
  }

  leave(client) {
    this.clients.delete(client);
    const room = client.room;
    if (!room) return;
    room.players.delete(client.id);
    room.viewers.delete(client);
    if (client.role === 'controller') room.game.leave(client.id);
    client.room = null;
    if (room.empty) { room.close(); this.rooms.delete(room.code); }
    else { room.broadcast(room.summary()); room.broadcastGame(); }
  }

  heartbeat() {
    for (const c of this.clients) {
      if (!c.alive) { c.ws.terminate(); continue; }
      c.alive = false;
      try { c.ws.ping(); } catch {}
    }
  }

  closeAll() {
    for (const r of this.rooms.values()) r.close();
    for (const c of this.clients) c.ws.terminate();
  }
}

module.exports = { RoomManager, sanitizeThrow };
