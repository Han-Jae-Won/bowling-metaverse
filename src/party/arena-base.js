'use strict';
/*
 * 파티 서바이벌 · 장애물 · 영역 배틀 3D 엔진 (PartyGame 상속)
 *  - mode: 'dodgeball' | 'fall' | 'tag' | 'paint' | 'king'
 */
const { PartyGame } = require('./base');

class ArenaGame extends PartyGame {
  static get tickMs() { return 33; }
  get cfg() { return this.constructor.GENRE; }

  resetCard(c) {
    c.x = 0; c.y = 0; c.z = 6; c.h = Math.PI;
    c.vx = 0; c.vz = 0;
    c.in = { x: 0, y: 0 };
    c.alive = true; c.respawnAt = 0;
    c.hasBall = false; c.hasBomb = false;
    c.jumpUntil = 0; c.dashUntil = 0; c.invUntil = 0;
    c.readyA = 0; c.readyB = 0;
  }

  resetGame() {
    this.lastTick = null;
    this.balls = [];       // dodgeball: { id, x, z, vx, vz, owner }
    this.spinners = [];    // fall: { id, x, z, len, angle, speed }
    this.bombAt = 0;       // tag explosion timestamp
    this.grid = [];        // paint: 10x10 owner index (-1 or card index)
    this.hill = { x: 0, z: 0, r: 3.1, moveAt: 0 }; // king
    this.pickups = [];     // { id, kind:'speed'|'ink', x, z }
    this.bouncePads = [];  // fall: [{ id, x, z }]
    this.nextPickup = 0;
    this.seq = 0;
  }

  onStart(now) {
    const cfg = this.cfg;
    const minBots = cfg.minPlayers || 3;
    const botNames = cfg.botNames || ['🤖 봇A', '🤖 봇B', '🤖 봇C'];
    let bi = 0;
    while (this.cards.length < minBots) {
      this.addBot(botNames[bi % botNames.length]);
      bi++;
    }
    this.lastTick = now;
    this.endsAt = now + (cfg.durationMs || 95000);
    this.nextPickup = now + 4000;
    this.setupMode(now);
  }

  setupMode(now) {
    const mode = this.cfg.mode;
    const n = this.cards.length;
    if (mode === 'dodgeball') {
      this.cards.forEach((c, i) => {
        const a = (i / n) * Math.PI * 2;
        c.x = Math.cos(a) * 7.5; c.z = Math.sin(a) * 5.8;
        c.alive = true; c.hasBall = false;
      });
      this.balls = [
        { id: ++this.seq, x: -3, z: 0, vx: 0, vz: 0, owner: null },
        { id: ++this.seq, x: 0, z: 0, vx: 0, vz: 0, owner: null },
        { id: ++this.seq, x: 3, z: 0, vx: 0, vz: 0, owner: null },
      ];
    } else if (mode === 'fall') {
      this.cards.forEach((c, i) => {
        c.x = (i - (n - 1) / 2) * 1.8;
        c.z = 11.5;
        c.alive = true;
      });
      this.spinners = [
        { id: 1, x: 0, z: 5.5, len: 5.2, angle: 0, speed: 1.9 },
        { id: 2, x: -3.2, z: -0.5, len: 4.5, angle: 1.2, speed: -2.2 },
        { id: 3, x: 3.2, z: -0.5, len: 4.5, angle: 2.5, speed: 2.2 },
        { id: 4, x: 0, z: -6.5, len: 5.5, angle: 0.7, speed: -2.4 },
      ];
      this.bouncePads = [
        { id: 1, x: -4.2, z: 8.2 },
        { id: 2, x: 4.2, z: 8.2 },
        { id: 3, x: 0, z: 2.4 },
        { id: 4, x: 0, z: -3.6 },
      ];
    } else if (mode === 'tag') {
      this.cards.forEach((c, i) => {
        const a = (i / n) * Math.PI * 2;
        c.x = Math.cos(a) * 6.5; c.z = Math.sin(a) * 6.5;
        c.alive = true; c.hasBomb = false;
      });
      this.assignBomb(now);
    } else if (mode === 'paint') {
      this.grid = new Array(100).fill(-1);
      this.cards.forEach((c, i) => {
        const a = (i / n) * Math.PI * 2;
        c.x = Math.cos(a) * 6; c.z = Math.sin(a) * 6;
      });
    } else if (mode === 'king') {
      this.hill = { x: 0, z: 0, r: 3.2, moveAt: now + 14000 };
      this.cards.forEach((c, i) => {
        const a = (i / n) * Math.PI * 2;
        c.x = Math.cos(a) * 7.2; c.z = Math.sin(a) * 7.2;
      });
    }
  }

  assignBomb(now) {
    for (const c of this.cards) c.hasBomb = false;
    const live = this.cards.filter((c) => c.alive);
    if (!live.length) return;
    const holder = live[Math.floor(this.random() * live.length)];
    holder.hasBomb = true;
    holder.invUntil = now + 600;
    this.bombAt = now + 9000;
    this.emit({ type: 'fx', fx: 'bombPass', player: holder.clientId, x: r2(holder.x), z: r2(holder.z) });
  }

  onLateJoin(c) { c.alive = true; c.x = 0; c.z = 8; }
  onLeave(c) { c.alive = false; c.hasBomb = false; }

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

    if (mode === 'dodgeball') {
      c.readyA = now + 350;
      if (c.hasBall) {
        c.hasBall = false;
        const dx = Math.sin(c.h), dz = Math.cos(c.h);
        this.balls.push({ id: ++this.seq, x: c.x + dx * 0.9, z: c.z + dz * 0.9, vx: dx * 15.5, vz: dz * 15.5, owner: c.clientId });
        this.emit({ type: 'fx', fx: 'throw', player: c.clientId, x: r2(c.x), z: r2(c.z) });
      } else {
        const bIdx = this.balls.findIndex((b) => Math.hypot(b.x - c.x, b.z - c.z) < 2.2);
        if (bIdx >= 0) {
          const b = this.balls.splice(bIdx, 1)[0];
          c.hasBall = true;
          if (b.owner && b.owner !== c.clientId) c.score += 3; // 캐치 보너스!
          this.emit({ type: 'fx', fx: 'catch', player: c.clientId, x: r2(c.x), z: r2(c.z) });
        }
      }
    } else if (mode === 'fall') {
      c.readyA = now + 650;
      c.jumpUntil = now + 520;
      this.emit({ type: 'fx', fx: 'jump', player: c.clientId, x: r2(c.x), z: r2(c.z) });
    } else if (mode === 'tag') {
      c.readyA = now + 1500;
      c.dashUntil = now + 400;
      const dx = Math.sin(c.h), dz = Math.cos(c.h);
      c.vx = dx * 11.5; c.vz = dz * 11.5;
      this.emit({ type: 'fx', fx: 'dash', player: c.clientId, x: r2(c.x), z: r2(c.z) });
    } else if (mode === 'paint') {
      c.readyA = now + 260;
      const idx = this.cards.indexOf(c);
      const dx = Math.sin(c.h), dz = Math.cos(c.h);
      for (let step = 1; step <= 3; step++) {
        this.paintAt(c.x + dx * step * 1.4, c.z + dz * step * 1.4, idx);
      }
      this.emit({ type: 'fx', fx: 'spray', player: c.clientId, x: r2(c.x), z: r2(c.z) });
    } else if (mode === 'king') {
      c.readyA = now + 700;
      const dx = Math.sin(c.h), dz = Math.cos(c.h);
      for (const o of this.cards) {
        if (o === c || !o.alive) continue;
        if (Math.hypot(o.x - c.x, o.z - c.z) < 2.5) {
          o.vx += dx * 11; o.vz += dz * 11;
          this.emit({ type: 'fx', fx: 'clash', player: c.clientId, x: r2(o.x), z: r2(o.z) });
        }
      }
    }
    this.dirty = true;
  }

  useB(c, now) {
    const mode = this.cfg.mode;
    if (now < c.readyB) return;
    c.readyB = now + 2200;

    if (mode === 'paint') {
      const idx = this.cards.indexOf(c);
      for (let dx = -2; dx <= 2; dx++) {
        for (let dz = -2; dz <= 2; dz++) {
          if (dx * dx + dz * dz <= 5) this.paintAt(c.x + dx * 1.8, c.z + dz * 1.8, idx);
        }
      }
      this.emit({ type: 'fx', fx: 'blast', player: c.clientId, x: r2(c.x), z: r2(c.z) });
    } else if (mode === 'king') {
      for (const o of this.cards) {
        if (o === c || !o.alive) continue;
        const dx = o.x - c.x, dz = o.z - c.z, d = Math.hypot(dx, dz) || 1;
        if (d < 4.2) { o.vx += (dx / d) * 13; o.vz += (dz / d) * 13; }
      }
      this.emit({ type: 'fx', fx: 'blast', player: c.clientId, x: r2(c.x), z: r2(c.z) });
    } else {
      c.dashUntil = now + 380;
      c.invUntil = Math.max(c.invUntil, now + 450);
      const dx = Math.sin(c.h), dz = Math.cos(c.h);
      c.vx = dx * 10.5; c.vz = dz * 10.5;
      this.emit({ type: 'fx', fx: 'dash', player: c.clientId, x: r2(c.x), z: r2(c.z) });
    }
    this.dirty = true;
  }

  paintAt(wx, wz, ownerIdx) {
    const gx = Math.floor((wx + 10) / 2);
    const gz = Math.floor((wz + 10) / 2);
    if (gx < 0 || gx >= 10 || gz < 0 || gz >= 10) return;
    this.grid[gz * 10 + gx] = ownerIdx;
  }

  stepBots(now) {
    const mode = this.cfg.mode;
    for (const c of this.cards) {
      if (!c.bot || !c.alive) continue;
      if (mode === 'dodgeball') {
        if (c.hasBall) {
          const foe = this.cards.find((o) => o !== c && o.alive);
          if (foe) {
            c.h = Math.atan2(foe.x - c.x, foe.z - c.z);
            if (now >= c.readyA) this.useA(c, now);
          }
        } else if (this.balls.length) {
          const b = this.balls[0];
          const dx = b.x - c.x, dz = b.z - c.z, d = Math.hypot(dx, dz) || 1;
          c.in = { x: dx / d, y: -(dz / d) };
          if (d < 1.8 && now >= c.readyA) this.useA(c, now);
        }
      } else if (mode === 'fall') {
        c.in = { x: Math.sin(now / 900 + c.x) * 0.35, y: 1 };
        for (const s of this.spinners) {
          if (Math.abs(s.z - c.z) < 1.6 && now >= c.readyA) this.useA(c, now);
        }
      } else if (mode === 'tag') {
        if (c.hasBomb) {
          const foe = this.cards.filter((o) => o !== c && o.alive).sort((a, b) => Math.hypot(a.x - c.x, a.z - c.z) - Math.hypot(b.x - c.x, b.z - c.z))[0];
          if (foe) {
            const dx = foe.x - c.x, dz = foe.z - c.z, d = Math.hypot(dx, dz) || 1;
            c.in = { x: dx / d, y: -(dz / d) };
            if (d < 3.5 && now >= c.readyA) this.useA(c, now);
          }
        } else {
          const bomber = this.cards.find((o) => o.hasBomb);
          if (bomber) {
            const dx = c.x - bomber.x, dz = c.z - bomber.z, d = Math.hypot(dx, dz) || 1;
            c.in = { x: dx / d, y: -(dz / d) };
          }
        }
      } else if (mode === 'paint') {
        const idx = this.cards.indexOf(c);
        const a = now / 1200 + idx * 1.7;
        c.in = { x: Math.cos(a), y: Math.sin(a) };
        if (now >= c.readyA) this.useA(c, now);
        if (now >= c.readyB && this.random() < 0.05) this.useB(c, now);
      } else if (mode === 'king') {
        const dx = this.hill.x - c.x, dz = this.hill.z - c.z, d = Math.hypot(dx, dz) || 1;
        c.in = d > 1.2 ? { x: dx / d, y: -(dz / d) } : { x: 0, y: 0 };
        if (d < 3.2 && now >= c.readyA) this.useA(c, now);
      }
    }
  }

  onTick(now) {
    const dt = Math.min(0.1, (now - (this.lastTick || now)) / 1000);
    this.lastTick = now;
    if (dt <= 0) return;

    this.stepBots(now);
    const mode = this.cfg.mode;

    // 부활
    for (const c of this.cards) {
      if (!c.alive && (c.bot || c.connected) && now >= c.respawnAt) {
        c.alive = true; c.x = 0; c.z = mode === 'fall' ? 11.5 : 0; c.invUntil = now + 1500;
      }
    }

    // 이동
    for (const c of this.cards) {
      if (!c.alive) continue;
      const sp = c.hasBomb ? 7.4 : 6.2;
      if (now >= c.dashUntil) {
        const ix = (c.bot || c.connected) ? c.in.x : 0;
        const iz = (c.bot || c.connected) ? -c.in.y : 0;
        const k = Math.min(1, dt * 22);
        c.vx += (ix * sp - c.vx) * k;
        c.vz += (iz * sp - c.vz) * k;
      }
      c.x = clamp(c.x + c.vx * dt, -10.5, 10.5);
      c.z = clamp(c.z + c.vz * dt, mode === 'fall' ? -12.5 : -10.5, mode === 'fall' ? 12.5 : 10.5);
      c.y = now < c.jumpUntil ? Math.sin(((c.jumpUntil - now) / 520) * Math.PI) * 1.9 : 0;
      if (Math.hypot(c.vx, c.vz) > 0.35) c.h = Math.atan2(c.vx, c.vz);
    }

    if (mode === 'dodgeball') {
      for (const b of this.balls) {
        b.x += b.vx * dt; b.z += b.vz * dt;
        b.vx *= Math.pow(0.985, dt * 60); b.vz *= Math.pow(0.985, dt * 60);
        if (Math.abs(b.x) > 10.5) { b.x = Math.sign(b.x) * 10.5; b.vx = -b.vx * 0.75; }
        if (Math.abs(b.z) > 10.5) { b.z = Math.sign(b.z) * 10.5; b.vz = -b.vz * 0.75; }
        if (Math.hypot(b.vx, b.vz) < 2.2) b.owner = null;
        if (b.owner) {
          const hit = this.cards.find((c) => c.alive && c.clientId !== b.owner && now >= c.invUntil && Math.hypot(c.x - b.x, c.z - b.z) < 0.95);
          if (hit) {
            hit.alive = false; hit.respawnAt = now + 2600;
            const thrower = this.cards.find((c) => c.clientId === b.owner);
            if (thrower) thrower.score += 4;
            b.owner = null; b.vx *= -0.3; b.vz *= -0.3;
            this.emit({ type: 'fx', fx: 'hit', player: hit.clientId, by: thrower ? thrower.clientId : null, x: r2(hit.x), z: r2(hit.z) });
          }
        }
      }
    } else if (mode === 'fall') {
      for (const s of this.spinners) {
        s.angle += s.speed * dt;
        const sx = Math.cos(s.angle), sz = Math.sin(s.angle);
        for (const c of this.cards) {
          if (!c.alive || c.y > 0.65) continue;
          const rx = c.x - s.x, rz = c.z - s.z;
          const proj = rx * sx + rz * sz;
          if (Math.abs(proj) < s.len) {
            const perp = Math.abs(rx * -sz + rz * sx);
            if (perp < 0.7) {
              c.z = Math.min(11.5, c.z + 4.0);
              c.vx = -sz * 8;
              this.emit({ type: 'fx', fx: 'hit', player: c.clientId, x: r2(c.x), z: r2(c.z) });
            }
          }
        }
      }
      for (const bp of this.bouncePads) {
        for (const c of this.cards) {
          if (c.alive && c.y < 0.2 && Math.hypot(c.x - bp.x, c.z - bp.z) < 1.25) {
            c.jumpUntil = now + 680;
            c.vz = -11.5;
            this.emit({ type: 'fx', fx: 'powerup', label: '🚀 점프 패드!', player: c.clientId, x: bp.x, z: bp.z });
          }
        }
      }
      for (const c of this.cards) {
        if (c.z <= -11.2) {
          c.score += 10;
          c.z = 11.5;
          this.emit({ type: 'fx', fx: 'goal', player: c.clientId });
          if (c.score >= 30) {
            this.finish(`🏃 ${c.name} 장애물 코스 3회 완주 우승!`);
            return;
          }
        }
      }
    } else if (mode === 'tag') {
      const bomber = this.cards.find((c) => c.alive && c.hasBomb);
      if (!bomber) this.assignBomb(now);
      else {
        if (now >= bomber.invUntil) {
          const victim = this.cards.find((o) => o !== bomber && o.alive && Math.hypot(o.x - bomber.x, o.z - bomber.z) < 1.25);
          if (victim) {
            bomber.hasBomb = false;
            victim.hasBomb = true;
            victim.invUntil = now + 700;
            bomber.score += 2;
            this.emit({ type: 'fx', fx: 'bombPass', player: victim.clientId, by: bomber.clientId, x: r2(victim.x), z: r2(victim.z) });
          }
        }
        if (now >= this.bombAt) {
          bomber.alive = false;
          bomber.hasBomb = false;
          bomber.respawnAt = now + 2600;
          for (const o of this.cards) if (o !== bomber && o.alive) o.score += 5;
          this.emit({ type: 'fx', fx: 'blast', player: bomber.clientId, x: r2(bomber.x), z: r2(bomber.z) });
          this.assignBomb(now);
        }
      }
    } else if (mode === 'paint') {
      this.cards.forEach((c, idx) => this.paintAt(c.x, c.z, idx));
      const counts = new Array(this.cards.length).fill(0);
      for (const cell of this.grid) if (cell >= 0 && cell < counts.length) counts[cell]++;
      this.cards.forEach((c, idx) => { c.score = counts[idx]; });
    } else if (mode === 'king') {
      if (now >= this.hill.moveAt) {
        this.hill.x = r2((this.random() - 0.5) * 11);
        this.hill.z = r2((this.random() - 0.5) * 11);
        this.hill.moveAt = now + 13000;
      }
      for (const c of this.cards) {
        if (c.alive && Math.hypot(c.x - this.hill.x, c.z - this.hill.z) < this.hill.r) {
          c.score = r2(c.score + dt * 4);
        }
      }
    }

    // 아레나 공용 파워업 스폰
    if (now >= this.nextPickup && this.pickups.length < 2 && mode !== 'fall') {
      this.nextPickup = now + 5500;
      const kind = mode === 'paint' ? 'ink' : 'speed';
      this.pickups.push({ id: ++this.seq, kind, x: r2((this.random() - 0.5) * 14), z: r2((this.random() - 0.5) * 14) });
    }
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const pk = this.pickups[i];
      const taker = this.cards.find((c) => c.alive && Math.hypot(c.x - pk.x, c.z - pk.z) < 1.35);
      if (taker) {
        this.pickups.splice(i, 1);
        taker.readyA = 0; taker.readyB = 0;
        if (pk.kind === 'ink') {
          const idx = this.cards.indexOf(taker);
          for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) this.paintAt(taker.x + dx * 1.9, taker.z + dz * 1.9, idx);
          this.emit({ type: 'fx', fx: 'powerup', label: '🎨 메가 잉크!', player: taker.clientId, x: pk.x, z: pk.z });
        } else {
          taker.dashUntil = now + 700;
          taker.invUntil = Math.max(taker.invUntil, now + 1800);
          this.emit({ type: 'fx', fx: 'powerup', label: '⚡ 부스터!', player: taker.clientId, x: pk.x, z: pk.z });
        }
      }
    }
    this.dirty = true;
  }

  onTimeUp() {
    const best = this.ranked()[0];
    this.finish(best ? `🏆 우승: ${best.name} (${this.scoreText(best)})` : '시간 종료!');
  }

  prompt(c) {
    const m = this.cfg.mode;
    if (m === 'dodgeball') return { prompt: c.hasBall ? '🏐 공 보유! A로 던지세요!' : '🏐 바닥 공을 A로 줍고 B로 구르세요!', hot: c.hasBall };
    if (m === 'fall') return { prompt: '🏃 북쪽 결승선으로! A 점프 / B 다이브', hot: false };
    if (m === 'tag') {
      const left = Math.max(0, Math.ceil((this.bombAt - this.now()) / 1000));
      return { prompt: c.hasBomb ? `💣 폭탄 보유! ${left}초 안에 넘기세요!` : `💨 폭탄 술래를 피하세요! (${left}초)`, hot: c.hasBomb };
    }
    if (m === 'paint') return { prompt: `🎨 내 영역 ${c.score}% · A 페인트 분사 / B 물감 폭탄`, hot: false };
    return { prompt: '👑 빛나는 왕관 존을 점령하세요! (A 밀치기 / B 충격파)', hot: false };
  }

  scoreText(c) {
    if (this.cfg.mode === 'paint') return `${c.score}%`;
    return `${Math.floor(c.score)}점`;
  }
  rankValue(c) { return c.score; }

  playerExtra(c) {
    const now = this.now();
    return {
      x: r2(c.x), y: r2(c.y), z: r2(c.z), h: r2(c.h),
      alive: c.alive, hasBall: c.hasBall, hasBomb: c.hasBomb,
      coolA: Math.max(0, c.readyA - now) / 1000,
      coolB: Math.max(0, c.readyB - now) / 2200,
    };
  }

  snapshotExtra() {
    return {
      genreMode: this.cfg.mode,
      balls: this.balls.map((b) => ({ id: b.id, x: r2(b.x), z: r2(b.z), hot: !!b.owner })),
      spinners: this.spinners.map((s) => ({ id: s.id, x: s.x, z: s.z, len: s.len, angle: r2(s.angle) })),
      bombLeft: this.cfg.mode === 'tag' ? Math.max(0, this.bombAt - this.now()) : 0,
      grid: this.cfg.mode === 'paint' ? this.grid : null,
      hill: this.cfg.mode === 'king' ? this.hill : null,
      pickups: this.pickups,
      bouncePads: this.bouncePads,
    };
  }
}

function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
function r2(v) { return Math.round(v * 100) / 100; }

module.exports = { ArenaGame };
