/*
 * 3D 입체 사다리·뱀 타워 레이스 (0~36 나선 계단) 배치와 규칙 상수
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.TowerWorld = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const MAX_STEP = 36;
  const LADDERS = { 3: 14, 9: 21, 16: 27, 22: 32 };
  const SNAKES = { 13: 5, 20: 10, 29: 17, 34: 24 };

  // 36칸 나선형 3D 좌표 (반지름이 위로 갈수록 살짝 좁아짐)
  const STEPS = [];
  for (let i = 0; i <= MAX_STEP; i++) {
    const u = i / MAX_STEP;
    const angle = u * Math.PI * 6; // 3바퀴 나선
    const radius = 5.2 - u * 2.2;
    const y = u * 9.2;
    STEPS.push({
      id: i,
      x: Math.round(Math.cos(angle) * radius * 100) / 100,
      y: Math.round(y * 100) / 100,
      z: Math.round(Math.sin(angle) * radius * 100) / 100,
      angle,
    });
  }

  const RULES = {
    DURATION_MS: 240000,
    ROLL_MS: 850,
    PAUSE_MS: 700,
    TURN_MS: 16000,
    AI_DELAY_MS: 850,
    START_ZAPS: 2,
  };

  return { MAX_STEP, LADDERS, SNAKES, STEPS, RULES };
});
