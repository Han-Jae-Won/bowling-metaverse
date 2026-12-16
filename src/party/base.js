'use strict';
/*
 * 파티 게임 공통 틀 (야구 타격, 펀치, 달리기, 줄다리기, 낚시)
 *
 * 휴대폰은 "휘두름" 하나만 보낸다: { at(서버 시각 ms), power(1 이상, 세기), acc(m/s²), rot(deg/s), tap? }
 * 방향·각도는 안 쓰고, 언제 휘둘렀는지(타이밍), 몇 번 흔들었는지(횟수), 얼마나 셌는지(세기)만 쓴다.
 * 그래서 폰 종류나 쥐는 법이 달라도 감도 조정 없이 거의 똑같이 동작한다.
 *
 * 흐름: lobby → (시작) countdown 3초 → play → result → (다시 시작) countdown ...
 * prompt는 휴대폰에 보일 안내 { prompt, hot(지금 할 차례, 진동), wait(지금은 움직여도 소용없음) }.
 * 하위 게임은 onStart, onSwing, onTick, snapshotExtra, playerExtra, prompt, rankValue, scoreText 를 채운다.
 * 서버(Room)가 100ms마다 tick()을 부르고, dirty면 game 메시지를 방 전체에 보낸다.
 * 순간 효과(타격, 입질 등)는 emit({ type:'fx', fx, ... })로 바로 보낸다.
 */

const COUNTDOWN_MS = 3000;

class PartyGame {
  constructor({ emit = () => {}, now = () => Date.now(), random = Math.random } = {}) {
    this.emit = emit;
    this.now = now;
    this.random = random;
    this.cards = [];        // { name, clientId, connected, score, ... }
    this.phase = 'lobby';
    this.number = 1;
    this.countdownTo = null;
    this.startedAt = null;
    this.endsAt = null;
    this.message = '';
    this.dirty = true;
    this.pending = null;    // Room 공통 코드(새 게임 막기)용. 파티 게임은 항상 null
  }

  static get minPlayers() { return 1; }

  // ---------- 참가 ----------
  join(clientId, name) {
    let card = this.cards.find((c) => !c.connected && c.name === name);
    if (card) {
      card.clientId = clientId;
      card.connected = true;
    } else {
      card = { name, clientId, connected: true, score: 0 };
      this.resetCard(card);
      this.cards.push(card);
      if (this.phase === 'play' || this.phase === 'countdown') this.onLateJoin(card);
    }
    this.dirty = true;
    return card;
  }

  leave(clientId) {
    const idx = this.cards.findIndex((c) => c.clientId === clientId);
    if (idx < 0) return;
    const card = this.cards[idx];
    card.connected = false;
    card.clientId = null;
    if (this.phase === 'lobby') this.cards.splice(idx, 1);
    else this.onLeave(card);
    this.dirty = true;
  }

  card(clientId) { return this.cards.find((c) => c.clientId === clientId && c.connected) || null; }
  get active() { return this.cards.filter((c) => c.connected); }

  // ---------- 진행 ----------
  /** 시작할 수 없으면 이유(문자열) */
  start() {
    if (this.phase === 'countdown' || this.phase === 'play') return '이미 게임 중이에요';
    const need = this.constructor.minPlayers;
    if (this.active.length < need) return need > 1 ? `${need}명 이상 있어야 시작할 수 있어요` : '휴대폰으로 한 명 이상 들어와야 시작할 수 있어요';
    this.cards = this.cards.filter((c) => c.connected);
    for (const c of this.cards) { c.score = 0; this.resetCard(c); }
    if (this.phase === 'result') this.number++;
    this.phase = 'countdown';
    this.countdownTo = this.now() + COUNTDOWN_MS;
    this.endsAt = null;
    this.message = '';
    this.resetGame();
    this.dirty = true;
    return null;
  }

  /** 새 게임: 대기실로 돌아간다 */
  newGame() {
    this.cards = this.cards.filter((c) => c.connected);
    for (const c of this.cards) { c.score = 0; this.resetCard(c); }
    this.phase = 'lobby';
    this.countdownTo = null;
    this.endsAt = null;
    this.message = '';
    this.number++;
    this.resetGame();
    this.dirty = true;
  }

  finish(message = '') {
    this.phase = 'result';
    this.endsAt = null;
    this.message = message;
    this.onFinish();
    this.dirty = true;
  }

  tick() {
    const now = this.now();
    if (this.phase === 'countdown' && now >= this.countdownTo) {
      this.phase = 'play';
      this.startedAt = now;
      this.countdownTo = null;
      this.onStart(now);
      this.dirty = true;
    }
    if (this.phase === 'play') {
      this.onTick(now);
      if (this.endsAt && now >= this.endsAt && this.phase === 'play') this.onTimeUp(now);
    }
    const d = this.dirty;
    this.dirty = false;
    return d;
  }

  swing(clientId, sw) {
    const card = this.card(clientId);
    if (!card || this.phase !== 'play') return;
    this.onSwing(card, sw, this.now());
  }

  // ---------- 순위 ----------
  ranked() {
    return this.cards.slice().sort((a, b) => this.rankValue(b) - this.rankValue(a));
  }

  snapshot() {
    const ranked = this.ranked();
    const place = new Map(ranked.map((c, i) => [c, i + 1]));
    return {
      kind: this.constructor.kind,
      title: this.constructor.title,
      number: this.number,
      phase: this.phase,
      now: this.now(),
      countdownTo: this.countdownTo,
      startedAt: this.startedAt,
      endsAt: this.endsAt,
      message: this.message,
      pending: null,
      current: null,
      players: this.cards.map((c) => ({
        id: c.clientId, name: c.name, connected: c.connected,
        score: c.score, scoreText: this.scoreText(c), place: place.get(c),
        ...this.promptFor(c, place.get(c)),
        ...this.playerExtra(c),
      })),
      ...this.snapshotExtra(),
    };
  }

  promptFor(c, place) {
    if (this.phase === 'lobby') return { prompt: '모두 들어오면 시작을 눌러요', hot: false };
    if (this.phase === 'countdown') return { prompt: '준비…', hot: false };
    if (this.phase === 'result') return { prompt: `끝! ${place}등 · ${this.scoreText(c)}`, hot: false };
    return this.prompt(c);
  }

  // ---------- 하위 게임이 채우는 부분 ----------
  resetCard() {}
  resetGame() {}
  onLateJoin() {}
  onLeave() {}
  onStart() {}
  onSwing() {}
  onTick() {}
  onTimeUp() { this.finish(); }
  onFinish() {}
  prompt() { return { prompt: '', hot: false }; }
  rankValue(c) { return c.score; }
  scoreText(c) { return `${c.score}점`; }
  playerExtra() { return {}; }
  snapshotExtra() { return {}; }
}

module.exports = { PartyGame, COUNTDOWN_MS };
