'use strict';
/*
 * 🐧 3D 빙산 얼음 깨기: 61개 육각 빙하 타일 위에서 물고기를 모으고, 얼음을 깨서 상대를 빠뜨리는 생존전!
 *  - 1명 참가 시 AI 펭귄 2마리가 함께 참여. 최대 12명 동시 플레이.
 *  - 방향키/360° 이동, A 점프(바다 1칸 뛰어넘기), B 쿵!(앞쪽 얼음 즉시 깨기).
 *  - 지나간 얼음은 금이 가다 바다로 가라앉고 13초 뒤 다시 얼어붙는다.
 */
const { PartyGame } = require('./base');
const W = require('../../public/ice-world.js');

const R = W.RULES;
const FISH_TYPES = Object.keys(W.FISH);

class IceGame extends PartyGame {
  static get kind() { return 'ice'; }
  static get title() { return '3D 빙산 얼음 깨기'; }
  static get tickMs() { return 33; }
  static get buttons() { return { A: '점프', B: '얼음 깨기' }; }
  static get defaultName() { return '펭귄'; }

  resetCard(c) {
    c.x = 0; c.z = 0; c.h = 0; c.vx = 0; c.vz = 0;
    c.in = { x: 0, y: 0 };
    c.alive = true; c.respawnAt = 0; c.safeUntil = 0;
    c.jumpUntil = 0; c.jumpReady = 0; c.stompReady = 0;
    c.tileId = -1; c.tileStay = 0;
    c.falls = 0; c.kos = 0;
  }

  resetGame() {
    this.tiles = W.TILES.map(() => ({ hp: 2, regenAt: 0, lastHitBy: null, hitAt: 0 }));
    this.fish = [];
    this.fishSeq = 0;
    this.bots = [];
    this.nextFish = 0;
    this.lastTick = null;
  }

  safeTile(exclude = []) {
    const intact = [];
    for (let i = 0; i < W.TILES.length; i++) {
      if (this.tiles[i].hp > 0) intact.push(W.TILES[i]);
    }
    const pool = intact.length ? intact : W.TILES;
    let best = pool[0], bd = -1;
    const tries = Math.min(pool.length, 16);
    for (let k = 0; k < tries; k++) {
      const t = pool[Math.floor(this.random() * pool.length)];
      const d = exclude.length ? Math.min(...exclude.map((o) => Math.hypot(o.x - t.x, o.z - t.z))) : 100;
      if (d > bd) { bd = d; best = t; }
    }
    // 부활 지점 타일은 온전하게 보장
    this.tiles[best.id].hp = 2;
    this.tiles[best.id].regenAt = 0;
    return best;
  }

  placeActor(a, now, others) {
    const t = this.safeTile(others);
    a.x = t.x; a.z = t.z; a.vx = 0; a.vz = 0;
    a.h = Math.atan2(-a.x, -a.z);
    a.alive = true;
    a.safeUntil = now + R.SAFE_MS;
    a.jumpUntil = 0;
    a.tileId = t.id;
    a.tileStay = 0;
  }

  onStart(now) {
    this.tiles = W.TILES.map(() => ({ hp: 2, regenAt: 0, lastHitBy: null, hitAt: 0 }));
    this.bots = [];
    const placed = [];
    for (const c of this.cards) {
      this.placeActor(c, now, placed);
      placed.push(c);
    }
    // 1인 플레이 시 AI 펭귄 2마리 추가
    if (this.cards.length === 1) {
      for (let i = 0; i < 2; i++) {
        const b = {
          clientId: `__bot${i}__`, name: `AI 펭귄${i + 1}`, ai: true,
          x: 0, z: 0, h: 0, vx: 0, vz: 0, in: { x: 0, y: 0 },
          alive: true, respawnAt: 0, safeUntil: 0, jumpUntil: 0, jumpReady: 0, stompReady: 0,
          tileId: -1, tileStay: 0, score: 0, falls: 0, kos: 0,
        };
        this.placeActor(b, now, placed);
        placed.push(b);
        this.bots.push(b);
      }
    }
    for (let i = 0; i < 10; i++) this.spawnFish();
    this.nextFish = now + R.SPAWN_MS;
    this.lastTick = now;
    this.endsAt = now + R.DURATION_MS;
  }

  onLateJoin(c) {
    this.placeActor(c, this.now(), this.allActors().filter((a) => a.alive));
  }

  onLeave(c) { c.alive = false; }

  allActors() { return [...this.cards, ...this.bots]; }

  spawnFish() {
    if (this.fish.length >= R.MAX_FISH) return;
    const intact = [];
    for (let i = 0; i < W.TILES.length; i++) if (this.tiles[i].hp > 0) intact.push(W.TILES[i]);
    if (!intact.length) return;
    const tile = intact[Math.floor(this.random() * intact.length)];
    if (this.fish.some((f) => f.tileId === tile.id)) return;
    const total = FISH_TYPES.reduce((s, k) => s + W.FISH[k].w, 0);
    let r = this.random() * total;
    const type = FISH_TYPES.find((k) => (r -= W.FISH[k].w) < 0) || 'sardine';
    this.fish.push({ id: ++this.fishSeq, t: type, tileId: tile.id, x: tile.x, z: tile.z });
  }

  damageTile(tileId, amt, byId, now) {
    const st = this.tiles[tileId];
    if (!st || st.hp <= 0) return;
    st.hp = Math.max(0, st.hp - amt);
    st.lastHitBy = byId;
    st.hitAt = now;
    const t = W.TILES[tileId];
    if (st.hp === 0) {
      st.regenAt = now + R.TILE_REGEN_MS;
      // 물고기 제거
      this.fish = this.fish.filter((f) => f.tileId !== tileId);
      this.emit({ type: 'fx', fx: 'sink', tile: tileId, x: t.x, z: t.z });
    } else {
      this.emit({ type: 'fx', fx: 'crack', tile: tileId, x: t.x, z: t.z });
    }
  }

  doJump(a, now) {
    if (!a.alive || now < a.jumpReady) return;
    a.jumpUntil = now + R.JUMP_MS;
    a.jumpReady = now + R.JUMP_CD_MS;
    const ix = a.in.x, iz = -a.in.y;
    if (Math.hypot(ix, iz) > 0.2) a.h = Math.atan2(ix, iz);
    a.vx = Math.sin(a.h) * R.JUMP_SPEED;
    a.vz = Math.cos(a.h) * R.JUMP_SPEED;
    this.emit({ type: 'fx', fx: 'jump', player: a.clientId, x: r2(a.x), z: r2(a.z) });
    this.dirty = true;
  }

  doStomp(a, now) {
    if (!a.alive || now < a.stompReady || now < a.jumpUntil) return;
    a.stompReady = now + R.STOMP_CD_MS;
    const tx = a.x + Math.sin(a.h) * R.STOMP_DIST;
    const tz = a.z + Math.cos(a.h) * R.STOMP_DIST;
    const target = W.tileAt(tx, tz);
    this.emit({ type: 'fx', fx: 'stomp', player: a.clientId, x: r2(target ? target.x : tx), z: r2(target ? target.z : tz) });
    if (target && target.id !== a.tileId) {
      this.damageTile(target.id, 2, a.clientId, now);
    }
    this.dirty = true;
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
    if (msg.b === 'A') this.doJump(c, now);
    else if (msg.b === 'B') this.doStomp(c, now);
  }

  stepBot(b, now) {
    if (!b.alive) return;
    // 현재 타일이 곧 깨질 것 같거나 가장 가까운 물고기/온전한 타일로 이동
    let goal = null, bd = Infinity;
    for (const f of this.fish) {
      if (this.tiles[f.tileId].hp <= 0) continue;
      const d = Math.hypot(f.x - b.x, f.z - b.z);
      if (d < bd) { bd = d; goal = f; }
    }
    if (!goal) {
      for (const t of W.TILES) {
        if (this.tiles[t.id].hp <= 0 || t.id === b.tileId) continue;
        const d = Math.hypot(t.x - b.x, t.z - b.z);
        if (d < bd) { bd = d; goal = t; }
      }
    }
    if (goal) {
      const dx = goal.x - b.x, dz = goal.z - b.z, d = Math.hypot(dx, dz) || 1;
      b.in = { x: dx / d, y: -dz / d };
      // 바로 앞이 침몰한 바다면 점프!
      const ahead = W.tileAt(b.x + (dx / d) * 1.3, b.z + (dz / d) * 1.3);
      if ((!ahead || this.tiles[ahead.id].hp <= 0) && now >= b.jumpReady) this.doJump(b, now);
    }
  }

  onTick(now) {
    const dt = Math.min(0.1, (now - (this.lastTick || now)) / 1000);
    this.lastTick = now;
    if (dt <= 0) return;

    // 얼음 재생
    for (let i = 0; i < this.tiles.length; i++) {
      const st = this.tiles[i];
      if (st.hp === 0 && st.regenAt && now >= st.regenAt) {
        st.hp = 2; st.regenAt = 0; st.lastHitBy = null;
        const t = W.TILES[i];
        this.emit({ type: 'fx', fx: 'regen', tile: i, x: t.x, z: t.z });
      }
    }

    const actors = this.allActors();
    for (const b of this.bots) this.stepBot(b, now);

    // 부활
    for (const a of actors) {
      if (!a.alive && (a.ai || a.connected) && now >= a.respawnAt) {
        this.placeActor(a, now, actors.filter((o) => o.alive));
        this.emit({ type: 'fx', fx: 'spawn', player: a.clientId, x: r2(a.x), z: r2(a.z) });
      }
    }

    // 이동
    for (const a of actors) {
      if (!a.alive) continue;
      const jumping = now < a.jumpUntil;
      if (!jumping) {
        const ix = (a.ai || a.connected) ? a.in.x : 0;
        const iz = (a.ai || a.connected) ? -a.in.y : 0;
        const wantVx = ix * R.SPEED, wantVz = iz * R.SPEED;
        const k = Math.min(1, (R.ACCEL * dt) / R.SPEED);
        a.vx += (wantVx - a.vx) * k;
        a.vz += (wantVz - a.vz) * k;
      }
      a.x += a.vx * dt;
      a.z += a.vz * dt;
      if (Math.hypot(a.vx, a.vz) > 0.35) a.h = Math.atan2(a.vx, a.vz);
    }

    // 펭귄끼리 살짝 밀치기
    const live = actors.filter((a) => a.alive && now >= a.jumpUntil);
    for (let i = 0; i < live.length; i++) for (let j = i + 1; j < live.length; j++) {
      const a = live[i], b = live[j];
      const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz), m = R.PENGUIN_R * 2;
      if (d > 0 && d < m) {
        const push = (m - d) / 2;
        a.x -= (dx / d) * push; a.z -= (dz / d) * push;
        b.x += (dx / d) * push; b.z += (dz / d) * push;
      }
    }

    // 타일 밟기·균열·입수 판정
    for (const a of actors) {
      if (!a.alive || now < a.jumpUntil) continue;
      const tile = W.tileAt(a.x, a.z);
      if (!tile || this.tiles[tile.id].hp <= 0) {
        this.splash(a, tile ? tile.id : -1, now);
        continue;
      }
      if (now >= a.safeUntil) {
        if (a.tileId !== tile.id) {
          // 직전에 밟고 떠난 타일에 금 가기
          if (a.tileId >= 0) this.damageTile(a.tileId, 1, a.clientId, now);
          a.tileId = tile.id;
          a.tileStay = 0;
        } else {
          a.tileStay += dt * 1000;
          if (a.tileStay >= R.STEP_CRACK_MS) {
            a.tileStay = 0;
            this.damageTile(tile.id, 1, a.clientId, now);
          }
        }
      } else {
        a.tileId = tile.id;
      }
    }

    // 물고기 먹기
    for (const a of actors) {
      if (!a.alive) continue;
      for (let i = this.fish.length - 1; i >= 0; i--) {
        const f = this.fish[i];
        if (Math.hypot(f.x - a.x, f.z - a.z) > R.PICK_DIST) continue;
        this.fish.splice(i, 1);
        const pts = W.FISH[f.t].pts;
        a.score += pts;
        this.emit({ type: 'fx', fx: 'eat', player: a.clientId, food: f.t, pts, x: f.x, z: f.z });
      }
    }

    if (now >= this.nextFish) {
      this.spawnFish();
      this.nextFish = now + R.SPAWN_MS;
    }
    this.dirty = true;
  }

  splash(a, tileId, now) {
    a.alive = false;
    a.respawnAt = now + R.RESPAWN_MS;
    a.falls++;
    a.vx = 0; a.vz = 0;
    let byId = null, byName = null;
    if (tileId >= 0) {
      const st = this.tiles[tileId];
      if (st && st.lastHitBy && st.lastHitBy !== a.clientId && now - st.hitAt < 3500) {
        const killer = this.allActors().find((o) => o.clientId === st.lastHitBy);
        if (killer) {
          killer.score += R.KO_PTS;
          killer.kos++;
          byId = killer.clientId;
          byName = killer.name;
        }
      }
    }
    this.emit({ type: 'fx', fx: 'splash', player: a.clientId, name: a.name, by: byId, byName, x: r2(a.x), z: r2(a.z) });
  }

  onTimeUp() {
    const best = this.ranked()[0];
    this.finish(best ? `🏆 ${best.name} ${best.score}점` : '');
  }

  prompt(c) {
    const now = this.now();
    if (!c.alive) return { prompt: `🌊 입수! ${Math.max(1, Math.ceil((c.respawnAt - now) / 1000))}초 뒤 복귀`, hot: false };
    const t = c.tileId >= 0 ? this.tiles[c.tileId] : null;
    if (t && t.hp === 1) return { prompt: '⚠️ 얼음이 금갔어요! 빨리 이동하거나 A 점프!', hot: true };
    return { prompt: '🐟 물고기 줍기 · A 점프 · B 얼음 깨기', hot: false };
  }

  scoreText(c) { return `${c.score}점`; }
  rankValue(c) { return c.score * 1000 + c.kos * 50 - c.falls * 10; }

  playerExtra(c) {
    const now = this.now();
    return {
      x: r2(c.x), z: r2(c.z), h: r2(c.h), v: r2(Math.hypot(c.vx, c.vz)),
      alive: c.alive, jump: now < c.jumpUntil, safe: now < c.safeUntil,
      falls: c.falls, kos: c.kos,
      coolA: Math.max(0, c.jumpReady - now) / R.JUMP_CD_MS,
      coolB: Math.max(0, c.stompReady - now) / R.STOMP_CD_MS,
    };
  }

  snapshotExtra() {
    const now = this.now();
    return {
      tiles: this.tiles.map((t) => t.hp),
      fish: this.fish,
      bots: this.bots.map((b) => ({
        id: b.clientId, name: b.name, score: b.score,
        x: r2(b.x), z: r2(b.z), h: r2(b.h), v: r2(Math.hypot(b.vx, b.vz)),
        alive: b.alive, jump: now < b.jumpUntil, safe: now < b.safeUntil,
      })),
    };
  }
}

function r2(v) { return Math.round(v * 100) / 100; }

module.exports = { IceGame };
