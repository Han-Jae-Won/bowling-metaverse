/*
 * 3D 보드 폭탄 대전 (13x11 격자 보드) 배치와 규칙 상수
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BomberWorld = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const COLS = 13, ROWS = 11;
  const CELL = 1.2;
  const SPAWNS = [
    [1, 1], [COLS - 2, ROWS - 2], [COLS - 2, 1], [1, ROWS - 2],
    [6, 1], [6, ROWS - 2], [1, 5], [COLS - 2, 5],
  ];

  const idx = (gx, gy) => gy * COLS + gx;
  const isWall = (gx, gy) => gx <= 0 || gy <= 0 || gx >= COLS - 1 || gy >= ROWS - 1 || (gx % 2 === 0 && gy % 2 === 0);
  const toWorld = (gx, gy) => ({
    x: Math.round((gx - (COLS - 1) / 2) * CELL * 100) / 100,
    z: Math.round((gy - (ROWS - 1) / 2) * CELL * 100) / 100,
  });
  const toGrid = (x, z) => ({
    gx: Math.round(x / CELL + (COLS - 1) / 2),
    gy: Math.round(z / CELL + (ROWS - 1) / 2),
  });

  function isNearSpawn(gx, gy) {
    return SPAWNS.some(([sx, sy]) => Math.abs(gx - sx) + Math.abs(gy - sy) <= 1);
  }

  const RULES = {
    DURATION_MS: 150000,
    SPEED: 4.4,
    RADIUS: 0.36,
    FUSE_MS: 2200,
    FLAME_MS: 450,
    KICK_SPEED: 8.5,
    RESPAWN_MS: 3000,
    INV_MS: 2000,
  };

  return { COLS, ROWS, CELL, SPAWNS, RULES, idx, isWall, toWorld, toGrid, isNearSpawn };
});
