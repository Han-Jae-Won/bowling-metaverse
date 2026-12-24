'use strict';
/*
 * 방(room) 관리와 메시지 프로토콜. 게임 진행은 src/party/*.js(지금은 너구리 게임 하나).
 * 게임 화면(뷰어)이 방을 만들고, 휴대폰(컨트롤러 = 게임패드)이 방 코드로 들어온다.
 *
 * 클라이언트 → 서버
 *   { type:'hello', role:'viewer'|'controller', room?, name?, game? }   game 기본 'raccoon'
 *   { type:'pad', x, y }                     컨트롤러: 방향키(-1~1, y+가 위)
 *   { type:'button', b:'A'|'B' }             컨트롤러: 버튼
 *   { type:'act', a, i?, k?, ... }          컨트롤러: 휴대폰 화면 터치(카드 내기, 투표 등). 뜻은 게임마다 다름
 *   { type:'vote', kind }                    컨트롤러: 파티 모드 다음 게임 투표
 *   { type:'start' }                         시작(뷰어나 컨트롤러 누구나)
 *   { type:'newGame' }                       뷰어: 대기실로
 *   { type:'leave' }                         방에서 나가기(뷰어나 컨트롤러)
 *   { type:'ping', t }
 * 서버 → 클라이언트
 *   { type:'welcome', id, role, room, kind, name, game }
 *   { type:'left', room }                    방 나가기 완료 응답
 *   { type:'room', room, players:[{id,name}], viewers }
 *   { type:'game', game }                    게임 상태. 화면에는 틱마다(약 33ms), 휴대폰에는 최대 100ms마다
 *                                            (입력·입장 등으로 바뀐 상태와 단계 변화는 바로)
 *   { type:'private', data }                 그 휴대폰에만 가는 내용(손패, 정체). 게임의 secret(). 없으면 data=null
 *   { type:'party', party }                  파티 모드 상태(단계, 투표, 합산 점수). src/party-mode.js
 *   { type:'goto', kind }                    파티 모드: 게임 화면이 이 게임 페이지로 옮겨 갈 것
 *   { type:'fx', fx, ... }                   순간 효과(먹기, 개 짖음, 잡힘 등)
 *   { type:'error', code, message, kind? }
 *   { type:'pong', t, st }                   st = 서버 시각(시계 맞추기용)
 */

const { PARTY } = require('./party');
const { PartySession, HubGame } = require('./party-mode');

const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // 헷갈리는 글자(0,O,1,I,L) 제외
const CODE_RE = /^[A-Z0-9]{4}$/;
const MAX_PLAYERS = 12;
const MAX_ROOMS = 200;
const MAX_MSG_PER_SEC = 180;
const DEFAULT_KIND = 'raccoon';
const KINDS = Object.keys(PARTY);
const TICK_MS = 100;
const PARTY_KIND = 'party';       // 파티 모드 방(게임을 이어서 하며 방은 그대로)
const PARTY_EMPTY_MS = 20000;      // 화면이 다음 게임 페이지로 옮겨 가는 동안 방을 지우지 않는다
// 휴대폰(게임패드)은 위치를 그리지 않으니 진행 중 상태를 이 간격으로만 보낸다.
// 30Hz로 계속 받으면 폰 메인 스레드와 무선 구간이 바빠져 터치 입력이 늦게 나간다.
const PAD_GAME_MS = 100;

function cleanName(name, fallback) {
  const s = String(name || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 16);
  return s || fallback;
}

/** 같은 방에 같은 이름이 접속해 있으면 뒤에 숫자를 붙인다(같은 이름으로 다시 들어오면 점수를 이어받기 때문) */
function uniqueName(room, name) {
  const used = new Set([...room.players.values()].map((c) => c.name));
  if (!used.has(name)) return name;
  for (let i = 2; ; i++) if (!used.has(`${name}${i}`)) return `${name}${i}`;
}

class Room {
  constructor(code, opts = {}) {
    this.code = code;
    this.opts = opts;
    this.profiles = opts.profiles || null;
    this.players = new Map(); // id -> client
    this.viewers = new Set();
    this.padSentAt = 0;
    this.padPhase = null;
    this.padPending = null; // 휴대폰에 아직 못 보낸 최신 상태(문자열)
    this.emptySince = null;
    this.party = null;
    this.setGame(opts.kind === PARTY_KIND || KINDS.includes(opts.kind) ? opts.kind : DEFAULT_KIND);
    if (this.kind === PARTY_KIND) this.party = new PartySession(this, opts.partyOpts);
  }

  /** 방에 새 게임을 올린다. 들어와 있는 사람은 그대로 새 게임에 참가한다(파티 모드에서 게임을 바꿀 때) */
  setGame(kind) {
    this.kind = kind;
    const Game = kind === PARTY_KIND ? HubGame : PARTY[kind];
    this.game = new Game({ emit: (m) => this.broadcast(m) });
    this.settledNumber = 0;
    this.padPhase = null;
    this.padPending = null;
    for (const c of this.players.values()) this.game.join(c.id, c.name, c.meta);
    clearInterval(this.ticker);
    // 게임 코드에 버그가 있어도 서버 전체가 죽지 않게
    this.ticker = setInterval(() => {
      try {
        if (this.game.tick()) {
          this.maybeSettle();
          this.broadcastGame(false);
        } else if (this.padPending && Date.now() - this.padSentAt >= PAD_GAME_MS) {
          this.sendPads(this.padPending);
        }
        if (this.party) {
          this.party.tick();
          if (!this.empty) this.emptySince = null;
          else if (!this.emptySince) this.emptySince = Date.now();
          else if (Date.now() - this.emptySince > PARTY_EMPTY_MS && this.opts.onExpire) this.opts.onExpire(this);
        }
      } catch (e) { console.error(e); }
    }, this.opts.tickMs || Game.tickMs || TICK_MS);
    if (this.ticker.unref) this.ticker.unref();
  }

  maybeSettle() {
    if (!this.profiles || this.game.phase !== 'result') return;
    if (this.settledNumber === this.game.number) return;
    this.settledNumber = this.game.number;
    const rewards = this.profiles.settleMatch(this.kind, this.game.ranked());
    this.game.matchRewards = rewards;
    // 업데이트된 레벨·티어 즉시 카드에 반영
    for (const c of this.game.cards) {
      const rw = rewards[c.clientId];
      if (rw) { c.level = rw.level; c.tier = rw.tier; }
    }
    if (Object.keys(rewards).length) this.broadcast({ type: 'rewards', rewards });
  }

  get empty() { return this.players.size === 0 && this.viewers.size === 0; }

  summary() {
    return { type: 'room', room: this.code, players: [...this.players.values()].map((c) => ({ id: c.id, name: c.name })), viewers: this.viewers.size };
  }

  gameMsg() { return { type: 'game', game: this.game.snapshot() }; }
  /** urgent=false(틱마다 보내는 진행 상태)면 휴대폰에는 PAD_GAME_MS마다만 보낸다 */
  broadcastGame(urgent = true) {
    const str = JSON.stringify(this.gameMsg());
    for (const c of this.viewers) c.sendRaw(str);
    const phase = this.game.phase;
    if (urgent || phase !== this.padPhase || Date.now() - this.padSentAt >= PAD_GAME_MS) this.sendPads(str);
    else this.padPending = str;
  }

  sendPads(str) {
    this.padSentAt = Date.now();
    this.padPhase = this.game.phase;
    this.padPending = null;
    for (const c of this.players.values()) c.sendRaw(str);
    this.sendSecrets();
  }

  /** 손패·정체처럼 본인만 볼 것을 각자에게. 바뀌었을 때만 보낸다 */
  sendSecrets() {
    for (const c of this.players.values()) {
      const card = this.game.card(c.id);
      const str = JSON.stringify({ type: 'private', data: (card && this.game.secret(card)) || null });
      if (str === c.lastSecret) continue;
      c.lastSecret = str;
      c.sendRaw(str);
    }
  }

  broadcast(msg) {
    const str = JSON.stringify(msg);
    for (const c of this.viewers) c.sendRaw(str);
    for (const c of this.players.values()) c.sendRaw(str);
  }

  close() { clearInterval(this.ticker); }
}

class Client {
  constructor(ws, id) {
    this.ws = ws;
    this.id = id;
    this.role = null;
    this.room = null;
    this.name = null;
    this.meta = null;
    this.lastSecret = null;
    this.alive = true;
    this.rateWin = 0;
    this.rateCount = 0;
    this.rateWarned = false;
  }
  allowMsg(limit) {
    const sec = Math.floor(Date.now() / 1000);
    if (sec !== this.rateWin) { this.rateWin = sec; this.rateCount = 0; this.rateWarned = false; }
    if (++this.rateCount <= limit) return true;
    if (!this.rateWarned) { this.rateWarned = true; this.error('rate-limit', '요청이 너무 빨라요'); }
    return false;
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
    if (!r) {
      r = new Room(code, { ...this.opts, kind, onExpire: (x) => { x.close(); this.rooms.delete(x.code); } });
      this.rooms.set(code, r);
    }
    return r;
  }

  connect(ws) {
    if (ws._socket && typeof ws._socket.setNoDelay === 'function') ws._socket.setNoDelay(true);
    const client = new Client(ws, `p${this.nextId++}`);
    this.clients.add(client);
    const limit = this.opts.maxMsgPerSec || MAX_MSG_PER_SEC;
    ws.on('pong', () => { client.alive = true; });
    ws.on('message', (raw) => {
      if (!client.allowMsg(limit)) return;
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
    const game = room.game;
    switch (msg.type) {
      case 'start': {
        if (room.party) {
          const no = room.party.start();
          if (no) return client.error('cant-start', no);
          return room.broadcastGame();
        }
        const why = game.start();
        if (why) return client.error('cant-start', why);
        return room.broadcastGame();
      }
      case 'newGame':
        if (client.role !== 'viewer') return client.error('bad-role', '게임 화면에서만 할 수 있어요');
        if (room.party) room.party.skip();
        else game.newGame();
        return room.broadcastGame();
      case 'leave':
        return this.leave(client, { voluntary: true });
      case 'vote':
        if (client.role !== 'controller' || !room.party) return client.error('bad-role', '파티 모드에서만 투표할 수 있어요');
        return room.party.vote(client.id, msg.kind);
      case 'act':
      case 'pad':
      case 'button': {
        if (client.role !== 'controller') return client.error('bad-role', '컨트롤러만 보낼 수 있어요');
        game.input(client.id, msg);
        if (game.dirty) { game.dirty = false; room.maybeSettle(); room.broadcastGame(msg.type !== 'pad'); }
        return;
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
      const kind = msg.game === PARTY_KIND || KINDS.includes(msg.game) ? msg.game : DEFAULT_KIND;
      const existing = this.rooms.get(code);
      if (existing && msg.game && existing.kind !== kind) {
        return client.error('wrong-game', `방 ${code}은 다른 게임(${existing.kind}) 방이에요`, { kind: existing.kind });
      }
      if (!existing && this.rooms.size >= (this.opts.maxRooms || MAX_ROOMS)) {
        return client.error('too-many-rooms', '방이 너무 많아요. 잠시 후 다시 시도해 주세요.');
      }
      room = existing || this.getOrCreate(code, kind);
      room.viewers.add(client);
    } else {
      room = this.rooms.get(code);
      if (!room) return client.error('no-room', `방 ${code || '(없음)'}을 찾을 수 없어요. 게임 화면을 먼저 열어 주세요.`);
      if (room.players.size >= MAX_PLAYERS) return client.error('room-full', `방이 꽉 찼어요 (최대 ${MAX_PLAYERS}명)`);
      const prefix = room.game.constructor.defaultName || '플레이어';
      client.name = uniqueName(room, cleanName(msg.name, `${prefix}${room.players.size + 1}`));
      let meta = null;
      if (this.opts.profiles && msg.profileId) {
        const p = this.opts.profiles.getOrCreate(msg.profileId, client.name);
        if (p) {
          const pv = this.opts.profiles.publicView(p);
          meta = { profileId: p.id, level: pv.level, tier: pv.tier, cosmetics: pv.resolvedCosmetics };
        }
      } else if (msg.cosmetics && typeof msg.cosmetics === 'object') {
        meta = { profileId: msg.profileId || null, level: Number(msg.level) || 1, cosmetics: msg.cosmetics };
      }
      client.meta = meta;
      client.lastSecret = null;
      room.players.set(client.id, client);
      room.game.join(client.id, client.name, meta);
    }
    client.role = role;
    client.room = room;
    client.send({ type: 'welcome', id: client.id, role, room: room.code, kind: room.kind, name: client.name, game: room.game.snapshot() });
    if (room.party) {
      if (role === 'viewer') room.party.viewerReady();
      client.send(room.party.message());
    }
    room.broadcast(room.summary());
    room.broadcastGame();
  }

  leave(client, { voluntary = false } = {}) {
    if (!voluntary) this.clients.delete(client);
    const room = client.room;
    if (!room) return;
    const code = room.code;
    const prevRole = client.role;
    room.players.delete(client.id);
    room.viewers.delete(client);
    if (prevRole === 'controller') room.game.leave(client.id, voluntary);
    client.room = null;
    client.role = null;
    if (voluntary) client.send({ type: 'left', room: code });
    if (voluntary && prevRole === 'viewer' && room.viewers.size === 0 && room.players.size > 0) {
      for (const p of room.players.values()) {
        p.room = null;
        p.role = null;
        p.error('room-closed', '방장이 게임방을 닫았어요.');
      }
      room.players.clear();
    }
    if (room.empty) {
      // 파티 방은 잠깐 비어도(페이지 이동) 남겨 둔다. 스스로 나가서 빈 방은 바로 정리
      if (!room.party || voluntary) { room.close(); this.rooms.delete(code); }
    } else { room.broadcast(room.summary()); room.broadcastGame(); }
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

  listRooms(kind = null) {
    const out = [];
    for (const r of this.rooms.values()) {
      if (r.viewers.size === 0) continue;
      if (kind && r.kind !== kind) continue;
      out.push({
        code: r.code,
        kind: r.kind,
        title: r.game.constructor.title,
        phase: r.game.phase,
        players: r.players.size,
        maxPlayers: MAX_PLAYERS,
        viewers: r.viewers.size,
        names: [...r.players.values()].map((c) => c.name),
      });
    }
    return out;
  }
}

module.exports = { RoomManager };
