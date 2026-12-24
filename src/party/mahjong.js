'use strict';
/*
 * 3D 전통 마작 (4인 리치 마작 · MahjongGame extends PartyGame)
 *  - 정식 136패: 만수(1~9m), 통수(1~9p), 삭수(1~9s), 자패(동남서북백발중 1~7z) 각 4장
 *  - 4인 테이블 (빈 자리는 NPC 작사 자동 합류)
 *  - 정통 4면자(순자/커쯔) + 1머리(또이쯔) 및 칠대자(7쌍) 화료 판정 + 역(Yaku) 판수 계산:
 *    리치(1판), 멘젠쯔모(1판), 탕야오(1판), 역패 백/발/중/동(1판), 또이또이(2판), 칠대자(2판), 혼일색(3판), 청일색(6판)
 *  - 방향키 좌우: 손패 선택, A: 선택한 패 버리기, B: 쯔모/론 화료 또는 리치 선언!
 */
const { PartyGame } = require('./base');

const SUITS = ['m', 'p', 's']; // 만, 통, 삭
const HONORS = ['1z', '2z', '3z', '4z', '5z', '6z', '7z']; // 동 남 서 북 백 발 중
const WIND_NAMES = ['동(東)', '남(南)', '서(西)', '북(北)'];

function tileOrder(t) {
  const s = t[1], n = Number(t[0]);
  return (s === 'm' ? 0 : s === 'p' ? 10 : s === 's' ? 20 : 30) + n;
}
function sortHand(h) { return h.sort((a, b) => tileOrder(a) - tileOrder(b)); }

function makeWall(rand) {
  const wall = [];
  for (const s of SUITS) for (let n = 1; n <= 9; n++) for (let k = 0; k < 4; k++) wall.push(`${n}${s}`);
  for (const h of HONORS) for (let k = 0; k < 4; k++) wall.push(h);
  for (let i = wall.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [wall[i], wall[j]] = [wall[j], wall[i]];
  }
  return wall;
}

/** 14장 손패 화료(4면자+1머리 또는 칠대자) 여부 판정 */
function isWinningHand(tiles) {
  if (tiles.length !== 14) return null;
  const counts = {};
  for (const t of tiles) counts[t] = (counts[t] || 0) + 1;
  const keys = Object.keys(counts).sort((a, b) => tileOrder(a) - tileOrder(b));

  // 1) 칠대자 (서로 다른 7쌍)
  if (keys.length === 7 && keys.every((k) => counts[k] === 2)) {
    return { form: 'chiitoi', melds: [] };
  }

  // 2) 표준형: 머리(같은 패 2장) 하나를 고른 뒤 나머지 12장을 4면자(커쯔/순자)로 분해
  function canMeld(rem) {
    const first = keys.find((k) => rem[k] > 0);
    if (!first) return [];
    // 커쯔(같은 패 3장)
    if (rem[first] >= 3) {
      rem[first] -= 3;
      const sub = canMeld(rem);
      rem[first] += 3;
      if (sub) return [{ type: 'pon', tile: first }, ...sub];
    }
    // 순자(만/통/삭 연속 3장)
    const s = first[1], n = Number(first[0]);
    if (s !== 'z' && n <= 7) {
      const t2 = `${n + 1}${s}`, t3 = `${n + 2}${s}`;
      if (rem[t2] > 0 && rem[t3] > 0) {
        rem[first]--; rem[t2]--; rem[t3]--;
        const sub = canMeld(rem);
        rem[first]++; rem[t2]++; rem[t3]++;
        if (sub) return [{ type: 'chi', tile: first }, ...sub];
      }
    }
    return null;
  }

  for (const k of keys) {
    if (counts[k] >= 2) {
      counts[k] -= 2;
      const melds = canMeld(counts);
      counts[k] += 2;
      if (melds) return { form: 'standard', pair: k, melds };
    }
  }
  return null;
}

/** 역(Yaku) & 판수 계산 */
function scoreMahjongWin(tiles, opts = {}) {
  const win = isWinningHand(tiles);
  if (!win) return null;
  const yaku = [];
  let han = 0;

  if (opts.riichi) { yaku.push('리치(1판)'); han += 1; }
  if (opts.tsumo) { yaku.push('멘젠쯔모(1판)'); han += 1; }
  if (win.form === 'chiitoi') { yaku.push('칠대자(2판)'); han += 2; }

  // 탕야오 (1·9·자패 없이 2~8 중장패만)
  const isSimple = (t) => t[1] !== 'z' && Number(t[0]) >= 2 && Number(t[0]) <= 8;
  if (tiles.every(isSimple)) { yaku.push('탕야오(1판)'); han += 1; }

  // 또이또이 (4면자 모두 커쯔)
  if (win.form === 'standard' && win.melds.every((m) => m.type === 'pon')) {
    yaku.push('또이또이(2판)'); han += 2;
  }

  // 역패 (백5z / 발6z / 중7z / 동1z 커쯔)
  if (win.form === 'standard') {
    for (const m of win.melds) {
      if (m.type === 'pon' && ['1z', '5z', '6z', '7z'].includes(m.tile)) {
        const nm = { '1z': '장풍 동', '5z': '백(白)', '6z': '발(發)', '7z': '중(中)' }[m.tile];
        yaku.push(`역패 ${nm}(1판)`); han += 1;
      }
    }
  }

  // 혼일색 / 청일색
  const suitsPresent = new Set(tiles.filter((t) => t[1] !== 'z').map((t) => t[1]));
  const hasHonors = tiles.some((t) => t[1] === 'z');
  if (suitsPresent.size === 1) {
    if (!hasHonors) { yaku.push('청일색(6판)'); han += 6; }
    else { yaku.push('혼일색(3판)'); han += 3; }
  }

  if (han === 0) { yaku.push('기본 화료(1판)'); han = 1; }
  const pts = han >= 6 ? 12000 : han >= 5 ? 8000 : han === 4 ? 6000 : han === 3 ? 4000 : han === 2 ? 2000 : 1000;
  return { han, pts, yaku };
}

/** 텐파이(1장만 더 오면 화료) 여부 확인 */
function isTenpai(hand13) {
  if (hand13.length !== 13) return false;
  const allTypes = [];
  for (const s of SUITS) for (let n = 1; n <= 9; n++) allTypes.push(`${n}${s}`);
  for (const h of HONORS) allTypes.push(h);
  for (const cand of allTypes) {
    if (isWinningHand([...hand13, cand])) return true;
  }
  return false;
}

class MahjongGame extends PartyGame {
  static get kind() { return 'mahjong'; }
  static get title() { return '3D 전통 마작'; }
  static get buttons() { return { A: '패 버리기', B: '쯔모 · 론 · 리치' }; }
  static get tickMs() { return 120; }

  resetCard(c) {
    c.hand = [];
    c.discards = [];
    c.cursor = 0;
    c.riichi = false;
    c.padCD = 0;
    c.wind = 0;
  }

  resetGame() {
    this.wall = [];
    this.turnIdx = 0;
    this.roundNum = 1;
    this.maxRounds = 2; // 동1국 ~ 동2국 빠른 대국
    this.ronWindow = null; // { tile, fromIdx, winners:[idx], until }
    this.botActAt = 0;
    this.lastAction = '';
    this.roundEndAt = 0;
  }

  onStart(now) {
    const bots = ['🤖 작사A', '🤖 작사B', '🤖 작사C'];
    let bi = 0;
    while (this.cards.length < 4) this.addBot(bots[bi++ % bots.length]);
    this.cards.forEach((c, i) => { c.score = 25000; c.wind = i % 4; });
    this.roundNum = 1;
    this.startRound(now);
  }

  startRound(now) {
    this.wall = makeWall(() => this.random());
    this.ronWindow = null;
    this.roundEndAt = 0;
    for (const c of this.cards) {
      c.hand = sortHand(this.wall.splice(0, 13));
      c.discards = [];
      c.cursor = 0;
      c.riichi = false;
    }
    this.turnIdx = (this.roundNum - 1) % this.cards.length;
    this.drawForCurrent(now);
    this.lastAction = `동${this.roundNum}국 개국!`;
    this.emit({ type: 'fx', fx: 'deal', round: this.roundNum });
  }

  drawForCurrent(now) {
    if (!this.wall.length) {
      this.lastAction = '유국 (패산 소진)!';
      this.roundEndAt = now + 2200;
      this.dirty = true;
      return;
    }
    const cur = this.currentCard();
    if (!cur) return;
    cur.hand.push(this.wall.pop());
    cur.cursor = cur.hand.length - 1;
    this.botActAt = now + 750;
    this.dirty = true;
  }

  onLateJoin(c) { c.score = 25000; c.hand = []; }
  onLeave(c) {
    if (this.currentCard() === c && this.phase === 'play') {
      this.turnIdx = (this.turnIdx + 1) % this.cards.length;
      this.drawForCurrent(this.now());
    }
  }

  currentCard() { return this.cards[this.turnIdx] || null; }

  input(clientId, msg) {
    if (this.phase !== 'play' || this.roundEndAt) return;
    const now = this.now();

    // 론(Ron) 기회 중 B 버튼
    if (this.ronWindow && msg.type === 'button' && msg.b === 'B') {
      const idx = this.cards.findIndex((c) => c.clientId === clientId);
      if (this.ronWindow.winners.includes(idx)) {
        this.declareWin(this.cards[idx], this.ronWindow.tile, false, this.cards[this.ronWindow.fromIdx], now);
        return;
      }
    }

    if (msg.type === 'act') return this.act(clientId, msg, now);

    const cur = this.currentCard();
    if (!cur || cur.clientId !== clientId || this.ronWindow) return;

    if (msg.type === 'pad') {
      const x = Number(msg.x) || 0;
      if (Math.abs(x) > 0.45 && now >= cur.padCD && cur.hand.length > 0) {
        cur.padCD = now + (cur.padCD ? 130 : 260);
        cur.cursor = (cur.cursor + (x > 0 ? 1 : -1) + cur.hand.length) % cur.hand.length;
        this.dirty = true;
      } else if (Math.abs(x) < 0.2) cur.padCD = 0; // 떼면 다음 누름은 바로
      return;
    }
    if (msg.type !== 'button') return;
    if (msg.b === 'A') {
      if (cur.hand.length === 14) this.discardTile(cur, cur.cursor, now);
    } else if (msg.b === 'B') {
      // 쯔모 화료 우선, 아니면 텐파이 시 리치 선언
      if (cur.hand.length === 14 && isWinningHand(cur.hand)) {
        this.declareWin(cur, null, true, null, now);
      } else this.declareRiichi(cur, cur.cursor, now);
    }
  }

  declareRiichi(cur, idx, now) {
    if (cur.riichi || !this.riichiTiles(cur).includes(idx)) return;
    cur.riichi = true;
    cur.score -= 1000;
    this.lastAction = `🔥 ${cur.name} 리치 선언!`;
    this.emit({ type: 'fx', fx: 'riichi', player: cur.clientId, label: '🔥 리치!' });
    this.discardTile(cur, idx, now);
  }

  /** 버리면 텐파이가 되는 패의 번호들(손패가 바뀔 때만 다시 계산) */
  riichiTiles(c) {
    if (c.hand.length !== 14) return [];
    const key = c.hand.join('');
    if (c.riichiKey !== key) {
      const seen = new Map();
      c.riichiKey = key;
      c.riichiIdx = c.hand.map((_, i) => i).filter((i) => {
        const t = c.hand[i];
        if (!seen.has(t)) seen.set(t, isTenpai(c.hand.filter((_, j) => j !== i)));
        return seen.get(t);
      });
    }
    return c.riichiIdx;
  }

  /** 휴대폰 터치: select(고르기) · discard(버리기) · riichi · win(쯔모/론) */
  act(clientId, msg, now) {
    const idx = this.cards.findIndex((c) => c.clientId === clientId);
    const me = this.cards[idx];
    if (!me) return;
    if (msg.a === 'select') {
      if (me.hand[msg.i]) { me.cursor = msg.i; this.dirty = true; }
      return;
    }
    if (this.ronWindow) {
      if (msg.a === 'win' && this.ronWindow.winners.includes(idx)) this.declareWin(me, this.ronWindow.tile, false, this.cards[this.ronWindow.fromIdx], now);
      return;
    }
    if (this.currentCard() !== me || me.hand.length !== 14) return;
    if (msg.a === 'win') { if (isWinningHand(me.hand)) this.declareWin(me, null, true, null, now); return; }
    if (!Number.isInteger(msg.i) || !me.hand[msg.i] || me.hand[msg.i] !== msg.k) return;
    if (msg.a === 'discard') this.discardTile(me, msg.i, now);
    else if (msg.a === 'riichi') this.declareRiichi(me, msg.i, now);
  }

  discardTile(cur, idx, now) {
    const tile = cur.hand.splice(idx, 1)[0];
    sortHand(cur.hand);
    cur.cursor = Math.min(cur.cursor, Math.max(0, cur.hand.length - 1));
    cur.discards.push(tile);
    this.lastAction = `${cur.name}: ${tile} 타패`;
    this.emit({ type: 'fx', fx: 'discard', player: cur.clientId, tile });

    // 다른 플레이어 론(Ron) 가능 체크
    const ronWinners = [];
    this.cards.forEach((other, i) => {
      if (i !== this.turnIdx && other.hand.length === 13 && isWinningHand([...other.hand, tile])) {
        ronWinners.push(i);
      }
    });
    if (ronWinners.length) {
      this.ronWindow = { tile, fromIdx: this.turnIdx, winners: ronWinners, until: now + 4000 };
      this.lastAction = `⚡ 론(Ron) 찬스! (${tile})`;
      this.dirty = true;
      return;
    }

    this.turnIdx = (this.turnIdx + 1) % this.cards.length;
    this.drawForCurrent(now);
  }

  declareWin(winner, ronTile, isTsumo, loser, now) {
    const full14 = ronTile ? [...winner.hand, ronTile] : winner.hand;
    const res = scoreMahjongWin(full14, { riichi: winner.riichi, tsumo: isTsumo });
    const pts = res ? res.pts : 2000;
    const yakuStr = res ? res.yaku.join(' · ') : '화료';
    winner.score += pts;
    if (loser) {
      loser.score -= pts;
    } else {
      const share = Math.round(pts / Math.max(1, this.cards.length - 1));
      for (const o of this.cards) if (o !== winner) o.score -= share;
    }
    this.ronWindow = null;
    this.lastAction = `🀄 ${winner.name} ${isTsumo ? '쯔모' : '론'} 화료! +${pts}점 (${yakuStr})`;
    this.emit({ type: 'fx', fx: 'mahjongWin', player: winner.clientId, pts, label: `🀄 ${isTsumo ? '쯔모!' : '론!'} +${pts}` });
    this.roundEndAt = now + 3000;
    this.dirty = true;
  }

  onTick(now) {
    if (this.roundEndAt) {
      if (now >= this.roundEndAt) {
        this.roundNum++;
        if (this.roundNum > this.maxRounds) {
          const best = this.ranked()[0];
          this.finish(`🀄 대국 종료! 1위: ${best ? best.name : ''} (${best ? best.score : 0}점)`);
          return;
        }
        this.startRound(now);
      }
      return;
    }

    if (this.ronWindow) {
      // 봇이 론 가능하면 즉시 화료
      const botWinner = this.ronWindow.winners.find((i) => this.cards[i].bot);
      if (botWinner != null) {
        this.declareWin(this.cards[botWinner], this.ronWindow.tile, false, this.cards[this.ronWindow.fromIdx], now);
        return;
      }
      if (now >= this.ronWindow.until) {
        this.ronWindow = null;
        this.turnIdx = (this.turnIdx + 1) % this.cards.length;
        this.drawForCurrent(now);
      }
      return;
    }

    const cur = this.currentCard();
    if (!cur || !cur.bot || now < this.botActAt) return;
    if (cur.hand.length === 14) {
      if (isWinningHand(cur.hand)) {
        this.declareWin(cur, null, true, null, now);
        return;
      }
      // 고립된 자패/1·9패 우선 버리기 AI
      const counts = {};
      for (const t of cur.hand) counts[t] = (counts[t] || 0) + 1;
      let dropIdx = 0, worstScore = 999;
      cur.hand.forEach((t, idx) => {
        const s = t[1], n = Number(t[0]);
        let keep = counts[t] * 3;
        if (s !== 'z') {
          if (counts[`${n - 1}${s}`]) keep += 2;
          if (counts[`${n + 1}${s}`]) keep += 2;
          if (n >= 3 && n <= 7) keep += 1;
        }
        if (keep < worstScore) { worstScore = keep; dropIdx = idx; }
      });
      this.discardTile(cur, dropIdx, now);
    }
  }

  prompt(c) {
    // 모두가 받는 안내라 론·쯔모 가능 여부는 넣지 않는다(그건 secret으로)
    const cur = this.currentCard();
    if (cur === c) {
      return {
        prompt: `🀄 내 차례 (남은 패 ${this.wall.length}) · ◀▶선택 A버리기 B리치/화료`,
        hot: true,
      };
    }
    return { prompt: `🀄 ${cur ? cur.name : ''} 차례 · 동${this.roundNum}국 (패산 ${this.wall.length})`, hot: false };
  }

  scoreText(c) { return `${c.score}점`; }
  rankValue(c) { return c.score; }

  playerExtra(c) {
    return {
      wind: WIND_NAMES[c.wind % 4],
      riichi: c.riichi,
      myTurn: this.currentCard() === c,
      discards: c.discards,
    };
  }

  snapshotExtra() {
    const cur = this.currentCard();
    const solo = this.active.length === 1 ? this.active[0] : null;
    return {
      tableMode: 'mahjong',
      roundNum: this.roundNum,
      maxRounds: this.maxRounds,
      wallCount: this.wall.length,
      currentId: cur ? cur.clientId : null,
      currentName: cur ? cur.name : '',
      lastAction: this.lastAction,
      ronAlert: !!this.ronWindow,
      viewHand: solo ? solo.hand : null,
      viewCursor: solo ? solo.cursor : 0,
      seats: this.cards.map((c) => ({ id: c.clientId, name: c.name, wind: WIND_NAMES[c.wind % 4], score: c.score, riichi: c.riichi, discards: c.discards, count: c.hand.length })),
    };
  }

  secret(c) {
    if (this.phase !== 'play' || !c.hand.length) return null;
    const ron = !!this.ronWindow && this.ronWindow.winners.includes(this.cards.indexOf(c));
    const myTurn = this.currentCard() === c && !this.ronWindow && !this.roundEndAt && c.hand.length === 14;
    const tsumo = myTurn && !!isWinningHand(c.hand);
    return {
      ui: 'mahjong',
      hand: c.hand,
      drawn: c.hand.length === 14, // 맨 끝 패가 방금 뽑은 패
      cursor: c.cursor,
      myTurn,
      riichi: c.riichi,
      riichiIdx: myTurn && !c.riichi ? this.riichiTiles(c) : [],
      win: ron ? 'ron' : tsumo ? 'tsumo' : null,
      ronTile: ron ? this.ronWindow.tile : null,
      prompt: ron ? '⚡ 론 가능! 지금 화료하세요' : tsumo ? '🀄 쯔모 화료 가능!' : undefined,
    };
  }
}

module.exports = { MahjongGame, isWinningHand, scoreMahjongWin, isTenpai };
