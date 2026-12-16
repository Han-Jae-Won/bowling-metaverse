/*
 * 3D 멀티 컬러 오델로 (8x8 보드) 상수 및 뒤집기 계산 (서버 src/party/othello.js 와 화면 public/othello.js 공유)
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.OthelloWorld = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const N = 8;
  const CELL = 1.15;
  const DIRS = [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]];

  const idx = (x, y) => y * N + x;
  const inside = (x, y) => x >= 0 && x < N && y >= 0 && y < N;

  /** board[0..63] (-1=빈칸, 0..3=슬롯)에서 slot이 (x,y)에 두면 뒤집히는 인덱스 목록 */
  function flipsAt(board, x, y, slot) {
    if (!inside(x, y) || board[idx(x, y)] !== -1) return [];
    const flips = [];
    for (const [dx, dy] of DIRS) {
      let cx = x + dx, cy = y + dy;
      const line = [];
      while (inside(cx, cy)) {
        const v = board[idx(cx, cy)];
        if (v === -1) break;
        if (v === slot) {
          if (line.length) flips.push(...line);
          break;
        }
        line.push(idx(cx, cy));
        cx += dx; cy += dy;
      }
    }
    return flips;
  }

  function validMoves(board, slot) {
    const out = [];
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const f = flipsAt(board, x, y, slot);
      if (f.length) out.push({ x, y, flips: f });
    }
    return out;
  }

  const RULES = {
    DURATION_MS: 240000,
    TURN_MS: 18000,
    AI_DELAY_MS: 750,
  };

  return { N, CELL, DIRS, RULES, idx, inside, flipsAt, validMoves };
});
