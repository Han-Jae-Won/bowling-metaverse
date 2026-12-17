'use strict';
/*
 * 타워 디펜스 · 3D 벽돌 깨기 · 핀볼 · 기억력 서바이벌 3D 엔진 (PartyGame 상속)
 *  - mode: 'defense' | 'breakout' | 'pinball' | 'memory'
 */
const { PartyGame } = require('./base');

class ClassicGame extends PartyGame {
  static get tickMs() { return 33; }
  get cfg() { return this.constructor.GENRE; }

  resetCard(c) {
    c.x = 0; c.y = 0; c.z = 5; c.h = Math.PI;
    c.vx = 0; c.vz = 0;
    c.in = { x: 0, y: 0 };
    c.gold = 30;
    c.alive = true; c.respawnAt = 0;
    c.wideUntil = 0; c.flipUntil = 0; c.jumpUntil = 0; c.dashUntil = 0;
    c.readyA = 0; c.readyB = 0;
  }

  resetGame() {
    this.lastTick = null;
    this.coreHp = 20; this.coreMaxHp = 20;
    this.turrets = [];   // defense: { id, owner, x, z, lv, shootAt }
    this.enemies = [];   // defense: { id, x, z, hp, maxHp, boss }
    this.shots = [];     // defense: { id, x, z, vx, vz, owner, dmg, until }
    this.bricks = [];    // breakout: { id, x, z, hp, row, multi }
    this.balls = [];     // breakout/pinball: { id, x, z, vx, vz, last }
    this.bumpers = [];   // pinball: { id, x, z, r, pts, hitAt }
    this.targets = [];   // pinball jackpot targets: { id, x, z, lit }
    this.memRound = 1;   // memory
    this.memPhase = 'show'; // show | run | drop
    this.memAt = 0;
    this.memSafe = [];   // 16 bools (4x4)
    this.wave = 1;
    this.nextSpawn = 0;
    this.seq = 0;
  }

  onStart(now) {
    const cfg = this.cfg;
    const minBots = cfg.minPlayers || 2;
    const botNames = cfg.botNames || ['🤖 수호봇', '🤖 아케이드봇'];
    let bi = 0;
    while (this.cards.length < minBots) {
      this.addBot(botNames[bi % botNames.length]);
      bi++;
    }
    this.lastTick = now;
    this.endsAt = now + (cfg.durationMs || 110000);
    this.setupMode(now);
  }

  setupMode(now) {
    const mode = this.cfg.mode;
    const n = this.cards.length;
    if (mode === 'defense') {
      this.coreHp = 20; this.coreMaxHp = 20; this.wave = 1;
      this.cards.forEach((c, i) => { c.x = (i - (n - 1) / 2) * 2.2; c.z = 3.5; c.gold = 40; });
      this.nextSpawn = now + 900;
    } else if (mode === 'breakout') {
      this.bricks = [];
      let id = 1;
      for (let row = 0; row < 4; row++) {
        for (let col = -4; col <= 4; col++) {
          this.bricks.push({ id: id++, x: col * 2.1, z: -8.5 + row * 1.5, hp: row === 0 ? 2 : 1, row, multi: (col === 0 && row === 1) || (Math.abs(col) === 3 && row === 2) });
        }
      }
      this.cards.forEach((c, i) => { c.x = (i - (n - 1) / 2) * 3.5; c.z = 8.2; });
      this.balls = [
        { id: ++this.seq, x: -2, z: 2, vx: 5.5, vz: -7.5, last: this.cards[0].clientId },
        { id: ++this.seq, x: 2, z: 2, vx: -5.5, vz: -7.5, last: this.cards[Math.min(1, n - 1)].clientId },
      ];
    } else if (mode === 'pinball') {
      this.bumpers = [
        { id: 1, x: -4.2, z: -4.5, r: 1.4, pts: 5, hitAt: 0 },
        { id: 2, x: 4.2, z: -4.5, r: 1.4, pts: 5, hitAt: 0 },
        { id: 3, x: 0, z: -7.2, r: 1.6, pts: 8, hitAt: 0 },
        { id: 4, x: -2.4, z: -1.0, r: 1.1, pts: 4, hitAt: 0 },
        { id: 5, x: 2.4, z: -1.0, r: 1.1, pts: 4, hitAt: 0 },
      ];
      this.targets = [
        { id: 1, x: -7.5, z: -6.5, lit: false },
        { id: 2, x: 0, z: -9.5, lit: false },
        { id: 3, x: 7.5, z: -6.5, lit: false },
      ];
      this.cards.forEach((c, i) => { c.x = (i - (n - 1) / 2) * 3.0; c.z = 8.0; });
      this.balls = [
        { id: ++this.seq, x: 0, z: -2, vx: 6.2, vz: 4.5, last: this.cards[0].clientId },
      ];
    } else if (mode === 'memory') {
      this.memRound = 1;
      this.cards.forEach((c, i) => { c.x = (i - (n - 1) / 2) * 2.0; c.z = 0; c.alive = true; });
      this.startMemoryRound(now);
    }
  }

  startMemoryRound(now) {
    const safeCount = Math.max(4, 10 - this.memRound);
    const idxs = Array.from({ length: 16 }, (_, i) => i);
    for (let i = idxs.length - 1; i > 0; i--) {
      const j = Math.floor(this.random() * (i + 1));
      [idxs[i], idxs[j]] = [idxs[j], idxs[i]];
    }
    this.memSafe = new Array(16).fill(false);
    for (let k = 0; k < safeCount; k++) this.memSafe[idxs[k]] = true;
    this.memPhase = 'show';
    this.memAt = now + 2400;
    for (const c of this.cards) {
      if (!c.alive) { c.alive = true; c.x = 0; c.z = 0; }
    }
    this.emit({ type: 'fx', fx: 'round', round: this.memRound });
  }

  onLateJoin(c) { c.alive = true; c.x = 0; c.z = 5; }
  onLeave(c) { c.alive = false; }

  input(clientId, msg) {
    const c = this.card(clientId);
    if (!c) return;
    if (msg.type === 'pad') {
      let x = Number(msg.x) || 0, y = Number(msg.y) || 0;
      const m = Math.hypot(x, y);
      if (m > 1) { x /= m; y /= m; }
      c.in = { x, y };
      return;
    }
    if (msg.type !== 'button' || this.phase !== 'play' || !c.alive) return;
    const now = this.now();
    if (msg.b === 'A') this.useA(c, now);
    else if (msg.b === 'B') this.useB(c, now);
  }

  useA(c, now) {
    const mode = this.cfg.mode;
    if (now < c.readyA) return;

    if (mode === 'defense') {
      c.readyA = now + 700;
      const existing = this.turrets.find((t) => Math.hypot(t.x - c.x, t.z - c.z) < 1.6 && t.lv < 3);
      if (existing && c.gold >= 25) {
        c.gold -= 25;
        existing.lv++;
        this.emit({ type: 'fx', fx: 'powerup', label: `🔫 포탑 Lv.${existing.lv}!`, player: c.clientId, x: existing.x, z: existing.z });
      } else if (c.gold >= 20 && this.turrets.length < 14) {
        c.gold -= 20;
        this.turrets.push({ id: ++this.seq, owner: c.clientId, x: r2(c.x), z: r2(c.z), lv: 1, shootAt: now + 300 });
        this.emit({ type: 'fx', fx: 'build', player: c.clientId, x: r2(c.x), z: r2(c.z) });
      }
    } else if (mode === 'breakout') {
      c.readyA = now + 700;
      for (const b of this.balls) {
        if (Math.hypot(b.x - c.x, b.z - c.z) < 3.2) {
          b.vz = -Math.abs(b.vz || 9) * 1.15;
          b.last = c.clientId;
          this.emit({ type: 'fx', fx: 'kick', player: c.clientId, x: r2(b.x), z: r2(b.z) });
        }
      }
    } else if (mode === 'pinball') {
      c.readyA = now + 320;
      c.flipUntil = now + 240;
      for (const b of this.balls) {
        if (b.z > 4.2 && Math.abs(b.x - c.x) < 4.0) {
          b.vz = -14.5;
          b.vx += (b.x - c.x) * 2.4;
          b.last = c.clientId;
          c.score += 2;
          this.emit({ type: 'fx', fx: 'flip', player: c.clientId, x: r2(b.x), z: r2(b.z) });
        }
      }
    } else if (mode === 'memory') {
      c.readyA = now + 600;
      c.jumpUntil = now + 450;
      this.emit({ type: 'fx', fx: 'jump', player: c.clientId, x: r2(c.x), z: r2(c.z) });
    }
    this.dirty = true;
  }

  useB(c, now) {
    const mode = this.cfg.mode;
    if (now < c.readyB) return;

    if (mode === 'defense') {
      c.readyB = now + 350;
      const dx = Math.sin(c.h), dz = Math.cos(c.h);
      this.shots.push({ id: ++this.seq, owner: c.clientId, x: c.x + dx * 0.7, z: c.z + dz * 0.7, vx: dx * 16, vz: dz * 16, until: now + 1200 });
      this.emit({ type: 'fx', fx: 'shoot', player: c.clientId, x: r2(c.x), z: r2(c.z) });
    } else if (mode === 'breakout') {
      c.readyB = now + 4000;
      c.wideUntil = now + 3200;
      this.emit({ type: 'fx', fx: 'boost', player: c.clientId, x: r2(c.x), z: r2(c.z) });
    } else if (mode === 'pinball') {
      c.readyB = now + 4500;
      if (this.balls.length < 4) {
        this.balls.push({ id: ++this.seq, x: c.x, z: 5.5, vx: (this.random() - 0.5) * 10, vz: -13, last: c.clientId });
      }
      this.emit({ type: 'fx', fx: 'multiball', player: c.clientId, x: r2(c.x), z: 5.5 });
    } else if (mode === 'memory') {
      c.readyB = now + 1800;
      c.dashUntil = now + 360;
      const dx = Math.sin(c.h), dz = Math.cos(c.h);
      c.vx = dx * 10.5; c.vz = dz * 10.5;
      this.emit({ type: 'fx', fx: 'dash', player: c.clientId, x: r2(c.x), z: r2(c.z) });
    }
    this.dirty = true;
  }

  stepBots(now) {
    const mode = this.cfg.mode;
    for (const c of this.cards) {
      if (!c.bot || !c.alive) continue;
      if (mode === 'defense') {
        if (c.gold >= 20 && this.turrets.length < 8 && now >= c.readyA) {
          c.x = clamp((this.random() - 0.5) * 10, -8, 8);
          c.z = clamp((this.random() - 0.5) * 6, -4, 4);
          this.useA(c, now);
        } else if (this.enemies.length && now >= c.readyB) {
          const e = this.enemies[0];
          c.h = Math.atan2(e.x - c.x, e.z - c.z);
          this.useB(c, now);
        }
      } else if (mode === 'breakout' || mode === 'pinball') {
        const b = this.balls[0];
        if (b) {
          c.in = { x: clamp((b.x - c.x) * 0.6, -1, 1), y: 0 };
          if (mode === 'pinball' && b.z > 4.5 && now >= c.readyA) this.useA(c, now);
        }
      } else if (mode === 'memory') {
        const safeIdx = this.memSafe.findIndex((v) => v);
        if (safeIdx >= 0) {
          const gx = (safeIdx % 4) * 3.6 - 5.4;
          const gz = Math.floor(safeIdx / 4) * 3.6 - 5.4;
          const dx = gx - c.x, dz = gz - c.z, d = Math.hypot(dx, dz) || 1;
          c.in = d > 0.6 ? { x: dx / d, y: -(dz / d) } : { x: 0, y: 0 };
        }
      }
    }
  }

  onTick(now) {
    const dt = Math.min(0.1, (now - (this.lastTick || now)) / 1000);
    this.lastTick = now;
    if (dt <= 0) return;

    this.stepBots(now);
    const mode = this.cfg.mode;

    // 플레이어 이동
    for (const c of this.cards) {
      if (!c.alive) continue;
      const ix = (c.bot || c.connected) ? c.in.x : 0;
      const iz = (c.bot || c.connected) ? -c.in.y : 0;
      if (mode === 'breakout' || mode === 'pinball') {
        c.x = clamp(c.x + ix * 12 * dt, -9.5, 9.5);
        c.z = 8.2;
      } else {
        if (now >= c.dashUntil) {
          c.vx += (ix * 6.5 - c.vx) * Math.min(1, dt * 22);
          c.vz += (iz * 6.5 - c.vz) * Math.min(1, dt * 22);
        }
        c.x = clamp(c.x + c.vx * dt, -9.5, 9.5);
        c.z = clamp(c.z + c.vz * dt, -9.5, 9.5);
        if (Math.hypot(c.vx, c.vz) > 0.3) c.h = Math.atan2(c.vx, c.vz);
      }
    }

    if (mode === 'defense') this.tickDefense(dt, now);
    else if (mode === 'breakout') this.tickBreakout(dt, now);
    else if (mode === 'pinball') this.tickPinball(dt, now);
    else if (mode === 'memory') this.tickMemory(now);
    this.dirty = true;
  }

  tickDefense(dt, now) {
    if (now >= this.nextSpawn) {
      this.nextSpawn = now + Math.max(900, 2100 - this.wave * 150);
      const a = this.random() * Math.PI * 2;
      const boss = this.wave >= 2 && this.random() < 0.16;
      const hp = boss ? 10 + this.wave * 2 : 3 + Math.floor(this.wave / 2);
      this.enemies.push({ id: ++this.seq, x: Math.cos(a) * 11, z: Math.sin(a) * 10, hp, maxHp: hp, boss });
    }
    // 포탑 자동 사격 (레벨에 따라 연사/화력 강화)
    for (const t of this.turrets) {
      if (now >= t.shootAt && this.enemies.length) {
        const near = this.enemies.reduce((a, b) => (Math.hypot(b.x - t.x, b.z - t.z) < Math.hypot(a.x - t.x, a.z - t.z) ? b : a));
        const dx = near.x - t.x, dz = near.z - t.z, d = Math.hypot(dx, dz) || 1;
        if (d < 8.5 + (t.lv || 1) * 1.2) {
          t.shootAt = now + Math.max(360, 780 - (t.lv || 1) * 150);
          this.shots.push({ id: ++this.seq, owner: t.owner, x: t.x, z: t.z, vx: (dx / d) * 16, vz: (dz / d) * 16, dmg: 1 + (t.lv || 1), until: now + 1000 });
        }
      }
    }
    // 적 전진 (중앙 크리스탈 x:0, z:0)
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      const d = Math.hypot(e.x, e.z) || 1;
      e.x -= (e.x / d) * 2.1 * dt;
      e.z -= (e.z / d) * 2.1 * dt;
      if (d < 1.4) {
        this.coreHp = Math.max(0, this.coreHp - 2);
        this.enemies.splice(i, 1);
        this.emit({ type: 'fx', fx: 'hurt', x: 0, z: 0 });
        if (this.coreHp <= 0) {
          this.finish(`💥 크리스탈 붕괴! (웨이브 ${this.wave})`);
          return;
        }
      }
    }
    // 투사체 판정
    for (let i = this.shots.length - 1; i >= 0; i--) {
      const s = this.shots[i];
      s.x += s.vx * dt; s.z += s.vz * dt;
      if (now >= s.until) { this.shots.splice(i, 1); continue; }
      const hit = this.enemies.find((e) => Math.hypot(e.x - s.x, e.z - s.z) < 0.85);
      if (hit) {
        hit.hp -= (s.dmg || 2);
        this.shots.splice(i, 1);
        if (hit.hp <= 0) {
          const owner = this.cards.find((c) => c.clientId === s.owner);
          if (owner) { owner.score += hit.boss ? 20 : 5; owner.gold += hit.boss ? 30 : 10; }
          this.emit({ type: 'fx', fx: 'enemyDie', by: s.owner, boss: !!hit.boss, x: r2(hit.x), z: r2(hit.z) });
        }
      }
    }
    this.enemies = this.enemies.filter((e) => e.hp > 0);
    this.wave = 1 + Math.floor((now - this.startedAt) / 20000);
  }

  tickBreakout(dt, now) {
    for (const b of this.balls) {
      b.x += b.vx * dt; b.z += b.vz * dt;
      if (Math.abs(b.x) > 10.5) { b.x = Math.sign(b.x) * 10.5; b.vx = -b.vx; }
      if (b.z < -10.5) { b.z = -10.5; b.vz = Math.abs(b.vz); }
      // 패들 충돌
      for (const c of this.cards) {
        const hw = now < c.wideUntil ? 2.6 : 1.75;
        if (b.vz > 0 && Math.abs(b.z - c.z) < 0.7 && Math.abs(b.x - c.x) < hw) {
          b.vz = -Math.max(7.5, Math.abs(b.vz));
          b.vx = clamp((b.x - c.x) * 4.2, -10, 10);
          b.last = c.clientId;
          this.emit({ type: 'fx', fx: 'kick', player: c.clientId, x: r2(b.x), z: r2(b.z) });
        }
      }
      // 바닥 낙하 -> 리스폰
      if (b.z > 10.5) { b.x = 0; b.z = 1; b.vx = (this.random() > 0.5 ? 5.5 : -5.5); b.vz = -7.5; }
      // 벽돌 충돌
      for (let i = this.bricks.length - 1; i >= 0; i--) {
        const br = this.bricks[i];
        if (Math.abs(b.x - br.x) < 1.15 && Math.abs(b.z - br.z) < 0.75) {
          b.vz = -b.vz;
          br.hp--;
          if (br.hp <= 0) {
            this.bricks.splice(i, 1);
            const p = this.cards.find((c) => c.clientId === b.last);
            if (p) p.score += br.multi ? 10 : 5;
            if (br.multi && this.balls.length < 5) {
              this.balls.push({ id: ++this.seq, x: br.x, z: br.z, vx: -b.vx, vz: 7.5, last: b.last });
              this.emit({ type: 'fx', fx: 'powerup', label: '🔮 멀티볼!', x: br.x, z: br.z });
            }
            this.emit({ type: 'fx', fx: 'brick', by: b.last, x: br.x, z: br.z });
          }
          break;
        }
      }
    }
    if (!this.bricks.length) {
      const best = this.ranked()[0];
      this.finish(`🧱 모든 브릭 격파! 우승: ${best ? best.name : ''}`);
    }
  }

  tickPinball(dt, now) {
    for (const b of this.balls) {
      b.vz += 6.8 * dt; // 테이블 경사 중력
      b.x += b.vx * dt; b.z += b.vz * dt;
      if (Math.abs(b.x) > 10.2) { b.x = Math.sign(b.x) * 10.2; b.vx = -b.vx * 0.88; }
      if (b.z < -10.5) { b.z = -10.5; b.vz = Math.abs(b.vz) * 0.85; }
      // 범퍼 충돌
      for (const bm of this.bumpers) {
        const dx = b.x - bm.x, dz = b.z - bm.z, d = Math.hypot(dx, dz) || 1;
        if (d < bm.r + 0.42) {
          const nx = dx / d, nz = dz / d;
          b.x = bm.x + nx * (bm.r + 0.45);
          b.z = bm.z + nz * (bm.r + 0.45);
          b.vx = nx * 11.5; b.vz = nz * 11.5;
          bm.hitAt = now;
          const p = this.cards.find((c) => c.clientId === b.last);
          if (p) p.score += bm.pts;
          this.emit({ type: 'fx', fx: 'bumper', by: b.last, x: bm.x, z: bm.z, pts: bm.pts });
        }
      }
      // 잭팟 타겟 3개 점등 체크
      for (const tg of this.targets) {
        if (!tg.lit && Math.hypot(b.x - tg.x, b.z - tg.z) < 1.35) {
          tg.lit = true;
          const p = this.cards.find((c) => c.clientId === b.last);
          if (p) p.score += 6;
          if (this.targets.every((x) => x.lit)) {
            if (p) p.score += 30;
            for (const x of this.targets) x.lit = false;
            if (this.balls.length < 4) this.balls.push({ id: ++this.seq, x: 0, z: -2, vx: 6, vz: -8, last: b.last });
            this.emit({ type: 'fx', fx: 'powerup', label: '🎰 코스믹 잭팟 +30!', player: b.last, x: 0, z: -6 });
          }
        }
      }
      // 하단 플리퍼 바운스
      for (const c of this.cards) {
        if (b.vz > 0 && Math.abs(b.z - c.z) < 0.8 && Math.abs(b.x - c.x) < 2.2) {
          b.vz = now < c.flipUntil ? -15 : -10;
          b.vx = clamp((b.x - c.x) * 4.5, -11, 11);
          b.last = c.clientId;
        }
      }
      if (b.z > 10.6) { b.x = (this.random() - 0.5) * 6; b.z = -8; b.vx = 5; b.vz = 2; }
    }
  }

  tickMemory(now) {
    if (this.memPhase === 'show' && now >= this.memAt) {
      this.memPhase = 'run';
      this.memAt = now + 3600;
    } else if (this.memPhase === 'run' && now >= this.memAt) {
      this.memPhase = 'drop';
      this.memAt = now + 1800;
      for (const c of this.cards) {
        if (!c.alive) continue;
        const gx = clamp(Math.floor((c.x + 7.2) / 3.6), 0, 3);
        const gz = clamp(Math.floor((c.z + 7.2) / 3.6), 0, 3);
        const safe = this.memSafe[gz * 4 + gx];
        if (safe) {
          c.score += 5 + this.memRound * 2;
          this.emit({ type: 'fx', fx: 'goal', player: c.clientId });
        } else {
          c.alive = false;
          this.emit({ type: 'fx', fx: 'fall', player: c.clientId, x: r2(c.x), z: r2(c.z) });
        }
      }
    } else if (this.memPhase === 'drop' && now >= this.memAt) {
      this.memRound++;
      if (this.memRound > 6) {
        const best = this.ranked()[0];
        this.finish(`🧠 6라운드 완주! 우승: ${best ? best.name : ''}`);
        return;
      }
      this.startMemoryRound(now);
    }
  }

  onTimeUp() {
    const best = this.ranked()[0];
    this.finish(best ? `🏆 우승: ${best.name} (${best.score}점)` : '시간 종료!');
  }

  prompt(c) {
    const m = this.cfg.mode;
    if (m === 'defense') return { prompt: `🏰 코어 HP ${this.coreHp} · 💰${c.gold}G (A 포탑 20G / B 사격)`, hot: this.coreHp <= 6 };
    if (m === 'breakout') return { prompt: `🧱 남은 벽돌 ${this.bricks.length}개 · A 파워 샷 / B 패들 확장`, hot: false };
    if (m === 'pinball') return { prompt: '🎰 플리퍼 이동 + A 플립 / B 멀티볼!', hot: false };
    const phaseLabel = this.memPhase === 'show' ? '👀 초록 안전 타일을 외우세요!' : this.memPhase === 'run' ? '🏃 안전 타일로 이동!' : '💥 판정!';
    return { prompt: `🧠 ${this.memRound}라운드 · ${phaseLabel}`, hot: this.memPhase === 'run' };
  }

  scoreText(c) { return `${c.score}점`; }
  rankValue(c) { return c.score; }

  playerExtra(c) {
    const now = this.now();
    return {
      x: r2(c.x), z: r2(c.z), h: r2(c.h),
      alive: c.alive, gold: c.gold,
      wide: now < c.wideUntil, flip: now < c.flipUntil,
      coolA: Math.max(0, c.readyA - now) / 800,
      coolB: Math.max(0, c.readyB - now) / 3000,
    };
  }

  snapshotExtra() {
    return {
      genreMode: this.cfg.mode,
      coreHp: this.coreHp, coreMaxHp: this.coreMaxHp, wave: this.wave,
      turrets: this.turrets,
      enemies: this.enemies.map((e) => ({ id: e.id, x: r2(e.x), z: r2(e.z), hp: e.hp, maxHp: e.maxHp, boss: !!e.boss })),
      shots: this.shots.map((s) => ({ id: s.id, x: r2(s.x), z: r2(s.z) })),
      bricks: this.bricks,
      balls: this.balls.map((b) => ({ id: b.id, x: r2(b.x), z: r2(b.z) })),
      bumpers: this.bumpers.map((bm) => ({ id: bm.id, x: bm.x, z: bm.z, r: bm.r, pts: bm.pts, lit: (this.now() - (bm.hitAt || 0)) < 250 })),
      targets: this.targets,
      memRound: this.memRound,
      memPhase: this.memPhase,
      memSafe: this.cfg.mode === 'memory' ? (this.memPhase === 'run' ? null : this.memSafe) : null,
    };
  }
}

function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
function r2(v) { return Math.round(v * 100) / 100; }

module.exports = { ClassicGame };
