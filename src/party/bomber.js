'use strict';
/*
 * 💣 3D 보드 폭탄 대전 (클래식 봄버맨 테이블탑): 13×11 격자 보드 위 실시간 폭탄 대전!
 *  - 1명 시 AI 폭파범 2명 투입, 최대 8명 동시 플레이.
 *  - 조작: 방향키 이동, A 폭탄 설치, B 앞쪽 폭탄 발로 차기(킥).
 */
const { PartyGame } = require('./base');
const W = require('../../public/bomber-world.js');

const R = W.RULES;

class BomberGame extends PartyGame {
  static get kind() { return 'bomber'; }
  static get title() { return '3D 보드 폭탄 대전'; }
  static get tickMs() { return 33; }
  static get buttons() { return { A: '폭탄', B: '킥' }; }
  static get defaultName() { return '폭파범'; }

  resetCard(c) {
    c.x = 0; c.z = 0; c.h = 0; c.in = { x: 0, y: 0 };
    c.alive = true; c.respawnAt = 0; c.invUntil = 0;
    c.range = 2; c.maxBombs = 2; c.speedBonus = 0;
    c.deaths = 0; c.slot = 0;
  }

  resetGame() {
    this.crates = new Array(W.COLS * W.ROWS).fill(0); // 1=상자
    this.bombs = [];  // [{ id, o, gx, gy, x, z, vx, vz, range, until }]
    this.flames = []; // [{ id, gx, gy, until, o }]
    this.items = [];  // [{ id, gx, gy, t:'fire'|'bomb'|'speed' }]
    this.bots = [];
    this.seq = 0;
    this.lastTick = null;
  }

  spawnActor(a, slot, now) {
    const [sx, sy] = W.SPAWNS[slot % W.SPAWNS.length];
    const p = W.toWorld(sx, sy);
    a.x = p.x; a.z = p.z; a.h = 0;
    a.alive = true; a.invUntil = now + R.INV_MS;
    a.range = 2; a.maxBombs = 2; a.speedBonus = 0;
    a.slot = slot;
  }

  onStart(now) {
    this.crates = new Array(W.COLS * W.ROWS).fill(0);
    for (let gy = 1; gy < W.ROWS - 1; gy++) for (let gx = 1; gx < W.COLS - 1; gx++) {
      if (W.isWall(gx, gy) || W.isNearSpawn(gx, gy)) continue;
      if (this.random() < 0.68) this.crates[W.idx(gx, gy)] = 1;
    }
    this.bots = [];
    this.cards.forEach((c, i) => this.spawnActor(c, i, now));
    if (this.cards.length === 1) {
      for (let i = 0; i < 2; i++) {
        const b = {
          clientId: `__bot${i}__`, name: `AI 폭파범${i + 1}`, ai: true,
          x: 0, z: 0, h: 0, in: { x: 0, y: 0 }, score: 0, deaths: 0, nextAct: now + 800,
        };
        this.spawnActor(b, i + 1, now);
        this.bots.push(b);
      }
    }
    this.lastTick = now;
    this.endsAt = now + R.DURATION_MS;
  }

  onLateJoin(c) { this.spawnActor(c, this.cards.length - 1, this.now()); }
  onLeave(c) { c.alive = false; }
  allActors() { return [...this.cards, ...this.bots]; }

  solidCell(gx, gy) {
    if (W.isWall(gx, gy)) return true;
    return this.crates[W.idx(gx, gy)] === 1;
  }

  resolveMove(x, z, r) {
    const g = W.toGrid(x, z);
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const cx = g.gx + dx, cy = g.gy + dy;
      if (!this.solidCell(cx, cy)) continue;
      const c = W.toWorld(cx, cy);
      const half = W.CELL / 2;
      const nx = Math.max(c.x - half, Math.min(c.x + half, x));
      const nz = Math.max(c.z - half, Math.min(c.z + half, z));
      const ddx = x - nx, ddz = z - nz, d = Math.hypot(ddx, ddz);
      if (d < r && d > 1e-6) { x = nx + (ddx / d) * r; z = nz + (ddz / d) * r; }
    }
    return { x, z };
  }

  placeBomb(a, now) {
    if (!a.alive) return;
    if (this.bombs.filter((b) => b.o === a.clientId).length >= a.maxBombs) return;
    const g = W.toGrid(a.x, a.z);
    if (this.solidCell(g.gx, g.gy)) return;
    if (this.bombs.some((b) => b.gx === g.gx && b.gy === g.gy)) return;
    const p = W.toWorld(g.gx, g.gy);
    this.bombs.push({ id: ++this.seq, o: a.clientId, gx: g.gx, gy: g.gy, x: p.x, z: p.z, vx: 0, vz: 0, range: a.range, until: now + R.FUSE_MS });
    this.emit({ type: 'fx', fx: 'mine', player: a.clientId, x: p.x, z: p.z });
    this.dirty = true;
  }

  kickBomb(a) {
    if (!a.alive) return;
    const dx = Math.sin(a.h), dz = Math.cos(a.h);
    const sx = Math.abs(dx) >= Math.abs(dz) ? Math.sign(dx) : 0;
    const sz = Math.abs(dz) > Math.abs(dx) ? Math.sign(dz) : 0;
    const g = W.toGrid(a.x, a.z);
    const b = this.bombs.find((o) => (o.gx === g.gx + sx && o.gy === g.gy + sz) || Math.hypot(o.x - (a.x + dx * 0.9), o.z - (a.z + dz * 0.9)) < 0.85);
    if (!b) return;
    b.vx = sx * R.KICK_SPEED;
    b.vz = sz * R.KICK_SPEED;
    this.emit({ type: 'fx', fx: 'flick', player: a.clientId, x: b.x, z: b.z });
    this.dirty = true;
  }

  explode(b, now) {
    const p = W.toWorld(b.gx, b.gy);
    this.emit({ type: 'fx', fx: 'boom', x: p.x, z: p.z });
    const cells = [[b.gx, b.gy]];
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      for (let k = 1; k <= b.range; k++) {
        const nx = b.gx + dx * k, ny = b.gy + dy * k;
        if (W.isWall(nx, ny)) break;
        cells.push([nx, ny]);
        if (this.crates[W.idx(nx, ny)] === 1) {
          this.crates[W.idx(nx, ny)] = 0;
          if (this.random() < 0.35) {
            const t = ['fire', 'bomb', 'speed'][Math.floor(this.random() * 3)];
            this.items.push({ id: ++this.seq, gx: nx, gy: ny, t });
          }
          break;
        }
      }
    }
    const until = now + R.FLAME_MS;
    for (const [fx, fy] of cells) {
      this.flames.push({ id: ++this.seq, gx: fx, gy: fy, until, o: b.o });
      // 연쇄 폭발
      const chain = this.bombs.find((o) => o.gx === fx && o.gy === fy);
      if (chain) {
        this.bombs = this.bombs.filter((o) => o !== chain);
        this.explode(chain, now);
      }
    }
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
    if (msg.type !== 'button' || this.phase !== 'play') return;
    const now = this.now();
    if (msg.b === 'A') this.placeBomb(c, now);
    else if (msg.b === 'B') this.kickBomb(c);
  }

  stepBot(b, now) {
    if (!b.alive) return;
    if (now >= b.nextAct) {
      b.nextAct = now + 700 + Math.floor(this.random() * 900);
      const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
      const d = dirs[Math.floor(this.random() * dirs.length)];
      b.in = { x: d[0], y: d[1] };
      if (this.random() < 0.3) this.placeBomb(b, now);
    }
  }

  onTick(now) {
    const dt = Math.min(0.1, (now - (this.lastTick || now)) / 1000);
    this.lastTick = now;
    if (dt <= 0) return;

    const actors = this.allActors();
    for (const b of this.bots) this.stepBot(b, now);

    // 부활
    for (const a of actors) {
      if (!a.alive && (a.ai || a.connected) && now >= a.respawnAt) {
        this.spawnActor(a, a.slot, now);
        this.emit({ type: 'fx', fx: 'spawn', player: a.clientId, x: a.x, z: a.z });
      }
    }

    // 이동
    for (const a of actors) {
      if (!a.alive) continue;
      const ix = (a.ai || a.connected) ? a.in.x : 0;
      const iz = (a.ai || a.connected) ? -a.in.y : 0;
      const sp = R.SPEED + a.speedBonus * 0.7;
      if (Math.hypot(ix, iz) > 0.15) {
        const p = this.resolveMove(a.x + ix * sp * dt, a.z + iz * sp * dt, R.RADIUS);
        a.x = p.x; a.z = p.z;
        a.h = Math.atan2(ix, iz);
      }
    }

    // 폭탄 이동(킥) & 폭발
    for (let i = this.bombs.length - 1; i >= 0; i--) {
      const b = this.bombs[i];
      if (b.vx || b.vz) {
        const nx = b.x + b.vx * dt, nz = b.z + b.vz * dt;
        const ng = W.toGrid(nx, nz);
        if (this.solidCell(ng.gx, ng.gy) || this.bombs.some((o) => o !== b && o.gx === ng.gx && o.gy === ng.gy)) {
          const p = W.toWorld(b.gx, b.gy);
          b.x = p.x; b.z = p.z; b.vx = 0; b.vz = 0;
        } else {
          b.x = nx; b.z = nz; b.gx = ng.gx; b.gy = ng.gy;
        }
      }
      if (now >= b.until) {
        this.bombs.splice(i, 1);
        this.explode(b, now);
      }
    }

    // 화염 유지 & 피격
    this.flames = this.flames.filter((f) => now < f.until);
    for (const a of actors) {
      if (!a.alive || now < a.invUntil) continue;
      const g = W.toGrid(a.x, a.z);
      const hit = this.flames.find((f) => f.gx === g.gx && f.gy === g.gy);
      if (!hit) continue;
      a.alive = false; a.respawnAt = now + R.RESPAWN_MS; a.deaths++;
      const killer = actors.find((o) => o.clientId === hit.o && o !== a);
      if (killer) killer.score++;
      this.emit({ type: 'fx', fx: 'kill', player: a.clientId, name: a.name, by: killer ? killer.clientId : null, byName: killer ? killer.name : null, x: r2(a.x), z: r2(a.z) });
    }

    // 아이템 줍기
    for (const a of actors) {
      if (!a.alive) continue;
      const g = W.toGrid(a.x, a.z);
      const idx = this.items.findIndex((it) => it.gx === g.gx && it.gy === g.gy);
      if (idx < 0) continue;
      const it = this.items.splice(idx, 1)[0];
      if (it.t === 'fire') a.range = Math.min(5, a.range + 1);
      else if (it.t === 'bomb') a.maxBombs = Math.min(5, a.maxBombs + 1);
      else a.speedBonus = Math.min(3, a.speedBonus + 1);
      this.emit({ type: 'fx', fx: 'eat', player: a.clientId, pts: 1, x: a.x, z: a.z });
    }
    this.dirty = true;
  }

  onTimeUp() {
    const best = this.ranked()[0];
    this.finish(best ? `🏆 ${best.name} ${best.score}격파` : '');
  }

  prompt(c) {
    const now = this.now();
    if (!c.alive) return { prompt: `💥 폭파됐어요! ${Math.max(1, Math.ceil((c.respawnAt - now) / 1000))}초 뒤 부활`, hot: false };
    return { prompt: `💣 A 폭탄(${c.maxBombs}) · B 킥 · 화력 ${c.range}`, hot: false };
  }

  scoreText(c) { return `${c.score}격파`; }
  rankValue(c) { return c.score * 1000 - c.deaths * 10; }
  playerExtra(c) {
    const now = this.now();
    return { x: r2(c.x), z: r2(c.z), h: r2(c.h), alive: c.alive, inv: now < c.invUntil, deaths: c.deaths, coolA: 0, coolB: 0 };
  }
  snapshotExtra() {
    const now = this.now();
    return {
      crates: this.crates,
      bombs: this.bombs.map((b) => ({ id: b.id, x: r2(b.x), z: r2(b.z), left: Math.max(0, b.until - now) })),
      flames: this.flames.map((f) => ({ id: f.id, gx: f.gx, gy: f.gy })),
      items: this.items,
      bots: this.bots.map((b) => ({ id: b.clientId, name: b.name, score: b.score, x: r2(b.x), z: r2(b.z), h: r2(b.h), alive: b.alive, inv: now < b.invUntil })),
    };
  }
}

function r2(v) { return Math.round(v * 100) / 100; }

module.exports = { BomberGame };
