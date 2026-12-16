/*
 * 3D 원목 알까기 보드 배치와 규칙 상수 (서버 src/party/alggagi.js 와 화면 public/alggagi.js 공유)
 * 좌표: 보드 중심 (0, 0), 반폭 BOARD_HALF, x 오른쪽(동), z 아래쪽(남).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.AlggagiWorld = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const BOARD_HALF = 5.5;
  const GRID = 11; // 11x11 선

  const RULES = {
    DURATION_MS: 180000,
    TURN_MS: 20000,
    STONE_R: 0.44,
    MIN_SPEED: 4.5,
    MAX_SPEED: 18.5,
    CHARGE_PERIOD_MS: 1400, // 파워 게이지 한 번 왕복(0→1→0)
    FRICTION: 5.2,          // 보드 마찰 감속 (m/s^2)
    RESTITUTION: 0.88,      // 돌끼리 탄성 계수
    STOP_SPEED: 0.08,
    SETTLE_MS: 350,         // 모두 멈춘 뒤 다음 턴까지 잠깐 대기
    AI_DELAY_MS: 1100,
    FALL_MARGIN: 0.15,      // 보드 가장자리에서 이만큼 넘어가면 추락
  };

  /** 참가자 수(2~4)별 초기 돌 배치 [ { x, z, aim } ] */
  function startStones(count, slot) {
    const out = [];
    if (count === 2) {
      const z = slot === 0 ? 3.5 : -3.5;
      const aim = slot === 0 ? Math.PI : 0; // 남쪽은 북쪽(-z, PI), 북쪽은 남쪽(+z, 0)
      for (const x of [-3.2, -1.6, 0, 1.6, 3.2]) out.push({ x, z, aim });
      return out;
    }
    // 3~4명: 남(0), 북(1), 서(2), 동(3) 각 4개
    const offsets = [-2.4, -0.8, 0.8, 2.4];
    if (slot === 0) return offsets.map((x) => ({ x, z: 3.7, aim: Math.PI }));
    if (slot === 1) return offsets.map((x) => ({ x, z: -3.7, aim: 0 }));
    if (slot === 2) return offsets.map((z) => ({ x: -3.7, z, aim: Math.PI / 2 }));
    return offsets.map((z) => ({ x: 3.7, z, aim: -Math.PI / 2 }));
  }

  function isOut(x, z) {
    const lim = BOARD_HALF + RULES.FALL_MARGIN;
    return Math.abs(x) > lim || Math.abs(z) > lim;
  }

  return { BOARD_HALF, GRID, RULES, startStones, isOut };
});
