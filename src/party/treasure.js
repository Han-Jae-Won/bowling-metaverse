'use strict';
/*
 * 💎 3D 보물섬 치킨게임 (잉카의 황금 스타일): 최대 12명 동시 심리 보드게임!
 *  - 5라운드 동안 동굴 타일을 하나씩 열며 보석을 나눠 갖는다.
 *  - 같은 함정이 2번 나오기 전에 B(캠프 귀환)로 보석을 확보할지, A(계속 탐험)로 더 노릴지 동시 선택!
 *  - 1명 참가 시 AI 탐험가 2명이 함께 탐험.
 */
const { PartyGame } = require('./base');
const W = require('../../public/treasure-world.js');

const R = W.RULES;

class TreasureGame extends PartyGame {
  static get kind() { return 'treasure'; }
  static get title() { return '3D 보물섬 치킨게임'; }
  static get tickMs() { return 50; }
  static get buttons() { return { A: '계속 탐험', B: '캠프 귀환' }; }
  static get defaultName() { return '탐험가'; }

  resetCard(c) {
    c.bag = 0;
    c.inCave = true;
    c.choice = null; // 'go' | 'camp'
  }

  resetGame() {
    this.round = 1;
    this.stage = 'reveal'; // 'reveal' | 'choose' | 'roundEnd'
    this.stageUntil = 0;
    this.deck = [];
    this.path = [];        // 열린 타일들 [{ id, kind:'gem'|'hazard'|'relic', val, rem, key, label }]
    this.bots = [];
    this.seq = 0;
    this.busted = null;
  }

  buildDeck() {
    const deck = [];
    for (const v of W.GEM_VALUES) deck.push({ kind: 'gem', val: v });
    for (const h of W.HAZARDS) {
      for (let k = 0; k < 3; k++) deck.push({ kind: 'hazard', key: h.key, label: h.label, icon: h.icon });
    }
    deck.push({ kind: 'relic', val: R.RELIC_PTS, label: '황금 유물' });
    // Fisher-Yates
    for (let i = deck.length - 1; i > 0; i--) {
      const j = Math.floor(this.random() * (i + 1));
      [deck[i], deck[j]] = [deck[j], deck[i]];
    }
    return deck;
  }

  allExplorers() { return [...this.cards, ...this.bots]; }
  caveExplorers() { return this.allExplorers().filter((e) => e.inCave && (e.ai || e.connected)); }

  onStart(now) {
    this.bots = [];
    if (this.cards.length === 1) {
      this.bots.push(
        { clientId: '__bot0__', name: 'AI 모험가', ai: true, score: 0, bag: 0, inCave: true, choice: null, bravery: 0.72 },
        { clientId: '__bot1__', name: 'AI 도굴꾼', ai: true, score: 0, bag: 0, inCave: true, choice: null, bravery: 0.55 },
      );
    }
    this.round = 1;
    this.startRound(now);
  }

  startRound(now) {
    this.deck = this.buildDeck();
    this.path = [];
    this.busted = null;
    for (const e of this.allExplorers()) { e.bag = 0; e.inCave = true; e.choice = null; }
    this.flipNext(now);
  }

  flipNext(now) {
    const explorers = this.caveExplorers();
    if (!explorers.length || !this.deck.length) {
      this.endRound(now, '모두 캠프로 돌아왔어요!');
      return;
    }
    const card = this.deck.pop();
    const tile = { id: ++this.seq, ...card, rem: 0 };
    this.path.push(tile);

    if (tile.kind === 'gem') {
      const share = Math.floor(tile.val / explorers.length);
      tile.rem = tile.val % explorers.length;
      for (const e of explorers) e.bag += share;
      this.emit({ type: 'fx', fx: 'gem', val: tile.val, share, rem: tile.rem, step: this.path.length });
    } else if (tile.kind === 'relic') {
      tile.rem = tile.val;
      this.emit({ type: 'fx', fx: 'gem', val: tile.val, share: 0, rem: tile.rem, relic: true, step: this.path.length });
    } else if (tile.kind === 'hazard') {
      const count = this.path.filter((t) => t.kind === 'hazard' && t.key === tile.key).length;
      this.emit({ type: 'fx', fx: 'hazard', key: tile.key, label: tile.label, icon: tile.icon, bust: count >= 2, step: this.path.length });
      if (count >= 2) {
        this.busted = tile.label;
        for (const e of explorers) { e.bag = 0; e.inCave = false; }
        this.endRound(now, `💥 ${tile.label} 2회 등장! 동굴 탐험 실패!`);
        return;
      }
    }

    this.stage = 'reveal';
    this.stageUntil = now + R.REVEAL_MS;
    this.dirty = true;
  }

  enterChoose(now) {
    const explorers = this.caveExplorers();
    if (!explorers.length) { this.endRound(now, '탐험 종료'); return; }
    this.stage = 'choose';
    this.stageUntil = now + R.CHOOSE_MS;
    for (const e of explorers) e.choice = null;
    // AI 선택 예약
    const hazardsSeen = this.path.filter((t) => t.kind === 'hazard').length;
    for (const b of this.bots) {
      if (!b.inCave) continue;
      const risk = hazardsSeen * 0.22 + (b.bag > 10 ? 0.25 : 0);
      b.choice = this.random() < (b.bravery - risk) ? 'go' : 'camp';
    }
    this.dirty = true;
  }

  resolveChoices(now) {
    const explorers = this.caveExplorers();
    const leavers = [];
    for (const e of explorers) {
      if (!e.choice) e.choice = 'go';
      if (e.choice === 'camp') leavers.push(e);
    }
    if (leavers.length) {
      let bonus = 0;
      for (const t of this.path) {
        if (t.rem <= 0) continue;
        if (t.kind === 'relic') {
          if (leavers.length === 1) { bonus += t.rem; t.rem = 0; }
        } else {
          const take = Math.floor(t.rem / leavers.length);
          bonus += take;
          t.rem -= take * leavers.length;
        }
      }
      for (const e of leavers) {
        const gained = e.bag + bonus;
        e.score += gained;
        e.bag = 0;
        e.inCave = false;
        this.emit({ type: 'fx', fx: 'camp', player: e.clientId, name: e.name, gained });
      }
    }
    this.flipNext(now);
  }

  endRound(now, msg) {
    this.stage = 'roundEnd';
    this.stageUntil = now + R.ROUND_END_MS;
    this.emit({ type: 'fx', fx: 'roundEnd', round: this.round, message: msg });
    this.dirty = true;
  }

  input(clientId, msg) {
    const c = this.card(clientId);
    if (!c || this.phase !== 'play' || this.stage !== 'choose' || !c.inCave) return;
    if (msg.type !== 'button') return;
    if (msg.b === 'A') c.choice = 'go';
    else if (msg.b === 'B') c.choice = 'camp';
    else return;
    this.emit({ type: 'fx', fx: 'select', player: clientId });
    this.dirty = true;
    // 모두 선택했으면 즉시 진행
    const explorers = this.caveExplorers();
    if (explorers.every((e) => e.choice)) this.resolveChoices(this.now());
  }

  onTick(now) {
    if (this.stage === 'reveal' && now >= this.stageUntil) {
      this.enterChoose(now);
    } else if (this.stage === 'choose' && now >= this.stageUntil) {
      this.resolveChoices(now);
    } else if (this.stage === 'roundEnd' && now >= this.stageUntil) {
      if (this.round >= R.ROUNDS) {
        const best = this.ranked()[0];
        this.finish(best ? `🏆 ${best.name} 보석 ${best.score}개!` : '');
      } else {
        this.round++;
        this.startRound(now);
      }
    }
  }

  prompt(c) {
    if (!c.inCave) return { prompt: `⛺ 캠프에서 휴식 중 (보관 ${c.score}개)`, hot: false };
    if (this.stage === 'choose') {
      if (c.choice) return { prompt: c.choice === 'go' ? '🔥 계속 탐험 선택! 다른 사람 대기…' : '⛺ 캠프 귀환 선택! 다른 사람 대기…', hot: false };
      return { prompt: `💎 주머니 ${c.bag}개! A 계속 탐험 · B 캠프 귀환`, hot: true };
    }
    if (this.stage === 'reveal') return { prompt: `🔦 ${this.round}/${R.ROUNDS}라운드 타일 공개 중…`, hot: false };
    return { prompt: `⛺ ${this.round}라운드 종료!`, hot: false };
  }

  scoreText(c) { return `💎 ${c.score}`; }
  rankValue(c) { return c.score * 100 + c.bag; }

  playerExtra(c) {
    return { bag: c.bag, inCave: c.inCave, chosen: !!c.choice, coolA: 0, coolB: 0 };
  }

  snapshotExtra() {
    return {
      round: this.round,
      totalRounds: R.ROUNDS,
      stage: this.stage,
      stageUntil: this.stageUntil,
      busted: this.busted,
      path: this.path,
      bots: this.bots.map((b) => ({ id: b.clientId, name: b.name, score: b.score, bag: b.bag, inCave: b.inCave, chosen: !!b.choice })),
    };
  }
}

module.exports = { TreasureGame };
