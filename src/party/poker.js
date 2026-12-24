'use strict';
/*
 * 3D 텍사스 홀덤 포커 (PokerGame extends PartyGame)
 *  - 정식 7장 중 최강 5장 족보 판정 (로열/스트레이트 플러시 ~ 하이카드)
 *  - 프리플랍 → 플랍(3장) → 턴(1장) → 리버(1장) → 쇼다운, 5핸드 매치
 *  - A: 콜 / 체크, B: 레이즈 (+40칩), 방향키 아래+B 또는 아래 유지 후 A: 폴드
 *  - 1인 시작 시 NPC 포커 플레이어 2명 자동 합류
 */
const { PartyGame } = require('./base');

const SUITS = ['S', 'H', 'D', 'C'];
const RANKS = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14]; // 14 = A
const RANK_LABEL = { 11: 'J', 12: 'Q', 13: 'K', 14: 'A' };
const HAND_NAMES = ['하이카드', '원페어', '투페어', '트리플', '스트레이트', '플러시', '풀하우스', '포카드', '스트레이트 플러시'];

function evaluate5(cards) {
  const vals = cards.map((c) => c.v).sort((a, b) => b - a);
  const suits = cards.map((c) => c.s);
  const isFlush = suits.every((s) => s === suits[0]);
  const counts = new Map();
  for (const v of vals) counts.set(v, (counts.get(v) || 0) + 1);
  const groups = [...counts.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0]);

  let isStraight = false;
  let straightHigh = vals[0];
  if (groups.length === 5) {
    if (vals[0] - vals[4] === 4) isStraight = true;
    else if (vals[0] === 14 && vals[1] === 5 && vals[4] === 2) { isStraight = true; straightHigh = 5; }
  }

  let cat = 0;
  let kickers = groups.map((g) => g[0]);
  if (isFlush && isStraight) { cat = 8; kickers = [straightHigh]; }
  else if (groups[0][1] === 4) cat = 7;
  else if (groups[0][1] === 3 && groups[1][1] === 2) cat = 6;
  else if (isFlush) { cat = 5; kickers = vals; }
  else if (isStraight) { cat = 4; kickers = [straightHigh]; }
  else if (groups[0][1] === 3) cat = 3;
  else if (groups[0][1] === 2 && groups[1][1] === 2) cat = 2;
  else if (groups[0][1] === 2) cat = 1;

  let score = cat * 1e8;
  for (let i = 0; i < kickers.length; i++) score += kickers[i] * Math.pow(15, 4 - i);
  return { cat, name: HAND_NAMES[cat], score };
}

function evaluateBest(cards) {
  let best = { cat: -1, name: '하이카드', score: -1 };
  const n = cards.length;
  if (n < 5) return best;
  for (let a = 0; a < n - 4; a++)
    for (let b = a + 1; b < n - 3; b++)
      for (let c = b + 1; c < n - 2; c++)
        for (let d = c + 1; d < n - 1; d++)
          for (let e = d + 1; e < n; e++) {
            const ev = evaluate5([cards[a], cards[b], cards[c], cards[d], cards[e]]);
            if (ev.score > best.score) best = ev;
          }
  return best;
}

class PokerGame extends PartyGame {
  static get kind() { return 'poker'; }
  static get title() { return '3D 텍사스 홀덤 포커'; }
  static get buttons() { return { A: '콜 · 체크', B: '레이즈 +40' }; }
  static get tickMs() { return 120; }

  resetCard(c) {
    c.chips = 500;
    c.hole = [];
    c.folded = false;
    c.bet = 0;
    c.acted = false;
    c.wantFold = false;
  }

  resetGame() {
    this.deck = [];
    this.community = [];
    this.pot = 0;
    this.currentBet = 0;
    this.handNum = 1;
    this.maxHands = 5;
    this.reveal = false;     // 진짜 쇼다운(패 공개)일 때만 true. 모두 폴드해서 끝나면 패를 숨긴 채 둔다
    this.street = 'preflop'; // preflop | flop | turn | river | showdown
    this.turnIdx = 0;
    this.stageAt = 0;
    this.botActAt = 0;
    this.lastAction = '';
  }

  onStart(now) {
    const bots = ['🤖 프로샤크', '🤖 올인킹'];
    let bi = 0;
    while (this.cards.length < 3) this.addBot(bots[bi++ % bots.length]);
    for (const c of this.cards) { c.chips = 500; c.score = 500; }
    this.handNum = 1;
    this.startHand(now);
  }

  startHand(now) {
    this.deck = [];
    for (const s of SUITS) for (const v of RANKS) this.deck.push({ s, v, r: RANK_LABEL[v] || String(v) });
    for (let i = this.deck.length - 1; i > 0; i--) {
      const j = Math.floor(this.random() * (i + 1));
      [this.deck[i], this.deck[j]] = [this.deck[j], this.deck[i]];
    }
    this.community = [];
    this.pot = 0;
    this.currentBet = 20;
    this.street = 'preflop';
    this.reveal = false;
    for (const c of this.cards) {
      c.bestHand = '';
      c.hole = [this.deck.pop(), this.deck.pop()];
      c.folded = c.chips <= 0;
      c.bet = 0;
      c.acted = false;
      c.wantFold = false;
      if (!c.folded) {
        const ante = Math.min(20, c.chips);
        c.chips -= ante; c.bet = ante; this.pot += ante; c.score = c.chips;
      }
    }
    this.turnIdx = 0;
    this.botActAt = now + 850;
    this.lastAction = `제${this.handNum}핸드 시작 (안티 20칩)`;
    this.emit({ type: 'fx', fx: 'deal', hand: this.handNum });
    this.dirty = true;
  }

  onLateJoin(c) { c.folded = true; c.chips = 500; }
  onLeave(c) {
    c.folded = true;
    if (this.currentCard() === c && this.phase === 'play') this.advanceTurn(this.now());
  }

  currentCard() { return this.cards[this.turnIdx] || null; }

  input(clientId, msg) {
    const cur = this.currentCard();
    if (!cur || cur.clientId !== clientId || this.phase !== 'play' || this.street === 'showdown') return;
    if (msg.type === 'pad') {
      cur.wantFold = (Number(msg.y) || 0) < -0.5;
      this.dirty = true;
      return;
    }
    const now = this.now();
    if (msg.type === 'act') { // 휴대폰 터치 버튼
      if (['fold', 'call', 'raise'].includes(msg.a)) this.doAction(cur, msg.a, now);
      return;
    }
    if (msg.type !== 'button') return;
    if (cur.wantFold && msg.b === 'B') this.doAction(cur, 'fold', now);
    else if (msg.b === 'A') this.doAction(cur, 'call', now);
    else if (msg.b === 'B') this.doAction(cur, 'raise', now);
  }

  doAction(cur, act, now) {
    if (act === 'fold') {
      cur.folded = true;
      cur.acted = true;
      this.lastAction = `${cur.name}: 폴드`;
      this.emit({ type: 'fx', fx: 'fold', player: cur.clientId });
    } else if (act === 'raise') {
      const target = this.currentBet + 40;
      const pay = Math.min(cur.chips, target - cur.bet);
      cur.chips -= pay; cur.bet += pay; this.pot += pay; cur.score = cur.chips;
      if (cur.bet > this.currentBet) {
        this.currentBet = cur.bet;
        for (const o of this.cards) if (o !== cur && !o.folded) o.acted = false;
      }
      cur.acted = true;
      this.lastAction = `${cur.name}: 레이즈 (+${pay}칩)`;
      this.emit({ type: 'fx', fx: 'chip', player: cur.clientId, label: `RAISE +${pay}` });
    } else {
      const need = Math.max(0, this.currentBet - cur.bet);
      const pay = Math.min(cur.chips, need);
      cur.chips -= pay; cur.bet += pay; this.pot += pay; cur.score = cur.chips;
      cur.acted = true;
      this.lastAction = pay > 0 ? `${cur.name}: 콜 (${pay}칩)` : `${cur.name}: 체크`;
      this.emit({ type: 'fx', fx: 'chip', player: cur.clientId, label: pay > 0 ? `CALL ${pay}` : 'CHECK' });
    }
    this.advanceTurn(now);
  }

  advanceTurn(now) {
    const active = this.cards.filter((c) => !c.folded);
    if (active.length <= 1) {
      this.finishHand(active[0], now, '단독 생존');
      return;
    }
    const allActed = active.every((c) => c.acted || c.chips === 0);
    if (allActed) {
      this.nextStreet(now);
      return;
    }
    const n = this.cards.length;
    for (let i = 1; i <= n; i++) {
      const idx = (this.turnIdx + i) % n;
      const cand = this.cards[idx];
      if (!cand.folded && !cand.acted && cand.chips > 0) {
        this.turnIdx = idx;
        this.botActAt = now + 800;
        this.dirty = true;
        return;
      }
    }
    this.nextStreet(now);
  }

  nextStreet(now) {
    for (const c of this.cards) { c.acted = false; c.bet = 0; }
    this.currentBet = 0;
    if (this.street === 'preflop') {
      this.street = 'flop';
      this.community.push(this.deck.pop(), this.deck.pop(), this.deck.pop());
      this.lastAction = '플랍 3장 공개!';
    } else if (this.street === 'flop') {
      this.street = 'turn';
      this.community.push(this.deck.pop());
      this.lastAction = '턴 카드 공개!';
    } else if (this.street === 'turn') {
      this.street = 'river';
      this.community.push(this.deck.pop());
      this.lastAction = '리버 최종 카드 공개!';
    } else {
      // 쇼다운!
      const active = this.cards.filter((c) => !c.folded);
      let bestC = active[0], bestEv = { score: -1, name: '' };
      for (const c of active) {
        const ev = evaluateBest([...c.hole, ...this.community]);
        c.bestHand = ev.name;
        if (ev.score > bestEv.score) { bestEv = ev; bestC = c; }
      }
      this.reveal = true;
      this.finishHand(bestC, now, bestEv.name);
      return;
    }
    const firstIdx = this.cards.findIndex((c) => !c.folded);
    this.turnIdx = firstIdx >= 0 ? firstIdx : 0;
    this.botActAt = now + 900;
    this.emit({ type: 'fx', fx: 'deal', street: this.street });
    this.dirty = true;
  }

  finishHand(winner, now, reason) {
    if (winner) {
      winner.chips += this.pot;
      winner.score = winner.chips;
      this.lastAction = `🏆 ${winner.name} 팟 ${this.pot}칩 획득! (${reason})`;
      this.emit({ type: 'fx', fx: 'potWin', player: winner.clientId, label: `${winner.name} +${this.pot} (${reason})` });
    }
    this.pot = 0;
    this.street = 'showdown';
    this.stageAt = now + 2600;
    this.dirty = true;
  }

  onTick(now) {
    if (this.street === 'showdown') {
      if (now >= this.stageAt) {
        this.handNum++;
        const rich = this.cards.filter((c) => c.chips > 0);
        if (this.handNum > this.maxHands || rich.length <= 1) {
          const best = this.ranked()[0];
          this.finish(`♠️ 홀덤 종료! 최종 우승: ${best ? best.name : ''} (${best ? best.chips : 0}칩)`);
          return;
        }
        this.startHand(now);
      }
      return;
    }
    const cur = this.currentCard();
    if (!cur || !cur.bot || now < this.botActAt) return;
    const r = this.random();
    if (r < 0.25 && cur.chips >= 40) this.doAction(cur, 'raise', now);
    else this.doAction(cur, 'call', now);
  }

  prompt(c) {
    const cur = this.currentCard();
    if (this.street === 'showdown') return { prompt: `♠️ ${this.lastAction}`, hot: false };
    if (cur === c) return { prompt: `♠️ 팟 ${this.pot}칩 · A 콜/체크 · B 레이즈 (▼+B 폴드)`, hot: true };
    return { prompt: `♠️ ${cur ? cur.name : ''} 베팅 중 · 팟 ${this.pot}칩`, hot: false };
  }

  scoreText(c) { return `${c.chips}칩`; }
  rankValue(c) { return c.chips; }

  playerExtra(c) {
    return {
      chips: c.chips,
      folded: c.folded,
      myTurn: this.currentCard() === c,
      hole: this.reveal && !c.folded ? c.hole : null,
      holeCount: c.folded ? 0 : c.hole.length,
      bestHand: c.bestHand || '',
    };
  }

  snapshotExtra() {
    const cur = this.currentCard();
    const solo = this.active.length === 1 ? this.active[0] : null; // 혼자면 큰 화면에 보여도 된다
    return {
      tableMode: 'poker',
      street: this.street,
      handNum: this.handNum,
      maxHands: this.maxHands,
      pot: this.pot,
      currentBet: this.currentBet,
      community: this.community,
      currentId: cur ? cur.clientId : null,
      currentName: cur ? cur.name : '',
      lastAction: this.lastAction,
      reveal: this.reveal,
      viewHole: solo ? solo.hole : null,
    };
  }

  secret(c) {
    if (this.phase !== 'play' || !c.hole.length) return null;
    const myTurn = this.currentCard() === c && this.street !== 'showdown' && !c.folded;
    const need = Math.max(0, Math.min(c.chips, this.currentBet - c.bet));
    const raise = Math.min(c.chips, this.currentBet + 40 - c.bet);
    const all = [...c.hole, ...this.community];
    return {
      ui: 'poker',
      hand: c.hole,
      community: this.community,
      folded: c.folded,
      myTurn,
      rank: all.length >= 5 ? evaluateBest(all).name : c.hole[0].v === c.hole[1].v ? '원페어' : '',
      pot: this.pot,
      need,
      raise,
      canRaise: raise > need,
    };
  }
}

module.exports = { PokerGame, evaluate5, evaluateBest };
