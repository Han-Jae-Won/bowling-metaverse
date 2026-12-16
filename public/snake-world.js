/*
 * 뱀 대결 정원 배치와 규칙 상수 (서버 src/party/snake.js 와 게임 화면 public/snake.js 가 같이 씀)
 * 좌표: x 오른쪽, z 아래쪽(화면 쪽), 단위 m. 방향 h는 (sin h, cos h) 쪽.
 * 정원은 둥근 돌담 안(반지름 RADIUS). 담이나 기둥에 머리를 박으면 탈락.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SnakeWorld = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const RADIUS = 12.5;
  // 무너진 돌기둥(원)
  const PILLARS = [
    { x: -4.6, z: -3.9, r: 0.7 }, { x: 4.6, z: 3.9, r: 0.7 }, { x: 5, z: -4.6, r: 0.55 }, { x: -5, z: 4.6, r: 0.55 },
    { x: 0, z: 0, r: 1.3, fountain: true },
    { x: -8.6, z: 0, r: 0.5 }, { x: 8.6, z: 0, r: 0.5 }, { x: 0, z: -8.6, r: 0.5 }, { x: 0, z: 8.6, r: 0.5 },
  ];
  const FOODS = {
    egg: { grow: 1, w: 70, label: '알' },
    beetle: { grow: 3, w: 12, label: '황금 딱정벌레' },
    morsel: { grow: 1, w: 0, label: '조각' }, // 탈락한 뱀이 남긴 것
  };
  const RULES = {
    DURATION_MS: 150000,
    SPEED: 3.6,          // m/s
    SPRINT_SPEED: 6.4,
    TURN: 3.4,           // rad/s
    SPACING: 0.32,       // 몸 마디 간격
    START_LEN: 10,
    MIN_SPRINT_LEN: 6,
    SPRINT_COST_MS: 550, // 달리면 이만큼마다 한 마디 줄고 조각을 남김
    HEAD_R: 0.3,
    BODY_R: 0.26,
    EAT_R: 0.6,
    MAX_FOOD: 34,
    SPAWN_MS: 700,
    RESPAWN_MS: 3000,
    GHOST_MS: 2000,      // 다시 나오면 잠깐 통과
    VENOM_CD_MS: 5000,
    VENOM_SPEED: 11,
    VENOM_RANGE: 7,
    STUN_MS: 1300,
  };
  function hitsWall(x, z, r) {
    if (Math.hypot(x, z) > RADIUS - r) return true;
    return PILLARS.some((p) => Math.hypot(x - p.x, z - p.z) < p.r + r);
  }
  function freeSpot(rand, margin = 1.2) {
    for (let i = 0; i < 60; i++) {
      const a = rand() * Math.PI * 2, d = Math.sqrt(rand()) * (RADIUS - 1.5);
      const x = Math.cos(a) * d, z = Math.sin(a) * d;
      if (!hitsWall(x, z, margin)) return { x, z };
    }
    return { x: 3, z: 3 };
  }
  return { RADIUS, PILLARS, FOODS, RULES, hitsWall, freeSpot };
});
