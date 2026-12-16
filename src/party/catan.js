'use strict';
/*
 * 🏝️ 3D 헥스 섬 개척 보드 (미니 카탄): 19칸 육각 섬에서 자원을 수확하고 마을·도시를 세워 승점 6점 선취!
 *  - 1명 시 AI 개척자와 1:1 대결, 2~4명 대전.
 *  - 조작: A 주사위 굴리기 / 선택한 땅에 건설(또는 턴 종료), B/방향키 건설 후보 전환.
 */
const { PartyGame } = require('./base');
const W = require('../../public/catan-world.js');

const R = W.RULES;
const AI_ID = '__ai__';

class CatanGame extends PartyGame {
  static get kind() { return 'catan'; }
  static get title() { return '3D 헥스 섬 개척 보드'; }
  static get tickMs() { return 50; }
  static get buttons() { return { A: '주사위/건설', B: '타일/턴종료' }; }
  static get defaultName() { return '개척자'; }

  resetCard(c) { c.slot = -1; }

  resetGame() {
    this.roster = []; // [{ id, name, ai, slot, res, pts }]
    this.claims = W.TILES.map(() => ({ owner: null, level: 0 })); // level 1=마을(1점), 2=도시(2점)
    this.turnIdx = 0;
    this.stage = 'roll'; // 'roll' | 'rolling' | 'build'
    this.stageUntil = 0;
    this.turnEndsAt = 0;
    this.aiActAt = 0;
    this.dice = [1, 1];
    this.selIdx = 0;
  }

  onStart(now) {
    const active = this.cards.slice(0, 4);
    this.roster = active.map((c, i) => {
      c.slot = i; c.score = 1;
      return { id: c.clientId, name: c.name, ai: false, slot: i, res: R.START_RES, pts: 1 };
    });
    if (this.roster.length === 1) {
      this.roster.push({ id: AI_ID, name: 'AI 개척자', ai: true, slot: 1, res: R.START_RES, pts: 1 });
    }
    this.claims = W.TILES.map(() => ({ owner: null, level: 0 }));
    // 각자 외곽 대칭 타일에 초기 마을 1개 배치
    const starts = [0, 18, 2, 16];
    this.roster.forEach((r, i) => {
      this.claims[starts[i % starts.length]] = { owner: r.id, level: 1 };
    });
    this.syncScores();
    this.turnIdx = 0;
    this.endsAt = now + R.DURATION_MS;
    this.beginTurn(now);
  }

  cur() { return this.roster[this.turnIdx] || null; }

  syncScores() {
    for (const r of this.roster) {
      r.pts = this.claims.reduce((s, cl) => s + (cl.owner === r.id ? cl.level : 0), 0);
      const c = this.cards.find((o) => o.clientId === r.id);
      if (c) c.score = r.pts;
    }
  }

  /** 현재 플레이어가 건설/업그레이드 가능한 타일 후보 목록 */
  buildOptions(r) {
    if (!r) return [];
    const opts = [];
    // 1. 내 마을을 도시로 업그레이드 (4자원)
    if (r.res >= R.CITY_COST) {
      this.claims.forEach((cl, id) => {
        if (cl.owner === r.id && cl.level === 1) opts.push({ tileId: id, action: 'city', cost: R.CITY_COST });
      });
    }
    // 2. 내 땅과 인접한 빈 타일에 마을 건설 (3자원)
    if (r.res >= R.SETTLE_COST) {
      const adj = new Set();
      this.claims.forEach((cl, id) => {
        if (cl.owner === r.id) for (const nb of W.neighbors(id)) if (!this.claims[nb].owner) adj.add(nb);
      });
      // 만약 인접 빈 타일이 없으면 아무 빈 타일이나 허용
      if (!adj.size) this.claims.forEach((cl, id) => { if (!cl.owner) adj.add(id); });
      for (const id of adj) opts.push({ tileId: id, action: 'settle', cost: R.SETTLE_COST });
    }
    return opts;
  }

  beginTurn(now) {
    const r = this.cur();
    if (!r) return;
    this.stage = 'roll';
    this.turnEndsAt = now + R.TURN_MS;
    this.aiActAt = r.ai ? now + R.AI_DELAY_MS : 0;
    this.dirty = true;
  }

  rollDice(now) {
    const r = this.cur();
    if (!r || this.stage !== 'roll') return;
    this.dice = [1 + Math.floor(this.random() * 6), 1 + Math.floor(this.random() * 6)];
    this.stage = 'rolling';
    this.stageUntil = now + R.ROLL_MS;
    this.emit({ type: 'fx', fx: 'dice', player: r.id, name: r.name, dice: this.dice });
    this.dirty = true;
  }

  harvest(now) {
    const r = this.cur();
    if (!r) return;
    const sum = this.dice[0] + this.dice[1];
    let any = false;
    W.TILES.forEach((t, id) => {
      const cl = this.claims[id];
      if (cl.owner && (t.num === sum || (sum === 7 && t.kind === 'gold'))) {
        const ow = this.roster.find((o) => o.id === cl.owner);
        if (ow) {
          ow.res += cl.level;
          any = true;
          this.emit({ type: 'fx', fx: 'harvest', player: ow.id, tileId: id, amount: cl.level });
        }
      }
    });
    // 아무도 수확 못했거나 7이면 현재 플레이어 기본 수확 +1 (게임 템포 유지)
    if (!any || sum === 7) {
      r.res += sum === 7 ? 2 : 1;
      this.emit({ type: 'fx', fx: 'harvest', player: r.id, tileId: 9, amount: sum === 7 ? 2 : 1 });
    }

    const opts = this.buildOptions(r);
    if (!opts.length) {
      this.advanceTurn(now);
      return;
    }
    this.stage = 'build';
    this.selIdx = 0;
    this.turnEndsAt = now + R.TURN_MS;
    this.aiActAt = r.ai ? now + R.AI_DELAY_MS : 0;
    this.dirty = true;
  }

  doBuild(now) {
    const r = this.cur();
    if (!r || this.stage !== 'build') return;
    const opts = this.buildOptions(r);
    if (!opts.length) { this.advanceTurn(now); return; }
    const opt = opts[this.selIdx % opts.length];
    r.res -= opt.cost;
    this.claims[opt.tileId] = { owner: r.id, level: opt.action === 'city' ? 2 : 1 };
    this.syncScores();
    this.emit({ type: 'fx', fx: 'build', player: r.id, name: r.name, tileId: opt.tileId, level: this.claims[opt.tileId].level });
    if (r.pts >= R.WIN_POINTS) {
      this.finish(`🏆 ${r.name} 승점 ${r.pts}점 섬 개척 승리!`);
      return;
    }
    this.advanceTurn(now);
  }

  advanceTurn(now) {
    if (!this.roster.length) return;
    this.turnIdx = (this.turnIdx + 1) % this.roster.length;
    this.beginTurn(now);
  }

  input(clientId, msg) {
    const c = this.card(clientId);
    if (!c || this.phase !== 'play') return;
    const r = this.cur();
    if (!r || r.id !== clientId) return;
    const now = this.now();

    if (msg.type === 'pad' && this.stage === 'build') {
      const x = Number(msg.x) || 0, y = Number(msg.y) || 0;
      if (Math.hypot(x, y) > 0.3 && !c._held) {
        c._held = true;
        const opts = this.buildOptions(r);
        if (opts.length > 1) {
          this.selIdx = (this.selIdx + (x >= 0 ? 1 : opts.length - 1)) % opts.length;
          this.emit({ type: 'fx', fx: 'select', player: clientId });
          this.dirty = true;
        }
      } else if (Math.hypot(x, y) < 0.15) c._held = false;
      return;
    }

    if (msg.type !== 'button') return;
    if (this.stage === 'roll' && msg.b === 'A') this.rollDice(now);
    else if (this.stage === 'build') {
      if (msg.b === 'A') this.doBuild(now);
      else if (msg.b === 'B') {
        const opts = this.buildOptions(r);
        if (opts.length > 1 && this.selIdx < opts.length - 1) {
          this.selIdx++;
          this.emit({ type: 'fx', fx: 'select', player: clientId });
          this.dirty = true;
        } else {
          this.advanceTurn(now);
        }
      }
    }
  }

  onTick(now) {
    const r = this.cur();
    if (!r) return;
    if (this.stage === 'rolling' && now >= this.stageUntil) { this.harvest(now); return; }
    if (r.ai && (this.stage === 'roll' || this.stage === 'build') && now >= this.aiActAt) {
      if (this.stage === 'roll') this.rollDice(now);
      else this.doBuild(now);
      return;
    }
    if ((this.stage === 'roll' || this.stage === 'build') && now >= this.turnEndsAt) {
      if (this.stage === 'roll') this.rollDice(now);
      else this.advanceTurn(now);
    }
  }

  onLeave(c, voluntary) {
    if (this.phase !== 'play') return;
    const i = this.roster.findIndex((r) => r.id === c.clientId);
    if (i < 0) return;
    if (voluntary) {
      this.claims.forEach((cl, k) => { if (cl.owner === c.clientId) this.claims[k] = { owner: null, level: 0 }; });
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
    this.finish(best ? `🏆 ${best.name} (${best.score}점)` : '');
  }

  prompt(c) {
    const r = this.cur();
    const me = this.roster.find((o) => o.id === c.clientId);
    if (!me) return { prompt: '👀 관전 중 (최대 4명)', hot: false };
    if (r && r.id === c.clientId) {
      if (this.stage === 'roll') return { prompt: `🎲 내 차례! A 주사위 굴리기 (자원 ${me.res})`, hot: true };
      if (this.stage === 'build') return { prompt: `🏘️ 건설 가능! 방향키/B 타일 선택 · A 건설 (자원 ${me.res})`, hot: true };
    }
    return { prompt: `⏳ ${r ? r.name : ''} 차례 (내 자원 ${me.res} · 승점 ${me.pts}/${R.WIN_POINTS})`, hot: false };
  }

  scoreText(c) { return `${c.score}/${R.WIN_POINTS}점`; }
  rankValue(c) {
    const r = this.roster.find((o) => o.id === c.clientId);
    return c.score * 100 + (r ? r.res : 0);
  }
  playerExtra(c) {
    const r = this.roster.find((o) => o.id === c.clientId);
    return { slot: c.slot, res: r ? r.res : 0, coolA: 0, coolB: 0 };
  }
  snapshotExtra() {
    const r = this.cur();
    const opts = r && this.stage === 'build' ? this.buildOptions(r) : [];
    const sel = opts.length ? opts[this.selIdx % opts.length] : null;
    return {
      roster: this.roster.map((o) => ({ ...o, score: o.pts })),
      claims: this.claims,
      turnOwner: r ? r.id : null,
      turnName: r ? r.name : '',
      stage: this.stage,
      dice: this.dice,
      selected: sel,
    };
  }
}

module.exports = { CatanGame };
