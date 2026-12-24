'use strict';
/*
 * 3D 원카드 배틀 (OneCardGame extends PartyGame)
 *  - 52장 정식 트럼프 덱 (♠ ♥ ♦ ♣, A~K)
 *  - 특수 카드: 2(+2 공격), A(+3 공격), 7(문양 변경), J(건너뛰기), Q(방향 반전), K(한 장 더)
 *  - 방향키 좌우: 손패 선택, A: 선택한 카드 내기, B: 덱에서 뽑기(또는 공격 받기)
 *  - 1인 시작 시 NPC 2명 자동 합류 (총 3인 이상 플레이)
 */
const { PartyGame } = require('./base');

const SUITS = ['S', 'H', 'D', 'C'];
const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];

function makeDeck(rand) {
  const deck = [];
  for (const s of SUITS) for (const r of RANKS) deck.push({ s, r });
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

class OneCardGame extends PartyGame {
  static get kind() { return 'onecard'; }
  static get title() { return '3D 원카드 배틀'; }
  static get buttons() { return { A: '카드 내기', B: '카드 뽑기' }; }
  static get tickMs() { return 120; }

  resetCard(c) {
    c.hand = [];
    c.cursor = 0;
    c.padCD = 0;
    c.out = false;
  }

  resetGame() {
    this.deck = [];
    this.discard = [];
    this.activeSuit = 'S';
    this.attackStack = 0;
    this.dir = 1;
    this.turnIdx = 0;
    this.botActAt = 0;
    this.lastAction = '';
  }

  onStart(now) {
    const bots = ['🤖 카드킹', '🤖 조커봇'];
    let bi = 0;
    while (this.cards.length < 3) this.addBot(bots[bi++ % bots.length]);

    this.deck = makeDeck(() => this.random());
    this.discard = [];
    this.dir = 1;
    this.attackStack = 0;
    for (const c of this.cards) {
      c.hand = [];
      for (let i = 0; i < 7; i++) c.hand.push(this.drawRaw());
      c.cursor = 0;
      c.out = false;
      c.score = 0;
    }
    const first = this.drawRaw();
    this.discard.push(first);
    this.activeSuit = first.s;
    this.turnIdx = 0;
    this.botActAt = now + 900;
    this.lastAction = '게임 시작!';
  }

  drawRaw() {
    if (!this.deck.length && this.discard.length > 1) {
      const top = this.discard.pop();
      this.deck = this.discard.splice(0);
      for (let i = this.deck.length - 1; i > 0; i--) {
        const j = Math.floor(this.random() * (i + 1));
        [this.deck[i], this.deck[j]] = [this.deck[j], this.deck[i]];
      }
      this.discard.push(top);
    }
    return this.deck.pop() || { s: 'S', r: '3' };
  }

  onLateJoin(c) { c.out = true; }
  onLeave(c) {
    c.out = true;
    if (this.currentCard() === c && this.phase === 'play') this.nextTurn(this.now());
  }

  currentCard() { return this.cards[this.turnIdx] || null; }
  topCard() { return this.discard[this.discard.length - 1] || { s: 'S', r: '3' }; }

  canPlay(card) {
    const top = this.topCard();
    if (this.attackStack > 0) {
      if (card.r === '2' || card.r === 'A') return true;
      return false;
    }
    return card.s === this.activeSuit || card.r === top.r || card.r === '7';
  }

  input(clientId, msg) {
    if (this.phase !== 'play') return;
    if (msg.type === 'act' && msg.a === 'select') { // 휴대폰에서 카드 고르기(내 차례가 아니어도 됨)
      const me = this.card(clientId);
      if (me && me.hand[msg.i]) { me.cursor = msg.i; this.dirty = true; }
      return;
    }
    const cur = this.currentCard();
    if (!cur || cur.clientId !== clientId) return;
    const now = this.now();
    if (msg.type === 'act') {
      if (msg.a === 'draw') this.drawPenalty(cur, now);
      else if (msg.a === 'play') {
        // 번호와 카드가 모두 맞을 때만(그 사이 패가 바뀌었으면 무시)
        const card = Number.isInteger(msg.i) ? cur.hand[msg.i] : null;
        if (!card || card.s + card.r !== msg.k) return;
        if (this.canPlay(card)) this.playCard(cur, msg.i, now, SUITS.includes(msg.suit) ? msg.suit : null);
        else this.emit({ type: 'fx', fx: 'bad', player: cur.clientId });
      }
      return;
    }
    if (msg.type === 'pad') {
      const x = Number(msg.x) || 0;
      if (Math.abs(x) > 0.45 && now >= cur.padCD && cur.hand.length > 0) {
        cur.padCD = now + (cur.padCD ? 150 : 280);
        cur.cursor = (cur.cursor + (x > 0 ? 1 : -1) + cur.hand.length) % cur.hand.length;
        this.dirty = true;
      } else if (Math.abs(x) < 0.2) cur.padCD = 0; // 떼면 다음 누름은 바로
      return;
    }
    if (msg.type !== 'button') return;
    if (msg.b === 'A') {
      const card = cur.hand[cur.cursor];
      if (card && this.canPlay(card)) this.playCard(cur, cur.cursor, now);
      else this.emit({ type: 'fx', fx: 'bad', player: cur.clientId });
    } else if (msg.b === 'B') {
      this.drawPenalty(cur, now);
    }
  }

  playCard(cur, idx, now, wantSuit = null) {
    const card = cur.hand.splice(idx, 1)[0];
    this.discard.push(card);
    cur.cursor = Math.min(cur.cursor, Math.max(0, cur.hand.length - 1));
    cur.score += 3;

    // 특수 효과
    let skip = 0;
    let extraTurn = false;
    if (card.r === '2') { this.attackStack += 2; this.activeSuit = card.s; this.lastAction = `${cur.name}: 2 공격! (+${this.attackStack}장)`; }
    else if (card.r === 'A') { this.attackStack += 3; this.activeSuit = card.s; this.lastAction = `${cur.name}: A 강력 공격! (+${this.attackStack}장)`; }
    else if (card.r === '7') {
      // 휴대폰에서 고른 문양, 없으면 가장 많이 가진 문양으로 변경
      const counts = { S: 0, H: 0, D: 0, C: 0 };
      for (const h of cur.hand) counts[h.s]++;
      this.activeSuit = wantSuit || SUITS.reduce((a, b) => (counts[b] > counts[a] ? b : a), SUITS[(SUITS.indexOf(this.activeSuit) + 1) % 4]);
      this.lastAction = `${cur.name}: 7 문양 변경 → ${suitIcon(this.activeSuit)}`;
    } else if (card.r === 'J') { skip = 1; this.activeSuit = card.s; this.lastAction = `${cur.name}: J 점프!`; }
    else if (card.r === 'Q') { this.dir *= -1; this.activeSuit = card.s; this.lastAction = `${cur.name}: Q 방향 반전!`; }
    else if (card.r === 'K') { extraTurn = true; this.activeSuit = card.s; this.lastAction = `${cur.name}: K 한 장 더!`; }
    else { this.activeSuit = card.s; this.lastAction = `${cur.name}: ${suitIcon(card.s)}${card.r}`; }

    this.emit({ type: 'fx', fx: 'playCard', player: cur.clientId, card, label: cur.hand.length === 1 ? '🃏 원카드!!' : `${suitIcon(card.s)}${card.r}` });

    if (cur.hand.length === 0) {
      cur.score += 50;
      this.finish(`🃏 ${cur.name} 원카드 승리!!`);
      return;
    }
    if (extraTurn) {
      this.botActAt = now + 800;
      this.dirty = true;
      return;
    }
    this.nextTurn(now, skip);
  }

  drawPenalty(cur, now) {
    const n = Math.max(1, this.attackStack);
    this.attackStack = 0;
    for (let i = 0; i < n; i++) cur.hand.push(this.drawRaw());
    this.lastAction = `${cur.name}: ${n}장 뽑음`;
    this.emit({ type: 'fx', fx: 'draw', player: cur.clientId, count: n });
    if (cur.hand.length >= 16) {
      cur.out = true;
      this.lastAction = `${cur.name}: 파산 탈락!`;
      const alive = this.cards.filter((c) => !c.out);
      if (alive.length === 1) {
        alive[0].score += 50;
        this.finish(`🃏 ${alive[0].name} 최후 생존 승리!`);
        return;
      }
    }
    this.nextTurn(now, 0);
  }

  nextTurn(now, skip = 0) {
    const n = this.cards.length;
    let steps = 1 + skip;
    for (let guard = 0; guard < n * 2 && steps > 0; guard++) {
      this.turnIdx = (this.turnIdx + this.dir + n) % n;
      if (!this.cards[this.turnIdx].out) steps--;
    }
    this.botActAt = now + 850;
    this.dirty = true;
  }

  onTick(now) {
    const cur = this.currentCard();
    if (!cur || !cur.bot || now < this.botActAt) return;
    const playIdx = cur.hand.findIndex((card) => this.canPlay(card));
    if (playIdx >= 0) this.playCard(cur, playIdx, now);
    else this.drawPenalty(cur, now);
  }

  prompt(c) {
    const cur = this.currentCard();
    if (!cur) return { prompt: '🃏 원카드 준비 중…', hot: false };
    if (cur === c) {
      const atk = this.attackStack > 0 ? ` ⚠️공격 +${this.attackStack}` : '';
      return { prompt: `🃏 내 차례${atk} · ◀▶선택 A내기 B뽑기`, hot: true };
    }
    return { prompt: `🃏 ${cur.name} 차례 · 바닥 ${suitIcon(this.activeSuit)}${this.topCard().r}`, hot: false };
  }

  scoreText(c) { return `${c.hand.length}장`; }
  rankValue(c) { return c.out ? -100 : (30 - c.hand.length) * 10 + c.score; }

  playerExtra(c) {
    return {
      cardCount: c.hand.length,
      myTurn: this.currentCard() === c,
      out: c.out,
    };
  }

  snapshotExtra() {
    const cur = this.currentCard();
    const solo = this.active.length === 1 ? this.active[0] : null;
    return {
      tableMode: 'onecard',
      topCard: this.topCard(),
      activeSuit: this.activeSuit,
      attackStack: this.attackStack,
      deckCount: this.deck.length,
      dir: this.dir,
      currentId: cur ? cur.clientId : null,
      currentName: cur ? cur.name : '',
      lastAction: this.lastAction,
      // 사람이 혼자면 큰 화면에 손패를 보여준다. 둘 이상이면 각자 휴대폰에만(secret)
      viewHand: solo ? solo.hand : null,
      viewCursor: solo ? solo.cursor : 0,
    };
  }

  secret(c) {
    if (this.phase !== 'play' || c.out) return null;
    const myTurn = this.currentCard() === c;
    return {
      ui: 'onecard',
      hand: c.hand,
      ok: c.hand.map((card) => this.canPlay(card)),
      cursor: c.cursor,
      myTurn,
      drawN: Math.max(1, this.attackStack),
      attack: this.attackStack,
      top: this.topCard(),
      suit: this.activeSuit,
    };
  }
}

function suitIcon(s) { return { S: '♠', H: '♥', D: '♦', C: '♣' }[s] || s; }

module.exports = { OneCardGame, suitIcon };
