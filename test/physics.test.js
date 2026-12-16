const test = require('node:test');
const assert = require('node:assert');

let LaneSim, DIM;
test.before(async () => ({ LaneSim, DIM } = await import('../public/physics.mjs')));

function throwAndRun(sim, data, standing) {
  sim.resetPins(standing);
  for (let i = 0; i < 60; i++) sim.world.step(1 / 120); // 핀 자리 잡기
  sim.throwBall(data);
  let xAtPins = null;
  for (let t = 0; t < 20 && sim.phase !== 'done'; t += 1 / 120) {
    sim.world.step(1 / 120);
    if (xAtPins == null && -sim.ball.position.z > DIM.LANE_LEN - 0.3) xAtPins = sim.ball.position.x;
  }
  return { ...sim.result, xAtPins };
}

test('건드리지 않은 핀 10개는 그대로 서 있다', () => {
  const sim = new LaneSim();
  sim.resetPins();
  for (let i = 0; i < 240; i++) sim.world.step(1 / 120);
  assert.strictEqual(sim.pins.filter((p) => sim.isStanding(p)).length, 10);
});

test('가운데로 빠르게 던지면 핀이 여러 개 쓰러진다', () => {
  const r = throwAndRun(new LaneSim(), { speed: 8, angle: 0, spin: 0, aim: 0.1 });
  assert.strictEqual(r.gutter, false);
  assert.ok(r.knocked >= 5, `knocked=${r.knocked}`);
  assert.strictEqual(r.standing.filter(Boolean).length, 10 - r.knocked);
});

test('밖으로 던지면 거터, 0핀', () => {
  const r = throwAndRun(new LaneSim(), { speed: 7, angle: 4, spin: 0, aim: 0.9 });
  assert.strictEqual(r.gutter, true);
  assert.strictEqual(r.knocked, 0);
});

test('회전(+)은 오른쪽, (-)는 왼쪽으로 휜다. 기름 구간에서는 거의 안 휜다', () => {
  const sim = new LaneSim();
  const x = (spin) => {
    sim.resetPins();
    sim.throwBall({ speed: 7, angle: 0, spin, aim: 0 });
    let atOilEnd = null;
    while (-sim.ball.position.z < DIM.LANE_LEN - 0.5) {
      sim.world.step(1 / 120);
      if (atOilEnd == null && -sim.ball.position.z > DIM.OIL_LEN - 2) atOilEnd = sim.ball.position.x;
    }
    return { end: sim.ball.position.x, oil: atOilEnd };
  };
  const right = x(400), left = x(-400), straight = x(0);
  assert.ok(Math.abs(straight.end) < 0.01);
  assert.ok(right.end > 0.15, `right=${right.end}`);
  assert.ok(left.end < -0.15, `left=${left.end}`);
  // 휘는 양의 대부분은 기름이 끝난 뒤에 생긴다
  assert.ok(Math.abs(right.oil) < right.end / 2, `oil=${right.oil} end=${right.end}`);
});

test('두 번째 투구: 남은 핀만 세우고, 그중 쓰러진 수를 센다', () => {
  const standing = [false, false, false, false, false, false, true, false, false, true]; // 7, 10번 핀
  const r = throwAndRun(new LaneSim(), { speed: 8, angle: 0, spin: 0, aim: 0 }, standing);
  assert.strictEqual(r.before, 2);
  assert.ok(r.knocked >= 0 && r.knocked <= 2);
  assert.strictEqual(r.standing.filter(Boolean).length, 2 - r.knocked);
  assert.strictEqual(r.standing[0], false);
});

test('느린 공도 끝까지 가서 판정이 끝난다', () => {
  const r = throwAndRun(new LaneSim(), { speed: 2.5, angle: 0, spin: 0, aim: 0 });
  assert.ok(r.knocked >= 1, `knocked=${r.knocked}`);
});

test('서버가 3D 라이브러리와 물리 모듈을 JS로 제공한다', async () => {
  const { start } = require('../server.js');
  const srv = await start({ port: 0, httpsPort: 0, quiet: true });
  try {
    for (const path of ['/vendor/three.module.js', '/vendor/three.core.js', '/vendor/cannon-es.js', '/physics.mjs', '/viewer.js']) {
      const res = await fetch(`http://127.0.0.1:${srv.httpPort}${path}`);
      assert.strictEqual(res.status, 200, path);
      assert.match(res.headers.get('content-type'), /javascript/, path);
    }
  } finally {
    await srv.close();
  }
});
