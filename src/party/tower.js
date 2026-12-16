'use strict';
/*
 * 🪜 3D 입체 사다리·뱀 타워 레이스: 36층 나선 유적 타워 정상을 먼저 밟으면 승리!
 *  - 1~8명 대전(1명 시 AI 도전자 투입).
 *  - 조작: A 주사위 굴리기(1~6), B 방해 번개(선두 2칸 후퇴, 2회 보유).
 */
const { PartyGame } = require('./base');
const W = require('../../public/tower-world.js');

const R = W.RULES;
const AI_ID = '__ai__';

class TowerGame extends PartyGame {
  static get kind() { return 'tower'; }
  static get title() { return '3D 사다리·뱀 타워 레이스'; }
  static get tickMs() { return 50; }
  static get buttons() { return { A: '주사위', B: '방해 번개' }; }
  static get defaultName() { return '등반가'; }

  resetCard(c) { c.slot = -1; }

  resetGame() {
    this.roster = []; // [{ id, name, ai, slot, pos, zaps }]
    this.turnIdx = 0;
    this.stage = 'roll'; // 'roll' | 'rolling' | 'pause'
    this.stageUntil = 0;
    this.turnEndsAt = 0;
    this.aiActAt = 0;
    this.die = 1;
  }

  onStart(now) {
    const active = this.cards.slice(0, 8);
    this.roster = active.map((c, i) => {
      c.slot = i; c.score = 0;
      return { id: c.clientId, name: c.name, ai: false, slot: i, pos: 0, zaps: R.START_ZAPS };
    });
    if (this.roster.length === 1) {
      this.roster.push({ id: AI_ID, name: 'AI 도전자', ai: true, slot: 1, pos: 0, zaps: R.START_ZAPS });
    }
    this.turnIdx = 0;
    this.endsAt = now + R.DURATION_MS;
    this.beginTurn(now);
  }

  cur() { return this.roster[this.turnIdx] || null; }

  syncScores() {
    for (const c of this.cards) {
      const r = this.roster.find((o) => o.id === c.clientId);
      if (r) c.score = r.pos;
    }
  }

  beginTurn(now) {
    const r = this.cur();
    if (!r) return;
    this.stage = 'roll';
    this.turnEndsAt = now + R.TURN_MS;
    this.aiActAt = r.ai ? now + R.AI_DELAY_MS : 0;
    this.dirty = true;
  }

  rollDie(now) {
    const r = this.cur();
    if (!r || this.stage !== 'roll') return;
    this.die = 1 + Math.floor(this.random() * 6);
    this.stage = 'rolling';
    this.stageUntil = now + R.ROLL_MS;
    this.emit({ type: 'fx', fx: 'dice', player: r.id, name: r.name, die: this.die });
    this.dirty = true;
  }

  useZap(now) {
    const r = this.cur();
    if (!r || this.stage !== 'roll' || r.zaps <= 0) return;
    const others = this.roster.filter((o) => o.id !== r.id && o.pos > 0);
    if (!others.length) return;
    others.sort((a, b) => b.pos - a.pos);
    const target = others[0];
    r.zaps--;
    target.pos = Math.max(0, target.pos - 2);
    this.syncScores();
    this.emit({ type: 'fx', fx: 'zap', player: target.id, by: r.id, name: target.name, byName: r.name, pos: target.pos });
    this.dirty = true;
  }

  land(now) {
    const r = this.cur();
    if (!r) return;
    let next = r.pos + this.die;
    if (next > W.MAX_STEP) next = W.MAX_STEP - (next - W.MAX_STEP); // 초과 시 튕김
    r.pos = next;
    if (W.LADDERS[r.pos]) {
      const to = W.LADDERS[r.pos];
      r.pos = to;
      this.emit({ type: 'fx', fx: 'ladder', player: r.id, name: r.name, to });
    } else if (W.SNAKES[r.pos]) {
      const to = W.SNAKES[r.pos];
      r.pos = to;
      this.emit({ type: 'fx', fx: 'snakeSlide', player: r.id, name: r.name, to });
    }
    this.syncScores();
    if (r.pos >= W.MAX_STEP) {
      this.finish(`🏆 ${r.name} 타워 정상 정복!`);
      return;
    }
    this.stage = 'pause';
    this.stageUntil = now + R.PAUSE_MS;
    this.dirty = true;
  }

  advanceTurn(now) {
    if (!this.roster.length) return;
    this.turnIdx = (this.turnIdx + 1) % this.roster.length;
    this.beginTurn(now);
  }

  input(clientId, msg) {
    const c = this.card(clientId);
    if (!c || this.phase !== 'play' || msg.type !== 'button') return;
    const r = this.cur();
    if (!r || r.id !== clientId) return;
    const now = this.now();
    if (msg.b === 'A') this.rollDie(now);
    else if (msg.b === 'B') this.useZap(now);
  }

  onTick(now) {
    const r = this.cur();
    if (!r) return;
    if (this.stage === 'rolling' && now >= this.stageUntil) { this.land(now); return; }
    if (this.stage === 'pause' && now >= this.stageUntil) { this.advanceTurn(now); return; }
    if (r.ai && this.stage === 'roll' && now >= this.aiActAt) {
      const lead = this.roster.find((o) => o.id !== r.id && o.pos > r.pos + 4);
      if (lead && r.zaps > 0 && this.random() < 0.5) this.useZap(now);
      this.rollDie(now);
      return;
    }
    if (this.stage === 'roll' && now >= this.turnEndsAt) this.rollDie(now);
  }

  onLeave(c, voluntary) {
    if (this.phase !== 'play') return;
    const i = this.roster.findIndex((r) => r.id === c.clientId);
    if (i < 0) return;
    if (voluntary) {
      this.roster.splice(i, 1);
      if (!this.roster.length) return;
      if (i < this.turnIdx) this.turnIdx--;
      else if (i === this.turnIdx) { this.turnIdx %= this.roster.length; this.beginTurn(this.now()); }
      return;
    }
    if (i === this.turnIdx) this.advanceTurn(this.now());
  }

  onTimeUp() {
    const best = this.ranked()[0];
    this.finish(best ? `🏆 ${best.name} (${best.score}층)` : '');
  }

  prompt(c) {
    const r = this.cur();
    const me = this.roster.find((o) => o.id === c.clientId);
    if (!me) return { prompt: '👀 관전 중', hot: false };
    if (r && r.id === c.clientId && this.stage === 'roll') {
      return { prompt: `🎲 내 차례! A 주사위${me.zaps > 0 ? ` · B 방해 번개(${me.zaps})` : ''}`, hot: true };
    }
    return { prompt: `⏳ ${r ? r.name : ''} 차례 (내 위치 ${me.pos}/${W.MAX_STEP}층)`, hot: false };
  }

  scoreText(c) { return `${c.score}/${W.MAX_STEP}층`; }
  rankValue(c) { return c.score; }
  playerExtra(c) {
    const r = this.roster.find((o) => o.id === c.clientId);
    return { slot: c.slot, zaps: r ? r.zaps : 0, coolA: 0, coolB: 0 };
  }
  snapshotExtra() {
    const r = this.cur();
    return {
      roster: this.roster.map((o) => ({ ...o, score: o.pos })),
      turnOwner: r ? r.id : null, turnName: r ? r.name : '', stage: this.stage, die: this.die,
    };
  }
}

module.exports = { TowerGame };
