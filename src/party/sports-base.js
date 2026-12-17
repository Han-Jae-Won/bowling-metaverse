'use strict';
/*
 * 스포츠 · 레이싱 · 격투 3D 공통 엔진 (PartyGame 상속)
 *  - mode: 'racing' | 'ball' (soccer/hockey/volley) | 'golf' | 'sumo'
 *  - 33ms(30Hz) 실시간 루프, 1인 플레이 시 NPC 자동 투입, A/B 고유 액션
 */
const { PartyGame } = require('./base');

class SportsGame extends PartyGame {
  static get tickMs() { return 33; }
  get cfg() { return this.constructor.GENRE; }

  resetCard(c) {
    c.x = 0; c.y = 0; c.z = 0; c.h = 0;
    c.vx = 0; c.vy = 0; c.vz = 0;
    c.in = { x: 0, y: 0 };
    c.team = 0;
    c.lap = 0; c.cp = 0; c.progress = 0;
    c.strokes = 0; c.holeDone = false;
    c.charge = 0; c.charging = false;
    c.alive = true; c.respawnAt = 0;
    c.readyA = 0; c.readyB = 0;
    c.boostUntil = 0; c.stunUntil = 0; c.giantUntil = 0; c.powerUntil = 0;
  }

  resetGame() {
    this.lastTick = null;
    this.ball = null;
    this.teamScore = [0, 0];
    this.hole = 1;
    this.holePos = { x: 0, z: -9.5 };
    this.obstacles = [];
    this.pads = [];
    this.pickups = []; // { id, kind:'box'|'rice'|'orb', x, z }
    this.nextPickup = 0;
    this.fever = false;
    this.shots = [];
    this.seq = 0;
    this.ringRadius = 8.5;
  }

  onStart(now) {
    const cfg = this.cfg;
    const minBots = cfg.minPlayers || 2;
    const botNames = cfg.botNames || ['🤖 라이벌', '🤖 에이스', '🤖 챔피언'];
    let bi = 0;
    while (this.cards.length < minBots) {
      this.addBot(botNames[bi % botNames.length]);
      bi++;
    }
    this.lastTick = now;
    this.endsAt = now + (cfg.durationMs || 120000);
    this.nextPickup = now + 3500;
    this.fever = false;
    this.setupMode(now);
  }

  setupMode(now) {
    const cfg = this.cfg;
    const n = this.cards.length;
    if (cfg.mode === 'racing') {
      // 타원 서킷: 반지름 rx=11, rz=7.5, 4개 체크포인트
      this.pads = [
        { x: 0, z: 7.5 }, { x: 11, z: 0 }, { x: 0, z: -7.5 }, { x: -11, z: 0 },
      ];
      this.cards.forEach((c, i) => {
        const lane = -1.6 + (i % 4) * 1.05;
        c.x = -2 - Math.floor(i / 4) * 1.4;
        c.z = 7.5 + lane;
        c.h = Math.PI / 2;
        c.lap = 0; c.cp = 0; c.progress = 0;
      });
    } else if (cfg.mode === 'ball') {
      this.teamScore = [0, 0];
      this.cards.forEach((c, i) => {
        c.team = i % 2;
        const side = c.team === 0 ? -1 : 1;
        c.x = side * (4.2 + Math.floor(i / 2) * 1.8);
        c.z = ((Math.floor(i / 2) % 2) ? 2.2 : -2.2) * (n > 2 ? 1 : 0);
        c.h = c.team === 0 ? Math.PI / 2 : -Math.PI / 2;
      });
      this.resetBall(cfg.sub === 'volley' ? 3.2 : 0.45);
    } else if (cfg.mode === 'golf') {
      this.hole = 1;
      this.setupGolfHole(1);
    } else if (cfg.mode === 'sumo') {
      this.ringRadius = 8.4;
      this.cards.forEach((c, i) => {
        const a = (i / n) * Math.PI * 2;
        c.x = Math.cos(a) * 4.5;
        c.z = Math.sin(a) * 4.5;
        c.h = Math.atan2(-c.x, -c.z);
        c.alive = true;
      });
    }
    this.emit({ type: 'fx', fx: 'start', mode: cfg.mode, at: now });
  }

  resetBall(y = 0.45) {
    this.ball = { x: 0, y, z: 0, vx: 0, vy: 0, vz: 0, lastTouch: null };
  }

  setupGolfHole(num) {
    this.hole = num;
    const layouts = [
      { hole: { x: 0, z: -9.5 }, obs: [{ x: 0, z: -2, r: 1.5 }] },
      { hole: { x: 5.5, z: -8.5 }, obs: [{ x: 2.2, z: -3.5, r: 1.8 }, { x: -2.8, z: -5.5, r: 1.5 }] },
      { hole: { x: -5.2, z: -9.2 }, obs: [{ x: -1.8, z: -1.5, r: 1.6 }, { x: 1.8, z: -5.8, r: 1.8 }, { x: -3.5, z: -5.2, r: 1.2 }] },
    ];
    const lay = layouts[(num - 1) % layouts.length];
    this.holePos = { ...lay.hole };
    this.obstacles = lay.obs.map((o, i) => ({ id: i + 1, ...o }));
    this.cards.forEach((c, i) => {
      c.x = (i - (this.cards.length - 1) / 2) * 1.4;
      c.z = 8.5;
      c.vx = 0; c.vz = 0;
      c.h = Math.PI;
      c.holeDone = false;
    });
    this.emit({ type: 'fx', fx: 'hole', hole: num });
  }

  onLateJoin(c) {
    c.alive = true;
    c.team = this.cards.length % 2;
    c.x = 0; c.z = 5;
  }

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
    const cfg = this.cfg;
    if (now < c.readyA) return;
    if (cfg.mode === 'racing') {
      c.readyA = now + 1800;
      c.boostUntil = now + 900;
      this.emit({ type: 'fx', fx: 'boost', player: c.clientId, x: r2(c.x), z: r2(c.z) });
    } else if (cfg.mode === 'ball') {
      c.readyA = now + 450;
      const b = this.ball;
      if (b && Math.hypot(b.x - c.x, b.z - c.z) < 2.4) {
        const dx = Math.sin(c.h), dz = Math.cos(c.h);
        const power = cfg.sub === 'hockey' ? 16 : cfg.sub === 'volley' ? 10.5 : 13.5;
        b.vx = dx * power + c.vx * 0.35;
        b.vz = dz * power + c.vz * 0.35;
        if (cfg.sub === 'volley') b.vy = 8.8;
        b.lastTouch = c.clientId;
        this.emit({ type: 'fx', fx: 'kick', player: c.clientId, x: r2(b.x), z: r2(b.z) });
      }
    } else if (cfg.mode === 'golf') {
      if (c.holeDone || Math.hypot(c.vx, c.vz) > 0.35) return;
      c.readyA = now + 500;
      const power = 9.5 + (Math.hypot(c.in.x, c.in.y) * 5.5);
      c.vx = Math.sin(c.h) * power;
      c.vz = Math.cos(c.h) * power;
      c.strokes++;
      this.emit({ type: 'fx', fx: 'putt', player: c.clientId, x: r2(c.x), z: r2(c.z) });
    } else if (cfg.mode === 'sumo') {
      c.readyA = now + 700;
      const dx = Math.sin(c.h), dz = Math.cos(c.h);
      const mult = now < c.giantUntil ? 1.55 : 1.0;
      c.vx += dx * 9.5 * mult; c.vz += dz * 9.5 * mult;
      for (const o of this.cards) {
        if (o === c || !o.alive) continue;
        const ox = o.x - c.x, oz = o.z - c.z, d = Math.hypot(ox, oz) || 1;
        if (d < (now < c.giantUntil ? 2.8 : 2.2)) {
          const resist = now < o.giantUntil ? 0.55 : 1.0;
          o.vx += (ox / d) * 11.5 * mult * resist; o.vz += (oz / d) * 11.5 * mult * resist;
          o.lastHitBy = c.clientId;
          this.emit({ type: 'fx', fx: 'clash', player: c.clientId, x: r2(o.x), z: r2(o.z) });
        }
      }
    }
    this.dirty = true;
  }

  useB(c, now) {
    const cfg = this.cfg;
    if (now < c.readyB) return;
    if (cfg.mode === 'racing') {
      c.readyB = now + 3200;
      const dx = Math.sin(c.h), dz = Math.cos(c.h);
      this.shots.push({
        id: ++this.seq, o: c.clientId,
        x: c.x + dx * 1.1, z: c.z + dz * 1.1,
        vx: dx * 17, vz: dz * 17, until: now + 1500,
      });
      this.emit({ type: 'fx', fx: 'shoot', player: c.clientId, x: r2(c.x), z: r2(c.z) });
    } else if (cfg.mode === 'ball') {
      c.readyB = now + 1800;
      c.boostUntil = now + 520;
      const dx = Math.sin(c.h), dz = Math.cos(c.h);
      c.vx = dx * 11; c.vz = dz * 11;
      this.emit({ type: 'fx', fx: 'dash', player: c.clientId, x: r2(c.x), z: r2(c.z) });
    } else if (cfg.mode === 'golf') {
      if (c.holeDone) return;
      c.readyB = now + 1200;
      c.vx = 0; c.vz = 0;
      c.x = 0; c.z = 8.5;
      c.strokes++;
      this.emit({ type: 'fx', fx: 'reset', player: c.clientId, x: r2(c.x), z: r2(c.z) });
    } else if (cfg.mode === 'sumo') {
      c.readyB = now + 2400;
      for (const o of this.cards) {
        if (o === c || !o.alive) continue;
        const ox = o.x - c.x, oz = o.z - c.z, d = Math.hypot(ox, oz) || 1;
        if (d < 3.8) {
          o.vx += (ox / d) * 13.5; o.vz += (oz / d) * 13.5;
          o.lastHitBy = c.clientId;
        }
      }
      this.emit({ type: 'fx', fx: 'blast', player: c.clientId, x: r2(c.x), z: r2(c.z) });
    }
    this.dirty = true;
  }

  stepBots(now) {
    const cfg = this.cfg;
    for (const c of this.cards) {
      if (!c.bot || !c.alive) continue;
      if (cfg.mode === 'racing') {
        const wps = [
          { x: 10.5, z: 6.2 }, { x: 10.5, z: -6.2 }, { x: -10.5, z: -6.2 }, { x: -10.5, z: 6.2 },
        ];
        const wp = wps[c.cp % 4];
        const dx = wp.x - c.x, dz = wp.z - c.z, d = Math.hypot(dx, dz) || 1;
        c.in = { x: dx / d, y: -(dz / d) };
        if (now >= c.readyA && this.random() < 0.04) this.useA(c, now);
      } else if (cfg.mode === 'ball' && this.ball) {
        const b = this.ball;
        const gx = c.team === 0 ? 11.5 : -11.5;
        let tx = b.x, tz = b.z;
        if (cfg.sub === 'volley') {
          tx = c.team === 0 ? Math.min(-1.2, b.x) : Math.max(1.2, b.x);
        }
        const dx = tx - c.x, dz = tz - c.z, d = Math.hypot(dx, dz) || 1;
        c.in = { x: dx / d, y: -(dz / d) };
        if (Math.hypot(b.x - c.x, b.z - c.z) < 2.1 && now >= c.readyA) {
          c.h = Math.atan2(gx - c.x, -c.z * 0.2);
          this.useA(c, now);
        }
      } else if (cfg.mode === 'golf') {
        if (!c.holeDone && Math.hypot(c.vx, c.vz) < 0.25 && now >= c.readyA) {
          const dx = this.holePos.x - c.x, dz = this.holePos.z - c.z;
          c.h = Math.atan2(dx, dz) + (this.random() - 0.5) * 0.22;
          c.in = { x: 0.4, y: 0.4 };
          this.useA(c, now);
        }
      } else if (cfg.mode === 'sumo') {
        const foes = this.cards.filter((o) => o !== c && o.alive);
        if (foes.length) {
          const f = foes.reduce((a, b) => (Math.hypot(b.x - c.x, b.z - c.z) < Math.hypot(a.x - c.x, a.z - c.z) ? b : a));
          const dx = f.x - c.x, dz = f.z - c.z, d = Math.hypot(dx, dz) || 1;
          c.in = { x: dx / d, y: -(dz / d) };
          if (d < 2.2 && now >= c.readyA) this.useA(c, now);
          if (d < 3.2 && now >= c.readyB) this.useB(c, now);
        }
      }
    }
  }

  onTick(now) {
    const dt = Math.min(0.1, (now - (this.lastTick || now)) / 1000);
    this.lastTick = now;
    if (dt <= 0) return;

    this.stepBots(now);
    const cfg = this.cfg;

    if (cfg.mode === 'racing') this.tickRacing(dt, now);
    else if (cfg.mode === 'ball') this.tickBall(dt, now);
    else if (cfg.mode === 'golf') this.tickGolf(dt, now);
    else if (cfg.mode === 'sumo') this.tickSumo(dt, now);

    // 피버 타임(종료 25초 전) & 장르별 재미 아이템 스폰
    if (!this.fever && this.endsAt && this.endsAt - now <= 25000) {
      this.fever = true;
      this.emit({ type: 'fx', fx: 'fever' });
    }
    if (now >= this.nextPickup && this.pickups.length < 2 && cfg.mode !== 'golf') {
      this.nextPickup = now + 5500;
      if (cfg.mode === 'racing') {
        const spot = [{ x: 10.2, z: 3 }, { x: -10.2, z: -3 }, { x: 4, z: -7.5 }, { x: -4, z: 7.5 }][Math.floor(this.random() * 4)];
        this.pickups.push({ id: ++this.seq, kind: 'box', x: spot.x, z: spot.z });
      } else if (cfg.mode === 'sumo') {
        const a = this.random() * Math.PI * 2;
        this.pickups.push({ id: ++this.seq, kind: 'rice', x: r2(Math.cos(a) * 3.5), z: r2(Math.sin(a) * 3.5) });
      } else if (cfg.mode === 'ball') {
        this.pickups.push({ id: ++this.seq, kind: 'orb', x: r2((this.random() - 0.5) * 14), z: r2((this.random() - 0.5) * 10) });
      }
    }
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const pk = this.pickups[i];
      const taker = this.cards.find((c) => c.alive && Math.hypot(c.x - pk.x, c.z - pk.z) < 1.35);
      if (taker) {
        this.pickups.splice(i, 1);
        if (pk.kind === 'rice') {
          taker.giantUntil = now + 6500;
          taker.score += 2;
          this.emit({ type: 'fx', fx: 'powerup', label: '🍙 거대화!', player: taker.clientId, x: pk.x, z: pk.z });
        } else {
          taker.boostUntil = Math.max(taker.boostUntil, now + 2200);
          taker.powerUntil = now + 5000;
          taker.readyB = 0;
          this.emit({ type: 'fx', fx: 'powerup', label: pk.kind === 'box' ? '⚡ 터보 아이템!' : '🔥 슈퍼 파워!', player: taker.clientId, x: pk.x, z: pk.z });
        }
      }
    }
    this.dirty = true;
  }

  tickRacing(dt, now) {
    const lapsGoal = this.cfg.laps || 3;
    for (const c of this.cards) {
      const stunned = now < c.stunUntil;
      const maxSp = stunned ? 3.0 : (now < c.boostUntil ? 12.2 : 8.2);
      const ix = (c.bot || c.connected) ? c.in.x : 0;
      const iz = (c.bot || c.connected) ? -c.in.y : 0;
      const k = Math.min(1, dt * 16);
      c.vx += (ix * maxSp - c.vx) * k;
      c.vz += (iz * maxSp - c.vz) * k;
      c.x = clamp(c.x + c.vx * dt, -13.5, 13.5);
      c.z = clamp(c.z + c.vz * dt, -9.8, 9.8);
      // 중앙 잔디섬 충돌 밀어내기 (타원 내부 rx<6.2, rz<3.4)
      const norm = (c.x / 6.2) ** 2 + (c.z / 3.4) ** 2;
      if (norm < 1 && norm > 0.001) {
        const s = 1 / Math.sqrt(norm);
        c.x *= s; c.z *= s;
      }
      if (Math.hypot(c.vx, c.vz) > 0.4) c.h = Math.atan2(c.vx, c.vz);

      // 부스트 패드
      for (const p of this.pads) {
        if (Math.hypot(c.x - p.x, c.z - p.z) < 1.35) c.boostUntil = Math.max(c.boostUntil, now + 550);
      }

      // 4분면 체크포인트 (0:우하, 1:우상, 2:좌상, 3:좌하)
      const q = c.x >= 0 && c.z >= 0 ? 0 : c.x >= 0 && c.z < 0 ? 1 : c.x < 0 && c.z < 0 ? 2 : 3;
      if (q === (c.cp + 1) % 4) {
        c.cp = q;
        if (q === 0) {
          c.lap++;
          c.score = c.lap * 100;
          this.emit({ type: 'fx', fx: 'lap', player: c.clientId, lap: c.lap });
          if (c.lap >= lapsGoal) {
            c.score += 500;
            this.finish(`🏁 ${c.name} ${lapsGoal}바퀴 완주 우승!`);
            return;
          }
        }
      }
      c.progress = c.lap * 4 + c.cp;
      c.score = c.progress * 25;
    }

    // 미사일 투사체
    for (let i = this.shots.length - 1; i >= 0; i--) {
      const s = this.shots[i];
      s.x += s.vx * dt; s.z += s.vz * dt;
      if (now >= s.until || Math.abs(s.x) > 14 || Math.abs(s.z) > 10.5) { this.shots.splice(i, 1); continue; }
      const hit = this.cards.find((c) => c.clientId !== s.o && Math.hypot(c.x - s.x, c.z - s.z) < 1.1);
      if (hit) {
        hit.stunUntil = now + 1100;
        this.emit({ type: 'fx', fx: 'stun', player: hit.clientId, by: s.o, x: r2(hit.x), z: r2(hit.z) });
        this.shots.splice(i, 1);
      }
    }
  }

  tickBall(dt, now) {
    const sub = this.cfg.sub;
    const isVolley = sub === 'volley';
    const isHockey = sub === 'hockey';
    const sp = isHockey ? 8.2 : 6.8;

    for (const c of this.cards) {
      if (now >= c.boostUntil) {
        const ix = (c.bot || c.connected) ? c.in.x : 0;
        const iz = (c.bot || c.connected) ? -c.in.y : 0;
        const k = Math.min(1, dt * (isHockey ? 9 : 20));
        c.vx += (ix * sp - c.vx) * k;
        c.vz += (iz * sp - c.vz) * k;
      }
      c.x = clamp(c.x + c.vx * dt, -11.8, 11.8);
      c.z = clamp(c.z + c.vz * dt, -7.8, 7.8);
      if (isVolley) {
        if (c.team === 0) c.x = Math.min(-0.85, c.x);
        else c.x = Math.max(0.85, c.x);
      }
      if (Math.hypot(c.vx, c.vz) > 0.3) c.h = Math.atan2(c.vx, c.vz);
    }

    const b = this.ball;
    if (!b) return;
    const drag = isHockey ? 0.992 : isVolley ? 0.995 : 0.975;
    b.vx *= Math.pow(drag, dt * 60);
    b.vz *= Math.pow(drag, dt * 60);
    b.x += b.vx * dt;
    b.z += b.vz * dt;

    if (isVolley) {
      b.vy -= 14.5 * dt;
      b.y += b.vy * dt;
      // 네트 충돌 (x=0, y<2.3)
      if (Math.abs(b.x) < 0.45 && b.y < 2.3) {
        b.vx = -b.vx * 0.7;
        b.x = Math.sign(b.x || 1) * 0.46;
      }
      if (b.y <= 0.45) {
        // 바닥에 닿으면 상대 팀 득점!
        const winnerTeam = b.x < 0 ? 1 : 0;
        this.scoreTeamGoal(winnerTeam);
        this.resetBall(3.4);
        return;
      }
    }

    // 플레이어와 공 충돌
    for (const c of this.cards) {
      const dx = b.x - c.x, dz = b.z - c.z, d = Math.hypot(dx, dz);
      if (d < 1.15 && (!isVolley || b.y < 2.6)) {
        const nx = dx / (d || 1), nz = dz / (d || 1);
        b.vx = nx * (isHockey ? 11 : 8.5) + c.vx * 0.6;
        b.vz = nz * (isHockey ? 11 : 8.5) + c.vz * 0.6;
        if (isVolley) b.vy = Math.max(b.vy, 7.8);
        b.lastTouch = c.clientId;
        this.emit({ type: 'fx', fx: 'kick', player: c.clientId, x: r2(b.x), z: r2(b.z) });
      }
    }

    // 벽 반사 & 골대 체크
    if (Math.abs(b.z) > 7.8) { b.z = Math.sign(b.z) * 7.8; b.vz = -b.vz * 0.85; }
    if (!isVolley && Math.abs(b.x) > 12.1) {
      if (Math.abs(b.z) < 2.6) {
        const winnerTeam = b.x > 0 ? 0 : 1;
        this.scoreTeamGoal(winnerTeam);
        this.resetBall(0.45);
        return;
      }
      b.x = Math.sign(b.x) * 12.1;
      b.vx = -b.vx * 0.85;
    } else if (isVolley && Math.abs(b.x) > 11.8) {
      b.x = Math.sign(b.x) * 11.8;
      b.vx = -b.vx * 0.85;
    }
  }

  scoreTeamGoal(team) {
    const pts = this.fever ? 2 : 1;
    this.teamScore[team] += pts;
    for (const c of this.cards) {
      if (c.team === team) c.score = this.teamScore[team];
    }
    this.emit({ type: 'fx', fx: 'goal', team, pts, score: [...this.teamScore] });
    const winScore = this.cfg.winScore || 7;
    if (this.teamScore[team] >= winScore) {
      const label = team === 0 ? '🔵 블루 팀' : '🔴 레드 팀';
      this.finish(`🏆 ${label} ${this.teamScore[0]} : ${this.teamScore[1]} 승리!`);
    }
  }

  tickGolf(dt) {
    let allDone = true;
    for (const c of this.cards) {
      if (c.holeDone) continue;
      allDone = false;
      const sp = Math.hypot(c.vx, c.vz);
      if (sp < 0.25) {
        c.vx = 0; c.vz = 0;
        if (Math.hypot(c.in.x, c.in.y) > 0.15) c.h = Math.atan2(c.in.x, -c.in.y);
      } else {
        c.x += c.vx * dt;
        c.z += c.vz * dt;
        const drag = Math.pow(0.965, dt * 60);
        c.vx *= drag; c.vz *= drag;
        if (Math.abs(c.x) > 11.5) { c.x = Math.sign(c.x) * 11.5; c.vx = -c.vx * 0.8; }
        if (Math.abs(c.z) > 11.5) { c.z = Math.sign(c.z) * 11.5; c.vz = -c.vz * 0.8; }
        for (const o of this.obstacles) {
          const dx = c.x - o.x, dz = c.z - o.z, d = Math.hypot(dx, dz) || 1;
          if (d < o.r + 0.45) {
            const nx = dx / d, nz = dz / d;
            c.x = o.x + nx * (o.r + 0.46);
            c.z = o.z + nz * (o.r + 0.46);
            const dot = c.vx * nx + c.vz * nz;
            if (dot < 0) { c.vx -= 1.8 * dot * nx; c.vz -= 1.8 * dot * nz; }
          }
        }
      }
      // 홀인 체크
      if (Math.hypot(c.x - this.holePos.x, c.z - this.holePos.z) < 0.85 && Math.hypot(c.vx, c.vz) < 7.5) {
        c.holeDone = true;
        c.vx = 0; c.vz = 0;
        c.score += Math.max(1, 12 - c.strokes);
        this.emit({ type: 'fx', fx: 'goal', player: c.clientId, hole: this.hole });
      }
    }
    if (allDone && this.cards.length) {
      if (this.hole < 3) this.setupGolfHole(this.hole + 1);
      else {
        const best = this.ranked()[0];
        this.finish(`⛳ 3홀 완료! 우승: ${best ? best.name : ''} (${best ? best.score : 0}점)`);
      }
    }
  }

  tickSumo(dt, now) {
    this.ringRadius = Math.max(5.5, 8.4 - ((now - this.startedAt) / 1000) * 0.025);
    for (const c of this.cards) {
      if (!c.alive) {
        if ((c.bot || c.connected) && now >= c.respawnAt) {
          c.alive = true;
          c.x = (this.random() - 0.5) * 3; c.z = (this.random() - 0.5) * 3;
          c.vx = 0; c.vz = 0;
        }
        continue;
      }
      const ix = (c.bot || c.connected) ? c.in.x : 0;
      const iz = (c.bot || c.connected) ? -c.in.y : 0;
      c.vx += ix * 18 * dt;
      c.vz += iz * 18 * dt;
      c.vx *= Math.pow(0.92, dt * 60);
      c.vz *= Math.pow(0.92, dt * 60);
      c.x += c.vx * dt;
      c.z += c.vz * dt;
      if (Math.hypot(ix, iz) > 0.2) c.h = Math.atan2(ix, iz);
    }

    // 서로 몸통 충돌
    for (let i = 0; i < this.cards.length; i++) {
      for (let j = i + 1; j < this.cards.length; j++) {
        const a = this.cards[i], b = this.cards[j];
        if (!a.alive || !b.alive) continue;
        const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz) || 0.01;
        if (d < 1.35) {
          const nx = dx / d, nz = dz / d;
          const overlap = (1.35 - d) * 0.5;
          a.x -= nx * overlap; a.z -= nz * overlap;
          b.x += nx * overlap; b.z += nz * overlap;
          a.vx -= nx * 3.5; a.vz -= nz * 3.5;
          b.vx += nx * 3.5; b.vz += nz * 3.5;
          a.lastHitBy = b.clientId;
          b.lastHitBy = a.clientId;
        }
      }
    }

    // 링아웃 체크
    for (const c of this.cards) {
      if (!c.alive) continue;
      if (Math.hypot(c.x, c.z) > this.ringRadius) {
        c.alive = false;
        c.respawnAt = now + 2200;
        const killer = this.cards.find((o) => o.clientId === c.lastHitBy && o !== c);
        if (killer) killer.score += 3;
        this.emit({ type: 'fx', fx: 'fall', player: c.clientId, by: killer ? killer.clientId : null, x: r2(c.x), z: r2(c.z) });
        if (killer && killer.score >= (this.cfg.winScore || 15)) {
          this.finish(`🥊 ${killer.name} 스모 천하장사 우승!`);
          return;
        }
      }
    }
  }

  onTimeUp() {
    if (this.cfg.mode === 'ball') {
      const [b, r] = this.teamScore;
      const msg = b > r ? `🔵 블루 팀 ${b}:${r} 승리!` : r > b ? `🔴 레드 팀 ${b}:${r} 승리!` : `🤝 ${b}:${r} 무승부!`;
      return this.finish(msg);
    }
    const best = this.ranked()[0];
    this.finish(best ? `🏆 우승: ${best.name} (${this.scoreText(best)})` : '경기 종료!');
  }

  prompt(c) {
    const m = this.cfg.mode;
    if (m === 'racing') return { prompt: `🏎️ ${c.lap + 1}/${this.cfg.laps || 3}바퀴 · A 부스트 / B 미사일`, hot: false };
    if (m === 'ball') return { prompt: `${c.team === 0 ? '🔵 블루' : '🔴 레드'} ${this.teamScore[0]}:${this.teamScore[1]} · A 슛 / B 대시`, hot: false };
    if (m === 'golf') return { prompt: c.holeDone ? '⛳ 홀인 완료! 대기 중…' : `⛳ ${this.hole}/3홀 (${c.strokes}타) · 조준 후 A 퍼팅`, hot: false };
    return { prompt: c.alive ? `🥊 링 위에서 밀어내세요! (A 박치기 / B 충격파)` : '💫 링아웃! 곧 복귀…', hot: !c.alive };
  }

  scoreText(c) {
    if (this.cfg.mode === 'racing') return `${c.lap}바퀴`;
    if (this.cfg.mode === 'golf') return `${c.score}점`;
    return `${c.score}점`;
  }

  rankValue(c) {
    if (this.cfg.mode === 'racing') return c.progress * 1000 + c.score;
    return c.score;
  }

  playerExtra(c) {
    const now = this.now();
    return {
      x: r2(c.x), y: r2(c.y), z: r2(c.z), h: r2(c.h),
      team: c.team, alive: c.alive, lap: c.lap, holeDone: c.holeDone,
      boost: now < c.boostUntil, stun: now < c.stunUntil, giant: now < c.giantUntil,
      coolA: Math.max(0, c.readyA - now) / 1800,
      coolB: Math.max(0, c.readyB - now) / 2400,
    };
  }

  snapshotExtra() {
    return {
      genreMode: this.cfg.mode,
      genreSub: this.cfg.sub || null,
      fever: this.fever,
      ball: this.ball ? { x: r2(this.ball.x), y: r2(this.ball.y), z: r2(this.ball.z) } : null,
      teamScore: this.teamScore,
      hole: this.hole,
      holePos: this.holePos,
      obstacles: this.obstacles,
      pads: this.pads,
      pickups: this.pickups,
      shots: this.shots.map((s) => ({ id: s.id, x: r2(s.x), z: r2(s.z) })),
      ringRadius: r2(this.ringRadius),
    };
  }
}

function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
function r2(v) { return Math.round(v * 100) / 100; }

module.exports = { SportsGame };
