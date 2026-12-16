'use strict';
/*
 * 🏙️ 3D 미니 부동산 주사위 보드: 16칸 원목 보드에서 주사위를 굴려 도시를 사고 랜드마크를 세우자!
 *  - 1명 시 AI 자산가와 1:1 대결, 2~4명 대전.
 *  - 조작: A 주사위 굴리기 / 땅 구매·업그레이드, B 패스.
 */
const { PartyGame } = require('./base');
const W = require('../../public/monopoly-world.js');

const R = W.RULES;
const AI_ID = '__ai__';

class MonopolyGame extends PartyGame {
  static get kind() { return 'monopoly'; }
  static get title() { return '3D 미니 부동산 보드'; }
  static get tickMs() { return 50; }
  static get buttons() { return { A: '주사위/구매', B: '패스' }; }
  static get defaultName() { return '사장'; }

  resetCard(c) { c.slot = -1; }

  resetGame() {
    this.roster = [];   // [{ id, name, ai, slot, pos, cash, skip }]
    this.owners = W.TILES.map(() => ({ owner: null, level: 0 })); // level 1~3
    this.turnIdx = 0;
    this.stage = 'roll'; // 'roll' | 'rolling' | 'decide' | 'pause'
    this.stageUntil = 0;
    this.turnEndsAt = 0;
    this.aiActAt = 0;
    this.dice = [1, 1];
    this.round = 1;
  }

  onStart(now) {
    const active = this.cards.slice(0, 4);
    this.roster = active.map((c, i) => {
      c.slot = i;
      c.score = R.START_CASH;
      return { id: c.clientId, name: c.name, ai: false, slot: i, pos: 0, cash: R.START_CASH, skip: 0 };
    });
    if (this.roster.length === 1) {
      this.roster.push({ id: AI_ID, name: 'AI 자산가', ai: true, slot: 1, pos: 0, cash: R.START_CASH, skip: 0 });
    }
    this.owners = W.TILES.map(() => ({ owner: null, level: 0 }));
    this.turnIdx = 0;
    this.round = 1;
    this.endsAt = now + R.DURATION_MS;
    this.beginTurn(now);
  }

  cur() { return this.roster[this.turnIdx] || null; }

  netWorth(r) {
    let val = r.cash;
    W.TILES.forEach((t, i) => {
      if (this.owners[i].owner === r.id) val += Math.round(t.price * (0.8 + this.owners[i].level * 0.5));
    });
    return val;
  }

  syncScores() {
    for (const c of this.cards) {
      const r = this.roster.find((o) => o.id === c.clientId);
      if (r) c.score = this.netWorth(r);
    }
  }

  beginTurn(now) {
    const r = this.cur();
    if (!r) return;
    if (r.skip > 0) {
      r.skip--;
      this.emit({ type: 'fx', fx: 'skip', player: r.id, name: r.name, message: `🏝️ ${r.name} 무인도 1턴 휴식` });
      this.stage = 'pause';
      this.stageUntil = now + 1100;
      this.dirty = true;
      return;
    }
    this.stage = 'roll';
    this.turnEndsAt = now + R.TURN_MS;
    this.aiActAt = r.ai ? now + R.AI_DELAY_MS : 0;
    this.dirty = true;
  }

  rollDice(now) {
    const r = this.cur();
    if (!r || this.stage !== 'roll') return;
    const d1 = 1 + Math.floor(this.random() * 6);
    const d2 = 1 + Math.floor(this.random() * 6);
    this.dice = [d1, d2];
    this.stage = 'rolling';
    this.stageUntil = now + R.ROLL_MS;
    this.emit({ type: 'fx', fx: 'dice', player: r.id, name: r.name, dice: this.dice });
    this.dirty = true;
  }

  landAfterRoll(now) {
    const r = this.cur();
    if (!r) return;
    const sum = this.dice[0] + this.dice[1];
    const prev = r.pos;
    r.pos = (r.pos + sum) % W.TILES.length;
    if (r.pos < prev) {
      r.cash += R.SALARY;
      this.emit({ type: 'fx', fx: 'salary', player: r.id, name: r.name, amount: R.SALARY });
    }
    const tile = W.TILES[r.pos];
    const ow = this.owners[r.pos];

    if (tile.kind === 'city') {
      if (!ow.owner) {
        if (r.cash >= tile.price) {
          this.stage = 'decide';
          this.turnEndsAt = now + R.TURN_MS;
          this.aiActAt = r.ai ? now + R.AI_DELAY_MS : 0;
          this.syncScores();
          this.dirty = true;
          return;
        }
      } else if (ow.owner === r.id) {
        const upCost = Math.round(tile.price * 0.6);
        if (ow.level < R.MAX_LEVEL && r.cash >= upCost) {
          this.stage = 'decide';
          this.turnEndsAt = now + R.TURN_MS;
          this.aiActAt = r.ai ? now + R.AI_DELAY_MS : 0;
          this.syncScores();
          this.dirty = true;
          return;
        }
      } else {
        const toll = Math.round(tile.rent * ow.level * (ow.level === 3 ? 1.4 : 1));
        r.cash -= toll;
        const landlord = this.roster.find((o) => o.id === ow.owner);
        if (landlord) landlord.cash += toll;
        this.emit({ type: 'fx', fx: 'toll', player: r.id, by: ow.owner, name: r.name, toName: landlord ? landlord.name : '', tile: tile.name, amount: toll, pos: r.pos });
        this.checkBankrupt(r);
      }
    } else if (tile.kind === 'chance') {
      const bonus = this.random() < 0.65 ? 200 : -150;
      r.cash += bonus;
      this.emit({ type: 'fx', fx: 'chance', player: r.id, name: r.name, amount: bonus, pos: r.pos });
      this.checkBankrupt(r);
    } else if (tile.kind === 'tax') {
      r.cash -= tile.fee;
      this.emit({ type: 'fx', fx: 'tax', player: r.id, name: r.name, amount: tile.fee, pos: r.pos });
      this.checkBankrupt(r);
    } else if (tile.kind === 'park') {
      r.cash += tile.bonus;
      this.emit({ type: 'fx', fx: 'salary', player: r.id, name: r.name, amount: tile.bonus, pos: r.pos });
    } else if (tile.kind === 'island') {
      r.skip = 1;
      this.emit({ type: 'fx', fx: 'skip', player: r.id, name: r.name, message: `🏝️ ${r.name} 무인도 도착!` });
    }

    this.syncScores();
    this.stage = 'pause';
    this.stageUntil = now + R.MOVE_MS;
    this.dirty = true;
  }

  checkBankrupt(r) {
    if (r.cash >= 0) return;
    // 보유 도시 중 1개 매각 시도, 없으면 구제금융
    for (let i = 0; i < this.owners.length; i++) {
      if (this.owners[i].owner === r.id) {
        this.owners[i] = { owner: null, level: 0 };
        r.cash += Math.round(W.TILES[i].price * 0.8);
        if (r.cash >= 0) return;
      }
    }
    if (r.cash < 0) r.cash = 0;
  }

  buyOrUpgrade(now) {
    const r = this.cur();
    if (!r || this.stage !== 'decide') return;
    const tile = W.TILES[r.pos];
    const ow = this.owners[r.pos];
    if (!ow.owner && r.cash >= tile.price) {
      r.cash -= tile.price;
      ow.owner = r.id;
      ow.level = 1;
      this.emit({ type: 'fx', fx: 'build', player: r.id, name: r.name, tile: tile.name, level: 1, pos: r.pos });
    } else if (ow.owner === r.id && ow.level < R.MAX_LEVEL) {
      const cost = Math.round(tile.price * 0.6);
      if (r.cash >= cost) {
        r.cash -= cost;
        ow.level++;
        this.emit({ type: 'fx', fx: 'build', player: r.id, name: r.name, tile: tile.name, level: ow.level, pos: r.pos });
      }
    }
    this.syncScores();
    this.stage = 'pause';
    this.stageUntil = now + 500;
    this.dirty = true;
  }

  passBuy(now) {
    if (this.stage !== 'decide') return;
    this.stage = 'pause';
    this.stageUntil = now + 350;
    this.dirty = true;
  }

  advanceTurn(now) {
    if (!this.roster.length) return;
    this.turnIdx = (this.turnIdx + 1) % this.roster.length;
    if (this.turnIdx === 0) this.round++;
    if (this.round > 10) {
      this.onTimeUp();
      return;
    }
    this.beginTurn(now);
  }

  input(clientId, msg) {
    const c = this.card(clientId);
    if (!c || this.phase !== 'play' || msg.type !== 'button') return;
    const r = this.cur();
    if (!r || r.id !== clientId) return;
    const now = this.now();
    if (this.stage === 'roll' && msg.b === 'A') this.rollDice(now);
    else if (this.stage === 'decide') {
      if (msg.b === 'A') this.buyOrUpgrade(now);
      else if (msg.b === 'B') this.passBuy(now);
    }
  }

  onTick(now) {
    const r = this.cur();
    if (!r) return;
    if (this.stage === 'rolling' && now >= this.stageUntil) { this.landAfterRoll(now); return; }
    if (this.stage === 'pause' && now >= this.stageUntil) { this.advanceTurn(now); return; }
    if (r.ai && (this.stage === 'roll' || this.stage === 'decide') && now >= this.aiActAt) {
      if (this.stage === 'roll') this.rollDice(now);
      else this.buyOrUpgrade(now);
      return;
    }
    if ((this.stage === 'roll' || this.stage === 'decide') && now >= this.turnEndsAt) {
      if (this.stage === 'roll') this.rollDice(now);
      else this.passBuy(now);
    }
  }

  onLeave(c, voluntary) {
    if (this.phase !== 'play') return;
    const i = this.roster.findIndex((r) => r.id === c.clientId);
    if (i < 0) return;
    if (voluntary) {
      this.owners.forEach((ow, k) => { if (ow.owner === c.clientId) this.owners[k] = { owner: null, level: 0 }; });
      this.roster.splice(i, 1);
      if (!this.roster.length) return;
      if (i < this.turnIdx) this.turnIdx--;
      else if (i === this.turnIdx) { this.turnIdx %= this.roster.length; this.beginTurn(this.now()); }
      return;
    }
    if (i === this.turnIdx) this.advanceTurn(this.now());
  }

  onTimeUp() {
    this.syncScores();
    const best = this.ranked()[0];
    this.finish(best ? `🏆 ${best.name} 총자산 ${best.score}G!` : '');
  }

  prompt(c) {
    const r = this.cur();
    const me = this.roster.find((o) => o.id === c.clientId);
    if (!me) return { prompt: '👀 관전 중 (최대 4명)', hot: false };
    if (r && r.id === c.clientId) {
      if (this.stage === 'roll') return { prompt: `🎲 내 차례! A를 눌러 주사위 굴리기 (현금 ${me.cash}G)`, hot: true };
      if (this.stage === 'decide') {
        const t = W.TILES[me.pos];
        const ow = this.owners[me.pos];
        const cost = ow.owner ? Math.round(t.price * 0.6) : t.price;
        return { prompt: `🏙️ ${t.name} ${ow.owner ? `Lv.${ow.level + 1} 증축` : '매입'}(${cost}G)! A 구매 · B 패스`, hot: true };
      }
      return { prompt: '🎲 이동 중…', hot: false };
    }
    return { prompt: `⏳ ${r ? r.name : ''} 차례 (내 현금 ${me.cash}G)`, hot: false };
  }

  scoreText(c) { return `${c.score}G`; }
  rankValue(c) { return c.score; }
  playerExtra(c) {
    const r = this.roster.find((o) => o.id === c.clientId);
    return { slot: c.slot, cash: r ? r.cash : 0, coolA: 0, coolB: 0 };
  }
  snapshotExtra() {
    const r = this.cur();
    return {
      round: this.round,
      roster: this.roster.map((o) => ({ ...o, score: this.netWorth(o) })),
      owners: this.owners,
      turnOwner: r ? r.id : null,
      turnName: r ? r.name : '',
      stage: this.stage,
      dice: this.dice,
    };
  }
}

module.exports = { MonopolyGame };
