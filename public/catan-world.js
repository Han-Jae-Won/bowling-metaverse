/*
 * 3D 헥스 섬 개척 보드 (19칸 육각 섬) 상수 (서버 src/party/catan.js 와 화면 public/catan.js 공유)
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.CatanWorld = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const HEX_R = 1.45;
  const SQRT3 = Math.sqrt(3);
  const BIOMES = [
    { kind: 'forest', label: '숲', color: '#226b3a' },
    { kind: 'wheat', label: '밀밭', color: '#d9a426' },
    { kind: 'clay', label: '점토', color: '#b4532a' },
    { kind: 'ore', label: '광산', color: '#64748b' },
    { kind: 'gold', label: '황금섬', color: '#eab308' },
  ];
  const NUMS = [5, 2, 6, 3, 8, 10, 9, 12, 11, 4, 8, 10, 9, 4, 5, 6, 3, 11, 7];

  const TILES = [];
  let id = 0;
  for (let q = -2; q <= 2; q++) {
    const r1 = Math.max(-2, -q - 2);
    const r2 = Math.min(2, -q + 2);
    for (let r = r1; r <= r2; r++) {
      const isCenter = q === 0 && r === 0;
      const biome = isCenter ? BIOMES[4] : BIOMES[id % 4];
      const num = isCenter ? 7 : NUMS[id % (NUMS.length - 1)];
      const x = HEX_R * (SQRT3 * q + (SQRT3 / 2) * r);
      const z = HEX_R * (1.5 * r);
      TILES.push({
        id: id++, q, r,
        x: Math.round(x * 100) / 100, z: Math.round(z * 100) / 100,
        kind: biome.kind, label: biome.label, color: biome.color, num,
      });
    }
  }

  function neighbors(tileId) {
    const a = TILES[tileId];
    if (!a) return [];
    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, -1], [-1, 1]];
    const out = [];
    for (const [dq, dr] of dirs) {
      const b = TILES.find((t) => t.q === a.q + dq && t.r === a.r + dr);
      if (b) out.push(b.id);
    }
    return out;
  }

  const RULES = {
    DURATION_MS: 240000,
    WIN_POINTS: 6,
    SETTLE_COST: 3,
    CITY_COST: 4,
    START_RES: 2,
    ROLL_MS: 800,
    TURN_MS: 20000,
    AI_DELAY_MS: 850,
  };

  return { HEX_R, TILES, RULES, neighbors };
});
