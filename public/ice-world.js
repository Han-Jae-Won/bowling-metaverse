/*
 * 3D 빙산 얼음 깨기: 육각 빙하 타일(61칸) 배치와 규칙 상수 (서버 src/party/ice.js 와 화면 public/ice.js 공유)
 * 축 좌표 (q, r), 반경 GRID_R = 4 → 총 61개 육각 타일.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.IceWorld = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const GRID_R = 4;
  const HEX_R = 1.25; // 육각형 외접 반지름 (m)
  const SQRT3 = Math.sqrt(3);

  const TILES = [];
  let id = 0;
  for (let q = -GRID_R; q <= GRID_R; q++) {
    const r1 = Math.max(-GRID_R, -q - GRID_R);
    const r2 = Math.min(GRID_R, -q + GRID_R);
    for (let r = r1; r <= r2; r++) {
      const x = HEX_R * (SQRT3 * q + (SQRT3 / 2) * r);
      const z = HEX_R * (1.5 * r);
      TILES.push({ id: id++, q, r, x: Math.round(x * 100) / 100, z: Math.round(z * 100) / 100 });
    }
  }

  function tileAt(x, z) {
    let best = null, bd = Infinity;
    for (const t of TILES) {
      const d = Math.hypot(t.x - x, t.z - z);
      if (d < bd) { bd = d; best = t; }
    }
    // 육각 내접 반지름보다 약간 여유 있게 판정
    return best && bd <= HEX_R * 0.96 ? best : null;
  }

  const FISH = {
    sardine: { pts: 1, w: 78, label: '정어리' },
    salmon: { pts: 3, w: 22, label: '황금 연어' },
  };

  const RULES = {
    DURATION_MS: 120000,
    SPEED: 4.5,
    ACCEL: 11,            // 얼음 위라 살짝 미끄러운 가속
    PENGUIN_R: 0.36,
    JUMP_MS: 420,
    JUMP_SPEED: 7.4,
    JUMP_CD_MS: 1800,
    STOMP_CD_MS: 2600,
    STOMP_DIST: 1.9,      // 앞쪽 타일 깨기 거리
    STEP_CRACK_MS: 650,   // 한 타일에 서 있으면 이 시간마다 금감
    TILE_REGEN_MS: 13000, // 침몰한 얼음이 다시 얼어붙는 시간
    RESPAWN_MS: 2800,
    SAFE_MS: 1800,        // 부활 직후 타일을 깨지 않는 보호 시간
    PICK_DIST: 0.78,
    MAX_FISH: 14,
    SPAWN_MS: 1500,
    KO_PTS: 3,            // 상대를 물에 빠뜨렸을 때 점수
  };

  return { GRID_R, HEX_R, TILES, FISH, RULES, tileAt };
});
