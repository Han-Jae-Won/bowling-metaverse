'use strict';
/*
 * 한 방의 볼링 게임 진행: 차례, 프레임, 핀 상태(rack), 점수.
 *
 * 흐름
 *   1. 컨트롤러가 들어오면 점수판(card)이 생긴다. 같은 이름으로 다시 들어오면 그 점수판을 이어받는다.
 *   2. 차례인 플레이어만 던질 수 있다(startThrow). 던지면 phase='rolling'.
 *   3. 호스트 게임 화면(뷰어)이 물리 결과(서 있는 핀 10개)를 보내면(applyResult) 점수를 넣고 다음 차례로.
 *   4. 결과가 안 오면(게임 화면이 꺼짐 등) voidPending()으로 그 투구를 무효로 하고 다시 던지게 한다.
 *   차례는 플레이어 순서대로 한 프레임씩 돈다. 늦게 들어온 사람은 맨 뒤에 붙어 1프레임부터 친다.
 */
const { scoreFrames, progress } = require('./scoring');

const FULL = () => new Array(10).fill(true);

class Game {
  constructor() {
    this.cards = [];      // { name, clientId, connected, rolls: [] }
    this.turn = -1;       // 지금 차례인 cards 인덱스
    this.rack = FULL();   // 다음 투구 때 서 있는 핀
    this.pending = null;  // { throwId, card, rack }
    this.last = null;     // 마지막 투구 결과(화면 표시용)
    this.number = 1;      // 몇 번째 게임
  }

  get phase() {
    if (this.pending) return 'rolling';
    if (this.cards.length && this.cards.every((c) => progress(c.rolls).complete)) return 'over';
    return this.turn >= 0 ? 'ready' : 'waiting';
  }

  join(clientId, name) {
    let card = this.cards.find((c) => !c.connected && c.name === name);
    if (card) {
      card.clientId = clientId;
      card.connected = true;
    } else {
      card = { name, clientId, connected: true, rolls: [] };
      this.cards.push(card);
    }
    if (this.turn < 0 && !this.pending) this._advance(this.cards.indexOf(card) - 1);
    return card;
  }

  leave(clientId) {
    const idx = this.cards.findIndex((c) => c.clientId === clientId);
    if (idx < 0) return;
    const card = this.cards[idx];
    card.connected = false;
    card.clientId = null;
    // 한 번도 안 던진 사람은 점수판에서 빼 준다
    if (!card.rolls.length && !(this.pending && this.pending.card === card)) {
      this.cards.splice(idx, 1);
      if (this.turn > idx) this.turn--;
      else if (this.turn === idx) { this.turn = -1; this._advance(idx - 1); }
      return;
    }
    if (this.turn === idx && !this.pending) this._advance(idx);
  }

  current() { return this.turn >= 0 ? this.cards[this.turn] : null; }

  /** 던질 수 없으면 이유(문자열), 던질 수 있으면 null */
  canThrow(clientId) {
    if (this.pending) return '공이 아직 굴러가고 있어요';
    const cur = this.current();
    if (!cur) return this.phase === 'over' ? '게임이 끝났어요. 게임 화면에서 새 게임을 눌러 주세요' : '차례를 기다리는 중이에요';
    if (cur.clientId !== clientId) return `${cur.name}님 차례예요`;
    return null;
  }

  startThrow(clientId, throwId) {
    const card = this.current();
    const p = progress(card.rolls);
    this.pending = { throwId, card, rack: this.rack.slice() };
    return { frame: p.frame + 1, ball: p.ball + 1, rack: this.rack.slice() };
  }

  /** standing: 투구 뒤 서 있는 핀 10개(bool). 처리했으면 결과, 아니면 null */
  applyResult(throwId, standing) {
    const pend = this.pending;
    if (!pend || pend.throwId !== throwId) return null;
    if (!Array.isArray(standing) || standing.length !== 10) return null;
    // 원래 없던 핀이 다시 설 수는 없다
    const after = pend.rack.map((up, i) => up && !!standing[i]);
    const before = pend.rack.filter(Boolean).length;
    const knocked = before - after.filter(Boolean).length;
    const card = pend.card;
    const p0 = progress(card.rolls);
    card.rolls.push(knocked);
    this.pending = null;
    const p1 = progress(card.rolls);
    const frameMarks = scoreFrames(card.rolls).frames[p0.frame].marks;
    this.last = { throwId, name: card.name, knocked, frame: p0.frame + 1, ball: p0.ball + 1, mark: frameMarks[p0.ball] || String(knocked) };

    if (p1.complete || p1.frame !== p0.frame) {
      this.rack = FULL();
      this._advance(this.cards.indexOf(card));
    } else {
      // 같은 프레임 계속: 다 쓰러졌으면(10프레임 보너스) 새로 세우고, 아니면 남은 핀만
      this.rack = after.some(Boolean) ? after : FULL();
      card.midRack = this.rack.slice();
      // 그 사이 나간 사람이면 다음 사람에게 넘긴다(돌아오면 이어서)
      if (!card.connected) this._advance(this.cards.indexOf(card));
    }
    return this.last;
  }

  voidPending() {
    if (!this.pending) return false;
    const card = this.pending.card;
    this.rack = this.pending.rack;
    this.pending = null;
    if (!card.connected) this._advance(this.cards.indexOf(card));
    return true;
  }

  newGame() {
    this.cards = this.cards.filter((c) => c.connected);
    for (const c of this.cards) c.rolls = [];
    this.rack = FULL();
    this.pending = null;
    this.last = null;
    this.number++;
    this.turn = -1;
    this._advance(-1);
  }

  /** from 다음 사람부터, 접속해 있고 게임이 안 끝난 사람을 찾는다 */
  _advance(from) {
    const n = this.cards.length;
    this.turn = -1;
    for (let k = 1; k <= n; k++) {
      const idx = (((from + k) % n) + n) % n;
      const c = this.cards[idx];
      if (c.connected && !progress(c.rolls).complete) {
        this.turn = idx;
        // 프레임 중간에 넘어간 사람은 그때 남은 핀부터
        this.rack = progress(c.rolls).ball === 0 ? FULL() : (c.midRack || FULL()).slice();
        return;
      }
    }
  }

  snapshot() {
    const cur = this.current();
    const cp = cur ? progress(cur.rolls) : null;
    return {
      number: this.number,
      phase: this.phase,
      current: cur ? { id: cur.clientId, name: cur.name, frame: cp.frame + 1, ball: cp.ball + 1 } : null,
      rack: this.rack.slice(),
      pending: this.pending ? this.pending.throwId : null,
      last: this.last,
      players: this.cards.map((c) => {
        const s = scoreFrames(c.rolls);
        return {
          id: c.clientId, name: c.name, connected: c.connected,
          frames: s.frames.map((f) => ({ marks: f.marks, score: f.score })),
          total: s.total, done: s.complete,
        };
      }),
    };
  }
}

module.exports = { Game };
