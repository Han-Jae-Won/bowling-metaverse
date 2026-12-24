'use strict';
/*
 * 게임패드 게임 공통 틀 (지금은 너구리 게임). 휴대폰 입력은 input()으로 들어온다.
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
    this.matchRewards = null;
    this.dirty = true;
    this.pending = null;    // Room 공통 코드(새 게임 막기)용. 파티 게임은 항상 null
    this.resetGame();
  }

  static get minPlayers() { return 1; }
  static get defaultName() { return '플레이어'; }

  // ---------- 참가 ----------
  join(clientId, name, meta = null) {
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
    if (meta) {
      if (meta.profileId) card.profileId = meta.profileId;
      if (meta.level != null) card.level = meta.level;
      if (meta.tier) card.tier = meta.tier;
      if (meta.cosmetics) card.cosmetics = meta.cosmetics;
    }
    this.dirty = true;
    return card;
  }

  leave(clientId, voluntary = false) {
    const idx = this.cards.findIndex((c) => c.clientId === clientId);
    if (idx < 0) return;
    const card = this.cards[idx];
    card.connected = false;
    if (this.phase === 'lobby') {
      card.clientId = null;
      this.cards.splice(idx, 1);
    } else if (voluntary) {
      // 휴대폰에서 '나가기'를 누르면 진행 중이든 결과 화면이든 바로 빠진다.
      // 사람이 아무도 안 남으면 게임 화면도 대기실(QR)로 돌아간다.
      if (this.phase !== 'result') this.onLeave(card, true);
      card.clientId = null;
      this.cards.splice(idx, 1);
      if (this.active.length === 0) {
        this.newGame();
        return;
      }
    } else {
      this.onLeave(card, false);
      card.clientId = null;
    }
    this.dirty = true;
  }

  card(clientId) { return this.cards.find((c) => c.clientId === clientId && c.connected) || null; }
  get active() { return this.cards.filter((c) => c.connected && !c.bot); }

  addBot(name) {
    const id = `__npc${this.cards.length + 1}__`;
    const card = { name, clientId: id, connected: true, bot: true, score: 0 };
    this.resetCard(card);
    this.cards.push(card);
    return card;
  }

  // ---------- 진행 ----------
  /** 시작할 수 없으면 이유(문자열) */
  start() {
    if (this.phase === 'countdown' || this.phase === 'play') return '이미 게임 중이에요';
    const need = this.constructor.minPlayers;
    if (this.active.length < need) return need > 1 ? `${need}명 이상 있어야 시작할 수 있어요` : '휴대폰으로 한 명 이상 들어와야 시작할 수 있어요';
    this.cards = this.cards.filter((c) => c.connected && !c.bot);
    for (const c of this.cards) { c.score = 0; this.resetCard(c); }
    if (this.phase === 'result') this.number++;
    this.phase = 'countdown';
    this.countdownTo = this.now() + COUNTDOWN_MS;
    this.endsAt = null;
    this.message = '';
    this.matchRewards = null;
    this.resetGame();
    this.dirty = true;
    return null;
  }

  /** 새 게임: 대기실로 돌아간다 */
  newGame() {
    this.cards = this.cards.filter((c) => c.connected && !c.bot);
    for (const c of this.cards) { c.score = 0; this.resetCard(c); }
    this.phase = 'lobby';
    this.countdownTo = null;
    this.endsAt = null;
    this.message = '';
    this.matchRewards = null;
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

  /** 게임패드 입력(너구리 게임 등). 하위 게임이 input()을 덮어쓴다 */
  input() {}

  // ---------- 순위 ----------
  ranked() {
    return this.cards.slice().sort((a, b) => this.rankValue(b) - this.rankValue(a));
  }

  snapshot() {
    const ranked = this.ranked();
    const place = new Map(ranked.map((c, i) => [c, i + 1]));
    return {
      kind: this.constructor.kind,
      buttons: this.constructor.buttons || null,
      title: this.constructor.title,
      number: this.number,
      phase: this.phase,
      now: this.now(),
      countdownTo: this.countdownTo,
      startedAt: this.startedAt,
      endsAt: this.endsAt,
      message: this.message,
      matchRewards: this.matchRewards,
      pending: null,
      current: null,
      players: this.cards.map((c) => ({
        id: c.clientId, name: c.name, connected: c.connected, bot: !!c.bot,
        level: c.level || 1, tier: c.tier || null, cosmetics: c.cosmetics || null,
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
  onTick() {}
  onTimeUp() { this.finish(); }
  onFinish() {}
  prompt() { return { prompt: '', hot: false }; }
  rankValue(c) { return c.score; }
  scoreText(c) { return `${c.score}점`; }
  playerExtra() { return {}; }
  snapshotExtra() { return {}; }
  /**
   * 이 플레이어의 휴대폰에만 보낼 내용(손패, 정체 등). 없으면 null.
   * snapshot()은 방 전체가 받으므로 숨겨야 하는 것은 반드시 여기로만 내보낸다.
   */
  secret() { return null; }
}

module.exports = { PartyGame, COUNTDOWN_MS };
