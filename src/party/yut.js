'use strict';
/*
 * 🪵 3D 윷놀이: 멍석 위 원목 윷판에서 말 3개를 먼저 완주시키면 승리!
 *  - 1명 참가 시 AI 도령과 1:1 대결, 2~4명 대전.
 *  - 도(1)·개(2)·걸(3)·윷(4)·모(5)·빽도(-1). 윷/모 및 상대 말 잡기 시 한 번 더 던지기!
 *  - 같은 칸에 내 말이 있으면 업기(함께 이동).
 *  - 조작: A 던지기 / 이동 확정, 방향키 또는 B 이동할 말 전환.
 */
const { PartyGame } = require('./base');
const W = require('../../public/yut-world.js');

const R = W.RULES;
const AI_ID = '__ai__';

class YutGame extends PartyGame {
  static get kind() { return 'yut'; }
  static get title() { return '3D 윷놀이'; }
  static get tickMs() { return 50; }
  static get buttons() { return { A: '던지기/확인', B: '말 바꾸기' }; }
  static get defaultName() { return '도령'; }

  resetCard(c) {
    c.slot = -1;
    c.captures = 0;
  }

  resetGame() {
    this.roster = [];      // [{ id, name, ai, slot }]
    this.pieces = [];      // [{ id, owner, slot, pos }]  pos: -1(대기), 1..29(판 위), 99(완주)
    this.seq = 0;
    this.turnIdx = 0;
    this.stage = 'throw';  // 'throw' | 'tossing' | 'select' | 'moving'
    this.throwsLeft = 1;
    this.rolls = [];       // 아직 쓰지 않은 윷 결과들 [4, 2, ...]
    this.lastSticks = [0, 0, 0, 0]; // 0=둥근 등, 1=평평한 배 (0번이 빽도 표시 막대)
    this.lastRoll = null;
    this.selectedGroup = 0; // 현재 선택 가능한 말 그룹 인덱스
    this.stageUntil = 0;
    this.turnEndsAt = 0;
    this.aiActAt = 0;
    this.lastMove = null;  // { pieceIds, path, to, at }
  }

  onStart(now) {
    const active = this.cards.slice(0, 4);
    this.roster = active.map((c, i) => {
      c.slot = i;
      c.score = 0;
      c.captures = 0;
      return { id: c.clientId, name: c.name, ai: false, slot: i };
    });
    if (this.roster.length === 1) {
      this.roster.push({ id: AI_ID, name: 'AI 도령', ai: true, slot: 1 });
    }
    this.pieces = [];
    for (const r of this.roster) {
      for (let k = 0; k < R.PIECES; k++) {
        this.pieces.push({ id: ++this.seq, owner: r.id, slot: r.slot, pos: -1 });
      }
    }
    this.turnIdx = 0;
    this.endsAt = now + R.DURATION_MS;
    this.beginTurn(now);
  }

  currentOwner() { return this.roster[this.turnIdx] || null; }

  beginTurn(now) {
    for (const c of this.cards) c._queuedA = 0;
    this.throwsLeft = 1;
    this.rolls = [];
    this.lastRoll = null;
    this.stage = 'throw';
    this.turnEndsAt = now + R.TURN_MS;
    const cur = this.currentOwner();
    this.aiActAt = cur && cur.ai ? now + R.AI_DELAY_MS : 0;
    this.dirty = true;
  }

  /** 현재 rolls[0]으로 움직일 수 있는 말 그룹 목록 [{ pos, pieceIds, trace }] */
  movableGroups(ownerId, roll) {
    if (roll == null) return [];
    const mine = this.pieces.filter((p) => p.owner === ownerId && p.pos !== W.GOAL);
    const byPos = new Map();
    for (const p of mine) {
      if (roll === -1 && p.pos < 0) continue; // 빽도는 판 위 말만 가능
      if (!byPos.has(p.pos)) byPos.set(p.pos, []);
      byPos.get(p.pos).push(p.id);
    }
    const groups = [];
    for (const [pos, pieceIds] of byPos) {
      // 대기(-1) 말은 한 번에 1개만 출발, 판 위 같은 칸 말은 업혀서 함께 이동
      const ids = pos < 0 ? [pieceIds[0]] : pieceIds;
      const trace = W.traceMove(pos, roll);
      if (trace) groups.push({ pos, pieceIds: ids, trace });
    }
    // 판 위 말이 먼저, 대기 말은 뒤로 정렬
    groups.sort((a, b) => (b.pos >= 0 ? 1 : 0) - (a.pos >= 0 ? 1 : 0) || b.pos - a.pos);
    return groups;
  }

  rollYut() {
    // 윷가락 4개: 각 막대 배(1)가 나올 확률 약 55% (실제 윷 비율에 가깝게)
    const sticks = [0, 0, 0, 0].map(() => (this.random() < 0.55 ? 1 : 0));
    const flat = sticks[0] + sticks[1] + sticks[2] + sticks[3];
    let val;
    if (flat === 0) val = 5;            // 모
    else if (flat === 4) val = 4;       // 윷
    else if (flat === 1 && sticks[0] === 1) val = -1; // 빽도
    else val = flat;                    // 도(1), 개(2), 걸(3)
    return { sticks, val };
  }

  doThrow(now) {
    if (this.stage !== 'throw' || this.throwsLeft <= 0) return;
    const cur = this.currentOwner();
    if (!cur) return;
    const { sticks, val } = this.rollYut();
    this.throwsLeft--;
    this.lastSticks = sticks;
    this.lastRoll = val;
    this.rolls.push(val);
    if (val === 4 || val === 5) this.throwsLeft++; // 윷·모 한 번 더!
    this.stage = 'tossing';
    this.stageUntil = now + R.TOSS_MS;
    this.emit({ type: 'fx', fx: 'toss', player: cur.id, name: cur.name, val, label: W.ROLL_NAMES[val], sticks });
    this.dirty = true;
  }

  enterSelectOrThrow(now) {
    const cur = this.currentOwner();
    if (!cur) return;
    if (this.throwsLeft > 0) {
      this.stage = 'throw';
      this.turnEndsAt = now + R.TURN_MS;
      this.aiActAt = cur.ai ? now + R.AI_DELAY_MS : 0;
      this.dirty = true;
      // 연출 중에 미리 누른 A가 있으면 기다리지 않고 바로 던진다
      const card = !cur.ai && this.cards.find((c) => c.clientId === cur.id);
      if (card && card._queuedA && now - card._queuedA <= R.QUEUE_A_MS) {
        card._queuedA = 0;
        this.doThrow(now);
      }
      return;
    }
    while (this.rolls.length > 0) {
      const groups = this.movableGroups(cur.id, this.rolls[0]);
      if (groups.length > 0) {
        this.stage = 'select';
        this.selectedGroup = 0;
        for (const c of this.cards) c._queuedA = 0; // 미리 누른 A로 말이 저절로 움직이지 않게
        this.turnEndsAt = now + R.TURN_MS;
        this.aiActAt = cur.ai ? now + R.AI_DELAY_MS : 0;
        this.dirty = true;
        return;
      }
      // 빽도인데 판 위 말이 없음 → 해당 결과 소멸
      const skipped = this.rolls.shift();
      this.emit({ type: 'fx', fx: 'skip', player: cur.id, name: cur.name, label: W.ROLL_NAMES[skipped] });
    }
    this.advanceTurn(now);
  }

  doMove(groupIdx, now) {
    const cur = this.currentOwner();
    if (!cur || !this.rolls.length) return;
    const roll = this.rolls[0];
    const groups = this.movableGroups(cur.id, roll);
    if (!groups.length) { this.enterSelectOrThrow(now); return; }
    const g = groups[((groupIdx % groups.length) + groups.length) % groups.length];
    this.rolls.shift();

    const moved = this.pieces.filter((p) => g.pieceIds.includes(p.id));
    for (const p of moved) p.pos = g.trace.to;
    this.lastMove = { pieceIds: g.pieceIds, path: g.trace.path, to: g.trace.to, at: now };

    let captured = 0;
    let stacked = 0;
    if (g.trace.to === W.GOAL) {
      this.emit({ type: 'fx', fx: 'goal', player: cur.id, name: cur.name, count: moved.length });
    } else {
      // 상대 말 잡기
      const victims = this.pieces.filter((p) => p.owner !== cur.id && p.pos === g.trace.to);
      if (victims.length) {
        captured = victims.length;
        for (const v of victims) v.pos = -1;
        this.throwsLeft++;
        const card = this.cards.find((c) => c.clientId === cur.id);
        if (card) card.captures += captured;
        this.emit({ type: 'fx', fx: 'capture', player: cur.id, by: cur.id, name: cur.name, count: captured, pos: g.trace.to });
      }
      // 내 말 업기
      const allies = this.pieces.filter((p) => p.owner === cur.id && p.pos === g.trace.to);
      if (allies.length > moved.length) {
        stacked = allies.length;
        this.emit({ type: 'fx', fx: 'stack', player: cur.id, name: cur.name, count: stacked, pos: g.trace.to });
      }
    }
    this.emit({ type: 'fx', fx: 'move', player: cur.id, to: g.trace.to, captured, stacked });

    // 점수 갱신 (완주한 말 개수)
    for (const c of this.cards) {
      c.score = this.pieces.filter((p) => p.owner === c.clientId && p.pos === W.GOAL).length;
    }

    // 승리 체크
    const finishedCount = this.pieces.filter((p) => p.owner === cur.id && p.pos === W.GOAL).length;
    if (finishedCount >= R.PIECES) {
      this.finish(`🏆 ${cur.name} 말 ${R.PIECES}개 완주 승리!`);
      return;
    }

    this.stage = 'moving';
    this.stageUntil = now + R.MOVE_MS;
    this.dirty = true;
  }

  pickAiMove(ownerId) {
    const groups = this.movableGroups(ownerId, this.rolls[0]);
    if (!groups.length) return 0;
    let bestIdx = 0, bestScore = -Infinity;
    groups.forEach((g, idx) => {
      let sc = (W.PROGRESS[g.trace.to] || 0) - (W.PROGRESS[g.pos] || 0);
      if (g.trace.to === W.GOAL) sc += 50 * g.pieceIds.length;
      const caps = this.pieces.filter((p) => p.owner !== ownerId && p.pos === g.trace.to).length;
      if (caps) sc += 40 * caps;
      const allies = this.pieces.filter((p) => p.owner === ownerId && p.pos === g.trace.to).length;
      if (allies && g.trace.to !== W.GOAL) sc += 12;
      if (g.trace.to === 5 || g.trace.to === 10 || g.trace.to === 23) sc += 8; // 지름길 선호
      if (sc > bestScore) { bestScore = sc; bestIdx = idx; }
    });
    return bestIdx;
  }

  advanceTurn(now) {
    if (!this.roster.length) return;
    this.turnIdx = (this.turnIdx + 1) % this.roster.length;
    this.beginTurn(now);
  }

  input(clientId, msg) {
    const c = this.card(clientId);
    if (!c || this.phase !== 'play') return;
    const cur = this.currentOwner();
    if (!cur || cur.id !== clientId) return;
    const now = this.now();

    if (msg.type === 'pad' && this.stage === 'select') {
      const x = Number(msg.x) || 0, y = Number(msg.y) || 0;
      if (Math.hypot(x, y) > 0.3 && (!c._padHeld)) {
        c._padHeld = true;
        const groups = this.movableGroups(clientId, this.rolls[0]);
        if (groups.length > 1) {
          const dir = (x > 0.2 || y < -0.2) ? 1 : -1;
          this.selectedGroup = (this.selectedGroup + dir + groups.length) % groups.length;
          this.emit({ type: 'fx', fx: 'select', player: clientId });
          this.dirty = true;
        }
      } else if (Math.hypot(x, y) < 0.15) {
        c._padHeld = false;
      }
      return;
    }

    if (msg.type !== 'button') return;
    if (msg.b === 'A' && (this.stage === 'tossing' || this.stage === 'moving')) {
      c._queuedA = now; // 연출이 끝나고 다시 던질 차례가 되면 바로 던진다(이동 확정에는 쓰지 않음)
      return;
    }
    if (this.stage === 'throw' && msg.b === 'A') {
      c._queuedA = 0;
      this.doThrow(now);
    } else if (this.stage === 'select') {
      if (msg.b === 'B') {
        const groups = this.movableGroups(clientId, this.rolls[0]);
        if (groups.length > 1) {
          this.selectedGroup = (this.selectedGroup + 1) % groups.length;
          this.emit({ type: 'fx', fx: 'select', player: clientId });
          this.dirty = true;
        }
      } else if (msg.b === 'A') {
        this.doMove(this.selectedGroup, now);
      }
    }
  }

  onTick(now) {
    const cur = this.currentOwner();
    if (!cur) return;

    if (this.stage === 'tossing' && now >= this.stageUntil) {
      this.enterSelectOrThrow(now);
      return;
    }
    if (this.stage === 'moving' && now >= this.stageUntil) {
      this.enterSelectOrThrow(now);
      return;
    }
    if (cur.ai && (this.stage === 'throw' || this.stage === 'select') && now >= this.aiActAt) {
      if (this.stage === 'throw') this.doThrow(now);
      else this.doMove(this.pickAiMove(cur.id), now);
      return;
    }
    if ((this.stage === 'throw' || this.stage === 'select') && now >= this.turnEndsAt) {
      if (this.stage === 'throw') this.doThrow(now);
      else this.doMove(this.selectedGroup, now);
    }
  }

  onLeave(c, voluntary) {
    if (this.phase !== 'play') return;
    const i = this.roster.findIndex((r) => r.id === c.clientId);
    if (i < 0) return;
    if (voluntary) {
      this.pieces = this.pieces.filter((p) => p.owner !== c.clientId);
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
    this.finish(best ? `🏆 ${best.name} (${best.score}/${R.PIECES} 완주)` : '');
  }

  prompt(c) {
    const cur = this.currentOwner();
    if (c.slot < 0) return { prompt: '👀 관전 중 (최대 4명 대결)', hot: false };
    if (cur && cur.id === c.clientId) {
      if (this.stage === 'throw') return { prompt: `🪵 내 차례! A를 눌러 윷 던지기${this.throwsLeft > 1 ? ` (${this.throwsLeft}회)` : ''}`, hot: true };
      if (this.stage === 'tossing') return { prompt: '🪵 윷이 날아가고 있어요…', hot: false };
      if (this.stage === 'select') {
        const label = W.ROLL_NAMES[this.rolls[0]] || '';
        return { prompt: `🎯 [${label}] B/방향키로 말 선택 → A 이동!`, hot: true };
      }
      return { prompt: '🏃 말이 이동 중…', hot: false };
    }
    return { prompt: `⏳ ${cur ? cur.name : ''} 차례`, hot: false };
  }

  scoreText(c) {
    return `${c.score}/${R.PIECES} 완주`;
  }

  rankValue(c) {
    const prog = this.pieces
      .filter((p) => p.owner === c.clientId)
      .reduce((sum, p) => sum + (W.PROGRESS[p.pos] || 0), 0);
    return c.score * 10000 + prog * 100 + c.captures;
  }

  playerExtra(c) {
    const cur = this.currentOwner();
    return {
      slot: c.slot,
      captures: c.captures,
      turn: !!(cur && cur.id === c.clientId),
      coolA: 0,
      coolB: 0,
    };
  }

  snapshotExtra() {
    const cur = this.currentOwner();
    const groups = cur && this.stage === 'select' && this.rolls.length
      ? this.movableGroups(cur.id, this.rolls[0])
      : [];
    const sel = groups.length ? groups[this.selectedGroup % groups.length] : null;
    return {
      roster: this.roster.map((r) => ({
        ...r,
        score: this.pieces.filter((p) => p.owner === r.id && p.pos === W.GOAL).length,
      })),
      turnOwner: cur ? cur.id : null,
      turnName: cur ? cur.name : '',
      stage: this.stage,
      throwsLeft: this.throwsLeft,
      rolls: this.rolls,
      lastSticks: this.lastSticks,
      lastRoll: this.lastRoll,
      lastRollLabel: this.lastRoll != null ? W.ROLL_NAMES[this.lastRoll] : '',
      selected: sel ? { pos: sel.pos, pieceIds: sel.pieceIds, to: sel.trace.to, path: sel.trace.path } : null,
      lastMove: this.lastMove,
      pieces: this.pieces,
    };
  }
}

module.exports = { YutGame };
