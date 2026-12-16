'use strict';
/*
 * 🐍 뱀 대결: 새벽 이끼 낀 돌 정원에서 각자 뱀 한 마리. 2분 30초 뒤 가장 긴 뱀이 1등.
 *  - 휴대폰은 게임패드: 방향키 {type:'pad', x, y} 쪽으로 머리를 돌린다(멈추지 않고 계속 기어감).
 *    A = 빨리 기기(누를 때마다 1.2초, 몸이 조금씩 줄고 조각을 흘림), B = 독 뱉기(맞으면 잠깐 마비)
 *  - 알 +1, 황금 딱정벌레 +3 마디.
 *  - 머리가 담·기둥·다른 뱀 몸에 닿으면 탈락: 몸이 조각이 되어 흩어지고 3초 뒤 짧은 뱀으로 다시 시작.
 * 서버가 50ms마다 계산하고, 화면은 받은 마디를 부드러운 곡선으로 이어 그린다.
 */
const { PartyGame } = require('./base');
const W = require('../../public/snake-world.js');

const R = W.RULES;
const SPRINT_PRESS_MS = 1200;
const MAX_MORSELS = 60;
const FOOD_TYPES = Object.keys(W.FOODS).filter((k) => W.FOODS[k].w > 0);

class SnakeGame extends PartyGame {
  static get kind() { return 'snake'; }
  static get title() { return '뱀 대결'; }
  static get tickMs() { return 33; }
  static get buttons() { return { A: '빨리', B: '독' }; }
  static get defaultName() { return '뱀'; }

  resetCard(c) {
    c.in = { x: 0, y: 0 };
    c.seg = []; c.h = 0; c.alive = true; c.respawnAt = 0; c.ghostUntil = 0;
    c.sprintUntil = 0; c.sprintCost = 0; c.venomReady = 0; c.stunUntil = 0;
    c.grow = 0; c.kills = 0; c.deaths = 0; c.best = R.START_LEN;
  }

  resetGame() {
    this.foods = [];
    this.venoms = [];
    this.seq = 0;
    this.nextSpawn = 0;
    this.lastTick = null;
  }

  spawnSnake(c, now) {
    // 다른 뱀 머리에서 먼 곳, 가운데를 보며
    let best = null, bd = -1;
    for (let i = 0; i < 12; i++) {
      const a = (i / 12 + 1 / 24) * Math.PI * 2 + (this.random() - 0.5) * 0.2, d = W.RADIUS - 3.2;
      const x = Math.cos(a) * d, z = Math.sin(a) * d;
      // 시작 자리와 앞으로 4m(가운데 쪽)가 비어 있어야 한다
      let blocked = false;
      for (let k = 0; k <= 8 && !blocked; k++) blocked = W.hitsWall(x * (1 - k * 0.5 / d), z * (1 - k * 0.5 / d), 0.9);
      if (blocked) continue;
      const others = this.cards.filter((o) => o !== c && o.alive && o.seg.length);
      const dd = others.length ? Math.min(...others.map((o) => Math.hypot(o.seg[0].x - x, o.seg[0].z - z))) : 100;
      if (dd > bd) { bd = dd; best = { x, z }; }
    }
    best = best || W.freeSpot(this.random);
    c.h = Math.atan2(-best.x, -best.z);
    c.seg = [];
    // 몸은 머리 뒤쪽(담 쪽)으로 담 따라 휘게
    for (let i = 0; i < R.START_LEN; i++) {
      c.seg.push({ x: best.x - Math.sin(c.h) * R.SPACING * i * 0.6, z: best.z - Math.cos(c.h) * R.SPACING * i * 0.6 });
    }
    c.alive = true; c.grow = 0; c.ghostUntil = now + R.GHOST_MS; c.stunUntil = 0; c.sprintUntil = 0;
  }

  onStart(now) {
    if (this.cards.length === 1) {
      this.addBot('🤖 뱀1');
      this.addBot('🤖 뱀2');
    }
    for (const c of this.cards) c.alive = false;
    for (const c of this.cards) this.spawnSnake(c, now);
    for (let i = 0; i < 22; i++) this.spawnFood();
    this.lastTick = now;
    this.nextSpawn = now + R.SPAWN_MS;
    this.endsAt = now + R.DURATION_MS;
  }

  onLateJoin(c) { this.spawnSnake(c, this.now()); }
  onLeave(c) { if (c.alive) this.kill(c, null, this.now(), false); }

  spawnFood(at, type) {
    if (!type) {
      const total = FOOD_TYPES.reduce((s, k) => s + W.FOODS[k].w, 0);
      let r = this.random() * total;
      type = FOOD_TYPES.find((k) => (r -= W.FOODS[k].w) < 0) || 'egg';
    }
    if (type === 'morsel') {
      let morsels = 0, oldest = -1;
      for (let i = 0; i < this.foods.length; i++) {
        if (this.foods[i].t === 'morsel') { if (oldest < 0) oldest = i; morsels++; }
      }
      if (morsels >= MAX_MORSELS && oldest >= 0) this.foods.splice(oldest, 1);
    }
    let p = at;
    if (!p || W.hitsWall(p.x, p.z, 0.3)) p = W.freeSpot(this.random, 0.8);
    this.foods.push({ id: ++this.seq, t: type, x: r2(p.x), z: r2(p.z) });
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
    if (now < c.stunUntil) return;
    if (msg.b === 'A') {
      if (c.seg.length > R.MIN_SPRINT_LEN) { c.sprintUntil = now + SPRINT_PRESS_MS; this.emit({ type: 'fx', fx: 'sprint', player: c.clientId }); }
    } else if (msg.b === 'B' && now >= c.venomReady) {
      c.venomReady = now + R.VENOM_CD_MS;
      const hd = c.seg[0];
      const dx = Math.sin(c.h), dz = Math.cos(c.h);
      this.venoms.push({ id: ++this.seq, o: c.clientId, x: hd.x + dx * 0.4, z: hd.z + dz * 0.4, vx: dx * R.VENOM_SPEED, vz: dz * R.VENOM_SPEED, left: R.VENOM_RANGE });
      this.emit({ type: 'fx', fx: 'spit', player: c.clientId, x: r2(hd.x), z: r2(hd.z), h: r2(c.h) });
    }
    this.dirty = true;
  }

  stepBots(now) {
    const dangerAt = (c, x, z) => {
      if (W.hitsWall(x, z, R.HEAD_R + 0.55)) return true;
      for (const o of this.cards) {
        if (o === c || !o.alive || now < o.ghostUntil) continue;
        for (let i = 0; i < o.seg.length; i += 2) {
          if (Math.hypot(o.seg[i].x - x, o.seg[i].z - z) < 0.9) return true;
        }
      }
      return false;
    };

    for (const c of this.cards) {
      if (!c.bot || !c.alive || !c.seg.length || now < c.stunUntil) continue;
      const hd = c.seg[0];
      // 앞쪽 2.0m 위험 확인
      let goalAngle = c.h;
      const aheadDanger = dangerAt(c, hd.x + Math.sin(c.h) * 2.0, hd.z + Math.cos(c.h) * 2.0);
      if (aheadDanger) {
        // 안전한 방향 탐색
        let safeAngle = Math.atan2(-hd.x, -hd.z);
        for (let k = 1; k <= 8; k++) {
          const a = c.h + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * (Math.PI / 5);
          if (!dangerAt(c, hd.x + Math.sin(a) * 2.2, hd.z + Math.cos(a) * 2.2)) { safeAngle = a; break; }
        }
        goalAngle = safeAngle;
      } else {
        // 가장 가치 좋은 먹이 추적
        let best = null, bs = -1;
        for (const f of this.foods) {
          const d = Math.hypot(f.x - hd.x, f.z - hd.z);
          const sc = W.FOODS[f.t].grow / (d + 1);
          if (sc > bs) { bs = sc; best = f; }
        }
        if (best) goalAngle = Math.atan2(best.x - hd.x, best.z - hd.z);
        // 앞쪽 적에게 독 뱉기
        if (now >= c.venomReady) {
          const enemy = this.cards.find((o) => {
            if (o === c || !o.alive || !o.seg.length) return false;
            const dx = o.seg[0].x - hd.x, dz = o.seg[0].z - hd.z, d = Math.hypot(dx, dz);
            return d < 5.5 && Math.abs(wrap(Math.atan2(dx, dz) - c.h)) < 0.25;
          });
          if (enemy) this.input(c.clientId, { type: 'button', b: 'B' });
        }
      }
      c.in = { x: Math.sin(goalAngle), y: -Math.cos(goalAngle) };
    }
  }

  onTick(now) {
    const dt = Math.min(0.1, (now - (this.lastTick || now)) / 1000);
    this.lastTick = now;
    if (dt <= 0) return;

    this.stepBots(now);

    for (const c of this.cards) if (!c.alive && c.connected && now >= c.respawnAt) { this.spawnSnake(c, now); this.emit({ type: 'fx', fx: 'spawn', player: c.clientId, x: r2(c.seg[0].x), z: r2(c.seg[0].z) }); }

    // 움직임
    const live = this.cards.filter((c) => c.alive);
    for (const c of live) {
      const stunned = now < c.stunUntil;
      const ix = c.connected && !stunned ? c.in.x : 0, iz = c.connected && !stunned ? -c.in.y : 0;
      if (Math.hypot(ix, iz) > 0.2) {
        const diff = wrap(Math.atan2(ix, iz) - c.h);
        c.h = wrap(c.h + Math.sign(diff) * Math.min(Math.abs(diff), R.TURN * dt));
      }
      const sprint = now < c.sprintUntil && c.seg.length > R.MIN_SPRINT_LEN && !stunned;
      const sp = stunned ? R.SPEED * 0.35 : sprint ? R.SPRINT_SPEED : R.SPEED;
      if (sprint) {
        c.sprintCost += dt * 1000;
        if (c.sprintCost >= R.SPRINT_COST_MS) {
          c.sprintCost = 0;
          const tail = c.seg.pop();
          this.spawnFood(tail, 'morsel');
        }
      }
      const hd = c.seg[0];
      const nh = { x: hd.x + Math.sin(c.h) * sp * dt, z: hd.z + Math.cos(c.h) * sp * dt };
      c.seg[0] = nh;
      // 몸이 머리를 따라간다(사슬처럼)
      for (let i = 1; i < c.seg.length; i++) {
        const a = c.seg[i - 1], b = c.seg[i];
        const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz);
        if (d > R.SPACING) { b.x = a.x + dx / d * R.SPACING; b.z = a.z + dz / d * R.SPACING; }
      }
      if (c.grow > 0) { const t = c.seg[c.seg.length - 1]; c.seg.push({ x: t.x, z: t.z }); c.grow--; }
      c.best = Math.max(c.best, c.seg.length);
    }

    // 충돌: 담·기둥, 다른 뱀
    const dead = new Map(); // card -> killer
    for (const c of live) {
      const hd = c.seg[0];
      if (W.hitsWall(hd.x, hd.z, R.HEAD_R)) { dead.set(c, null); continue; }
      if (now < c.ghostUntil) continue;
      for (const o of live) {
        if (o === c || now < o.ghostUntil) continue;
        const oh = o.seg[0];
        if (Math.hypot(oh.x - hd.x, oh.z - hd.z) < R.HEAD_R * 2) { dead.set(c, null); dead.set(o, null); break; } // 머리끼리
        let hit = false;
        for (let i = 2; i < o.seg.length; i++) {
          const s = o.seg[i];
          if (Math.abs(s.x - hd.x) < 0.6 && Math.abs(s.z - hd.z) < 0.6 && Math.hypot(s.x - hd.x, s.z - hd.z) < R.HEAD_R + R.BODY_R) { hit = true; break; }
        }
        if (hit) { dead.set(c, o); break; }
      }
    }
    for (const [c, by] of dead) this.kill(c, by, now, true);

    // 먹기
    for (const c of this.cards) {
      if (!c.alive) continue;
      const hd = c.seg[0];
      for (let i = this.foods.length - 1; i >= 0; i--) {
        const f = this.foods[i];
        if (Math.abs(f.x - hd.x) > R.EAT_R || Math.abs(f.z - hd.z) > R.EAT_R || Math.hypot(f.x - hd.x, f.z - hd.z) > R.EAT_R) continue;
        this.foods.splice(i, 1);
        const g = W.FOODS[f.t].grow;
        c.grow += g;
        this.emit({ type: 'fx', fx: 'eat', player: c.clientId, food: f.t, grow: g, x: f.x, z: f.z });
      }
    }
    if (now >= this.nextSpawn) {
      if (this.foods.filter((f) => f.t !== 'morsel').length < R.MAX_FOOD) this.spawnFood();
      this.nextSpawn = now + R.SPAWN_MS;
    }
    this.tickVenom(now, dt);
    for (const c of this.cards) c.score = c.alive ? c.seg.length + c.grow : 0;
    this.dirty = true;
  }

  tickVenom(now, dt) {
    for (let i = this.venoms.length - 1; i >= 0; i--) {
      const v = this.venoms[i];
      const step = Math.hypot(v.vx, v.vz) * dt;
      v.x += v.vx * dt; v.z += v.vz * dt; v.left -= step;
      let gone = v.left <= 0 || W.hitsWall(v.x, v.z, 0.1);
      if (!gone) {
        for (const c of this.cards) {
          if (!c.alive || c.clientId === v.o || now < c.ghostUntil) continue;
          if (c.seg.some((s, k) => k % 2 === 0 && Math.hypot(s.x - v.x, s.z - v.z) < R.BODY_R + 0.2)) {
            c.stunUntil = now + R.STUN_MS;
            this.emit({ type: 'fx', fx: 'stun', player: c.clientId, by: v.o, x: r2(v.x), z: r2(v.z) });
            gone = true;
            break;
          }
        }
      }
      if (gone) { this.venoms.splice(i, 1); this.emit({ type: 'fx', fx: 'splat', x: r2(v.x), z: r2(v.z) }); }
    }
  }

  kill(c, by, now, drop) {
    if (!c.alive) return;
    c.alive = false; c.respawnAt = now + R.RESPAWN_MS; c.deaths++;
    if (by && by !== c) by.kills++;
    if (drop) for (let i = 0; i < c.seg.length; i += 2) this.spawnFood({ x: c.seg[i].x + (this.random() - 0.5) * 0.4, z: c.seg[i].z + (this.random() - 0.5) * 0.4 }, 'morsel');
    const hd = c.seg[0] || { x: 0, z: 0 };
    this.emit({ type: 'fx', fx: 'die', player: c.clientId, name: c.name, by: by && by !== c ? by.clientId : null, byName: by && by !== c ? by.name : null, x: r2(hd.x), z: r2(hd.z), len: c.seg.length });
    c.seg = [];
    c.score = 0;
  }

  onTimeUp() {
    for (const c of this.cards) c.score = c.alive ? c.seg.length + c.grow : 0;
    const best = this.ranked()[0];
    this.finish(best ? `🏆 ${best.name} ${best.score}마디` : '');
  }

  prompt(c) {
    const now = this.now();
    if (!c.alive) return { prompt: `💀 탈락! ${Math.max(1, Math.ceil((c.respawnAt - now) / 1000))}초 뒤 다시 시작`, hot: false };
    if (now < c.stunUntil) return { prompt: '🟢 독에 마비! 잠깐 못 움직여요', hot: true };
    if (now < c.ghostUntil) return { prompt: '👻 잠깐 다른 뱀을 통과해요', hot: false };
    return { prompt: '🥚 먹고 길어져요 · A 빨리 · B 독', hot: false };
  }

  scoreText(c) { return `${c.score}마디`; }
  rankValue(c) { return c.score * 1000 + c.kills * 10 + c.best * 0.01; }

  playerExtra(c) {
    const now = this.now();
    // 마디는 0.1m 단위 정수로 납작하게 보내 데이터를 줄인다
    const s = [];
    for (const p of c.seg) s.push(Math.round(p.x * 10), Math.round(p.z * 10));
    return {
      s, h: r2(c.h), alive: c.alive, ghost: now < c.ghostUntil, stun: now < c.stunUntil, sprint: now < c.sprintUntil && c.alive,
      kills: c.kills, deaths: c.deaths, best: c.best,
      coolA: 0, coolB: Math.max(0, c.venomReady - now) / R.VENOM_CD_MS,
    };
  }

  snapshotExtra() {
    return {
      foods: this.foods,
      venoms: this.venoms.map((v) => ({ id: v.id, o: v.o, x: r2(v.x), z: r2(v.z), vx: r2(v.vx), vz: r2(v.vz) })),
    };
  }
}

function wrap(a) { return ((a + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI; }
function r2(v) { return Math.round(v * 100) / 100; }

module.exports = { SnakeGame };
