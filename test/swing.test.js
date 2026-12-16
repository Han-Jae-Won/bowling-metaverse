const test = require('node:test');
const assert = require('node:assert');
const SwingDetector = require('../public/swing.js');

const DEG = Math.PI / 180;
const toDevice = (R, w) => ({ // R^T · w
  x: R[0] * w.x + R[3] * w.y + R[6] * w.z,
  y: R[1] * w.x + R[4] * w.y + R[7] * w.z,
  z: R[2] * w.x + R[5] * w.y + R[8] * w.z,
});

/**
 * 진자 스윙 시뮬레이션. 잡는 자세(gripOri)에서 잡고, 스윙 중 자세(swingOri)로
 * 세계 좌표 진행 방향 travelDeg(북=0, 시계+)로 peak rad/s까지 흔든 뒤 놓는다.
 */
function simulate({ gripOri, swingOri = gripOri, travelDeg, peak, spinDps = 0, ms = 900, opts }) {
  const d = new SwingDetector({ angleGain: 1, ...opts }); // 기하 검증은 배율 1로
  let t = 0;
  const feed = (ori, wWorldDps) => {
    d.addOrientation(ori);
    const R = SwingDetector.orientationMatrix(ori.alpha, ori.beta, ori.gamma);
    const w = toDevice(R, wWorldDps);
    d.addSample({ t, rot: { alpha: w.z, beta: w.x, gamma: w.y }, acc: { x: 0, y: 0, z: 0 }, accG: null });
  };
  for (; t < 200; t += 16) feed(gripOri, { x: 0, y: 0, z: 0 });
  d.grip(t);
  const h = travelDeg * DEG;
  // v = ω × down = (-ωy, ωx) 이므로 ωx = cos h, ωy = -sin h
  const start = t;
  for (; t < start + ms; t += 16) {
    const phase = (t - start) / ms; // 0→1, 끝에서 최대 속도(최저점)
    const mag = peak * Math.sin(phase * Math.PI / 2) / DEG;
    feed(swingOri, { x: Math.cos(h) * mag, y: -Math.sin(h) * mag, z: spinDps * phase });
  }
  return d.release(t);
}

test('정면 직선 스윙: 속도 = ω × 팔 길이, 방향 0', () => {
  const r = simulate({ gripOri: { alpha: 0, beta: 0, gamma: 0 }, travelDeg: 0, peak: 10 });
  assert.ok(!r.cancelled, JSON.stringify(r));
  assert.ok(Math.abs(r.speed - 7) < 0.2, `speed ${r.speed}`);
  assert.ok(Math.abs(r.angle) < 0.5, `angle ${r.angle}`);
});

test('오른쪽 8도로 던지면 angle ≈ +8, 왼쪽은 음수', () => {
  const r = simulate({ gripOri: { alpha: 0, beta: 0, gamma: 0 }, travelDeg: 8, peak: 10 });
  assert.ok(Math.abs(r.angle - 8) < 0.5, `angle ${r.angle}`);
  const l = simulate({ gripOri: { alpha: 0, beta: 0, gamma: 0 }, travelDeg: -5, peak: 10 });
  assert.ok(Math.abs(l.angle + 5) < 0.5, `angle ${l.angle}`);
});

test('다른 방향을 보고 서도, 폰을 세워서 흔들어도 정면 기준 각도가 나온다', () => {
  // 북서(-40도)를 보고 폰을 눕혀 잡음 → 스윙 중엔 폰이 팔을 따라 거의 거꾸로 섬
  const r = simulate({
    gripOri: { alpha: 40, beta: 10, gamma: 5 },
    swingOri: { alpha: 70, beta: -80, gamma: 30 },
    travelDeg: -40 + 6, peak: 9,
  });
  assert.ok(!r.cancelled, JSON.stringify(r));
  assert.ok(Math.abs(r.angle - 6) < 1.5, `angle ${r.angle} grip ${r.gripHeading} heading ${r.heading}`);
  assert.ok(Math.abs(r.speed - 6.3) < 0.2, `speed ${r.speed}`);
});

test('손목 비틀기는 spin, 반전 옵션 동작', () => {
  const r = simulate({ gripOri: { alpha: 0, beta: 0, gamma: 0 }, travelDeg: 0, peak: 10, spinDps: 400 });
  assert.ok(r.spin > 350 && r.spin <= 400, `spin ${r.spin}`);
  const inv = simulate({ gripOri: { alpha: 0, beta: 0, gamma: 0 }, travelDeg: 3, peak: 10, spinDps: 400, opts: { invertSpin: true, invertAngle: true } });
  assert.ok(inv.spin < -350 && inv.angle < -2, JSON.stringify(inv));
});

test('너무 짧거나 약한 스윙은 취소', () => {
  assert.equal(simulate({ gripOri: { alpha: 0, beta: 0, gamma: 0 }, travelDeg: 0, peak: 10, ms: 100 }).reason, 'too-short');
  assert.equal(simulate({ gripOri: { alpha: 0, beta: 0, gamma: 0 }, travelDeg: 0, peak: 1 }).reason, 'too-weak');
});

test('잡기 전 기울기로 조준, 잡은 뒤엔 고정', () => {
  const d = new SwingDetector();
  d.addOrientation({ alpha: 0, beta: 0, gamma: 15 }); // 눕혀서 오른쪽으로 기울임
  assert.ok(Math.abs(d.aim - 0.5) < 0.02, `aim ${d.aim}`);
  d.addOrientation({ alpha: 0, beta: 90, gamma: 0 });
  assert.ok(Math.abs(d.aim) < 0.02);
  d.grip(0);
  d.addOrientation({ alpha: 0, beta: 0, gamma: -30 });
  assert.ok(Math.abs(d.aim) < 0.02, '잡은 뒤에는 바뀌지 않음');
});

test('방향 센서가 없어도 가속도 중력만으로 속도·회전은 낸다', () => {
  const d = new SwingDetector();
  let t = 0;
  for (; t < 1000; t += 16) {
    // 폰 y축이 위(세워 쥠): 수평 회전은 x축, 수직 회전은 y축
    d.addSample({ t, accG: { x: 0, y: 9.8, z: 0 }, acc: { x: 0, y: 0, z: 0 }, rot: { beta: 500, gamma: 200, alpha: 0 } });
    if (t === 304) d.grip(t);
  }
  const r = d.release(t);
  assert.ok(Math.abs(r.speed - 500 * DEG * 0.7) < 0.1, JSON.stringify(r));
  assert.equal(r.angle, 0);
  assert.ok(Math.abs(r.spin - 200) < 1);
});

test('기본 방향 감도는 절반(실제 1°가 핀 앞 30cm라 둔감하게)', () => {
  assert.equal(SwingDetector.DEFAULTS.angleGain, 0.5);
});
