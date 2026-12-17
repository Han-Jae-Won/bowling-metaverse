'use strict';
/*
 * 3장(Chapter 1~3) 스토리 액션·어드벤처 공통 엔진 (PartyGame 상속)
 *  - 협동/경쟁 1~12명 지원 (1인 시작 시 NPC 동료 자동 투입)
 *  - 챕터별 목표: defeat(적 처치) | collect(수집/해킹/봉인) | boss(보스 토벌) | escape(탈출 지점 도달)
 *  - A/B 고유 스킬, 투사체, 위험 지대(낙석/레이저), 스토리 나레이션 배너, 보스 체력바.
 */
const { PartyGame } = require('./base');

const BOUNDS = 13.5;

class StoryGame extends PartyGame {
  static get tickMs() { return 33; }

  get cfg() { return this.constructor.STORY; }

  resetCard(c) {
    c.x = 0; c.z = 7; c.h = Math.PI; c.vx = 0; c.vz = 0;
    c.in = { x: 0, y: 0 };
    c.hp = 5; c.maxHp = 5; c.alive = true;
    c.respawnAt = 0; c.invUntil = 0;
    c.dashUntil = 0; c.jumpUntil = 0;
    c.readyA = 0; c.readyB = 0;
    c.kills = 0; c.collected = 0;
  }

  resetGame() {
    this.chapter = 1;
    this.progress = 0;
    this.enemies = [];   // [{ id, kind, x, z, h, hp, maxHp, r, speed, shootAt, boss }]
    this.items = [];     // [{ id, kind, x, z, flee }]
    this.shots = [];     // [{ id, o, enemy, x, z, vx, vz, r, dmg, until }]
    this.hazards = [];   // [{ id, kind:'meteor'|'laser'|'smoke', x, z, r, at, until, angle }]
    this.exitZone = null;// { x, z, r }
    this.seq = 0;
    this.nextSpawn = 0;
    this.nextHazard = 0;
    this.lastTick = null;
    this.storyBanner = '';
    this.storyTitle = '';
  }

  onStart(now) {
    const cfg = this.cfg;
    if (this.cards.length === 1 && cfg.allyName) {
      this.addBot(cfg.allyName);
    }
    this.cards.forEach((c, i) => {
      const n = this.cards.length;
      c.x = (i - (n - 1) / 2) * 1.8;
      c.z = 8.5;
      c.h = Math.PI;
      c.hp = cfg.hp || 5;
      c.maxHp = cfg.hp || 5;
      c.alive = true;
      c.invUntil = now + 1500;
    });
    this.lastTick = now;
    this.endsAt = now + (cfg.durationMs || 180000);
    this.startChapter(1, now);
  }

  onLateJoin(c) {
    c.x = 0; c.z = 8; c.alive = true;
    c.hp = this.cfg.hp || 5; c.maxHp = c.hp;
    c.invUntil = this.now() + 2000;
  }

  onLeave(c) { c.alive = false; }

  chapterCfg() { return this.cfg.chapters[this.chapter - 1]; }

  startChapter(num, now) {
    this.chapter = num;
    this.progress = 0;
    this.enemies = [];
    this.items = [];
    this.shots = [];
    this.hazards = [];
    this.exitZone = null;

    // 살아있는 플레이어 체력 회복
    for (const c of this.cards) {
      if (c.alive) c.hp = Math.min(c.maxHp, c.hp + 2);
      else { c.alive = true; c.hp = c.maxHp; c.x = 0; c.z = 8; }
      c.invUntil = now + 1800;
    }

    const ch = this.chapterCfg();
    this.storyTitle = `제${num}장 · ${ch.title}`;
    this.storyBanner = ch.story;

    if (ch.type === 'collect') {
      const count = ch.goal + 2;
      for (let i = 0; i < count; i++) this.spawnItem(ch.fleeItems);
      for (let i = 0; i < (ch.enemies || 3); i++) this.spawnEnemy(ch.enemyKind || 'grunt', now);
    } else if (ch.type === 'defeat') {
      for (let i = 0; i < Math.min(ch.goal, ch.maxEnemies || 5); i++) this.spawnEnemy(ch.enemyKind || 'grunt', now);
    } else if (ch.type === 'escape') {
      this.exitZone = { x: 0, z: -9.5, r: 2.3 };
      for (const c of this.cards) { c.z = 9.5; }
      for (let i = 0; i < (ch.enemies || 4); i++) this.spawnEnemy(ch.enemyKind || 'grunt', now);
    } else if (ch.type === 'boss') {
      const scale = Math.max(1, this.cards.length * 0.75);
      const hp = Math.round((ch.bossHp || 24) * scale);
      this.enemies.push({
        id: ++this.seq, kind: ch.bossKind || 'boss', boss: true,
        x: 0, z: -6.5, h: 0, hp, maxHp: hp, r: 1.55,
        speed: ch.bossSpeed || 2.3, shootAt: now + 1500, phase: 0,
      });
      for (let i = 0; i < 2; i++) this.spawnEnemy(ch.enemyKind || 'grunt', now);
    }

    this.nextSpawn = now + 2200;
    this.nextHazard = now + 1600;
    this.emit({ type: 'fx', fx: 'story', chapter: num, title: this.storyTitle, story: ch.story, goalText: ch.goalText });
    this.dirty = true;
  }

  spawnItem(flee = false) {
    const a = this.random() * Math.PI * 2;
    const d = 2.5 + this.random() * 8.2;
    this.items.push({
      id: ++this.seq, kind: this.chapterCfg().itemKind || 'relic',
      x: r2(Math.cos(a) * d), z: r2(Math.sin(a) * d * 0.85 - 1),
      flee: !!flee,
    });
  }

  spawnEnemy(kind, now) {
    const side = this.random() * Math.PI * 2;
    const dist = 10.5 + this.random() * 2;
    const ch = this.chapterCfg();
    const shooter = kind === 'shooter' || kind === 'turret' || kind === 'drone' || kind === 'ship';
    const hp = kind === 'heavy' ? 4 : shooter ? 2 : 2;
    this.enemies.push({
      id: ++this.seq, kind, boss: false,
      x: clamp(Math.cos(side) * dist, -BOUNDS + 1, BOUNDS - 1),
      z: clamp(Math.sin(side) * dist * 0.85, -BOUNDS + 1, BOUNDS - 1),
      h: 0, hp, maxHp: hp, r: kind === 'heavy' ? 0.65 : 0.48,
      speed: ch.enemySpeed || (kind === 'heavy' ? 2.1 : 3.0),
      shooter, shootAt: now + 1200 + Math.floor(this.random() * 1400),
      stunUntil: 0,
    });
  }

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
    const cd = cfg.cdA || 420;
    if (now < c.readyA) return;
    c.readyA = now + cd;
    const mode = cfg.abilityA || 'shoot';
    const dx = Math.sin(c.h), dz = Math.cos(c.h);

    if (mode === 'melee') {
      this.emit({ type: 'fx', fx: 'slash', player: c.clientId, x: r2(c.x + dx * 1.1), z: r2(c.z + dz * 1.1), h: r2(c.h) });
      for (const e of this.enemies) {
        const ex = e.x - c.x, ez = e.z - c.z, d = Math.hypot(ex, ez);
        if (d > 2.6 + e.r) continue;
        const dot = (ex * dx + ez * dz) / Math.max(d, 0.01);
        if (d < 1.2 || dot > 0.25) {
          this.damageEnemy(e, 2, c, now);
          if (!e.boss) { e.x = clamp(e.x + dx * 0.9, -BOUNDS, BOUNDS); e.z = clamp(e.z + dz * 0.9, -BOUNDS, BOUNDS); }
        }
      }
    } else if (mode === 'smoke') {
      const sx = clamp(c.x + dx * 1.8, -BOUNDS, BOUNDS), sz = clamp(c.z + dz * 1.8, -BOUNDS, BOUNDS);
      this.hazards.push({ id: ++this.seq, kind: 'smoke', x: sx, z: sz, r: 3.2, at: now, until: now + 3200 });
      for (const e of this.enemies) {
        if (Math.hypot(e.x - sx, e.z - sz) < 3.4) { e.stunUntil = now + 2600; this.damageEnemy(e, 1, c, now); }
      }
      this.emit({ type: 'fx', fx: 'smoke', player: c.clientId, x: r2(sx), z: r2(sz) });
    } else if (mode === 'jump') {
      c.jumpUntil = now + 450;
      c.invUntil = Math.max(c.invUntil, now + 480);
      c.vx = dx * 8.2; c.vz = dz * 8.2;
      this.emit({ type: 'fx', fx: 'jump', player: c.clientId, x: r2(c.x), z: r2(c.z) });
    } else {
      // shoot / spread / broadside
      const angles = mode === 'spread' ? [-0.22, 0, 0.22] : mode === 'twin' ? [-0.1, 0.1] : [0];
      const sp = cfg.shotSpeed || 16;
      for (const da of angles) {
        const a = c.h + da;
        this.shots.push({
          id: ++this.seq, o: c.clientId, enemy: false,
          x: c.x + Math.sin(a) * 0.65, z: c.z + Math.cos(a) * 0.65,
          vx: Math.sin(a) * sp, vz: Math.cos(a) * sp,
          r: 0.24, dmg: mode === 'spread' ? 1 : 2, until: now + 1200,
        });
      }
      this.emit({ type: 'fx', fx: 'shoot', player: c.clientId, x: r2(c.x), z: r2(c.z), h: r2(c.h) });
    }
    this.dirty = true;
  }

  useB(c, now) {
    const cfg = this.cfg;
    const cd = cfg.cdB || 2400;
    if (now < c.readyB) return;
    c.readyB = now + cd;
    const mode = cfg.abilityB || 'dash';

    if (mode === 'emp' || mode === 'bomb') {
      // 적 탄막 제거 + 광역 폭발
      this.shots = this.shots.filter((s) => !s.enemy || Math.hypot(s.x - c.x, s.z - c.z) > 5.5);
      for (const e of this.enemies) {
        if (Math.hypot(e.x - c.x, e.z - c.z) < 4.8 + e.r) {
          this.damageEnemy(e, 3, c, now);
          e.stunUntil = now + 1200;
        }
      }
      this.emit({ type: 'fx', fx: 'blast', player: c.clientId, x: r2(c.x), z: r2(c.z) });
    } else {
      // dash (무적 돌진 + 충격파)
      c.dashUntil = now + 380;
      c.invUntil = Math.max(c.invUntil, now + 520);
      const dx = Math.sin(c.h), dz = Math.cos(c.h);
      c.vx = dx * 10.5; c.vz = dz * 10.5;
      for (const e of this.enemies) {
        if (Math.hypot(e.x - c.x, e.z - c.z) < 2.6 + e.r) {
          e.stunUntil = now + 1400;
          this.damageEnemy(e, 1, c, now);
        }
      }
      this.emit({ type: 'fx', fx: 'dash', player: c.clientId, x: r2(c.x), z: r2(c.z) });
    }
    this.dirty = true;
  }

  damageEnemy(e, dmg, byCard, now) {
    if (e.hp <= 0) return;
    e.hp -= dmg;
    this.emit({ type: 'fx', fx: 'hit', x: r2(e.x), z: r2(e.z), boss: !!e.boss });
    if (e.hp > 0) return;
    if (byCard) {
      byCard.kills++;
      byCard.score += e.boss ? 20 : 3;
    }
    this.emit({ type: 'fx', fx: 'enemyDie', x: r2(e.x), z: r2(e.z), boss: !!e.boss, by: byCard ? byCard.clientId : null });
    const ch = this.chapterCfg();
    if (ch.type === 'defeat') this.progress++;
    else if (ch.type === 'boss' && e.boss) this.progress = 1;
  }

  damagePlayer(c, dmg, now) {
    if (!c.alive || now < c.invUntil) return;
    c.hp -= dmg;
    c.invUntil = now + 900;
    this.emit({ type: 'fx', fx: 'hurt', player: c.clientId, x: r2(c.x), z: r2(c.z) });
    if (c.hp <= 0) {
      c.alive = false;
      c.respawnAt = now + 2800;
      this.emit({ type: 'fx', fx: 'playerDown', player: c.clientId, name: c.name, x: r2(c.x), z: r2(c.z) });
    }
  }

  stepBots(now) {
    const ch = this.chapterCfg();
    for (const c of this.cards) {
      if (!c.bot || !c.alive) continue;
      let goal = null;
      if (ch.type === 'escape' && this.exitZone) goal = this.exitZone;
      else if (ch.type === 'collect' && this.items.length) {
        goal = this.items.reduce((a, b) => (Math.hypot(b.x - c.x, b.z - c.z) < Math.hypot(a.x - c.x, a.z - c.z) ? b : a));
      } else if (this.enemies.length) {
        goal = this.enemies.reduce((a, b) => (Math.hypot(b.x - c.x, b.z - c.z) < Math.hypot(a.x - c.x, a.z - c.z) ? b : a));
      }
      if (!goal) { c.in = { x: 0, y: 0 }; continue; }
      const dx = goal.x - c.x, dz = goal.z - c.z, d = Math.hypot(dx, dz) || 1;
      const keepDist = (ch.type === 'defeat' || ch.type === 'boss') && this.cfg.abilityA !== 'melee' ? 4.5 : 0.5;
      if (d > keepDist) c.in = { x: dx / d, y: -(dz / d) };
      else c.in = { x: -dz / d, y: dx / d };
      c.h = Math.atan2(dx, dz);
      if (this.enemies.length) {
        const ne = this.enemies[0];
        const ed = Math.hypot(ne.x - c.x, ne.z - c.z);
        if (ed < (this.cfg.abilityA === 'melee' ? 2.8 : 9.5) && now >= c.readyA) {
          c.h = Math.atan2(ne.x - c.x, ne.z - c.z);
          this.useA(c, now);
        }
        if (ed < 3.2 && now >= c.readyB) this.useB(c, now);
      }
    }
  }

  onTick(now) {
    const dt = Math.min(0.1, (now - (this.lastTick || now)) / 1000);
    this.lastTick = now;
    if (dt <= 0) return;

    const ch = this.chapterCfg();
    const speed = this.cfg.speed || 5.2;

    // 부활
    for (const c of this.cards) {
      if (!c.alive && (c.bot || c.connected) && now >= c.respawnAt) {
        c.alive = true; c.hp = c.maxHp; c.x = 0; c.z = 8; c.invUntil = now + 2000;
        this.emit({ type: 'fx', fx: 'spawn', player: c.clientId, x: c.x, z: c.z });
      }
    }

    this.stepBots(now);

    // 플레이어 이동
    for (const c of this.cards) {
      if (!c.alive) continue;
      if (now >= c.dashUntil && now >= c.jumpUntil) {
        const ix = (c.bot || c.connected) ? c.in.x : 0;
        const iz = (c.bot || c.connected) ? -c.in.y : 0;
        const wantVx = ix * speed, wantVz = iz * speed;
        const k = Math.min(1, dt * 22);
        c.vx += (wantVx - c.vx) * k;
        c.vz += (wantVz - c.vz) * k;
      }
      c.x = clamp(c.x + c.vx * dt, -BOUNDS, BOUNDS);
      c.z = clamp(c.z + c.vz * dt, -BOUNDS, BOUNDS);
      if (Math.hypot(c.vx, c.vz) > 0.35) c.h = Math.atan2(c.vx, c.vz);
    }

    // 아이템 이동(도망치는 마도서 등) & 수집
    const livePlayers = this.cards.filter((c) => c.alive);
    for (let i = this.items.length - 1; i >= 0; i--) {
      const it = this.items[i];
      if (it.flee && livePlayers.length) {
        const near = livePlayers.reduce((a, b) => (Math.hypot(b.x - it.x, b.z - it.z) < Math.hypot(a.x - it.x, a.z - it.z) ? b : a));
        const dx = it.x - near.x, dz = it.z - near.z, d = Math.hypot(dx, dz);
        if (d < 4.5 && d > 0.01) {
          it.x = clamp(it.x + (dx / d) * 2.5 * dt, -BOUNDS + 1.5, BOUNDS - 1.5);
          it.z = clamp(it.z + (dz / d) * 2.5 * dt, -BOUNDS + 1.5, BOUNDS - 1.5);
        }
      }
      const picker = livePlayers.find((c) => Math.hypot(c.x - it.x, c.z - it.z) < 1.05);
      if (picker) {
        this.items.splice(i, 1);
        picker.collected++;
        picker.score += 5;
        if (ch.type === 'collect') this.progress++;
        this.emit({ type: 'fx', fx: 'collect', player: picker.clientId, x: r2(it.x), z: r2(it.z) });
      }
    }

    // 탈출 지점 도달 체크
    if (ch.type === 'escape' && this.exitZone) {
      for (const c of livePlayers) {
        if (!c.bot && Math.hypot(c.x - this.exitZone.x, c.z - this.exitZone.z) < this.exitZone.r) {
          c.score += 15;
          this.progress = 1;
          break;
        }
      }
    }

    // 적 AI & 보스 패턴
    for (const e of this.enemies) {
      if (e.hp <= 0 || now < (e.stunUntil || 0)) continue;
      if (!livePlayers.length) continue;
      const target = livePlayers.reduce((a, b) => (Math.hypot(b.x - e.x, b.z - e.z) < Math.hypot(a.x - e.x, a.z - e.z) ? b : a));
      const dx = target.x - e.x, dz = target.z - e.z, d = Math.hypot(dx, dz) || 1;
      e.h = Math.atan2(dx, dz);
      const wantDist = e.boss ? 5.2 : e.shooter ? 5.5 : 0.4;
      if (d > wantDist) {
        e.x = clamp(e.x + (dx / d) * e.speed * dt, -BOUNDS + 0.8, BOUNDS - 0.8);
        e.z = clamp(e.z + (dz / d) * e.speed * dt, -BOUNDS + 0.8, BOUNDS - 0.8);
      }
      // 접촉 피해
      if (d < e.r + 0.55) this.damagePlayer(target, 1, now);

      // 원거리 사격 & 보스 탄막
      if ((e.boss || e.shooter) && now >= e.shootAt) {
        if (e.boss) {
          e.shootAt = now + 1500;
          e.phase = (e.phase + 1) % 3;
          const rays = e.phase === 0 ? 8 : 5;
          const base = e.phase === 0 ? 0 : e.h - 0.5;
          const span = e.phase === 0 ? Math.PI * 2 : 1.0;
          for (let k = 0; k < rays; k++) {
            const a = base + (span / Math.max(1, rays - (e.phase === 0 ? 0 : 1))) * k;
            this.shots.push({
              id: ++this.seq, o: null, enemy: true,
              x: e.x + Math.sin(a) * e.r, z: e.z + Math.cos(a) * e.r,
              vx: Math.sin(a) * 7.8, vz: Math.cos(a) * 7.8, r: 0.3, dmg: 1, until: now + 2600,
            });
          }
          this.emit({ type: 'fx', fx: 'bossCast', x: r2(e.x), z: r2(e.z) });
        } else {
          e.shootAt = now + 2100;
          this.shots.push({
            id: ++this.seq, o: null, enemy: true,
            x: e.x + (dx / d) * 0.6, z: e.z + (dz / d) * 0.6,
            vx: (dx / d) * 7.2, vz: (dz / d) * 7.2, r: 0.24, dmg: 1, until: now + 2200,
          });
        }
      }
    }
    this.enemies = this.enemies.filter((e) => e.hp > 0);

    // 투사체 업데이트
    for (let i = this.shots.length - 1; i >= 0; i--) {
      const s = this.shots[i];
      s.x += s.vx * dt; s.z += s.vz * dt;
      if (now >= s.until || Math.abs(s.x) > BOUNDS + 1 || Math.abs(s.z) > BOUNDS + 1) {
        this.shots.splice(i, 1);
        continue;
      }
      if (s.enemy) {
        const hitP = livePlayers.find((c) => Math.hypot(c.x - s.x, c.z - s.z) < s.r + 0.45);
        if (hitP) { this.damagePlayer(hitP, s.dmg, now); this.shots.splice(i, 1); }
      } else {
        const hitE = this.enemies.find((e) => Math.hypot(e.x - s.x, e.z - s.z) < e.r + s.r);
        if (hitE) {
          const shooter = this.cards.find((c) => c.clientId === s.o);
          this.damageEnemy(hitE, s.dmg, shooter, now);
          this.shots.splice(i, 1);
        }
      }
    }
    this.enemies = this.enemies.filter((e) => e.hp > 0);

    // 위험 지대 (낙석/용암탄/레이저)
    if (ch.hazard && now >= this.nextHazard) {
      this.nextHazard = now + (ch.hazardMs || 1500);
      const t = livePlayers.length ? livePlayers[Math.floor(this.random() * livePlayers.length)] : { x: 0, z: 0 };
      const hx = clamp(t.x + (this.random() - 0.5) * 5, -BOUNDS + 1.5, BOUNDS - 1.5);
      const hz = clamp(t.z + (this.random() - 0.5) * 5, -BOUNDS + 1.5, BOUNDS - 1.5);
      this.hazards.push({ id: ++this.seq, kind: ch.hazard, x: r2(hx), z: r2(hz), r: 1.7, at: now + 950, until: now + 1500, hit: false });
    }
    for (let i = this.hazards.length - 1; i >= 0; i--) {
      const hz = this.hazards[i];
      if (now >= hz.until) { this.hazards.splice(i, 1); continue; }
      if (hz.kind !== 'smoke' && !hz.hit && now >= hz.at) {
        hz.hit = true;
        this.emit({ type: 'fx', fx: 'blast', x: hz.x, z: hz.z });
        for (const c of livePlayers) {
          if (Math.hypot(c.x - hz.x, c.z - hz.z) < hz.r) this.damagePlayer(c, 1, now);
        }
      }
    }

    // 추가 적 스폰
    if (now >= this.nextSpawn) {
      this.nextSpawn = now + (ch.spawnMs || 2400);
      const cap = ch.maxEnemies || 5;
      if (this.enemies.filter((e) => !e.boss).length < cap && (ch.type !== 'boss' || this.enemies.some((e) => e.boss))) {
        this.spawnEnemy(ch.enemyKind || 'grunt', now);
      }
      if (ch.type === 'collect' && this.items.length < 3) this.spawnItem(ch.fleeItems);
    }

    // 챕터 클리어 체크
    const goal = ch.type === 'boss' || ch.type === 'escape' ? 1 : (ch.goal || 6);
    if (this.progress >= goal) {
      if (this.chapter < this.cfg.chapters.length) {
        this.emit({ type: 'fx', fx: 'chapterClear', chapter: this.chapter });
        this.startChapter(this.chapter + 1, now);
      } else {
        for (const c of this.cards) c.score += 10;
        const best = this.ranked()[0];
        this.finish(`🏆 ${this.cfg.epilogue} (MVP: ${best ? best.name : ''})`);
      }
    }
    this.dirty = true;
  }

  onTimeUp() {
    const best = this.ranked()[0];
    this.finish(best ? `⏰ 시간 종료! MVP ${best.name} (${best.score}점)` : '시간 종료!');
  }

  prompt(c) {
    const ch = this.chapterCfg();
    if (!c.alive) return { prompt: '💫 쓰러졌어요! 잠시 후 부활합니다…', hot: false };
    if (c.hp <= 1) return { prompt: `❤️ 체력 위험! (${this.storyTitle})`, hot: true };
    return { prompt: `📖 ${this.storyTitle} · ${ch.goalText}`, hot: false };
  }

  scoreText(c) { return `${c.score}점`; }
  rankValue(c) { return c.score * 100 + c.kills * 10 + c.collected; }

  playerExtra(c) {
    const now = this.now();
    return {
      x: r2(c.x), z: r2(c.z), h: r2(c.h),
      hp: c.hp, maxHp: c.maxHp, alive: c.alive,
      inv: now < c.invUntil, dash: now < c.dashUntil, jump: now < c.jumpUntil,
      kills: c.kills, collected: c.collected,
      coolA: Math.max(0, c.readyA - now) / (this.cfg.cdA || 420),
      coolB: Math.max(0, c.readyB - now) / (this.cfg.cdB || 2400),
    };
  }

  snapshotExtra() {
    const ch = this.chapterCfg();
    const goal = ch.type === 'boss' || ch.type === 'escape' ? 1 : (ch.goal || 6);
    const boss = this.enemies.find((e) => e.boss);
    return {
      chapter: this.chapter,
      totalChapters: this.cfg.chapters.length,
      storyTitle: this.storyTitle,
      storyBanner: this.storyBanner,
      goalText: ch.goalText,
      progress: this.progress,
      goal,
      boss: boss ? { name: ch.bossName || '보스', hp: boss.hp, maxHp: boss.maxHp } : null,
      exitZone: this.exitZone,
      enemies: this.enemies.map((e) => ({ id: e.id, kind: e.kind, boss: !!e.boss, x: r2(e.x), z: r2(e.z), h: r2(e.h), hp: e.hp, maxHp: e.maxHp, r: e.r })),
      items: this.items,
      shots: this.shots.map((s) => ({ id: s.id, enemy: s.enemy, x: r2(s.x), z: r2(s.z) })),
      hazards: this.hazards.map((hz) => ({ id: hz.id, kind: hz.kind, x: hz.x, z: hz.z, r: hz.r, active: this.now() >= hz.at })),
    };
  }
}

function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
function r2(v) { return Math.round(v * 100) / 100; }

module.exports = { StoryGame, BOUNDS };
