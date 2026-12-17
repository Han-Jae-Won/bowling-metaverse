'use strict';
/*
 * ⚫⚪ 3D 멀티 컬러 오델로: 8×8 초록 펠트 보드에서 상대 돌을 끼워 뒤집는 전략 보드게임!
 *  - 1명 시 AI와 1:1 흑백 대결, 2~4명 멀티 컬러 대전!
 *  - 조작: 방향키 커서 이동 · B 놓을 수 있는 자리로 자동 점프 · A 돌 놓기.
 */
const { PartyGame } = require('./base');
const W = require('../../public/othello-world.js');

const R = W.RULES;
const AI_ID = '__ai__';

class OthelloGame extends PartyGame {
  static get kind() { return 'othello'; }
  static get title() { return '3D 멀티 컬러 오델로'; }
  static get tickMs() { return 50; }
  static get buttons() { return { A: '돌 놓기', B: '유효 칸 이동' }; }
  static get defaultName() { return '기사'; }

  resetCard(c) { c.slot = -1; c._padCd = 0; }

  resetGame() {
    this.board = new Array(W.N * W.N).fill(-1);
    this.roster = [];
    this.turnIdx = 0;
    this.cursor = { x: 2, y: 3 };
    this.turnEndsAt = 0;
    this.aiActAt = 0;
    this.lastFlips = [];
    this.lastPlaced = -1;
  }

  onStart(now) {
    const active = this.cards.slice(0, 4);
    this.roster = active.map((c, i) => {
      c.slot = i; c.score = 0;
      return { id: c.clientId, name: c.name, ai: false, slot: i };
    });
    if (this.roster.length === 1) {
      this.roster.push({ id: AI_ID, name: 'AI 오델로', ai: true, slot: 1 });
    }
    this.board = new Array(W.N * W.N).fill(-1);
    if (this.roster.length === 2) {
      this.board[W.idx(3, 3)] = 1; this.board[W.idx(4, 4)] = 1;
      this.board[W.idx(4, 3)] = 0; this.board[W.idx(3, 4)] = 0;
    } else {
      // 3~4인 중앙 2x2 + 확장 링 배치로 모든 색이 초반부터 뒤집기 가능
      const n = this.roster.length;
      const ring = [[3, 3], [4, 3], [4, 4], [3, 4], [2, 3], [5, 4], [3, 5], [4, 2]];
      ring.forEach(([x, y], i) => { this.board[W.idx(x, y)] = i % n; });
    }
    this.turnIdx = 0;
    this.syncScores();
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
    for (const c of this.cards) {
      if (c.slot >= 0) c.score = this.countSlot(c.slot);
    }
  }

  beginTurn(now) {
    // 둘 수 있는 차례를 찾음 (모두 둘 곳이 없으면 종료)
    for (let k = 0; k < this.roster.length; k++) {
      const idx = (this.turnIdx + k) % this.roster.length;
      const r = this.roster[idx];
      const moves = W.validMoves(this.board, r.slot);
      if (moves.length) {
        this.turnIdx = idx;
        this.cursor = { x: moves[0].x, y: moves[0].y };
        this.turnEndsAt = now + R.TURN_MS;
        this.aiActAt = r.ai ? now + R.AI_DELAY_MS : 0;
        this.dirty = true;
        return;
      }
    }
    this.finishByCount();
  }

  place(x, y, now) {
    const r = this.cur();
    if (!r) return false;
    const flips = W.flipsAt(this.board, x, y, r.slot);
    if (!flips.length) return false;
    const at = W.idx(x, y);
    this.board[at] = r.slot;
    for (const f of flips) this.board[f] = r.slot;
    this.lastPlaced = at;
    this.lastFlips = flips;
    this.syncScores();
    this.emit({ type: 'fx', fx: 'flip', player: r.id, name: r.name, at, flips, count: flips.length });
    this.turnIdx = (this.turnIdx + 1) % this.roster.length;
    this.beginTurn(now);
    return true;
  }

  pickAiMove(slot) {
    const moves = W.validMoves(this.board, slot);
    if (!moves.length) return null;
    let best = moves[0], bs = -Infinity;
    for (const m of moves) {
      const corner = (m.x === 0 || m.x === 7) && (m.y === 0 || m.y === 7) ? 25 : 0;
      const edge = (m.x === 0 || m.x === 7 || m.y === 0 || m.y === 7) ? 4 : 0;
      const sc = m.flips.length + corner + edge + this.random() * 0.5;
      if (sc > bs) { bs = sc; best = m; }
    }
    return best;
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
      } else if (Math.hypot(x, y) < 0.15) {
        c._padCd = 0;
      }
      return;
    }

    if (msg.type !== 'button') return;
    if (msg.b === 'B') {
      const moves = W.validMoves(this.board, r.slot);
      if (moves.length) {
        const curI = moves.findIndex((m) => m.x === this.cursor.x && m.y === this.cursor.y);
        const nxt = moves[(curI + 1) % moves.length];
        this.cursor = { x: nxt.x, y: nxt.y };
        this.emit({ type: 'fx', fx: 'select', player: clientId });
        this.dirty = true;
      }
    } else if (msg.b === 'A') {
      this.place(this.cursor.x, this.cursor.y, now);
    }
  }

  onTick(now) {
    const r = this.cur();
    if (!r) return;
    if (r.ai && now >= this.aiActAt) {
      const m = this.pickAiMove(r.slot);
      if (m) this.place(m.x, m.y, now);
      else this.finishByCount();
      return;
    }
    if (now >= this.turnEndsAt) {
      const moves = W.validMoves(this.board, r.slot);
      if (moves.length) this.place(moves[0].x, moves[0].y, now);
      else this.finishByCount();
    }
  }

  finishByCount() {
    this.syncScores();
    const ranked = this.roster.slice().sort((a, b) => this.countSlot(b.slot) - this.countSlot(a.slot));
    const best = ranked[0];
    this.finish(best ? `🏆 ${best.name} (${this.countSlot(best.slot)}개)` : '');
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

  onTimeUp() { this.finishByCount(); }

  prompt(c) {
    const r = this.cur();
    if (c.slot < 0) return { prompt: '👀 관전 중 (최대 4명)', hot: false };
    if (r && r.id === c.clientId) return { prompt: '⚫ 내 차례! 방향키/B 자리 선택 → A 돌 놓기', hot: true };
    return { prompt: `⏳ ${r ? r.name : ''} 차례 (내 돌 ${c.score}개)`, hot: false };
  }

  scoreText(c) { return `${c.score}개`; }
  rankValue(c) { return c.score; }
  playerExtra(c) { return { slot: c.slot, coolA: 0, coolB: 0 }; }
  snapshotExtra() {
    const r = this.cur();
    const valid = r ? W.validMoves(this.board, r.slot).map((m) => W.idx(m.x, m.y)) : [];
    return {
      roster: this.roster.map((o) => ({ ...o, score: this.countSlot(o.slot) })),
      board: this.board,
      turnOwner: r ? r.id : null,
      turnName: r ? r.name : '',
      turnSlot: r ? r.slot : 0,
      cursor: this.cursor,
      valid,
      lastFlips: this.lastFlips,
      lastPlaced: this.lastPlaced,
    };
  }
}

module.exports = { OthelloGame };
