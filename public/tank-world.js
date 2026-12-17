/*
 * 강철 포격전 경기장 배치와 규칙 상수 (서버 src/party/tank.js 와 게임 화면 public/tank.js 가 같이 씀)
 * 좌표: x 오른쪽(동), z 아래쪽(남, 화면 쪽), 단위 m. 방향 h는 (sin h, cos h) 쪽을 본다.
 * 장애물은 모두 축에 나란한 상자라서 포탄이 깔끔하게 튕긴다.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.TankWorld = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const BOUNDS = { minX: -18, maxX: 18, minZ: -12, maxZ: 12 };

  // kind: container(컨테이너, 높이 2.6) | bunker(콘크리트 벙커) | barrier(콘크리트 방벽) | crate(나무 상자, 부서짐)
  const BLOCKS = [
    { kind: 'container', x: -10, z: -5.5, w: 6, d: 2.4, h: 2.6, color: 0x8e2f22 },
    { kind: 'container', x: 10, z: 5.5, w: 6, d: 2.4, h: 2.6, color: 0x1f5c63 },
    { kind: 'container', x: -3.5, z: 6.5, w: 2.4, d: 6, h: 2.6, color: 0xa8772a },
    { kind: 'container', x: 3.5, z: -6.5, w: 2.4, d: 6, h: 2.6, color: 0x2d4a7a },
    { kind: 'bunker', x: 0, z: 0, w: 2.6, d: 2.6, h: 1.7 },
    { kind: 'barrier', x: -13, z: 4, w: 3.4, d: 0.75, h: 1.05 },
    { kind: 'barrier', x: 13, z: -4, w: 3.4, d: 0.75, h: 1.05 },
    { kind: 'barrier', x: -6.5, z: 0, w: 0.75, d: 3.4, h: 1.05 },
    { kind: 'barrier', x: 6.5, z: 0, w: 0.75, d: 3.4, h: 1.05 },
  ];
  const CRATES = [
    [-14.2, -9], [-12.9, -9], [14.2, 9], [12.9, 9], [-7, 9.2], [7, -9.2],
    [-1.6, -3.4], [1.6, 3.4], [-15.5, 9.6], [15.5, -9.6],
  ].map(([x, z], i) => ({ kind: 'crate', id: i, x, z, w: 1.15, d: 1.15, h: 1.15 }));

  const SPAWNS = [[-15, 0], [15, 0], [-10, 10], [10, -10], [0, -10.4], [0, 10.4], [-8, -10], [8, 10], [-15, -6], [15, 6], [-10, 2], [10, -2]];

  const RULES = {
    DURATION_MS: 150000,
    TANK_R: 0.85,
    SPEED: 4.2,          // m/s
    TURN: 8.0,           // rad/s (방향키 반대쪽도 0.4초 안에 돌아선다)
    HP: 3,
    FIRE_CD_MS: 600,
    MAX_SHELLS: 3,       // 한 탱크가 동시에 쏠 수 있는 포탄
    SHELL_SPEED: 14,
    SHELL_R: 0.12,
    SHELL_BOUNCES: 1,
    SHELL_LIFE_MS: 2600,
    MINE_CD_MS: 3500,
    MAX_MINES: 2,
    MINE_ARM_MS: 1200,
    MINE_TRIGGER: 1.0,
    MINE_BLAST: 2.3,
    MINE_DMG: 2,
    RESPAWN_MS: 3000,
    INVULN_MS: 2000,
    KIT_MS: 9000,
    MAX_KITS: 2,
    KIT_PICK: 1.15,
    CRATE_RESPAWN_MS: 25000,
  };

  /** 점이 상자(여유 m만큼 넓힌) 안인지 */
  function inBox(b, x, z, m = 0) {
    return Math.abs(x - b.x) < b.w / 2 + m && Math.abs(z - b.z) < b.d / 2 + m;
  }

  /** 원(탱크)을 상자들과 경계 밖으로 밀어낸 위치. crateAlive[i]가 false면 그 상자는 없음 */
  function resolve(x, z, r, crateAlive) {
    for (let pass = 0; pass < 3; pass++) {
      for (const b of BLOCKS) ({ x, z } = pushOut(b, x, z, r));
      CRATES.forEach((b, i) => { if (!crateAlive || crateAlive[i]) ({ x, z } = pushOut(b, x, z, r)); });
    }
    x = Math.max(BOUNDS.minX + r, Math.min(BOUNDS.maxX - r, x));
    z = Math.max(BOUNDS.minZ + r, Math.min(BOUNDS.maxZ - r, z));
    return { x, z };
  }
  function pushOut(b, x, z, r) {
    const hx = b.w / 2, hz = b.d / 2;
    const cx = Math.max(b.x - hx, Math.min(b.x + hx, x)), cz = Math.max(b.z - hz, Math.min(b.z + hz, z));
    const dx = x - cx, dz = z - cz, d = Math.hypot(dx, dz);
    if (d >= r) return { x, z };
    if (d > 1e-6) return { x: cx + (dx / d) * r, z: cz + (dz / d) * r };
    // 중심이 상자 안: 가장 가까운 면으로
    const px = hx - Math.abs(x - b.x), pz = hz - Math.abs(z - b.z);
    if (px < pz) return { x: b.x + Math.sign(x - b.x || 1) * (hx + r), z };
    return { x, z: b.z + Math.sign(z - b.z || 1) * (hz + r) };
  }

  function freeSpot(rand, crateAlive, margin = 1.1) {
    for (let i = 0; i < 60; i++) {
      const x = BOUNDS.minX + 1.5 + rand() * (BOUNDS.maxX - BOUNDS.minX - 3);
      const z = BOUNDS.minZ + 1.5 + rand() * (BOUNDS.maxZ - BOUNDS.minZ - 3);
      if (BLOCKS.every((b) => !inBox(b, x, z, margin)) && CRATES.every((b, k) => (crateAlive && !crateAlive[k]) || !inBox(b, x, z, margin))) return { x, z };
    }
    return { x: 0, z: 5 };
  }

  return { BOUNDS, BLOCKS, CRATES, SPAWNS, RULES, inBox, resolve, freeSpot };
});
