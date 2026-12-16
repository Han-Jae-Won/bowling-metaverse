/*
 * 볼링 레인 물리 (cannon-es). 브라우저와 Node 테스트에서 같이 쓴다.
 *
 * 좌표: y 위쪽, x 오른쪽(+), 레인은 -z 방향으로 뻗는다. 파울라인이 z=0, 헤드핀이 z=-LANE_LEN.
 *
 * 투구 데이터(서버 프로토콜 그대로)
 *   speed m/s, angle 도(+오른쪽), spin 도/초(+면 오른쪽으로 휨), aim -1~1(서는 위치)
 *
 * 훅은 "가짜 힘"이 아니라 공과 레인 사이의 미끄럼 마찰로 만든다.
 * 레인 앞쪽은 기름이 있어 마찰이 작고(공이 미끄러짐), 뒤쪽은 말라서 마찰이 커서
 * 공의 옆회전이 레인을 붙잡으며 휘어진다. 실제 볼링과 같은 원리.
 */
import * as CANNON from 'cannon-es';

export const DIM = {
  LANE_LEN: 18.29,          // 파울라인 ~ 헤드핀
  LANE_W: 1.0541,
  GUTTER_W: 0.235,
  GUTTER_DEPTH: 0.06,
  DECK_END: 18.29 + 1.05,   // 핀 덱 끝(그 뒤는 피트)
  PIT_LEN: 1.3,
  BALL_R: 0.109,
  BALL_MASS: 6.8,           // 15파운드
  PIN_H: 0.381,
  PIN_R: 0.0605,
  PIN_MASS: 1.55,
  PIN_COM: 0.145,           // 핀 무게중심 높이(바닥에서)
  PIN_GAP: 0.3048,          // 핀 사이 12인치
  OIL_LEN: 12.2,            // 기름 패턴 길이(40피트)
  MU_OIL: 0.04,
  MU_DRY: 0.2,
  SPIN_GAIN: 1.0,           // 손목 비틀기(도/초) → 공 옆회전(rad/s) 배율
  SPIN_MAX: 30,             // rad/s 상한(약 290rpm)
};

/** 핀 10개 위치. 0번이 헤드핀(1번 핀), 표준 번호 순서(1, 2-3, 4-6, 7-10). */
export function pinSpots() {
  const out = [];
  for (let row = 0; row < 4; row++) {
    for (let i = 0; i <= row; i++) {
      out.push({ x: (i - row / 2) * DIM.PIN_GAP, z: -(DIM.LANE_LEN + row * DIM.PIN_GAP * Math.sqrt(3) / 2) });
    }
  }
  return out;
}

/** 레인 위치(앞에서부터 거리 m)에 따른 공-레인 마찰 계수 */
export function laneFriction(dist) {
  const { OIL_LEN, MU_OIL, MU_DRY } = DIM;
  if (dist <= OIL_LEN - 1) return MU_OIL;
  if (dist >= OIL_LEN + 0.5) return MU_DRY;
  const t = (dist - (OIL_LEN - 1)) / 1.5;
  return MU_OIL + (MU_DRY - MU_OIL) * t * t * (3 - 2 * t);
}

export class LaneSim {
  constructor() {
    const world = new CANNON.World({ gravity: new CANNON.Vec3(0, -9.81, 0) });
    world.allowSleep = true;
    world.broadphase = new CANNON.SAPBroadphase(world);
    world.solver.iterations = 12;
    this.world = world;

    const mLane = new CANNON.Material('lane');
    const mBall = new CANNON.Material('ball');
    const mPin = new CANNON.Material('pin');
    const mWall = new CANNON.Material('wall');
    const cm = (a, b, friction, restitution) => world.addContactMaterial(new CANNON.ContactMaterial(a, b, { friction, restitution }));
    cm(mBall, mLane, 0, 0);       // 레인 위 마찰은 아래 _laneFriction()이 직접 계산
    cm(mBall, mPin, 0.08, 0.55);
    cm(mPin, mPin, 0.15, 0.45);
    cm(mPin, mLane, 0.35, 0.25);
    cm(mPin, mWall, 0.2, 0.4);
    cm(mBall, mWall, 0.1, 0.3);
    this.mat = { mLane, mBall, mPin, mWall };

    this._buildLane();
    this._buildBall();
    this._buildPins();

    world.addEventListener('preStep', () => this._laneFriction());
    world.addEventListener('postStep', () => this._watch());

    this.phase = 'idle';   // idle → rolling → settling → done
    this.time = 0;
    this.throwData = null;
    this.result = null;
    this.onDone = null;
  }

  // ---------- 만들기 ----------
  _box(w, h, d, x, y, z, material) {
    const b = new CANNON.Body({ mass: 0, material });
    b.addShape(new CANNON.Box(new CANNON.Vec3(w / 2, h / 2, d / 2)));
    b.position.set(x, y, z);
    this.world.addBody(b);
    return b;
  }

  _buildLane() {
    const { LANE_W, GUTTER_W, GUTTER_DEPTH, DECK_END, PIT_LEN } = DIM;
    const { mLane, mWall } = this.mat;
    const T = 0.2; // 바닥 두께
    const len = DECK_END + 3;           // 어프로치(뒤쪽 3m) 포함
    const zc = 3 - len / 2;
    // 레인 + 핀 덱 (윗면 y=0)
    this._box(LANE_W, T, len, 0, -T / 2, zc, mLane);
    // 거터 바닥과 바깥 벽
    const gx = LANE_W / 2 + GUTTER_W / 2;
    const outer = LANE_W / 2 + GUTTER_W;
    for (const s of [-1, 1]) {
      this._box(GUTTER_W, T, len, s * gx, -GUTTER_DEPTH - T / 2, zc, mWall);
      this._box(0.05, 0.9, len + PIT_LEN, s * (outer + 0.025), 0.3, zc - PIT_LEN / 2, mWall);
    }
    // 피트: 낮은 바닥과 뒤 커튼
    const pitZ = -(DECK_END + PIT_LEN / 2);
    this._box(LANE_W + 2 * GUTTER_W, T, PIT_LEN, 0, -0.45 - T / 2, pitZ, mWall);
    this._box(LANE_W + 2 * GUTTER_W, 1.4, 0.1, 0, 0.2, -(DECK_END + PIT_LEN + 0.05), mWall);
  }

  _buildBall() {
    const { BALL_R, BALL_MASS } = DIM;
    const ball = new CANNON.Body({
      mass: BALL_MASS, material: this.mat.mBall,
      shape: new CANNON.Sphere(BALL_R), linearDamping: 0, angularDamping: 0,
      allowSleep: false,
    });
    ball.collisionResponse = true;
    this.ball = ball;
    this.ballInWorld = false;
  }

  _buildPins() {
    const { PIN_MASS, PIN_COM } = DIM;
    this.spots = pinSpots();
    this.pins = this.spots.map((spot, i) => {
      const b = new CANNON.Body({
        mass: PIN_MASS, material: this.mat.mPin,
        linearDamping: 0.05, angularDamping: 0.15,
        sleepSpeedLimit: 0.08, sleepTimeLimit: 0.4,
      });
      // 핀 모양을 3조각으로 근사(아래 몸통, 위 몸통~목, 머리). 원점 = 무게중심.
      const y = (h) => h - PIN_COM;
      b.addShape(new CANNON.Cylinder(0.0605, 0.034, 0.115, 10), new CANNON.Vec3(0, y(0.0575), 0));
      b.addShape(new CANNON.Cylinder(0.024, 0.0605, 0.15, 10), new CANNON.Vec3(0, y(0.19), 0));
      b.addShape(new CANNON.Sphere(0.032), new CANNON.Vec3(0, y(0.348), 0));
      b.index = i;
      b.spot = spot;
      this.world.addBody(b);
      return b;
    });
  }

  // ---------- 조작 ----------
  /** 핀 다시 세우기. standing[i]가 false인 핀은 치워 둔다(3단계: 두 번째 투구용). */
  resetPins(standing = null) {
    this.pins.forEach((b, i) => {
      const up = !standing || standing[i];
      b.velocity.setZero(); b.angularVelocity.setZero();
      b.quaternion.set(0, 0, 0, 1);
      if (up) {
        b.position.set(b.spot.x, DIM.PIN_COM + 0.0005, b.spot.z);
        if (!this.world.bodies.includes(b)) this.world.addBody(b);
        b.wakeUp();
      } else if (this.world.bodies.includes(b)) {
        this.world.removeBody(b);
      }
      b.inPlay = up;
    });
    if (this.ballInWorld) { this.world.removeBody(this.ball); this.ballInWorld = false; }
    this.phase = 'idle';
    this.result = null;
  }

  /** 투구 시작. data는 서버에서 온 throw.data 그대로. */
  throwBall(data) {
    const { LANE_W, BALL_R, SPIN_GAIN, SPIN_MAX } = DIM;
    const speed = clamp(+data.speed || 0, 0.3, 15);
    const angle = clamp(+data.angle || 0, -30, 30) * Math.PI / 180;
    const aim = clamp(+data.aim || 0, -1, 1);
    const spinRad = clamp((+data.spin || 0) * Math.PI / 180 * SPIN_GAIN, -SPIN_MAX, SPIN_MAX);

    const b = this.ball;
    b.position.set(aim * (LANE_W / 2 - BALL_R - 0.01), BALL_R, -0.3);
    b.quaternion.set(0, 0, 0, 1);
    b.velocity.set(speed * Math.sin(angle), 0, -speed * Math.cos(angle));
    // 옆회전: 진행 방향을 축으로 도는 성분. ωz<0이면 접점이 왼쪽으로 미끄러져 마찰이 오른쪽(+x)으로 민다.
    // 놓는 순간 앞으로 구르는 회전은 거의 없다(처음엔 미끄러지다가 점점 구르기 시작).
    b.angularVelocity.set(0, 0, -spinRad);
    if (!this.ballInWorld) { this.world.addBody(b); this.ballInWorld = true; }

    this.phase = 'rolling';
    this.time = 0;
    this.phaseTime = 0;
    this.stillTime = 0;
    this.gutter = false;
    this.firstPinHit = null;
    this.throwData = data;
    this.result = null;
    this.pins.forEach((p) => p.inPlay && p.wakeUp());
  }

  /** 실시간 진행. dt초만큼 고정 스텝(1/120초)으로 돌린다. */
  step(dt) {
    this.world.step(1 / 120, dt, 10);
  }

  /** 테스트용: 고정 스텝으로 투구가 끝날 때까지 돌린다. */
  runToEnd(maxSec = 20) {
    for (let t = 0; t < maxSec && this.phase !== 'done'; t += 1 / 120) this.world.step(1 / 120);
    return this.result;
  }

  // ---------- 내부 ----------
  /** 공-레인 미끄럼 마찰(레인 위치마다 다른 μ). 속도와 회전을 함께 바꾼다. */
  _laneFriction() {
    if (!this.ballInWorld) return;
    const b = this.ball;
    const { BALL_R: r, BALL_MASS: m, LANE_W, LANE_LEN } = DIM;
    if (Math.abs(b.position.y - r) > 0.01 || Math.abs(b.position.x) > LANE_W / 2) return;
    const dist = -b.position.z;
    if (dist > DIM.DECK_END) return;
    const mu = dist > LANE_LEN - 0.2 ? DIM.MU_DRY : laneFriction(dist);
    const v = b.velocity, w = b.angularVelocity;
    // 접점 속도 = v + ω × (0,-r,0)
    const sx = v.x + r * w.z;
    const sz = v.z - r * w.x;
    const slip = Math.hypot(sx, sz);
    if (slip < 1e-6) return;
    const dt = this.world.dt || 1 / 120;
    // 공(속이 찬 구)에서 미끄럼을 없애는 데 필요한 충격량 = m·slip/3.5
    const J = Math.min(mu * m * 9.81 * dt, (m * slip) / 3.5);
    const jx = (-sx / slip) * J, jz = (-sz / slip) * J;
    v.x += jx / m; v.z += jz / m;
    const I = 0.4 * m * r * r;
    // Δω = (r_vec × J) / I,  r_vec=(0,-r,0) → (-r·jz, 0, r·jx)
    w.x += (-r * jz) / I;
    w.z += (r * jx) / I;
  }

  _watch() {
    if (this.phase === 'idle' || this.phase === 'done') return;
    const dt = this.world.dt || 1 / 120;
    this.time += dt;
    this.phaseTime += dt;
    const b = this.ball;

    if (!this.gutter && this.firstPinHit == null && Math.abs(b.position.x) > DIM.LANE_W / 2 + 0.02 && b.position.y < DIM.BALL_R - 0.01 && -b.position.z < DIM.LANE_LEN - 0.1) {
      this.gutter = true;
    }
    if (this.firstPinHit == null && this.pins.some((p) => p.inPlay && p.sleepState !== CANNON.Body.SLEEPING && p.velocity.lengthSquared() > 0.01)) {
      this.firstPinHit = this.time;
    }

    if (this.phase === 'rolling') {
      const speed = b.velocity.length();
      this.stillTime = speed < 0.05 ? this.stillTime + dt : 0;
      const inPit = -b.position.z > DIM.DECK_END || b.position.y < -0.2;
      // 핀까지 와서 멈추거나 되튀어 나오는 경우
      const atPins = -b.position.z > DIM.LANE_LEN - 0.5 && (speed < 0.3 || b.velocity.z > 0.05);
      if (inPit || atPins || this.stillTime > 1 || this.time > 15) {
        this.phase = 'settling';
        this.phaseTime = 0;
      }
    } else if (this.phase === 'settling') {
      const moving = this.pins.some((p) => p.inPlay && p.sleepState !== CANNON.Body.SLEEPING && p.position.y > -0.3 &&
        (p.velocity.lengthSquared() > 0.0025 || p.angularVelocity.lengthSquared() > 0.04));
      if ((this.phaseTime > 0.8 && !moving) || this.phaseTime > 4) this._finish();
    }
  }

  /** 지금 서 있는 핀인지. 30도 넘게 기울었거나 덱 밖으로 떨어지면 쓰러진 것. */
  isStanding(p) {
    if (!p.inPlay) return false;
    if (p.position.y < DIM.PIN_COM - 0.03) return false; // 거터/피트로 떨어짐
    if (Math.abs(p.position.x) > DIM.LANE_W / 2 + 0.01 || -p.position.z > DIM.DECK_END) return false;
    const up = p.quaternion.vmult(new CANNON.Vec3(0, 1, 0));
    return up.y > Math.cos(30 * Math.PI / 180);
  }

  _finish() {
    const before = this.pins.filter((p) => p.inPlay).length;
    const standing = this.pins.map((p) => this.isStanding(p));
    const left = standing.filter(Boolean).length;
    this.result = { knocked: before - left, standing, gutter: this.gutter, before };
    this.phase = 'done';
    if (this.onDone) this.onDone(this.result);
  }
}

function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
