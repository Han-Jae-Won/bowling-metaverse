/*
 * 3D 윷놀이 판 배치(29칸 + 참먹이/골인)와 이동 그래프 (서버 src/party/yut.js 와 화면 public/yut.js 공유)
 * 좌표: x 오른쪽(동), z 아래쪽(남). 반폭 S = 4.2m.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.YutWorld = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const S = 4.2;
  const GOAL = 99;

  // 노드 0..29 (0과 20은 같은 남동 모서리: 0은 출발 전 기준, 20은 한 바퀴 돌아온 참먹이)
  const NODES = {};
  const set = (id, x, z, big = false) => { NODES[id] = { id, x, z, big }; };

  set(0, S, S, true);
  for (let i = 1; i <= 4; i++) set(i, S, S - (i / 5) * S * 2);
  set(5, S, -S, true);
  for (let i = 1; i <= 4; i++) set(5 + i, S - (i / 5) * S * 2, -S);
  set(10, -S, -S, true);
  for (let i = 1; i <= 4; i++) set(10 + i, -S, -S + (i / 5) * S * 2);
  set(15, -S, S, true);
  for (let i = 1; i <= 4; i++) set(15 + i, -S + (i / 5) * S * 2, S);
  set(20, S, S, true); // 참먹이(여기서 한 칸 더 가면 완주)

  // 지름길: 5 → 21 → 22 → 23(중앙 방) → 24 → 25 → 15
  set(21, S * 0.66, -S * 0.66);
  set(22, S * 0.33, -S * 0.33);
  set(23, 0, 0, true);
  set(24, -S * 0.33, S * 0.33);
  set(25, -S * 0.66, S * 0.66);

  // 지름길: 10 → 26 → 27 → 23(중앙 방) → 28 → 29 → 20
  set(26, -S * 0.66, -S * 0.66);
  set(27, -S * 0.33, -S * 0.33);
  set(28, S * 0.33, S * 0.33);
  set(29, S * 0.66, S * 0.66);

  // 한 칸 전진 시 다음 노드 (분기점에서 출발할 때와 통과할 때를 구분)
  function nextStep(pos, startedAt) {
    if (pos === GOAL) return GOAL;
    if (pos === 20) return GOAL;
    if (pos === 5 && startedAt === 5) return 21;
    if (pos === 10 && startedAt === 10) return 26;
    if (pos === 23) {
      if (startedAt === 23 || startedAt === 10 || startedAt === 26 || startedAt === 27) return 28;
      return 24;
    }
    if (pos === 21) return 22;
    if (pos === 22) return 23;
    if (pos === 24) return 25;
    if (pos === 25) return 15;
    if (pos === 26) return 27;
    if (pos === 27) return 23;
    if (pos === 28) return 29;
    if (pos === 29) return 20;
    return pos + 1;
  }

  // 빽도(-1) 이동
  const PREV = {
    1: 20, 2: 1, 3: 2, 4: 3, 5: 4,
    6: 5, 7: 6, 8: 7, 9: 8, 10: 9,
    11: 10, 12: 11, 13: 12, 14: 13, 15: 14,
    16: 15, 17: 16, 18: 17, 19: 18, 20: 19,
    21: 5, 22: 21, 23: 22, 24: 23, 25: 24,
    26: 10, 27: 26, 28: 23, 29: 28,
  };

  /** 시작 위치(home=-1 또는 노드 id)에서 steps(-1, 1..5) 이동한 경로 배열과 도착 위치 */
  function traceMove(fromPos, steps) {
    if (steps === -1) {
      if (fromPos < 0 || fromPos === GOAL) return null;
      const to = PREV[fromPos] ?? 20;
      return { path: [to], to };
    }
    const start = fromPos < 0 ? 0 : fromPos;
    let cur = start;
    const path = [];
    for (let i = 0; i < steps; i++) {
      cur = nextStep(cur, start);
      path.push(cur);
      if (cur === GOAL) break;
    }
    return { path, to: cur };
  }

  // 골인까지 남은 대략적 거리 (순위 타이브레이크·AI 판단용)
  const PROGRESS = {
    '-1': 0, 1: 1, 2: 2, 3: 3, 4: 4, 5: 5,
    6: 6, 7: 7, 8: 8, 9: 9, 10: 10,
    11: 11, 12: 12, 13: 13, 14: 14, 15: 15,
    16: 16, 17: 17, 18: 18, 19: 19, 20: 20,
    21: 9, 22: 11, 23: 15, 24: 13, 25: 14,
    26: 12, 27: 13, 28: 17, 29: 19, 99: 25,
  };

  const ROLL_NAMES = { '-1': '빽도', 1: '도', 2: '개', 3: '걸', 4: '윷', 5: '모' };

  const RULES = {
    DURATION_MS: 300000,
    PIECES: 3,
    TOSS_MS: 800,        // 윷 던지는 연출(화면 애니메이션 0.7초)이 끝나면 바로 다음 단계
    MOVE_MS: 350,
    TURN_MS: 22000,
    AI_DELAY_MS: 650,
    QUEUE_A_MS: 1500,    // 연출 중에 누른 A(던지기)는 기억했다가 던질 수 있게 되면 바로 던진다
  };

  // 보드에 표시할 고유 29개 노드(0과 20은 겹치므로 20을 대표로 그림)
  const DRAW_NODES = Object.values(NODES).filter((n) => n.id !== 0);

  return { S, GOAL, NODES, DRAW_NODES, PROGRESS, ROLL_NAMES, RULES, traceMove };
});
