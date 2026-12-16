'use strict';
/*
 * 방(room) 관리와 메시지 프로토콜.
 * 3단계(멀티플레이)에서 차례·점수 로직을 이 파일의 Room에 붙이면 된다.
 *
 * 클라이언트 → 서버
 *   { type:'hello', role:'viewer'|'controller', room?, name? }
 *   { type:'aim', aim }                      컨트롤러, 잡기 전 조준(-1~1)
 *   { type:'state', state:'idle'|'gripping'} 컨트롤러 상태
 *   { type:'throw', data:{ speed, angle, spin, aim, ... } }
 *   { type:'ping' }
 * 서버 → 클라이언트
 *   { type:'welcome', id, role, room, name, history }
 *   { type:'room', room, players:[{id,name,throws}], viewers }
 *   { type:'aim'|'state', player, ... }      뷰어에게만
 *   { type:'throw', id, player, name, n, at, data }  방 전체
 *   { type:'error', code, message }
 *   { type:'pong', t }
 */

const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // 헷갈리는 글자(0,O,1,I,L) 제외
const CODE_RE = /^[A-Z0-9]{4}$/;
const MAX_PLAYERS = 8;
const MAX_HISTORY = 50;
const THROW_MIN_INTERVAL_MS = 800;
const AIM_MIN_INTERVAL_MS = 40;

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

class Room {
  constructor(code) {
    this.code = code;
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

  broadcast(msg, { viewersOnly = false } = {}) {
    const str = JSON.stringify(msg);
    for (const c of this.viewers) c.sendRaw(str);
    if (!viewersOnly) for (const c of this.players.values()) c.sendRaw(str);
  }

  addThrow(client, data) {
    const entry = {
      type: 'throw',
      id: ++this.throwSeq,
      player: client.id,
      name: client.name,
      n: ++client.throws,
      at: Date.now(),
      data,
    };
    this.history.push(entry);
    if (this.history.length > MAX_HISTORY) this.history.shift();
    this.broadcast(entry);
    this.broadcast(this.summary());
    return entry;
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
  error(code, message) { this.send({ type: 'error', code, message }); }
}

class RoomManager {
  constructor() {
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

  getOrCreate(code) {
    let r = this.rooms.get(code);
    if (!r) { r = new Room(code); this.rooms.set(code, r); }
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
    if (msg.type === 'ping') return client.send({ type: 'pong', t: msg.t ?? null });
    if (msg.type === 'hello') return this.hello(client, msg);
    if (!client.room) return client.error('no-hello', '먼저 방에 들어가야 해요');

    const room = client.room;
    if (client.role !== 'controller') return client.error('bad-role', '컨트롤러만 보낼 수 있어요');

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
        client.lastThrowAt = now;
        return room.addThrow(client, data);
      }
      default:
        return client.error('unknown', `모르는 메시지: ${msg.type}`);
    }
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
      room = this.getOrCreate(code);
      room.viewers.add(client);
    } else {
      room = this.rooms.get(code);
      if (!room) return client.error('no-room', `방 ${code || '(없음)'}을 찾을 수 없어요. 게임 화면을 먼저 열어 주세요.`);
      if (room.players.size >= MAX_PLAYERS) return client.error('room-full', `방이 꽉 찼어요 (최대 ${MAX_PLAYERS}명)`);
      client.name = cleanName(msg.name, `플레이어${room.players.size + 1}`);
      room.players.set(client.id, client);
    }
    client.role = role;
    client.room = room;
    client.send({ type: 'welcome', id: client.id, role, room: room.code, name: client.name, history: room.history });
    room.broadcast(room.summary());
  }

  leave(client) {
    this.clients.delete(client);
    const room = client.room;
    if (!room) return;
    room.players.delete(client.id);
    room.viewers.delete(client);
    client.room = null;
    if (room.empty) this.rooms.delete(room.code);
    else room.broadcast(room.summary());
  }

  heartbeat() {
    for (const c of this.clients) {
      if (!c.alive) { c.ws.terminate(); continue; }
      c.alive = false;
      try { c.ws.ping(); } catch {}
    }
  }

  closeAll() {
    for (const c of this.clients) c.ws.terminate();
  }
}

module.exports = { RoomManager, sanitizeThrow };
