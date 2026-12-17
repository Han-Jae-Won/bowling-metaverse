'use strict';
/*
 * 🧩 3D 입체 블록 땅따먹기 (Blokus 3D): 자기 색 꼭짓점에 입체 블록을 이어 붙여 영토를 넓히자!
 *  - 12×12 보드, 2~4명 대전 (1명 시 AI 전략가 투입).
 *  - 조작: 방향키 블록 이동, B 회전(4회 회전 후 다음 조각으로 자동 변경), A 블록 내려놓기!
 */
const { PartyGame } = require('./base');
const W = require('../../public/blokus-world.js');

const R = W.RULES;
const AI_ID = '__ai__';

class BlokusGame extends PartyGame {
  static get kind() { return 'blokus'; }
  static get title() { return '3D 입체 블록 땅따먹기'; }
  static get tickMs() { return 50; }
  static get buttons() { return { A: '놓기', B: '회전/변경' }; }
  static get defaultName() { return '빌더'; }

  resetCard(c) { c.slot = -1; c._padCd = 0; }

  resetGame() {
    this.board = new Array(W.N * W.N).fill(-1);
    this.roster = []; // [{ id, name, ai, slot, hand, placed }]
    this.turnIdx = 0;
    this.curShapeIdx = 0;
    this.rot = 0;
    this.cursor = { x: 0, y: 0 };
    this.turnEndsAt = 0;
    this.aiActAt = 0;
  }

  onStart(now) {
    const active = this.cards.slice(0, 4);
    const fullHand = () => W.SHAPES.map((_, i) => i);
    this.roster = active.map((c, i) => {
      c.slot = i; c.score = 0;
      return { id: c.clientId, name: c.name, ai: false, slot: i, hand: fullHand(), placed: 0 };
    });
    if (this.roster.length === 1) {
      this.roster.push({ id: AI_ID, name: 'AI 전략가', ai: true, slot: 1, hand: fullHand(), placed: 0 });
    }
    this.board = new Array(W.N * W.N).fill(-1);
    this.turnIdx = 0;
    this.endsAt = now + R.DURATION_MS;
    this.beginTurn(now);
  }

  cur() { return this.roster[this.turnIdx] || null; }

  countSlot(slot) {
    let n = 0;
    for (const v of this.board) if (v === slot) n++;
    return n;
  }

  syncScores() {
    for (const c of this.cards) if (c.slot >= 0) c.score = this.countSlot(c.slot);
  }

  beginTurn(now) {
    for (let k = 0; k < this.roster.length; k++) {
      const idx = (this.turnIdx + k) % this.roster.length;
      const r = this.roster[idx];
      const valid = W.findFirstValid(this.board, r.slot, r.hand, r.placed === 0);
      if (valid) {
        this.turnIdx = idx;
        this.curShapeIdx = r.hand.indexOf(valid.shapeId);
        this.rot = valid.rot;
        this.cursor = { x: valid.x, y: valid.y };
        this.turnEndsAt = now + R.TURN_MS;
        this.aiActAt = r.ai ? now + R.AI_DELAY_MS : 0;
        this.dirty = true;
        return;
      }
    }
    this.finishByArea();
  }

  currentCells() {
    const r = this.cur();
    if (!r || !r.hand.length) return [];
    const shapeId = r.hand[this.curShapeIdx % r.hand.length];
    return W.rotate(W.SHAPES[shapeId], this.rot);
  }

  place(now) {
    const r = this.cur();
    if (!r || !r.hand.length) return false;
    const hIdx = this.curShapeIdx % r.hand.length;
    const shapeId = r.hand[hIdx];
    const cells = W.rotate(W.SHAPES[shapeId], this.rot);
    if (!W.canPlace(this.board, r.slot, cells, this.cursor.x, this.cursor.y, r.placed === 0)) return false;

    for (const [dx, dy] of cells) {
      this.board[W.idx(this.cursor.x + dx, this.cursor.y + dy)] = r.slot;
    }
    r.hand.splice(hIdx, 1);
    r.placed++;
    this.syncScores();
    this.emit({ type: 'fx', fx: 'place', player: r.id, name: r.name, x: this.cursor.x, y: this.cursor.y, count: cells.length });
    this.turnIdx = (this.turnIdx + 1) % this.roster.length;
    this.beginTurn(now);
    return true;
  }

  input(clientId, msg) {
    const c = this.card(clientId);
    if (!c || this.phase !== 'play') return;
    const r = this.cur();
    if (!r || r.id !== clientId) return;
    const now = this.now();

    if (msg.type === 'pad') {
      const x = Number(msg.x) || 0, y = Number(msg.y) || 0;
      if (Math.hypot(x, y) > 0.3 && now >= (c._padCd || 0)) {
        const dx = Math.abs(x) >= Math.abs(y) ? Math.sign(x) : 0;
        const dy = Math.abs(y) > Math.abs(x) ? -Math.sign(y) : 0;
        this.cursor.x = Math.max(0, Math.min(W.N - 1, this.cursor.x + dx));
        this.cursor.y = Math.max(0, Math.min(W.N - 1, this.cursor.y + dy));
        c._padCd = now + (c._padCd ? 110 : 260); // 처음 누르면 한 칸, 계속 누르고 있으면 0.26초 뒤부터 빠르게
        this.dirty = true;
      } else if (Math.hypot(x, y) < 0.15) c._padCd = 0;
      return;
    }

    if (msg.type !== 'button') return;
    if (msg.b === 'B') {
      this.rot = (this.rot + 1) % 4;
      if (this.rot === 0 && r.hand.length > 1) {
        this.curShapeIdx = (this.curShapeIdx + 1) % r.hand.length;
      }
      this.emit({ type: 'fx', fx: 'select', player: clientId });
      this.dirty = true;
    } else if (msg.b === 'A') {
      this.place(now);
    }
  }

  onTick(now) {
    const r = this.cur();
    if (!r) return;
    if (r.ai && now >= this.aiActAt) {
      // beginTurn에서 이미 큰 조각의 유효 위치로 맞춰 놓음
      if (!this.place(now)) this.finishByArea();
      return;
    }
    if (now >= this.turnEndsAt) {
      const valid = W.findFirstValid(this.board, r.slot, r.hand, r.placed === 0);
      if (valid) {
        this.curShapeIdx = r.hand.indexOf(valid.shapeId);
        this.rot = valid.rot;
        this.cursor = { x: valid.x, y: valid.y };
        this.place(now);
      } else this.finishByArea();
    }
  }

  finishByArea() {
    this.syncScores();
    const ranked = this.roster.slice().sort((a, b) => this.countSlot(b.slot) - this.countSlot(a.slot));
    const best = ranked[0];
    this.finish(best ? `🏆 ${best.name} (${this.countSlot(best.slot)}칸)` : '');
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
    if (i === this.turnIdx) {
      this.turnIdx = (this.turnIdx + 1) % this.roster.length;
      this.beginTurn(this.now());
    }
  }

  onTimeUp() { this.finishByArea(); }

  prompt(c) {
    const r = this.cur();
    if (c.slot < 0) return { prompt: '👀 관전 중 (최대 4명)', hot: false };
    if (r && r.id === c.clientId) {
      const ok = W.canPlace(this.board, r.slot, this.currentCells(), this.cursor.x, this.cursor.y, r.placed === 0);
      return { prompt: ok ? '🧩 놓을 수 있어요! A 놓기 · B 회전/조각 변경' : '🧩 방향키 이동 · B 회전/조각 변경 (꼭짓점 연결)', hot: true };
    }
    return { prompt: `⏳ ${r ? r.name : ''} 차례 (내 영역 ${c.score}칸)`, hot: false };
  }

  scoreText(c) { return `${c.score}칸`; }
  rankValue(c) { return c.score; }
  playerExtra(c) { return { slot: c.slot, coolA: 0, coolB: 0 }; }
  snapshotExtra() {
    const r = this.cur();
    const cells = r ? this.currentCells() : [];
    const valid = r ? W.canPlace(this.board, r.slot, cells, this.cursor.x, this.cursor.y, r.placed === 0) : false;
    return {
      roster: this.roster.map((o) => ({ id: o.id, name: o.name, ai: !!o.ai, slot: o.slot, left: o.hand.length, score: this.countSlot(o.slot) })),
      board: this.board,
      turnOwner: r ? r.id : null,
      turnName: r ? r.name : '',
      turnSlot: r ? r.slot : 0,
      cursor: this.cursor,
      ghost: cells,
      valid,
    };
  }
}

module.exports = { BlokusGame };
