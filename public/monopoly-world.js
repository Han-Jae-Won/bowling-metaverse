/*
 * 3D 미니 부동산 주사위 보드 16칸 배치와 규칙 상수 (서버 src/party/monopoly.js 와 화면 public/monopoly.js 공유)
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.MonopolyWorld = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const S = 5.0; // 보드 반폭
  // 16칸 시계 방향 배치 (0: 남동 출발 → 서쪽 → 북쪽 → 동쪽)
  const TILES = [
    { id: 0, kind: 'start', name: '출발', color: '#fbbf24' },
    { id: 1, kind: 'city', name: '부산', price: 180, rent: 70, color: '#38bdf8' },
    { id: 2, kind: 'city', name: '제주', price: 220, rent: 85, color: '#38bdf8' },
    { id: 3, kind: 'chance', name: '황금열쇠', color: '#f59e0b' },
    { id: 4, kind: 'island', name: '무인도', color: '#64748b' },
    { id: 5, kind: 'city', name: '도쿄', price: 260, rent: 100, color: '#a855f7' },
    { id: 6, kind: 'city', name: '방콕', price: 280, rent: 110, color: '#a855f7' },
    { id: 7, kind: 'tax', name: '국세청', fee: 160, color: '#ef4444' },
    { id: 8, kind: 'park', name: '무료휴양', bonus: 150, color: '#22c55e' },
    { id: 9, kind: 'city', name: '파리', price: 320, rent: 130, color: '#ec4899' },
    { id: 10, kind: 'city', name: '런던', price: 350, rent: 145, color: '#ec4899' },
    { id: 11, kind: 'chance', name: '황금열쇠', color: '#f59e0b' },
    { id: 12, kind: 'city', name: '뉴욕', price: 400, rent: 170, color: '#f97316' },
    { id: 13, kind: 'city', name: '스위스', price: 420, rent: 180, color: '#f97316' },
    { id: 14, kind: 'city', name: '두바이', price: 460, rent: 200, color: '#eab308' },
    { id: 15, kind: 'city', name: '서울', price: 520, rent: 240, color: '#eab308' },
  ];

  // 각 칸의 월드 좌표 (x, z)
  const STEP = (S * 2) / 4;
  TILES.forEach((t, i) => {
    if (i <= 4) { t.x = S - i * STEP; t.z = S; }
    else if (i <= 8) { t.x = -S; t.z = S - (i - 4) * STEP; }
    else if (i <= 12) { t.x = -S + (i - 8) * STEP; t.z = -S; }
    else { t.x = S; t.z = -S + (i - 12) * STEP; }
  });

  const RULES = {
    DURATION_MS: 240000,
    START_CASH: 1500,
    SALARY: 220,
    ROLL_MS: 950,
    MOVE_MS: 700,
    TURN_MS: 18000,
    AI_DELAY_MS: 900,
    MAX_LEVEL: 3,
  };

  return { S, TILES, RULES };
});
