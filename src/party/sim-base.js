'use strict';
/*
 * 리듬 · 요리 · 낚시 · 농장 · 드론 택배 시뮬레이션 3D 엔진 (PartyGame 상속)
 *  - mode: 'rhythm' | 'cooking' | 'fishing' | 'farm' | 'delivery'
 */
const { PartyGame } = require('./base');

class SimGame extends PartyGame {
  static get tickMs() { return 33; }
  get cfg() { return this.constructor.GENRE; }

  resetCard(c) {
    c.x = 0; c.z = 5; c.h = Math.PI;
    c.vx = 0; c.vz = 0;
    c.in = { x: 0, y: 0 };
    c.carrying = null; // cooking/delivery item
    c.combo = 0;
    c.fishState = 'idle'; // idle | cast | bite
    c.fishAt = 0; c.fishX = 0; c.fishZ = 0; c.fishTension = 0;
    c.boostUntil = 0;
    c.readyA = 0; c.readyB = 0;
  }

  resetGame() {
    this.lastTick = null;
    this.notes = [];      // rhythm: { id, lane(0..3), z, gold, hitBy:[] }
    this.stations = [];   // cooking/delivery stations
    this.plots = [];      // farm plots: { id, x, z, stage(0..3), timer, owner }
    this.fishPool = [];   // fishing: visible swimming fish shadows { id, x, z, vx, rare }
    this.fever = false;
    this.nextSpawn = 0;
    this.seq = 0;
  }

  onStart(now) {
    const cfg = this.cfg;
    const minBots = cfg.minPlayers || 2;
    const botNames = cfg.botNames || ['🤖 셰프봇', '🤖 프로봇'];
    let bi = 0;
    while (this.cards.length < minBots) {
      this.addBot(botNames[bi % botNames.length]);
      bi++;
    }
    this.lastTick = now;
    this.endsAt = now + (cfg.durationMs || 105000);
    this.setupMode(now);
  }

  setupMode(now) {
    const mode = this.cfg.mode;
    const n = this.cards.length;
    if (mode === 'rhythm') {
      this.cards.forEach((c, i) => {
        c.x = -4.5 + (i % 4) * 3;
        c.z = 7.5;
        c.h = Math.PI;
      });
      this.nextSpawn = now + 500;
    } else if (mode === 'cooking') {
      this.stations = [
        { id: 'ing1', kind: 'ingredient', label: '🍅', x: -8, z: -5 },
        { id: 'ing2', kind: 'ingredient', label: '🥩', x: -8, z: 2 },
        { id: 'stove1', kind: 'stove', label: '🔥', x: 0, z: -6, item: null, doneAt: 0 },
        { id: 'stove2', kind: 'stove', label: '🔥', x: 0, z: 3, item: null, doneAt: 0 },
        { id: 'serve', kind: 'serve', label: '🛎️', x: 8.5, z: -1.5 },
      ];
      this.cards.forEach((c, i) => { c.x = -2 + (i % 3) * 2; c.z = 6; });
    } else if (mode === 'fishing') {
      this.fishPool = [];
      for (let i = 0; i < 6; i++) {
        this.fishPool.push({
          id: ++this.seq, x: -9 + i * 3.6, z: -2 - (i % 3) * 2.4,
          vx: (i % 2 ? 1 : -1) * (1.4 + (i % 3) * 0.45), rare: i === 0 || i === 4,
        });
      }
      this.cards.forEach((c, i) => {
        c.x = (i - (n - 1) / 2) * 3.0;
        c.z = 6.5;
        c.h = Math.PI;
        c.fishState = 'idle';
      });
    } else if (mode === 'farm') {
      this.plots = [];
      let id = 1;
      for (let gx = -2; gx <= 2; gx++) {
        for (let gz = -1; gz <= 1; gz++) {
          this.plots.push({ id: id++, x: gx * 3.2, z: gz * 3.2 - 1, stage: 0, readyAt: 0, golden: false });
        }
      }
      this.cards.forEach((c, i) => { c.x = (i - (n - 1) / 2) * 2.2; c.z = 6.8; });
    } else if (mode === 'delivery') {
      this.stations = [
        { id: 'hub1', kind: 'depot', x: -8.5, z: 5.5 },
        { id: 'hub2', kind: 'depot', x: 8.5, z: 5.5 },
        { id: 'drop1', kind: 'drop', x: -7.5, z: -6.5, active: true },
        { id: 'drop2', kind: 'drop', x: 0, z: -8.0, active: true },
        { id: 'drop3', kind: 'drop', x: 7.5, z: -6.5, active: true },
      ];
      this.cards.forEach((c, i) => { c.x = (i - (n - 1) / 2) * 2.4; c.z = 4.2; });
    }
  }

  onLateJoin(c) { c.x = 0; c.z = 6; }
  onLeave() {}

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
    if (msg.type !== 'button' || this.phase !== 'play') return;
    const now = this.now();
    if (msg.b === 'A') this.useA(c, now);
    else if (msg.b === 'B') this.useB(c, now);
  }

  useA(c, now) {
    const mode = this.cfg.mode;
    if (now < c.readyA) return;
    c.readyA = now + 260;

    if (mode === 'rhythm') {
      // 플레이어 현재 레인 근처 노트 판정 (z≈7.5)
      const lane = clamp(Math.round((c.x + 4.5) / 3), 0, 3);
      const hit = this.notes.find((n) => n.lane === lane && Math.abs(n.z - 7.5) < 2.2 && !n.hitBy.includes(c.clientId));
      if (hit) {
        hit.hitBy.push(c.clientId);
        const perfect = Math.abs(hit.z - 7.5) < 0.95;
        c.combo++;
        const goldMul = hit.gold ? 2 : 1;
        const pts = ((perfect ? 3 : 1) + Math.min(4, Math.floor(c.combo / 4))) * goldMul;
        c.score += pts;
        this.emit({ type: 'fx', fx: perfect ? 'perfect' : 'good', player: c.clientId, x: r2(c.x), z: 7.5, pts, combo: c.combo });
      } else {
        c.combo = 0;
        this.emit({ type: 'fx', fx: 'miss', player: c.clientId, x: r2(c.x), z: 7.5 });
      }
    } else if (mode === 'cooking') {
      const near = this.stations.find((s) => Math.hypot(s.x - c.x, s.z - c.z) < 2.6);
      if (!near) return;
      if (near.kind === 'ingredient' && !c.carrying) {
        c.carrying = 'raw';
        this.emit({ type: 'fx', fx: 'pick', player: c.clientId, x: near.x, z: near.z });
      } else if (near.kind === 'stove') {
        if (c.carrying === 'raw' && !near.item) {
          c.carrying = null;
          near.item = 'cooking';
          near.doneAt = now + 2000;
          this.emit({ type: 'fx', fx: 'cook', player: c.clientId, x: near.x, z: near.z });
        } else if (!c.carrying && near.item === 'ready') {
          near.item = null;
          c.carrying = 'dish';
          this.emit({ type: 'fx', fx: 'pick', player: c.clientId, x: near.x, z: near.z });
        }
      } else if (near.kind === 'serve' && c.carrying === 'dish') {
        c.carrying = null;
        c.score += 10;
        this.emit({ type: 'fx', fx: 'serve', player: c.clientId, x: near.x, z: near.z });
      }
    } else if (mode === 'fishing') {
      if (c.fishState === 'idle') {
        c.fishState = 'cast';
        c.fishX = clamp(c.x + Math.sin(c.h) * 2.5, -10, 10);
        c.fishZ = -1 - this.random() * 6.5;
        c.fishAt = now + 1500 + Math.floor(this.random() * 2000);
        this.emit({ type: 'fx', fx: 'cast', player: c.clientId, x: r2(c.fishX), z: r2(c.fishZ) });
      } else if (c.fishState === 'bite') {
        const nearRare = this.fishPool.some((f) => f.rare && Math.hypot(f.x - c.fishX, f.z - c.fishZ) < 3.4);
        const rare = nearRare || this.random() < 0.28;
        const pts = rare ? 15 : 5;
        c.score += pts;
        c.fishState = 'idle';
        this.emit({ type: 'fx', fx: 'catch', player: c.clientId, rare, pts, label: rare ? '🦈 황금 대어! +15' : '🐟 +5', x: r2(c.fishX), z: r2(c.fishZ) });
      } else if (c.fishState === 'cast') {
        // 너무 빨리 당김 -> 회수
        c.fishState = 'idle';
      }
    } else if (mode === 'farm') {
      const plot = this.plots.find((p) => Math.hypot(p.x - c.x, p.z - c.z) < 2.0);
      if (!plot) return;
      if (plot.stage === 0) {
        plot.stage = 1; // 씨앗 심기
        plot.readyAt = now + 2600;
        this.emit({ type: 'fx', fx: 'plant', player: c.clientId, x: plot.x, z: plot.z });
      } else if (plot.stage === 1) {
        plot.stage = 2; // 물주기 -> 성장 가속
        plot.readyAt = Math.min(plot.readyAt, now + 1000);
        this.emit({ type: 'fx', fx: 'water', player: c.clientId, x: plot.x, z: plot.z });
      } else if (plot.stage === 3) {
        const pts = plot.golden ? 10 : 4;
        c.score += pts;
        plot.stage = 0; plot.golden = false;
        this.emit({ type: 'fx', fx: 'harvest', player: c.clientId, x: plot.x, z: plot.z, pts });
      }
    } else if (mode === 'delivery') {
      const near = this.stations.find((s) => Math.hypot(s.x - c.x, s.z - c.z) < 2.6);
      if (!near) return;
      if (near.kind === 'depot' && !c.carrying) {
        c.carrying = 'box';
        this.emit({ type: 'fx', fx: 'pick', player: c.clientId, x: near.x, z: near.z });
      } else if (near.kind === 'drop' && c.carrying === 'box') {
        c.carrying = null;
        c.score += 10;
        this.emit({ type: 'fx', fx: 'deliver', player: c.clientId, x: near.x, z: near.z });
      }
    }
    this.dirty = true;
  }

  useB(c, now) {
    const mode = this.cfg.mode;
    if (now < c.readyB) return;
    c.readyB = now + 2600;

    if (mode === 'rhythm') {
      // 피버 버스트: 판정선 부근 모든 노트 동시 히트
      let hits = 0;
      for (const n of this.notes) {
        if (Math.abs(n.z - 7.5) < 3.0 && !n.hitBy.includes(c.clientId)) {
          n.hitBy.push(c.clientId);
          hits++;
        }
      }
      if (hits > 0) {
        c.combo += hits;
        c.score += hits * 3;
        this.emit({ type: 'fx', fx: 'perfect', player: c.clientId, x: r2(c.x), z: 7.5, pts: hits * 3 });
      }
    } else if (mode === 'fishing') {
      // 떡밥 뿌리기: 즉시 입질 유도
      if (c.fishState === 'cast') c.fishAt = Math.min(c.fishAt, now + 350);
      this.emit({ type: 'fx', fx: 'chum', player: c.clientId, x: r2(c.x), z: r2(c.z) });
    } else if (mode === 'farm') {
      // 광역 스프링클러: 주변 밭 모두 물주기/성장
      for (const p of this.plots) {
        if (Math.hypot(p.x - c.x, p.z - c.z) < 5.0 && p.stage === 1) {
          p.stage = 2;
          p.readyAt = now + 700;
        }
      }
      this.emit({ type: 'fx', fx: 'water', player: c.clientId, x: r2(c.x), z: r2(c.z) });
    } else {
      // 요리/드론 택배 터보 대시
      c.boostUntil = now + 900;
      this.emit({ type: 'fx', fx: 'dash', player: c.clientId, x: r2(c.x), z: r2(c.z) });
    }
    this.dirty = true;
  }

  stepBots(now) {
    const mode = this.cfg.mode;
    for (const c of this.cards) {
      if (!c.bot) continue;
      if (mode === 'rhythm') {
        const soon = this.notes.filter((n) => !n.hitBy.includes(c.clientId) && n.z < 8.5).sort((a, b) => b.z - a.z)[0];
        if (soon) {
          const tx = -4.5 + soon.lane * 3;
          c.in = { x: clamp(tx - c.x, -1, 1), y: 0 };
          if (Math.abs(soon.z - 7.5) < 0.8 && Math.abs(c.x - tx) < 1.2 && now >= c.readyA) this.useA(c, now);
        }
      } else if (mode === 'cooking') {
        let target = null;
        if (c.carrying === 'dish') target = this.stations.find((s) => s.kind === 'serve');
        else if (c.carrying === 'raw') target = this.stations.find((s) => s.kind === 'stove' && !s.item);
        else {
          target = this.stations.find((s) => s.kind === 'stove' && s.item === 'ready')
            || this.stations.find((s) => s.kind === 'ingredient');
        }
        if (target) {
          const dx = target.x - c.x, dz = target.z - c.z, d = Math.hypot(dx, dz) || 1;
          c.in = d > 1.2 ? { x: dx / d, y: -(dz / d) } : { x: 0, y: 0 };
          if (d < 2.2 && now >= c.readyA) this.useA(c, now);
        }
      } else if (mode === 'fishing') {
        if (c.fishState === 'idle' && now >= c.readyA) this.useA(c, now);
        else if (c.fishState === 'bite' && now >= c.readyA && this.random() < 0.25) this.useA(c, now);
      } else if (mode === 'farm') {
        const target = this.plots.find((p) => p.stage === 3)
          || this.plots.find((p) => p.stage === 0)
          || this.plots.find((p) => p.stage === 1);
        if (target) {
          const dx = target.x - c.x, dz = target.z - c.z, d = Math.hypot(dx, dz) || 1;
          c.in = d > 1.0 ? { x: dx / d, y: -(dz / d) } : { x: 0, y: 0 };
          if (d < 1.8 && now >= c.readyA) this.useA(c, now);
        }
      } else if (mode === 'delivery') {
        const target = c.carrying === 'box'
          ? this.stations.find((s) => s.kind === 'drop')
          : this.stations.find((s) => s.kind === 'depot');
        if (target) {
          const dx = target.x - c.x, dz = target.z - c.z, d = Math.hypot(dx, dz) || 1;
          c.in = d > 1.2 ? { x: dx / d, y: -(dz / d) } : { x: 0, y: 0 };
          if (d < 2.3 && now >= c.readyA) this.useA(c, now);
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
      const sp = now < c.boostUntil ? 10.5 : (mode === 'rhythm' ? 11.5 : 6.2);
      const ix = (c.bot || c.connected) ? c.in.x : 0;
      const iz = (c.bot || c.connected) ? -c.in.y : 0;
      if (mode === 'rhythm') {
        c.x = clamp(c.x + ix * sp * dt, -5.2, 5.2);
        c.z = 7.5;
      } else if (mode === 'fishing') {
        if (c.fishState === 'idle') c.x = clamp(c.x + ix * 4.2 * dt, -9.5, 9.5);
        c.z = 6.5;
      } else {
        c.vx += (ix * sp - c.vx) * Math.min(1, dt * 13);
        c.vz += (iz * sp - c.vz) * Math.min(1, dt * 13);
        c.x = clamp(c.x + c.vx * dt, -11, 11);
        c.z = clamp(c.z + c.vz * dt, -9.5, 9.5);
        if (Math.hypot(c.vx, c.vz) > 0.35) c.h = Math.atan2(c.vx, c.vz);
      }
    }

    if (mode === 'rhythm') {
      if (now >= this.nextSpawn) {
        this.nextSpawn = now + (this.fever ? 520 : 660);
        this.notes.push({ id: ++this.seq, lane: Math.floor(this.random() * 4), z: -11.5, gold: this.random() < 0.22, hitBy: [] });
      }
      for (let i = this.notes.length - 1; i >= 0; i--) {
        this.notes[i].z += (this.fever ? 10.2 : 8.6) * dt;
        if (this.notes[i].z > 10.5) this.notes.splice(i, 1);
      }
    } else if (mode === 'cooking') {
      for (const s of this.stations) {
        if (s.kind === 'stove' && s.item === 'cooking' && now >= s.doneAt) {
          s.item = 'ready';
          this.emit({ type: 'fx', fx: 'ready', x: s.x, z: s.z });
        }
      }
    } else if (mode === 'fishing') {
      for (const f of this.fishPool) {
        f.x += f.vx * dt;
        if (Math.abs(f.x) > 10.5) { f.x = Math.sign(f.x) * 10.5; f.vx = -f.vx; }
      }
      for (const c of this.cards) {
        if (c.fishState === 'cast' && now >= c.fishAt) {
          c.fishState = 'bite';
          c.fishAt = now + 2200;
          this.emit({ type: 'fx', fx: 'bite', player: c.clientId, x: r2(c.fishX), z: r2(c.fishZ) });
        } else if (c.fishState === 'bite' && now >= c.fishAt) {
          c.fishState = 'idle';
        }
      }
    } else if (mode === 'farm') {
      for (const p of this.plots) {
        if ((p.stage === 1 || p.stage === 2) && now >= p.readyAt) {
          p.stage = 3;
          p.golden = this.random() < (this.fever ? 0.45 : 0.25);
        }
      }
    }
    if (!this.fever && this.endsAt && this.endsAt - now <= 25000) {
      this.fever = true;
      this.emit({ type: 'fx', fx: 'fever' });
    }
    this.dirty = true;
  }

  onTimeUp() {
    const best = this.ranked()[0];
    this.finish(best ? `🏆 우승: ${best.name} (${best.score}점)` : '시간 종료!');
  }

  prompt(c) {
    const m = this.cfg.mode;
    if (m === 'rhythm') return { prompt: `🎵 콤보 ${c.combo} · 노트 레인으로 이동해 A 탭!`, hot: c.combo >= 5 };
    if (m === 'cooking') return { prompt: c.carrying === 'dish' ? '🛎️ 완성 요리 서빙대로!' : c.carrying === 'raw' ? '🔥 가스레인지에 올리세요!' : '🍅 재료 집기 → 🔥 굽기 → 🛎️ 서빙', hot: c.carrying === 'dish' };
    if (m === 'fishing') return { prompt: c.fishState === 'bite' ? '🐟 입질이다! 지금 A 연타!' : c.fishState === 'cast' ? '🎣 찌를 지켜보세요… (B 떡밥)' : '🎣 A로 낚싯줄을 던지세요!', hot: c.fishState === 'bite' };
    if (m === 'farm') return { prompt: '🌾 밭에서 A 씨앗·물·수확 / B 스프링클러', hot: false };
    return { prompt: c.carrying === 'box' ? '📦 북쪽 착륙장으로 급송! (B 터보)' : '📦 남쪽 물류창고에서 화물 적재 (A)', hot: c.carrying === 'box' };
  }

  scoreText(c) { return `${c.score}점`; }
  rankValue(c) { return c.score; }

  playerExtra(c) {
    const now = this.now();
    return {
      x: r2(c.x), z: r2(c.z), h: r2(c.h),
      carrying: c.carrying, combo: c.combo,
      fishState: c.fishState, fishX: r2(c.fishX), fishZ: r2(c.fishZ),
      boost: now < c.boostUntil,
      coolA: Math.max(0, c.readyA - now) / 300,
      coolB: Math.max(0, c.readyB - now) / 2600,
    };
  }

  snapshotExtra() {
    return {
      genreMode: this.cfg.mode,
      fever: this.fever,
      notes: this.notes.map((n) => ({ id: n.id, lane: n.lane, z: r2(n.z), gold: !!n.gold })),
      stations: this.stations,
      plots: this.plots.map((p) => ({ id: p.id, x: p.x, z: p.z, stage: p.stage, golden: p.golden })),
      fishPool: this.fishPool.map((f) => ({ id: f.id, x: r2(f.x), z: r2(f.z), vx: r2(f.vx), rare: f.rare })),
    };
  }
}

function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
function r2(v) { return Math.round(v * 100) / 100; }

module.exports = { SimGame };
