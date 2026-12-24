'use strict';
/*
 * 🛡️ 강철 포격전: 해 질 녘 사막 기지에서 각자 탱크 한 대. 2분 30초 동안 가장 많이 격파하면 1등.
 *  - 휴대폰은 게임패드: 방향키 {type:'pad', x, y}(y+는 화면 위쪽) 쪽으로 차체를 돌려 달린다.
 *    A = 포 발사(벽에 한 번 튕김), B = 지뢰 깔기(뒤에 놓임, 잠시 뒤 작동)
 *  - 체력 3. 포탄 1, 지뢰 2 피해. 격파되면 3초 뒤 다시 나오고 2초간 무적.
 *  - 나무 상자는 부서지고 25초 뒤 다시 생긴다. 수리 키트를 먹으면 체력 +1.
 * 서버가 50ms마다 움직임·포탄을 계산하고(권위 있는 시뮬레이션), 게임 화면은 부드럽게 이어 그린다.
 */
const { PartyGame } = require('./base');
const W = require('../../public/tank-world.js');

const R = W.RULES;
const STEP = 0.2; // 포탄 이동 판정 간격(m)

class TankGame extends PartyGame {
  static get kind() { return 'tank'; }
  static get title() { return '강철 포격전'; }
  static get tickMs() { return 33; }
  static get buttons() { return { A: '발사', B: '지뢰' }; }
  static get defaultName() { return '탱크'; }

  resetCard(c) {
    c.x = 0; c.z = 0; c.h = 0; c.v = 0;
    c.in = { x: 0, y: 0 };
    c.hp = R.HP; c.alive = true; c.respawnAt = 0; c.invUntil = 0;
    c.fireReady = 0; c.mineReady = 0;
    c.deaths = 0; c.shots = 0; c.recoilAt = 0;
  }

  resetGame() {
    this.shells = [];
    this.mines = [];
    this.kits = [];
    this.seq = 0;
    this.crates = W.CRATES.map(() => ({ alive: true, at: 0 }));
    this.nextKit = 0;
    this.lastTick = null;
  }

  get crateAlive() { return this.crates.map((k) => k.alive); }

  spawnAt(c, now, first = false) {
    // 다른 탱크에서 가장 먼 출발점
    const others = this.cards.filter((o) => o !== c && o.alive && o.connected);
    let best = W.SPAWNS[0], bd = -1;
    const order = first ? W.SPAWNS.slice() : W.SPAWNS.slice().sort(() => this.random() - 0.5);
    for (const s of order) {
      const d = others.length ? Math.min(...others.map((o) => Math.hypot(o.x - s[0], o.z - s[1]))) : 100;
      if (d > bd + 0.01) { bd = d; best = s; }
    }
    const p = W.resolve(best[0], best[1], R.TANK_R, this.crateAlive);
    c.x = p.x; c.z = p.z; c.v = 0;
    c.h = Math.atan2(-c.x, -c.z); // 가운데를 본다
    c.hp = R.HP; c.alive = true; c.invUntil = now + R.INVULN_MS;
  }

  onStart(now) {
    if (this.cards.length === 1) {
      this.addBot('🤖 탱크1');
      this.addBot('🤖 탱크2');
    }
    for (const c of this.cards) { c.alive = false; }
    for (const c of this.cards) this.spawnAt(c, now, true);
    this.lastTick = now;
    this.nextKit = now + R.KIT_MS;
    this.endsAt = now + R.DURATION_MS;
  }

  onLateJoin(c) { this.spawnAt(c, this.now()); }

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
    if (msg.b === 'A') this.fire(c, now);
    else if (msg.b === 'B') this.layMine(c, now);
  }

  fire(c, now) {
    if (now < c.fireReady) return;
    if (this.shells.filter((s) => s.o === c.clientId).length >= R.MAX_SHELLS) return;
    c.fireReady = now + R.FIRE_CD_MS;
    c.recoilAt = now; c.shots++;
    const dx = Math.sin(c.h), dz = Math.cos(c.h);
    const x = c.x + dx * (R.TANK_R + 0.45), z = c.z + dz * (R.TANK_R + 0.45);
    this.emit({ type: 'fx', fx: 'fire', player: c.clientId, x: r2(x), z: r2(z), h: r2(c.h) });
    // 벽에 붙어서 쏘면 그 자리에서 터진다(벽 너머로 쏘기 방지)
    if (this.solidAt(x, z, R.SHELL_R) || !inside(x, z)) { this.emit({ type: 'fx', fx: 'pop', x: r2(x), z: r2(z) }); this.dirty = true; return; }
    this.shells.push({ id: ++this.seq, o: c.clientId, x, z, vx: dx * R.SHELL_SPEED, vz: dz * R.SHELL_SPEED, b: R.SHELL_BOUNCES, until: now + R.SHELL_LIFE_MS });
    this.dirty = true;
  }

  layMine(c, now) {
    if (now < c.mineReady) return;
    if (this.mines.filter((m) => m.o === c.clientId).length >= R.MAX_MINES) return;
    c.mineReady = now + R.MINE_CD_MS;
    const back = R.TANK_R + 0.75; // 깔자마자 내가 밟지 않게 조금 뒤에
    const x = c.x - Math.sin(c.h) * back, z = c.z - Math.cos(c.h) * back;
    const p = W.resolve(x, z, 0.3, this.crateAlive);
    this.mines.push({ id: ++this.seq, o: c.clientId, x: p.x, z: p.z, armAt: now + R.MINE_ARM_MS });
    this.emit({ type: 'fx', fx: 'mine', player: c.clientId, x: r2(p.x), z: r2(p.z) });
    this.dirty = true;
  }

  /** 단단한 것(상자 포함) 찾기 */
  solidAt(x, z, m) {
    for (const b of W.BLOCKS) if (W.inBox(b, x, z, m)) return b;
    for (let i = 0; i < W.CRATES.length; i++) if (this.crates[i].alive && W.inBox(W.CRATES[i], x, z, m)) return W.CRATES[i];
    return null;
  }

  stepBots(now) {
    for (const c of this.cards) {
      if (!c.bot || !c.alive) continue;
      // 체력이 1이고 수리 키트가 있으면 키트로 이동
      let target = null, td = Infinity, isKit = false;
      if (c.hp <= 1 && this.kits.length) {
        for (const k of this.kits) {
          const d = Math.hypot(k.x - c.x, k.z - c.z);
          if (d < td) { td = d; target = k; isKit = true; }
        }
      }
      if (!target) {
        for (const o of this.cards) {
          if (o === c || !o.alive) continue;
          const d = Math.hypot(o.x - c.x, o.z - c.z);
          if (d < td) { td = d; target = o; }
        }
      }
      if (!target) { c.in = { x: 0, y: 0 }; continue; }

      const dx = target.x - c.x, dz = target.z - c.z;
      const aimAngle = Math.atan2(dx, dz);
      // 너무 가까우면 옆으로 선회, 장애물에 막히면 우회
      let moveAngle = aimAngle;
      if (!isKit && td < 5.5) moveAngle = aimAngle + (c.clientId.endsWith('2__') ? 1.1 : -1.1);
      if (this.solidAt(c.x + Math.sin(moveAngle) * 1.5, c.z + Math.cos(moveAngle) * 1.5, R.TANK_R * 0.7)) {
        moveAngle += 1.25;
      }
      c.in = { x: Math.sin(moveAngle), y: -Math.cos(moveAngle) };

      if (!isKit && td < 16) {
        const diff = Math.abs(wrap(aimAngle - c.h));
        if (diff < 0.22 && now >= c.fireReady) this.fire(c, now);
        if (td < 4.5 && now >= c.mineReady && this.random() < 0.08) this.layMine(c, now);
      }
    }
  }

  onTick(now) {
    const dt = Math.min(0.1, (now - (this.lastTick || now)) / 1000);
    this.lastTick = now;
    if (dt <= 0) return;
    const alive = this.crateAlive;

    this.stepBots(now);

    // 부활, 상자 다시 생기기
    for (const c of this.cards) if (!c.alive && c.connected && now >= c.respawnAt) { this.spawnAt(c, now); this.emit({ type: 'fx', fx: 'spawn', player: c.clientId, x: r2(c.x), z: r2(c.z) }); }
    this.crates.forEach((k, i) => {
      if (k.alive || now < k.at) return;
      const b = W.CRATES[i];
      if (this.cards.some((c) => c.alive && Math.abs(c.x - b.x) < b.w / 2 + R.TANK_R && Math.abs(c.z - b.z) < b.d / 2 + R.TANK_R)) return;
      k.alive = true;
    });

    // 탱크 움직임: 방향키 쪽으로 차체를 돌리고, 그쪽을 볼수록 빨리 달린다
    for (const c of this.cards) {
      if (!c.alive) continue;
      const ix = c.connected ? c.in.x : 0, iz = c.connected ? -c.in.y : 0;
      let want = 0;
      if (Math.hypot(ix, iz) > 0.2) {
        const target = Math.atan2(ix, iz);
        const diff = wrap(target - c.h);
        const turn = Math.sign(diff) * Math.min(Math.abs(diff), R.TURN * dt);
        c.h = wrap(c.h + turn);
        want = R.SPEED * Math.max(0, Math.cos(wrap(target - c.h)));
      }
      c.v += (want - c.v) * Math.min(1, dt * 20);
      const p = W.resolve(c.x + Math.sin(c.h) * c.v * dt, c.z + Math.cos(c.h) * c.v * dt, R.TANK_R, alive);
      c.x = p.x; c.z = p.z;
    }
    // 탱크끼리 밀기
    const live = this.cards.filter((c) => c.alive);
    for (let i = 0; i < live.length; i++) for (let j = i + 1; j < live.length; j++) {
      const a = live[i], b = live[j];
      const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz), m = R.TANK_R * 2;
      if (d > 0 && d < m) {
        const push = (m - d) / 2;
        const pa = W.resolve(a.x - dx / d * push, a.z - dz / d * push, R.TANK_R, alive);
        const pb = W.resolve(b.x + dx / d * push, b.z + dz / d * push, R.TANK_R, alive);
        a.x = pa.x; a.z = pa.z; b.x = pb.x; b.z = pb.z;
      }
    }

    this.tickShells(now, dt);
    this.tickMines(now);

    // 수리 키트
    if (now >= this.nextKit) {
      if (this.kits.length < R.MAX_KITS) { const p = W.freeSpot(this.random, alive); this.kits.push({ id: ++this.seq, x: r2(p.x), z: r2(p.z) }); }
      this.nextKit = now + R.KIT_MS;
    }
    for (const c of live) {
      if (c.hp >= R.HP) continue;
      const i = this.kits.findIndex((k) => Math.hypot(k.x - c.x, k.z - c.z) < R.KIT_PICK);
      if (i < 0) continue;
      const k = this.kits.splice(i, 1)[0];
      c.hp++;
      this.emit({ type: 'fx', fx: 'repair', player: c.clientId, x: k.x, z: k.z });
    }
    this.dirty = true;
  }

  tickShells(now, dt) {
    const dead = new Set();
    for (const s of this.shells) {
      if (now >= s.until) { dead.add(s); this.emit({ type: 'fx', fx: 'pop', x: r2(s.x), z: r2(s.z) }); continue; }
      const total = Math.hypot(s.vx, s.vz) * dt;
      const n = Math.max(1, Math.ceil(total / STEP));
      for (let k = 0; k < n && !dead.has(s); k++) {
        const px = s.x, pz = s.z;
        s.x += s.vx * dt / n; s.z += s.vz * dt / n;
        // 경계
        let bounced = false;
        if (s.x < W.BOUNDS.minX + R.SHELL_R || s.x > W.BOUNDS.maxX - R.SHELL_R) { s.vx = -s.vx; bounced = true; }
        if (s.z < W.BOUNDS.minZ + R.SHELL_R || s.z > W.BOUNDS.maxZ - R.SHELL_R) { s.vz = -s.vz; bounced = true; }
        // 상자
        if (!bounced) {
          const b = this.solidAt(s.x, s.z, R.SHELL_R);
          if (b && b.kind === 'crate') {
            dead.add(s);
            this.breakCrate(b.id, now);
            this.emit({ type: 'fx', fx: 'crate', id: b.id, x: b.x, z: b.z });
            break;
          }
          if (b) {
            const wasX = Math.abs(px - b.x) >= b.w / 2 + R.SHELL_R; // 옆면에서 들어옴
            if (wasX) s.vx = -s.vx; else s.vz = -s.vz;
            bounced = true;
          }
        }
        if (bounced) {
          s.x = px; s.z = pz;
          if (s.b <= 0) { dead.add(s); this.emit({ type: 'fx', fx: 'pop', x: r2(px), z: r2(pz) }); break; }
          s.b--;
          s.bounced = true;
          this.emit({ type: 'fx', fx: 'bounce', x: r2(px), z: r2(pz) });
          continue;
        }
        // 탱크
        for (const c of this.cards) {
          if (!c.alive || Math.hypot(c.x - s.x, c.z - s.z) > R.TANK_R + R.SHELL_R) continue;
          dead.add(s);
          this.emit({ type: 'fx', fx: 'hit', player: c.clientId, by: s.o, x: r2(s.x), z: r2(s.z) });
          this.damage(c, 1, s.o, now);
          break;
        }
        if (dead.has(s)) break;
        // 지뢰를 맞히면 터진다
        const mi = this.mines.findIndex((m) => Math.hypot(m.x - s.x, m.z - s.z) < 0.4);
        if (mi >= 0) { dead.add(s); this.blast(this.mines.splice(mi, 1)[0], now, s.o); break; }
      }
    }
    // 포탄끼리 부딪히면 둘 다 없어진다
    for (let i = 0; i < this.shells.length; i++) for (let j = i + 1; j < this.shells.length; j++) {
      const a = this.shells[i], b = this.shells[j];
      if (dead.has(a) || dead.has(b)) continue;
      if (Math.hypot(a.x - b.x, a.z - b.z) < 0.35) { dead.add(a); dead.add(b); this.emit({ type: 'fx', fx: 'pop', x: r2((a.x + b.x) / 2), z: r2((a.z + b.z) / 2) }); }
    }
    if (dead.size) this.shells = this.shells.filter((s) => !dead.has(s));
  }

  tickMines(now) {
    for (let i = this.mines.length - 1; i >= 0; i--) {
      const m = this.mines[i];
      if (!m || now < m.armAt) continue; // 연쇄 폭발로 이미 없어진 지뢰
      if (!this.cards.some((c) => c.alive && Math.hypot(c.x - m.x, c.z - m.z) < R.MINE_TRIGGER + R.TANK_R * 0.4)) continue;
      this.mines.splice(i, 1);
      this.blast(m, now, m.o);
    }
  }

  blast(m, now, by) {
    this.emit({ type: 'fx', fx: 'blast', x: r2(m.x), z: r2(m.z) });
    for (const c of this.cards) if (c.alive && Math.hypot(c.x - m.x, c.z - m.z) < R.MINE_BLAST) this.damage(c, R.MINE_DMG, by, now);
    W.CRATES.forEach((b, i) => { if (this.crates[i].alive && Math.hypot(b.x - m.x, b.z - m.z) < R.MINE_BLAST) { this.breakCrate(i, now); this.emit({ type: 'fx', fx: 'crate', id: i, x: b.x, z: b.z }); } });
    // 가까운 지뢰도 같이 터진다
    const chain = this.mines.filter((o) => Math.hypot(o.x - m.x, o.z - m.z) < R.MINE_BLAST);
    this.mines = this.mines.filter((o) => !chain.includes(o));
    for (const o of chain) this.blast(o, now, o.o);
  }

  breakCrate(i, now) { this.crates[i].alive = false; this.crates[i].at = now + R.CRATE_RESPAWN_MS; }

  damage(c, dmg, byId, now) {
    if (!c.alive || now < c.invUntil) return;
    c.hp -= dmg;
    if (c.hp > 0) return;
    c.hp = 0; c.alive = false; c.respawnAt = now + R.RESPAWN_MS; c.deaths++; c.v = 0;
    const by = this.cards.find((o) => o.clientId === byId && byId != null);
    if (by && by !== c) by.score++;
    this.emit({ type: 'fx', fx: 'kill', player: c.clientId, name: c.name, by: by && by !== c ? by.clientId : null, byName: by && by !== c ? by.name : null, x: r2(c.x), z: r2(c.z) });
  }

  onLeave(c) { c.alive = false; }

  onTimeUp() {
    const best = this.ranked()[0];
    this.finish(best ? `🏆 ${best.name} ${best.score}대 격파` : '');
  }

  prompt(c) {
    const now = this.now();
    if (!c.alive) return { prompt: `💥 격파됐어요! ${Math.max(1, Math.ceil((c.respawnAt - now) / 1000))}초 뒤 다시 출격`, hot: false };
    if (c.hp === 1) return { prompt: '🔧 체력 1! 수리 키트를 찾아요', hot: true };
    if (now < c.invUntil) return { prompt: '🛡️ 출격! 잠깐 무적이에요', hot: false };
    return { prompt: '🎯 A 발사 · B 지뢰', hot: false };
  }

  scoreText(c) { return `${c.score}대`; }
  rankValue(c) { return c.score * 1000 - c.deaths * 10 + c.shots * 0; }

  playerExtra(c) {
    const now = this.now();
    return {
      x: r2(c.x), z: r2(c.z), h: r2(c.h), v: r2(c.v), hp: c.hp, alive: c.alive, inv: now < c.invUntil,
      deaths: c.deaths, recoil: c.recoilAt,
      coolA: Math.max(0, c.fireReady - now) / R.FIRE_CD_MS, coolB: Math.max(0, c.mineReady - now) / R.MINE_CD_MS,
    };
  }

  snapshotExtra() {
    const now = this.now();
    return {
      shells: this.shells.map((s) => ({ id: s.id, o: s.o, x: r2(s.x), z: r2(s.z), vx: r2(s.vx), vz: r2(s.vz) })),
      mines: this.mines.map((m) => ({ id: m.id, o: m.o, x: r2(m.x), z: r2(m.z), armed: now >= m.armAt })),
      kits: this.kits,
      crates: this.crates.map((k) => (k.alive ? 1 : 0)),
    };
  }
}

function wrap(a) { return ((a + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI; }
function inside(x, z) { return x > W.BOUNDS.minX && x < W.BOUNDS.maxX && z > W.BOUNDS.minZ && z < W.BOUNDS.maxZ; }
function r2(v) { return Math.round(v * 100) / 100; }

module.exports = { TankGame };
