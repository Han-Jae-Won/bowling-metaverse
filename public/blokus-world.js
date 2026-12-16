/*
 * 3D 입체 블록 땅따먹기 (Blokus 12x12 보드 & 12종 폴리오미노 블록)
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BlokusWorld = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const N = 12;
  const CELL = 0.88;
  const CORNERS = [[0, 0], [N - 1, N - 1], [N - 1, 0], [0, N - 1]];

  // 12종 핵심 폴리오미노 조각 (1~5칸)
  const SHAPES = [
    [[0, 0]],                                        // 1
    [[0, 0], [1, 0]],                                // I2
    [[0, 0], [1, 0], [2, 0]],                        // I3
    [[0, 0], [1, 0], [0, 1]],                        // V3
    [[0, 0], [1, 0], [0, 1], [1, 1]],                // O4
    [[0, 0], [1, 0], [2, 0], [1, 1]],                // T4
    [[0, 0], [1, 0], [2, 0], [2, 1]],                // L4
    [[0, 0], [1, 0], [1, 1], [2, 1]],                // Z4
    [[0, 0], [1, 0], [2, 0], [3, 0]],                // I4
    [[0, 0], [1, 0], [2, 0], [0, 1], [0, 2]],        // V5
    [[0, 0], [1, 0], [2, 0], [1, 1], [1, 2]],        // T5
    [[0, 0], [1, 0], [0, 1], [1, 1], [2, 1]],        // P5
  ];

  function rotate(cells, rot) {
    let cur = cells.map(([x, y]) => [x, y]);
    for (let r = 0; r < (rot & 3); r++) cur = cur.map(([x, y]) => [-y, x]);
    const minX = Math.min(...cur.map((c) => c[0]));
    const minY = Math.min(...cur.map((c) => c[1]));
    return cur.map(([x, y]) => [x - minX, y - minY]);
  }

  const idx = (x, y) => y * N + x;
  const inside = (x, y) => x >= 0 && x < N && y >= 0 && y < N;

  function canPlace(board, slot, cells, ox, oy, isFirst) {
    let touchesCorner = false;
    const corner = CORNERS[slot % 4];
    for (const [dx, dy] of cells) {
      const x = ox + dx, y = oy + dy;
      if (!inside(x, y) || board[idx(x, y)] !== -1) return false;
      if (isFirst) {
        if (x === corner[0] && y === corner[1]) touchesCorner = true;
      } else {
        // 변끼리 닿으면 안 됨
        for (const [ex, ey] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          if (inside(x + ex, y + ey) && board[idx(x + ex, y + ey)] === slot) return false;
        }
        // 대각선 꼭짓점이 닿아야 함
        for (const [cx, cy] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
          if (inside(x + cx, y + cy) && board[idx(x + cx, y + cy)] === slot) touchesCorner = true;
        }
      }
    }
    return touchesCorner;
  }

  function findFirstValid(board, slot, hand, isFirst) {
    // 큰 조각부터 탐색
    for (let i = hand.length - 1; i >= 0; i--) {
      const shapeId = hand[i];
      for (let rot = 0; rot < 4; rot++) {
        const cells = rotate(SHAPES[shapeId], rot);
        for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
          if (canPlace(board, slot, cells, x, y, isFirst)) return { shapeId, rot, x, y };
        }
      }
    }
    return null;
  }

  const RULES = { DURATION_MS: 240000, TURN_MS: 22000, AI_DELAY_MS: 800 };

  return { N, CELL, CORNERS, SHAPES, RULES, rotate, idx, inside, canPlace, findFirstValid };
});
