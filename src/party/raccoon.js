'use strict';
/*
 * 🦝 너구리 야식 대작전: 밤 마당에서 각자 너구리 한 마리. 2분 동안 먹이를 가장 많이 모으면 1등.
 *  - 휴대폰은 게임패드: 방향키 {type:'pad', x, y}(-1~1, y+는 앞=화면 위쪽), 버튼 {type:'button', b:'A'|'B'}
 *    A = 대시(짧게 빨리), B = 쓰레기통 뒤지기(가까이서 누르면 먹이가 쏟아짐)
 *  - 먹이: 사과 1, 옥수수 2, 생선 3, 황금알 5점. 가까이 가면 자동으로 먹는다.
 *  - 마당 개가 돌아다니다 가까운 너구리를 쫓는다. 잡히면 잠깐 기절하고 모은 점수 30%를 떨어뜨린다.
 * 서버가 50ms마다 움직임을 계산하고(권위 있는 시뮬레이션), 게임 화면은 받은 위치를 부드럽게 이어 그린다.
 */
const { PartyGame } = require('./base');
const W = require('../../public/raccoon-world.js');

const R = W.RULES;
const FOOD_TYPES = Object.keys(W.FOODS);

class RaccoonGame extends PartyGame {
  static get kind() { return 'raccoon'; }
  static get title() { return '너구리 야식 대작전'; }
  static get tickMs() { return 33; }
  static get buttons() { return { A: '대시', B: '뒤지기' }; }
  static get defaultName() { return '너구리'; }

  resetCard(c) {
    c.x = 0; c.z = 10; c.h = Math.PI; c.vx = 0; c.vz = 0;
    c.in = { x: 0, y: 0 };
    c.dashUntil = 0; c.dashReady = 0; c.stunUntil = 0;
    c.eaten = 0;
  }

  resetGame() {
    this.foods = [];
    this.foodSeq = 0;
    this.cans = W.CANS.map(() => ({ until: 0 }));
    this.dog = { x: 0, z: -8, h: 0, mode: 'patrol', wp: 0, until: 0, target: null };
    this.nextSpawn = 0;
    this.lastTick = null;
  }

  placeStart() {
    const list = this.cards;
    list.forEach((c, i) => {
      const n = list.length;
      c.x = (i - (n - 1) / 2) * 2.2;
      c.z = 10.5;
      c.h = Math.PI; // 북쪽(집)을 바라봄
    });
  }

  onStart(now) {
    if (this.cards.length === 1) {
      this.addBot('🤖 너구리1');
      this.addBot('🤖 너구리2');
    }
    this.placeStart();
    for (let i = 0; i < 14; i++) this.spawnFood();
    this.nextSpawn = now + R.SPAWN_MS;
    this.lastTick = now;
    this.endsAt = now + R.DURATION_MS;
  }

  onLateJoin(c) { const p = W.freeSpot(this.random); c.x = p.x; c.z = p.z; }

  spawnFood(at, type) {
    if (this.foods.length >= R.MAX_FOOD + 12) return;
    if (!type) {
      const total = FOOD_TYPES.reduce((s, k) => s + W.FOODS[k].w, 0);
      let r = this.random() * total;
      type = FOOD_TYPES.find((k) => (r -= W.FOODS[k].w) < 0) || 'apple';
    }
    const p = at ? W.resolve(at.x, at.z, 0.25) : W.freeSpot(this.random);
    this.foods.push({ id: ++this.foodSeq, t: type, x: round2(p.x), z: round2(p.z) });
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
    if (now < c.stunUntil) return;
    if (msg.b === 'A' && now >= c.dashReady) {
      c.dashUntil = now + R.DASH_MS;
      c.dashReady = now + R.DASH_COOLDOWN_MS;
      this.emit({ type: 'fx', fx: 'dash', player: c.clientId });
      this.dirty = true;
    } else if (msg.b === 'B') {
      W.CANS.forEach((can, i) => {
        if (now < this.cans[i].until || Math.hypot(c.x - can.x, c.z - can.z) > R.CAN_DIST + can.r) return;
        this.cans[i].until = now + R.CAN_COOLDOWN_MS;
        for (let k = 0; k < R.CAN_SPILL; k++) {
          const a = this.random() * Math.PI * 2, d = 0.9 + this.random() * 0.8;
          this.spawnFood({ x: can.x + Math.cos(a) * d, z: can.z + Math.sin(a) * d }, k === 0 ? 'fish' : null);
        }
        this.emit({ type: 'fx', fx: 'spill', can: i, player: c.clientId });
        this.dirty = true;
      });
    }
  }

  stepBots(now) {
    const dog = this.dog;
    for (const c of this.cards) {
      if (!c.bot) continue;
      if (now < c.stunUntil) { c.in = { x: 0, y: 0 }; continue; }
      const dDog = Math.hypot(c.x - dog.x, c.z - dog.z);
      // 개가 쫓아오거나 너무 가까우면 도망 + 대시
      if ((dog.mode === 'chase' && dog.target === c.clientId) || dDog < 3.6) {
        const dx = c.x - dog.x, dz = c.z - dog.z, m = Math.hypot(dx, dz) || 1;
        c.in = { x: dx / m, y: -(dz / m) };
        if (dDog < 3.5 && now >= c.dashReady) this.input(c.clientId, { type: 'button', b: 'A' });
        continue;
      }
      // 가까운 쓰레기통이 준비돼 있으면 뒤지기
      let canGoal = null, canDist = 4.2;
      W.CANS.forEach((can, i) => {
        if (now < this.cans[i].until) return;
        const d = Math.hypot(can.x - c.x, can.z - c.z);
        if (d < canDist) { canDist = d; canGoal = can; }
      });
      if (canGoal) {
        if (canDist <= R.CAN_DIST + canGoal.r) {
          this.input(c.clientId, { type: 'button', b: 'B' });
        } else {
          const dx = canGoal.x - c.x, dz = canGoal.z - c.z;
          c.in = { x: dx / canDist, y: -(dz / canDist) };
        }
        continue;
      }
      // 가치/거리 비율이 가장 좋은 먹이로 이동
      let best = null, bs = -1;
      for (const f of this.foods) {
        const d = Math.hypot(f.x - c.x, f.z - c.z);
        const sc = W.FOODS[f.t].pts / (d + 1.2);
        if (sc > bs) { bs = sc; best = f; }
      }
      if (best) {
        const dx = best.x - c.x, dz = best.z - c.z, m = Math.hypot(dx, dz) || 1;
        c.in = { x: dx / m, y: -(dz / m) };
      } else {
        c.in = { x: 0, y: 0 };
      }
    }
  }

  onTick(now) {
    const dt = Math.min(0.1, (now - (this.lastTick || now)) / 1000);
    this.lastTick = now;
    if (dt <= 0) return;

    this.stepBots(now);

    // 너구리 움직임
    for (const c of this.cards) {
      if (!c.connected) { c.in = { x: 0, y: 0 }; }
      const stunned = now < c.stunUntil;
      const dash = now < c.dashUntil;
      let tx = stunned ? 0 : c.in.x, tz = stunned ? 0 : -c.in.y;
      const sp = dash ? R.DASH_SPEED : R.SPEED;
      if (dash && Math.hypot(tx, tz) < 0.2) { tx = Math.sin(c.h); tz = Math.cos(c.h); }
      const wantVx = tx * sp, wantVz = tz * sp;
      const k = Math.min(1, (dash ? 40 : R.ACCEL) * dt / sp);
      c.vx += (wantVx - c.vx) * k;
      c.vz += (wantVz - c.vz) * k;
      const p = W.resolve(c.x + c.vx * dt, c.z + c.vz * dt, R.RADIUS);
      c.vx = (p.x - c.x) / dt; c.vz = (p.z - c.z) / dt;
      c.x = p.x; c.z = p.z;
      if (Math.hypot(c.vx, c.vz) > 0.4) c.h = Math.atan2(c.vx, c.vz);
    }
    // 너구리끼리 밀기
    for (let i = 0; i < this.cards.length; i++) for (let j = i + 1; j < this.cards.length; j++) {
      const a = this.cards[i], b = this.cards[j];
      const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz), m = R.RADIUS * 2;
      if (d > 0 && d < m) {
        const push = (m - d) / 2;
        const pa = W.resolve(a.x - dx / d * push, a.z - dz / d * push, R.RADIUS);
        const pb = W.resolve(b.x + dx / d * push, b.z + dz / d * push, R.RADIUS);
        a.x = pa.x; a.z = pa.z; b.x = pb.x; b.z = pb.z;
      }
    }
    // 먹기
    for (const c of this.cards) {
      if (now < c.stunUntil || !this.canPick(c)) continue;
      for (let i = this.foods.length - 1; i >= 0; i--) {
        const f = this.foods[i];
        if (Math.hypot(f.x - c.x, f.z - c.z) > R.PICK_DIST) continue;
        this.foods.splice(i, 1);
        const pts = W.FOODS[f.t].pts;
        this.onPick(c, pts);
        this.emit({ type: 'fx', fx: 'eat', player: c.clientId, food: f.t, pts, x: f.x, z: f.z });
        if (!this.canPick(c)) break;
      }
    }
    if (now >= this.nextSpawn) {
      if (this.foods.length < R.MAX_FOOD) this.spawnFood();
      this.nextSpawn = now + R.SPAWN_MS;
    }
    this.tickDog(now, dt);
    this.dirty = true;
  }

  tickDog(now, dt) {
    const d = this.dog;
    const live = this.cards.filter((c) => c.connected && now >= c.stunUntil);
    const nearest = () => {
      let best = null, bd = Infinity;
      for (const c of live) { const dd = Math.hypot(c.x - d.x, c.z - d.z); if (dd < bd) { bd = dd; best = c; } }
      return { c: best, dist: bd };
    };
    let goal = null, speed = 0;
    if (d.mode === 'rest') {
      if (now >= d.until) d.mode = 'patrol';
    } else if (d.mode === 'patrol') {
      const n = nearest();
      if (n.c && n.dist < R.DOG_SEE) {
        d.mode = 'chase'; d.target = n.c.clientId; d.until = now + R.DOG_CHASE_MS;
        this.emit({ type: 'fx', fx: 'bark', player: n.c.clientId });
      } else {
        const wp = W.DOG_PATH[d.wp];
        if (Math.hypot(wp[0] - d.x, wp[1] - d.z) < 0.6) d.wp = (d.wp + 1) % W.DOG_PATH.length;
        goal = W.DOG_PATH[d.wp]; speed = R.DOG_SPEED;
      }
    }
    if (d.mode === 'chase') {
      const t = live.find((c) => c.clientId === d.target);
      if (!t || now >= d.until) { d.mode = 'rest'; d.until = now + R.DOG_REST_MS; }
      else {
        goal = [t.x, t.z]; speed = R.DOG_CHASE_SPEED;
        if (Math.hypot(t.x - d.x, t.z - d.z) < R.DOG_CATCH) this.caught(t, now);
      }
    }
    if (goal && speed) {
      const dx = goal[0] - d.x, dz = goal[1] - d.z, dist = Math.hypot(dx, dz);
      if (dist > 0.01) {
        const step = Math.min(dist, speed * dt);
        const p = W.resolve(d.x + dx / dist * step, d.z + dz / dist * step, 0.4);
        d.x = p.x; d.z = p.z;
        d.h = Math.atan2(dx, dz);
      }
      d.speed = speed;
    } else d.speed = 0;
  }

  caught(c, now) {
    const d = this.dog;
    c.stunUntil = now + R.STUN_MS;
    c.vx = 0; c.vz = 0;
    const lost = this.dropLoot(c);
    for (let k = 0; k < Math.min(lost, 6); k++) {
      const a = (k / 6) * Math.PI * 2 + this.random();
      this.spawnFood({ x: c.x + Math.cos(a) * 1.3, z: c.z + Math.sin(a) * 1.3 }, 'apple');
    }
    this.emit({ type: 'fx', fx: 'caught', player: c.clientId, name: c.name, lost });
    d.mode = 'rest'; d.until = now + R.DOG_REST_MS;
  }

  // 도둑 찾기(thief.js)처럼 규칙만 다른 게임이 바꿔 끼우는 부분
  canPick() { return true; }
  onPick(c, pts) { c.score += pts; c.eaten++; }
  dropLoot(c) {
    const lost = c.score > 0 ? Math.max(1, Math.round(c.score * R.DROP_RATIO)) : 0;
    c.score -= lost;
    return lost;
  }

  onTimeUp() {
    const best = this.ranked()[0];
    this.finish(best ? `🏆 ${best.name} ${best.score}점` : '');
  }

  prompt(c) {
    const now = this.now();
    if (now < c.stunUntil) return { prompt: '🐕 개한테 잡혔어요! 잠깐 기절…', hot: false };
    if (this.dog.mode === 'chase' && this.dog.target === c.clientId) return { prompt: '🐕 개가 쫓아와요! A로 대시!', hot: true };
    const can = W.CANS.some((k, i) => now >= this.cans[i].until && Math.hypot(c.x - k.x, c.z - k.z) < R.CAN_DIST + k.r);
    if (can) return { prompt: '🗑️ 쓰레기통 앞! B로 뒤지기', hot: true };
    return { prompt: '🍎 먹이를 찾아 돌아다녀요', hot: false };
  }

  scoreText(c) { return `${c.score}점`; }
  rankValue(c) { return c.score * 1000 + c.eaten; }

  playerExtra(c) {
    const now = this.now();
    return {
      x: round2(c.x), z: round2(c.z), h: round2(c.h), v: round2(Math.hypot(c.vx, c.vz)),
      stun: now < c.stunUntil, dash: now < c.dashUntil, dashIn: Math.max(0, c.dashReady - now),
      coolA: Math.max(0, c.dashReady - now) / R.DASH_COOLDOWN_MS,
    };
  }

  snapshotExtra() {
    const now = this.now();
    const d = this.dog;
    return {
      foods: this.foods,
      cans: this.cans.map((k) => (now < k.until ? 1 : 0)),
      dog: { x: round2(d.x), z: round2(d.z), h: round2(d.h), mode: d.mode, v: d.speed || 0, target: d.mode === 'chase' ? d.target : null },
    };
  }
}

function round2(v) { return Math.round(v * 100) / 100; }

module.exports = { RaccoonGame };
