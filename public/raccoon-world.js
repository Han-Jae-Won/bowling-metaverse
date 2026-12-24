/*
 * 너구리 게임 마당 배치와 규칙 상수 (서버 src/party/raccoon.js 와 게임 화면 public/raccoon.js 가 같이 씀)
 * 좌표: x 오른쪽(동), z 아래쪽(남, 화면 쪽), 단위 m. 집은 북쪽(z<0) 끝.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.RaccoonWorld = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const BOUNDS = { minX: -17, maxX: 17, minZ: -12.5, maxZ: 13 };
  const HOUSE = { x: 0, z: -17, w: 16, d: 8, porchZ: -12.8 };

  // 장애물(원): kind = tree | rock | bush | can
  const OBSTACLES = [
    { kind: 'tree', x: -12, z: -6, r: 0.55, s: 1.15 },
    { kind: 'tree', x: 13, z: -8, r: 0.6, s: 1.3 },
    { kind: 'tree', x: -14.5, z: 7, r: 0.6, s: 1.25 },
    { kind: 'tree', x: 9, z: 9.5, r: 0.5, s: 1.0 },
    { kind: 'tree', x: 2.5, z: 2, r: 0.55, s: 1.2 },
    { kind: 'tree', x: -5, z: 10.5, r: 0.5, s: 0.95 },
    { kind: 'rock', x: -6.5, z: -2, r: 0.75, s: 1.0 },
    { kind: 'rock', x: 7.5, z: 1, r: 0.6, s: 0.8 },
    { kind: 'rock', x: -1.5, z: 7.5, r: 0.5, s: 0.65 },
    { kind: 'rock', x: 15, z: 3.5, r: 0.7, s: 0.9 },
    { kind: 'bush', x: -9, z: -11, r: 1.0, s: 1.0 },
    { kind: 'bush', x: 10, z: -11.3, r: 1.1, s: 1.1 },
    { kind: 'bush', x: -10, z: 2.5, r: 0.9, s: 0.9 },
    { kind: 'bush', x: 5, z: -5, r: 0.85, s: 0.85 },
    { kind: 'can', x: -4, z: -11.6, r: 0.42, id: 0 },
    { kind: 'can', x: -2.2, z: -11.8, r: 0.42, id: 1 },
    { kind: 'can', x: 14.5, z: -2, r: 0.42, id: 2 },
    { kind: 'can', x: -15, z: -1.5, r: 0.42, id: 3 },
  ];
  const CANS = OBSTACLES.filter((o) => o.kind === 'can');

  const FOODS = {
    apple: { pts: 1, label: '사과', w: 40 },
    corn: { pts: 2, label: '옥수수', w: 26 },
    fish: { pts: 3, label: '생선', w: 14 },
    egg: { pts: 5, label: '황금알', w: 4 },
  };

  const RULES = {
    DURATION_MS: 120000,
    SPEED: 4.2,          // m/s
    DASH_SPEED: 7.5,
    DASH_MS: 380,
    DASH_COOLDOWN_MS: 1800,
    ACCEL: 70,           // m/s² (방향키를 누르면 0.06초 만에 최고 속도)
    RADIUS: 0.38,        // 너구리 몸 반지름
    PICK_DIST: 0.75,
    CAN_DIST: 1.25,
    CAN_COOLDOWN_MS: 14000,
    CAN_SPILL: 4,
    MAX_FOOD: 22,
    SPAWN_MS: 1400,
    DOG_SPEED: 2.2,
    DOG_CHASE_SPEED: 4.6,
    DOG_SEE: 6.5,
    DOG_CHASE_MS: 4500,
    DOG_REST_MS: 3500,
    DOG_CATCH: 0.85,
    STUN_MS: 1600,
    DROP_RATIO: 0.3,
  };

  // 너구리 도둑 찾기(src/party/thief.js) 전용: 마당 가운데 먹이 창고와 규칙 숫자
  const STORE = { x: -0.5, z: -3.5, r: 0.75 };
  const THIEF = {
    GATHER_MS: 90000,
    CHECK_MS: 30000,   // 창고 점검 간격
    VOTE_MS: 30000,
    REVEAL_MS: 7000,
    CARRY: 3,          // 한 번에 들 수 있는 먹이
    STEAL: 2,          // 한 번에 빼돌리는 개수
    GOAL: 6,           // 도둑이 이기려면 빼돌려야 하는 개수
    SNEAK_MS: 9000,    // 몰래 행동(빼돌리기, 세어 보기) 간격
    STORE_DIST: 1.5,
  };

  const DOG_PATH = [[-6, -9], [6, -9], [11, -2], [6, 6], [-4, 5], [-11, -3]];

  /** 원 장애물·경계에서 밀어낸 위치 */
  function resolve(x, z, r) {
    // 장애물이 붙어 있으면 한 번 밀어낸 곳이 다른 장애물 안일 수 있어서 몇 번 반복
    for (let pass = 0; pass < 4; pass++) for (const o of OBSTACLES) {
      const dx = x - o.x, dz = z - o.z, d = Math.hypot(dx, dz), m = o.r + r;
      if (d < m) {
        if (d < 1e-6) { x += m; continue; }
        x = o.x + (dx / d) * m;
        z = o.z + (dz / d) * m;
      }
    }
    x = Math.max(BOUNDS.minX + r, Math.min(BOUNDS.maxX - r, x));
    z = Math.max(BOUNDS.minZ + r, Math.min(BOUNDS.maxZ - r, z));
    return { x, z };
  }

  function freeSpot(rand, margin = 0.9) {
    for (let i = 0; i < 50; i++) {
      const x = BOUNDS.minX + 1 + rand() * (BOUNDS.maxX - BOUNDS.minX - 2);
      const z = BOUNDS.minZ + 1 + rand() * (BOUNDS.maxZ - BOUNDS.minZ - 2);
      if (OBSTACLES.every((o) => Math.hypot(x - o.x, z - o.z) > o.r + margin)) return { x, z };
    }
    return { x: 0, z: 6 };
  }

  return { BOUNDS, HOUSE, OBSTACLES, CANS, FOODS, RULES, STORE, THIEF, DOG_PATH, resolve, freeSpot };
});
