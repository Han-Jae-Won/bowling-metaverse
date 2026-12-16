'use strict';
/*
 * 3D 네온 볼링장 (BowlingGame extends PartyGame)
 *  - 정통 10핀 볼링 (5프레임 빠른 매치, 스트라이크/스페어 보너스 규칙 적용)
 *  - 방향키 좌우: 투구 위치/각도 조준, 상하: 스핀(커브) 조절
 *  - A: 파워 게이지 시작 / 확정 투구 (1회 탭으로 빠른 투구, 조준 중 자동 왕복 파워바)
 *  - B: 스핀 방향 전환 (좌커브 / 직구 / 우커브)
 *  - 1인 시작 시 NPC 볼러 자동 합류
 */
const { PartyGame } = require('./base');

// 10핀 정삼각형 배치 (z = -9.5 기준, 간격 0.56m)
function makePins() {
  const rows = [
    [0],
    [-0.52, 0.52],
    [-1.04, 0, 1.04],
    [-1.56, -0.52, 0.52, 1.56],
  ];
  const pins = [];
  let id = 1;
  rows.forEach((xs, r) => {
    for (const x of xs) {
      pins.push({ id: id++, x, z: -8.6 - r * 0.85, standing: true, vx: 0, vz: 0, tilt: 0 });
    }
  });
  return pins;
}

class BowlingGame extends PartyGame {
  static get kind() { return 'bowling'; }
  static get title() { return '3D 네온 볼링장'; }
  static get buttons() { return { A: '파워 투구', B: '커브 스핀' }; }
  static get tickMs() { return 33; }

  resetCard(c) {
    c.frames = []; // [{ rolls: [n, ...], score }]
    c.rolls = [];
    c.in = { x: 0, y: 0 };
    c.spin = 0; // -1, 0, +1
  }

  resetGame() {
    this.lastTick = null;
    this.turnIdx = 0;
    this.frame = 1;
    this.maxFrames = 5;
    this.rollInFrame = 1;
    this.stage = 'aim'; // aim | roll | settle
    this.aimX = 0;
    this.aimAngle = 0;
    this.powerPhase = 0;
    this.ball = { x: 0, z: 9.2, vx: 0, vz: 0, spin: 0, active: false };
    this.pins = makePins();
    this.stageAt = 0;
    this.botActAt = 0;
  }

  onStart(now) {
    if (this.cards.length < 2) this.addBot('🤖 프로볼러');
    this.lastTick = now;
    this.turnIdx = 0;
    this.frame = 1;
    this.rollInFrame = 1;
    this.pins = makePins();
    this.enterAim(now);
  }

  onLateJoin(c) { this.resetCard(c); }
  onLeave(c) {
    const idx = this.cards.indexOf(c);
    if (idx === this.turnIdx && this.phase === 'play') {
      const live = this.cards.filter((x) => x !== c && (x.bot || x.connected));
      if (!live.length) return;
      this.turnIdx = this.cards.indexOf(live[0]);
      this.enterAim(this.now());
    }
  }

  currentCard() { return this.cards[this.turnIdx] || null; }

  enterAim(now) {
    this.stage = 'aim';
    this.aimX = 0;
    this.aimAngle = 0;
    this.ball = { x: 0, z: 9.2, vx: 0, vz: 0, spin: 0, active: false };
    this.botActAt = now + 950;
    this.dirty = true;
  }

  calcBowlingScore(rolls) {
    let total = 0, i = 0;
    for (let f = 0; f < this.maxFrames && i < rolls.length; f++) {
      if (rolls[i] === 10) {
        total += 10 + (rolls[i + 1] || 0) + (rolls[i + 2] || 0);
        i += 1;
      } else {
        const a = rolls[i] || 0, b = rolls[i + 1] || 0;
        if (a + b === 10) total += 10 + (rolls[i + 2] || 0);
        else total += a + b;
        i += 2;
      }
    }
    return total;
  }

  input(clientId, msg) {
    const cur = this.currentCard();
    if (!cur || cur.clientId !== clientId) return;
    if (msg.type === 'pad') {
      cur.in = { x: clamp(Number(msg.x) || 0, -1, 1), y: clamp(Number(msg.y) || 0, -1, 1) };
      return;
    }
    if (msg.type !== 'button' || this.phase !== 'play' || this.stage !== 'aim') return;
    const now = this.now();
    if (msg.b === 'B') {
      cur.spin = cur.spin === 0 ? -1 : cur.spin === -1 ? 1 : 0;
      this.emit({ type: 'fx', fx: 'spin', player: cur.clientId, spin: cur.spin });
      this.dirty = true;
    } else if (msg.b === 'A') {
      this.throwBall(cur, now);
    }
  }

  throwBall(cur, now) {
    const power = 0.65 + 0.35 * (0.5 + 0.5 * Math.sin(this.powerPhase));
    const speed = 13.5 + power * 6.5;
    this.stage = 'roll';
    this.stageAt = now + 3200;
    this.ball = {
      x: this.aimX,
      z: 9.2,
      vx: Math.sin(this.aimAngle) * speed,
      vz: -Math.cos(this.aimAngle) * speed,
      spin: cur.spin || 0,
      active: true,
    };
    this.emit({ type: 'fx', fx: 'throw', player: cur.clientId, x: r2(this.aimX), z: 9.2 });
    this.dirty = true;
  }

  onTick(now) {
    const dt = Math.min(0.1, (now - (this.lastTick || now)) / 1000);
    this.lastTick = now;
    if (dt <= 0) return;

    const cur = this.currentCard();
    if (!cur) return;

    if (this.stage === 'aim') {
      this.powerPhase += dt * 4.2;
      if (cur.bot) {
        if (now >= this.botActAt) {
          this.aimX = (this.random() - 0.5) * 1.1;
          this.aimAngle = -this.aimX * 0.05 + (this.random() - 0.5) * 0.06;
          cur.spin = (this.random() - 0.5) > 0.2 ? 1 : -1;
          this.throwBall(cur, now);
        }
      } else {
        this.aimX = clamp(this.aimX + cur.in.x * 3.8 * dt, -2.1, 2.1);
        this.aimAngle = clamp(this.aimAngle + cur.in.y * 0.45 * dt, -0.22, 0.22);
        this.ball.x = this.aimX;
      }
      this.dirty = true;
      return;
    }

    if (this.stage === 'roll') {
      const b = this.ball;
      // 커브 훅 적용
      b.vx += b.spin * 1.55 * dt;
      b.x += b.vx * dt;
      b.z += b.vz * dt;
      // 거터(양옆 도랑)
      if (Math.abs(b.x) > 2.45) {
        b.x = Math.sign(b.x) * 2.65;
        b.vx = 0;
        b.spin = 0;
      }
      // 핀 충돌 판정 + 핀 연쇄 충돌
      for (const p of this.pins) {
        if (!p.standing) {
          p.x += p.vx * dt; p.z += p.vz * dt;
          p.tilt = Math.min(1.5, p.tilt + dt * 7);
          continue;
        }
        const dx = p.x - b.x, dz = p.z - b.z, d = Math.hypot(dx, dz);
        if (d < 0.68) {
          p.standing = false;
          const nx = dx / (d || 0.01), nz = dz / (d || 0.01);
          p.vx = nx * 6.5 + b.vx * 0.45;
          p.vz = nz * 6.5 + b.vz * 0.45;
          this.emit({ type: 'fx', fx: 'pin', x: r2(p.x), z: r2(p.z) });
        }
      }
      // 넘어지는 핀이 옆 핀을 연쇄 타격
      for (const fallen of this.pins) {
        if (fallen.standing) continue;
        for (const other of this.pins) {
          if (!other.standing) continue;
          const dx = other.x - fallen.x, dz = other.z - fallen.z, d = Math.hypot(dx, dz);
          if (d < 0.72) {
            other.standing = false;
            other.vx = (dx / (d || 0.01)) * 4.5 + fallen.vx * 0.5;
            other.vz = (dz / (d || 0.01)) * 4.5 + fallen.vz * 0.5;
          }
        }
      }

      if (b.z < -13.2 || now >= this.stageAt) {
        this.stage = 'settle';
        this.stageAt = now + 1000;
        this.scoreRoll(cur);
      }
      this.dirty = true;
      return;
    }

    if (this.stage === 'settle') {
      for (const p of this.pins) {
        if (!p.standing) { p.x += p.vx * dt * 0.5; p.z += p.vz * dt * 0.5; p.tilt = Math.min(1.55, p.tilt + dt * 6); }
      }
      if (now >= this.stageAt) this.advanceTurn(now);
      this.dirty = true;
    }
  }

  scoreRoll(cur) {
    const downNow = this.pins.filter((p) => !p.standing).length;
    const prevDown = this.rollInFrame === 2 ? (cur.rolls[cur.rolls.length - 1] || 0) : 0;
    const knocked = Math.max(0, downNow - prevDown);
    cur.rolls.push(knocked);
    cur.score = this.calcBowlingScore(cur.rolls);

    if (this.rollInFrame === 1 && knocked === 10) {
      this.emit({ type: 'fx', fx: 'strike', player: cur.clientId, label: '⚡ STRIKE!!', x: 0, z: -9 });
      this.frameDone = true;
    } else if (this.rollInFrame === 2 && downNow === 10) {
      this.emit({ type: 'fx', fx: 'spare', player: cur.clientId, label: '✨ SPARE!', x: 0, z: -9 });
      this.frameDone = true;
    } else if (this.rollInFrame === 2) {
      this.emit({ type: 'fx', fx: 'rollDone', player: cur.clientId, label: `${knocked}핀`, x: 0, z: -9 });
      this.frameDone = true;
    } else {
      this.emit({ type: 'fx', fx: 'rollDone', player: cur.clientId, label: `${knocked}핀!`, x: 0, z: -9 });
      this.frameDone = false;
    }
  }

  advanceTurn(now) {
    if (!this.frameDone && this.rollInFrame === 1) {
      this.rollInFrame = 2;
      this.enterAim(now);
      return;
    }
    // 다음 선수 또는 다음 프레임
    this.rollInFrame = 1;
    this.pins = makePins();
    this.turnIdx++;
    if (this.turnIdx >= this.cards.length) {
      this.turnIdx = 0;
      this.frame++;
      if (this.frame > this.maxFrames) {
        const best = this.ranked()[0];
        this.finish(`🎳 ${this.maxFrames}프레임 종료! 우승: ${best ? best.name : ''} (${best ? best.score : 0}점)`);
        return;
      }
    }
    this.enterAim(now);
  }

  prompt(c) {
    const cur = this.currentCard();
    if (!cur) return { prompt: '🎳 볼링 준비 중…', hot: false };
    if (cur === c) {
      const spinLabel = c.spin < 0 ? '↙좌커브' : c.spin > 0 ? '↘우커브' : '⬆직구';
      return { prompt: `🎳 ${this.frame}/${this.maxFrames}F (${this.rollInFrame}구) · ${spinLabel} · A 투구 / B 커브`, hot: this.stage === 'aim' };
    }
    return { prompt: `🎳 ${cur.name} 투구 중 (${this.frame}/${this.maxFrames}F)`, hot: false };
  }

  scoreText(c) { return `${c.score}점`; }
  rankValue(c) { return c.score; }

  playerExtra(c) {
    return {
      rolls: c.rolls,
      spin: c.spin,
      myTurn: this.currentCard() === c,
    };
  }

  snapshotExtra() {
    const cur = this.currentCard();
    return {
      tableMode: 'bowling',
      frame: this.frame,
      maxFrames: this.maxFrames,
      rollInFrame: this.rollInFrame,
      stage: this.stage,
      currentId: cur ? cur.clientId : null,
      currentName: cur ? cur.name : '',
      aimX: r2(this.aimX),
      aimAngle: r2(this.aimAngle),
      power: r2(0.5 + 0.5 * Math.sin(this.powerPhase)),
      spin: cur ? cur.spin : 0,
      ball: { x: r2(this.ball.x), z: r2(this.ball.z), active: this.ball.active },
      pins: this.pins.map((p) => ({ id: p.id, x: r2(p.x), z: r2(p.z), standing: p.standing, tilt: r2(p.tilt) })),
    };
  }
}

function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
function r2(v) { return Math.round(v * 100) / 100; }

module.exports = { BowlingGame };
