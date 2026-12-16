'use strict';
/*
 * ⚪ 3D 원목 알까기: 원목 바둑판 위에서 내 돌을 튕겨 상대 돌을 모두 떨어뜨리면 승리!
 *  - 1명 참가 시 AI 사범과 1:1 대결, 2~4명 대전(5명 이상 접속 시 앞 4명이 참가).
 *  - 조작: 방향키/360° 아날로그로 조준, B 돌 변경(또는 차징 취소), A 1회 파워 게이지 시작 → A 2회 발사!
 *  - 서버가 50ms마다 6서브스텝 탄성 충돌·마찰 물리를 계산.
 */
const { PartyGame } = require('./base');
const W = require('../../public/alggagi-world.js');

const R = W.RULES;
const AI_ID = '__ai__';

class AlggagiGame extends PartyGame {
  static get kind() { return 'alggagi'; }
  static get title() { return '3D 원목 알까기'; }
  static get tickMs() { return 33; }
  static get buttons() { return { A: '튕기기', B: '돌 바꾸기' }; }
  static get defaultName() { return '기사'; }

  resetCard(c) {
    c.in = { x: 0, y: 0 };
    c.slot = -1;
    c.ko = 0;
  }

  resetGame() {
    this.stones = [];
    this.seq = 0;
    this.roster = [];      // 참가 슬롯 [{ id, name, ai, slot }]
    this.turnIdx = 0;
    this.stage = 'aim';    // 'aim' | 'charge' | 'moving' | 'settle'
    this.selectedId = null;
    this.aim = Math.PI;
    this.chargeStart = 0;
    this.power = 0;
    this.turnEndsAt = 0;
    this.settleUntil = 0;
    this.aiActAt = 0;
    this.lastShotBy = null;
    this.lastTick = null;
  }

  onStart(now) {
    const active = this.cards.slice(0, 4);
    this.roster = active.map((c, i) => {
      c.slot = i;
      c.score = 0;
      c.ko = 0;
      return { id: c.clientId, name: c.name, ai: false, slot: i };
    });
    if (this.roster.length === 1) {
      this.roster.push({ id: AI_ID, name: 'AI 사범', ai: true, slot: 1 });
    }
    const count = this.roster.length;
    this.stones = [];
    for (const r of this.roster) {
      for (const s of W.startStones(count, r.slot)) {
        this.stones.push({
          id: ++this.seq, owner: r.id, slot: r.slot,
          x: s.x, z: s.z, vx: 0, vz: 0, alive: true, fallAt: 0,
        });
      }
    }
    this.turnIdx = 0;
    this.lastTick = now;
    this.endsAt = now + R.DURATION_MS;
    this.beginTurn(now);
  }

  aliveStones(ownerId) {
    return this.stones.filter((s) => s.alive && s.owner === ownerId);
  }

  currentOwner() {
    return this.roster[this.turnIdx] || null;
  }

  beginTurn(now) {
    const owner = this.currentOwner();
    if (!owner) return;
    const mine = this.aliveStones(owner.id);
    if (!mine.length) {
      this.advanceTurn(now);
      return;
    }
    this.stage = 'aim';
    this.selectedId = mine[0].id;
    this.aim = this.defaultAimFor(mine[0], owner.id);
    this.power = 0;
    this.turnEndsAt = now + R.TURN_MS;
    this.aiActAt = owner.ai ? now + R.AI_DELAY_MS : 0;
    this.dirty = true;
  }

  defaultAimFor(stone, ownerId) {
    const enemies = this.stones.filter((s) => s.alive && s.owner !== ownerId);
    if (!enemies.length) return Math.atan2(-stone.x, -stone.z);
    let best = enemies[0], bd = Infinity;
    for (const e of enemies) {
      const d = Math.hypot(e.x - stone.x, e.z - stone.z);
      if (d < bd) { bd = d; best = e; }
    }
    return Math.atan2(best.x - stone.x, best.z - stone.z);
  }

  chargePower(now) {
    const elapsed = (now - this.chargeStart) % R.CHARGE_PERIOD_MS;
    const half = R.CHARGE_PERIOD_MS / 2;
    const tri = elapsed <= half ? elapsed / half : (R.CHARGE_PERIOD_MS - elapsed) / half;
    return 0.15 + tri * 0.85;
  }

  input(clientId, msg) {
    const c = this.card(clientId);
    if (!c) return;
    if (msg.type === 'pad') {
      let x = Number(msg.x) || 0, y = Number(msg.y) || 0;
      const m = Math.hypot(x, y);
      if (m > 1) { x /= m; y /= m; }
      c.in = { x, y };
      // 현재 내 차례이고 조준 중이면 즉시 방향 반영(360도 아날로그/8방향 모두 지원)
      const cur = this.currentOwner();
      if (this.phase === 'play' && cur && cur.id === clientId && (this.stage === 'aim' || this.stage === 'charge') && m > 0.12) {
        this.aim = Math.atan2(x, -y);
        this.dirty = true;
      }
      return;
    }
    if (msg.type !== 'button' || this.phase !== 'play') return;
    const cur = this.currentOwner();
    if (!cur || cur.id !== clientId) return;
    const now = this.now();
    if (msg.b === 'B') {
      if (this.stage === 'charge') {
        this.stage = 'aim';
        this.power = 0;
        this.dirty = true;
      } else if (this.stage === 'aim') {
        const mine = this.aliveStones(clientId);
        if (mine.length > 1) {
          const i = mine.findIndex((s) => s.id === this.selectedId);
          const next = mine[(i + 1) % mine.length];
          this.selectedId = next.id;
          this.aim = this.defaultAimFor(next, clientId);
          this.emit({ type: 'fx', fx: 'select', player: clientId, x: r2(next.x), z: r2(next.z) });
          this.dirty = true;
        }
      }
    } else if (msg.b === 'A') {
      if (this.stage === 'aim') {
        this.stage = 'charge';
        this.chargeStart = now;
        this.power = 0.15;
        this.dirty = true;
      } else if (this.stage === 'charge') {
        this.shoot(this.chargePower(now), now);
      }
    }
  }

  shoot(power, now) {
    const stone = this.stones.find((s) => s.id === this.selectedId && s.alive);
    const cur = this.currentOwner();
    if (!stone || !cur) { this.advanceTurn(now); return; }
    const p = Math.max(0.15, Math.min(1, power));
    const speed = R.MIN_SPEED + (R.MAX_SPEED - R.MIN_SPEED) * p;
    stone.vx = Math.sin(this.aim) * speed;
    stone.vz = Math.cos(this.aim) * speed;
    this.stage = 'moving';
    this.power = p;
    this.lastShotBy = cur.id;
    this.emit({ type: 'fx', fx: 'flick', player: cur.id, x: r2(stone.x), z: r2(stone.z), power: r2(p) });
    this.dirty = true;
  }

  runAiTurn(now) {
    const mine = this.aliveStones(AI_ID);
    const enemies = this.stones.filter((s) => s.alive && s.owner !== AI_ID);
    if (!mine.length || !enemies.length) { this.advanceTurn(now); return; }
    // 가장 가까운 적 돌을 맞출 수 있는 내 돌 선택
    let bestS = mine[0], bestE = enemies[0], bd = Infinity;
    for (const s of mine) for (const e of enemies) {
      const d = Math.hypot(e.x - s.x, e.z - s.z);
      if (d < bd) { bd = d; bestS = s; bestE = e; }
    }
    this.selectedId = bestS.id;
    const jitter = (this.random() - 0.5) * 0.12;
    this.aim = Math.atan2(bestE.x - bestS.x, bestE.z - bestS.z) + jitter;
    const pow = Math.max(0.45, Math.min(0.92, 0.38 + bd * 0.075));
    this.shoot(pow, now);
  }

  onTick(now) {
    const dt = Math.min(0.1, (now - (this.lastTick || now)) / 1000);
    this.lastTick = now;
    if (dt <= 0) return;

    const cur = this.currentOwner();
    if (this.stage === 'aim' || this.stage === 'charge') {
      if (cur && cur.ai) {
        if (now >= this.aiActAt) this.runAiTurn(now);
        this.dirty = true;
        return;
      }
      if (this.stage === 'charge') this.power = this.chargePower(now);
      if (now >= this.turnEndsAt) {
        this.shoot(this.stage === 'charge' ? this.power : 0.5, now);
      }
      this.dirty = true;
      return;
    }

    if (this.stage === 'moving') {
      const moving = this.stepPhysics(dt, now);
      if (!moving) {
        this.stage = 'settle';
        this.settleUntil = now + R.SETTLE_MS;
      }
      this.dirty = true;
      return;
    }

    if (this.stage === 'settle' && now >= this.settleUntil) {
      this.checkWinnerOrNext(now);
      this.dirty = true;
    }
  }

  stepPhysics(dt, now) {
    const sub = 6;
    const h = dt / sub;
    const live = this.stones.filter((s) => s.alive);
    for (let step = 0; step < sub; step++) {
      for (const s of live) {
        if (!s.alive) continue;
        s.x += s.vx * h;
        s.z += s.vz * h;
        const sp = Math.hypot(s.vx, s.vz);
        if (sp > 0) {
          const nsp = Math.max(0, sp - R.FRICTION * h);
          s.vx = (s.vx / sp) * nsp;
          s.vz = (s.vz / sp) * nsp;
        }
        if (W.isOut(s.x, s.z)) {
          s.alive = false;
          s.fallAt = now;
          this.onStoneFall(s);
        }
      }
      // 돌끼리 탄성 충돌
      const minD = R.STONE_R * 2;
      for (let i = 0; i < live.length; i++) {
        const a = live[i];
        if (!a.alive) continue;
        for (let j = i + 1; j < live.length; j++) {
          const b = live[j];
          if (!b.alive) continue;
          const dx = b.x - a.x, dz = b.z - a.z;
          const d = Math.hypot(dx, dz);
          if (d <= 1e-6 || d >= minD) continue;
          const nx = dx / d, nz = dz / d;
          const overlap = (minD - d) / 2;
          a.x -= nx * overlap; a.z -= nz * overlap;
          b.x += nx * overlap; b.z += nz * overlap;
          const rvx = b.vx - a.vx, rvz = b.vz - a.vz;
          const vn = rvx * nx + rvz * nz;
          if (vn < 0) {
            const jImp = -(1 + R.RESTITUTION) * vn / 2;
            a.vx -= jImp * nx; a.vz -= jImp * nz;
            b.vx += jImp * nx; b.vz += jImp * nz;
            if (-vn > 0.8) {
              this.emit({ type: 'fx', fx: 'clack', x: r2((a.x + b.x) / 2), z: r2((a.z + b.z) / 2), strength: r2(Math.min(1, -vn / 14)) });
            }
          }
        }
      }
    }
    let anyMoving = false;
    for (const s of live) {
      if (!s.alive) continue;
      if (Math.hypot(s.vx, s.vz) < R.STOP_SPEED) { s.vx = 0; s.vz = 0; }
      else anyMoving = true;
    }
    return anyMoving;
  }

  onStoneFall(stone) {
    const shooter = this.cards.find((c) => c.clientId === this.lastShotBy);
    if (shooter && stone.owner !== shooter.clientId) {
      shooter.score++;
      shooter.ko++;
    }
    const owner = this.roster.find((r) => r.id === stone.owner);
    this.emit({
      type: 'fx', fx: 'fall',
      player: stone.owner, by: this.lastShotBy,
      name: owner ? owner.name : '',
      x: r2(stone.x), z: r2(stone.z),
    });
  }

  checkWinnerOrNext(now) {
    const aliveOwners = this.roster.filter((r) => this.aliveStones(r.id).length > 0);
    if (aliveOwners.length <= 1) {
      const winner = aliveOwners[0];
      if (winner && !winner.ai) {
        const card = this.cards.find((c) => c.clientId === winner.id);
        if (card) card.score += 2;
      }
      this.finish(winner ? `🏆 ${winner.name} 승리!` : '무승부!');
      return;
    }
    this.advanceTurn(now);
  }

  advanceTurn(now) {
    if (!this.roster.length) return;
    for (let k = 1; k <= this.roster.length; k++) {
      const idx = (this.turnIdx + k) % this.roster.length;
      const r = this.roster[idx];
      if (this.aliveStones(r.id).length > 0) {
        this.turnIdx = idx;
        this.beginTurn(now);
        return;
      }
    }
  }

  onLeave(c, voluntary) {
    if (this.phase !== 'play') return;
    const i = this.roster.findIndex((r) => r.id === c.clientId);
    if (i < 0) return;
    if (voluntary) {
      for (const s of this.stones) if (s.owner === c.clientId) s.alive = false;
      this.roster.splice(i, 1);
      if (!this.roster.length) return;
      if (i < this.turnIdx) this.turnIdx--;
      else if (i === this.turnIdx) { this.turnIdx %= this.roster.length; this.beginTurn(this.now()); }
      return;
    }
    if (i === this.turnIdx && (this.stage === 'aim' || this.stage === 'charge')) {
      this.advanceTurn(this.now());
    }
  }

  onTimeUp() {
    const ranked = this.ranked();
    const best = ranked[0];
    this.finish(best ? `🏆 ${best.name} (${best.score}점)` : '');
  }

  prompt(c) {
    const cur = this.currentOwner();
    const remain = this.aliveStones(c.clientId).length;
    if (c.slot < 0) return { prompt: '👀 관전 중 (최대 4명 대결)', hot: false };
    if (remain === 0) return { prompt: '⚪ 돌이 모두 떨어졌어요! 관전 중…', hot: false };
    if (cur && cur.id === c.clientId) {
      if (this.stage === 'aim') return { prompt: '🎯 내 차례! 방향키 조준 → A 파워 시작 · B 돌 변경', hot: true };
      if (this.stage === 'charge') return { prompt: '⚡ A를 한 번 더 눌러 튕기기! (B 취소)', hot: true };
      return { prompt: '💨 튕겼다!', hot: false };
    }
    return { prompt: `⏳ ${cur ? cur.name : ''} 차례 (내 돌 ${remain}개)`, hot: false };
  }

  scoreText(c) {
    const rem = this.aliveStones(c.clientId).length;
    return this.phase === 'lobby' ? '대기' : `${c.score}점 · 돌 ${rem}`;
  }

  rankValue(c) {
    const rem = this.aliveStones(c.clientId).length;
    return rem * 10000 + c.score * 100 + c.ko;
  }

  playerExtra(c) {
    const cur = this.currentOwner();
    return {
      slot: c.slot,
      remain: this.aliveStones(c.clientId).length,
      turn: !!(cur && cur.id === c.clientId),
      coolA: 0,
      coolB: 0,
    };
  }

  snapshotExtra() {
    const cur = this.currentOwner();
    return {
      roster: this.roster.map((r) => ({ ...r, score: this.aliveStones(r.id).length, remain: this.aliveStones(r.id).length })),
      turnOwner: cur ? cur.id : null,
      turnName: cur ? cur.name : '',
      stage: this.stage,
      selectedId: this.selectedId,
      aim: r2(this.aim),
      power: r2(this.power),
      turnEndsAt: this.turnEndsAt,
      stones: this.stones.map((s) => ({
        id: s.id, o: s.owner, slot: s.slot,
        x: r2(s.x), z: r2(s.z), vx: r2(s.vx), vz: r2(s.vz), alive: s.alive,
      })),
    };
  }
}

function r2(v) { return Math.round(v * 100) / 100; }

module.exports = { AlggagiGame };
