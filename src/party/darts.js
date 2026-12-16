'use strict';
/*
 * 3D 펍 다트 (DartsGame extends PartyGame)
 *  - 정식 20섹터 원형 다트보드 (Single / Double ×2 / Triple ×3 / Outer Bull 25 / Inner Bullseye 50)
 *  - 턴당 3발 × 5라운드 하이 스코어 대결
 *  - 방향키: 조준점 이동, A: 다트 투척, B: 호흡 집중(흔들림 대폭 감소)
 *  - 1인 시작 시 NPC 다트 마스터 자동 합류
 */
const { PartyGame } = require('./base');

// 시계 방향 정식 다트보드 섹터 번호 (12시 방향 = 20)
const SECTORS = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];
const BOARD_R = 2.4;

function scoreDart(x, y) {
  const r = Math.hypot(x, y);
  const ratio = r / BOARD_R;
  if (ratio > 1.0) return { pts: 0, label: 'MISS', ring: 'miss' };
  if (ratio <= 0.08) return { pts: 50, label: '🎯 BULLSEYE! +50', ring: 'dbull' };
  if (ratio <= 0.17) return { pts: 25, label: 'BULL +25', ring: 'bull' };
  // 12시(y>0, x=0)를 0도로 하는 시계방향 각도
  let deg = (Math.atan2(x, y) * 180) / Math.PI;
  if (deg < 0) deg += 360;
  const idx = Math.floor(((deg + 9) % 360) / 18);
  const base = SECTORS[idx];
  if (ratio >= 0.91 && ratio <= 1.0) return { pts: base * 2, label: `DOUBLE ${base}! +${base * 2}`, ring: 'double' };
  if (ratio >= 0.56 && ratio <= 0.65) return { pts: base * 3, label: `TRIPLE ${base}!! +${base * 3}`, ring: 'triple' };
  return { pts: base, label: `${base}점`, ring: 'single' };
}

class DartsGame extends PartyGame {
  static get kind() { return 'darts'; }
  static get title() { return '3D 펍 다트'; }
  static get buttons() { return { A: '다트 투척', B: '호흡 집중' }; }
  static get tickMs() { return 33; }

  resetCard(c) {
    c.in = { x: 0, y: 0 };
    c.hits = [];
    c.focusUntil = 0;
    c.readyB = 0;
  }

  resetGame() {
    this.lastTick = null;
    this.turnIdx = 0;
    this.round = 1;
    this.maxRounds = 5;
    this.dartInTurn = 1; // 1..3
    this.aimX = 0;
    this.aimY = 0;
    this.wobbleT = 0;
    this.stuckDarts = []; // 현재 턴에 꽂힌 다트 [{ id, x, y, pts, label, owner }]
    this.flying = null;   // { x, y, tx, ty, progress, owner }
    this.botActAt = 0;
    this.seq = 0;
  }

  onStart(now) {
    if (this.cards.length < 2) this.addBot('🤖 다트마스터');
    this.lastTick = now;
    this.turnIdx = 0;
    this.round = 1;
    this.dartInTurn = 1;
    this.stuckDarts = [];
    this.flying = null;
    this.aimX = 0; this.aimY = 0;
    this.botActAt = now + 950;
  }

  onLateJoin(c) { this.resetCard(c); }
  onLeave(c) {
    if (this.currentCard() === c && this.phase === 'play') {
      const live = this.cards.filter((x) => x !== c && (x.bot || x.connected));
      if (!live.length) return;
      this.turnIdx = this.cards.indexOf(live[0]);
      this.stuckDarts = [];
      this.dartInTurn = 1;
    }
  }

  currentCard() { return this.cards[this.turnIdx] || null; }

  effectiveAim(cur, now) {
    const steady = now < cur.focusUntil ? 0.12 : 0.42;
    const wx = Math.sin(this.wobbleT * 2.4) * steady + Math.cos(this.wobbleT * 3.9) * steady * 0.45;
    const wy = Math.cos(this.wobbleT * 2.1) * steady + Math.sin(this.wobbleT * 3.5) * steady * 0.45;
    return { x: clamp(this.aimX + wx, -2.7, 2.7), y: clamp(this.aimY + wy, -2.7, 2.7) };
  }

  input(clientId, msg) {
    const cur = this.currentCard();
    if (!cur || cur.clientId !== clientId) return;
    if (msg.type === 'pad') {
      cur.in = { x: clamp(Number(msg.x) || 0, -1, 1), y: clamp(Number(msg.y) || 0, -1, 1) };
      return;
    }
    if (msg.type !== 'button' || this.phase !== 'play' || this.flying) return;
    const now = this.now();
    if (msg.b === 'B') {
      if (now < cur.readyB) return;
      cur.focusUntil = now + 2200;
      cur.readyB = now + 4500;
      this.emit({ type: 'fx', fx: 'focus', player: cur.clientId });
      this.dirty = true;
    } else if (msg.b === 'A') {
      const pos = this.effectiveAim(cur, now);
      this.throwDart(cur, pos.x, pos.y);
    }
  }

  throwDart(cur, tx, ty) {
    this.flying = { tx: r2(tx), ty: r2(ty), progress: 0, owner: cur.clientId };
    this.emit({ type: 'fx', fx: 'throw', player: cur.clientId });
    this.dirty = true;
  }

  onTick(now) {
    const dt = Math.min(0.1, (now - (this.lastTick || now)) / 1000);
    this.lastTick = now;
    if (dt <= 0) return;

    const cur = this.currentCard();
    if (!cur) return;

    this.wobbleT += dt;

    if (this.flying) {
      this.flying.progress += dt * 3.2;
      if (this.flying.progress >= 1) {
        const { tx, ty, owner } = this.flying;
        this.flying = null;
        const res = scoreDart(tx, ty);
        cur.score += res.pts;
        cur.hits.push(res.pts);
        this.stuckDarts.push({ id: ++this.seq, x: tx, y: ty, pts: res.pts, label: res.label, owner });
        this.emit({ type: 'fx', fx: res.pts >= 50 ? 'bullseye' : res.pts >= 30 ? 'triple' : 'dartHit', player: owner, pts: res.pts, label: res.label, x: tx, y: ty });
        this.dartInTurn++;
        if (this.dartInTurn > 3) {
          this.dartInTurn = 1;
          this.stuckDarts = [];
          this.aimX = 0; this.aimY = 0;
          this.turnIdx++;
          if (this.turnIdx >= this.cards.length) {
            this.turnIdx = 0;
            this.round++;
            if (this.round > this.maxRounds) {
              const best = this.ranked()[0];
              this.finish(`🎯 ${this.maxRounds}라운드 종료! 우승: ${best ? best.name : ''} (${best ? best.score : 0}점)`);
              return;
            }
          }
        }
        this.botActAt = now + 850;
      }
      this.dirty = true;
      return;
    }

    if (cur.bot) {
      if (now >= this.botActAt) {
        // 트리플 20 또는 불스아이 근처 노리기
        const targetY = this.random() < 0.5 ? 0 : BOARD_R * 0.6;
        const tx = (this.random() - 0.5) * 1.15;
        const ty = targetY + (this.random() - 0.5) * 1.15;
        this.throwDart(cur, tx, ty);
      }
    } else {
      this.aimX = clamp(this.aimX + cur.in.x * 3.2 * dt, -2.5, 2.5);
      this.aimY = clamp(this.aimY + cur.in.y * 3.2 * dt, -2.5, 2.5);
    }
    this.dirty = true;
  }

  prompt(c) {
    const cur = this.currentCard();
    if (!cur) return { prompt: '🎯 다트 준비 중…', hot: false };
    if (cur === c) return { prompt: `🎯 ${this.round}/${this.maxRounds}R (${this.dartInTurn}/3발) · A 투척 / B 호흡 집중`, hot: true };
    return { prompt: `🎯 ${cur.name} 투척 중 (${this.round}/${this.maxRounds}R)`, hot: false };
  }

  scoreText(c) { return `${c.score}점`; }
  rankValue(c) { return c.score; }

  playerExtra(c) {
    return { myTurn: this.currentCard() === c, focus: this.now() < c.focusUntil };
  }

  snapshotExtra() {
    const cur = this.currentCard();
    const eff = cur ? this.effectiveAim(cur, this.now()) : { x: 0, y: 0 };
    return {
      tableMode: 'darts',
      round: this.round,
      maxRounds: this.maxRounds,
      dartInTurn: this.dartInTurn,
      currentId: cur ? cur.clientId : null,
      currentName: cur ? cur.name : '',
      aim: { x: r2(eff.x), y: r2(eff.y) },
      focus: cur ? this.now() < cur.focusUntil : false,
      flying: this.flying ? { tx: this.flying.tx, ty: this.flying.ty, p: r2(this.flying.progress) } : null,
      stuckDarts: this.stuckDarts,
    };
  }
}

function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
function r2(v) { return Math.round(v * 100) / 100; }

module.exports = { DartsGame, scoreDart, SECTORS, BOARD_R };
