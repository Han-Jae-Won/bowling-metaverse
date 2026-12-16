const test = require('node:test');
const assert = require('node:assert');
const { scoreFrames, progress } = require('../src/scoring');
const { Game } = require('../src/game');

test('점수: 퍼펙트 300, 전부 거터 0, 전부 9-스페어', () => {
  assert.equal(scoreFrames(new Array(12).fill(10)).total, 300);
  assert.ok(scoreFrames(new Array(12).fill(10)).complete);
  assert.equal(scoreFrames(new Array(20).fill(0)).total, 0);
  const spares = []; for (let i = 0; i < 10; i++) spares.push(9, 1); spares.push(9);
  const s = scoreFrames(spares);
  assert.equal(s.total, 190);
  assert.deepEqual(s.frames[9].marks, ['9', '/', '9']);
});

test('점수: 보너스를 기다리는 프레임은 점수가 비어 있다', () => {
  let s = scoreFrames([10]);
  assert.equal(s.frames[0].score, null);
  assert.deepEqual(s.frames[0].marks, ['X']);
  s = scoreFrames([10, 7]);
  assert.equal(s.frames[0].score, null);
  s = scoreFrames([10, 7, 2]);
  assert.equal(s.frames[0].score, 19);
  assert.equal(s.frames[1].score, 28);
  s = scoreFrames([7, 3, 4]);
  assert.equal(s.frames[0].score, 14);
  assert.deepEqual(s.frames[0].marks, ['7', '/']);
  assert.equal(s.frames[1].score, null);
  assert.deepEqual(s.frames[1].marks, ['4']);
});

test('점수: 실제 게임 한 판(167점), 10프레임 표시', () => {
  const rolls = [10, 7, 3, 9, 0, 10, 0, 8, 8, 2, 0, 6, 10, 10, 10, 8, 1];
  const s = scoreFrames(rolls);
  assert.equal(s.total, 167);
  assert.deepEqual(s.frames.map((f) => f.score), [20, 39, 48, 66, 74, 84, 90, 120, 148, 167]);
  assert.deepEqual(s.frames[9].marks, ['X', '8', '1']);
  assert.deepEqual(scoreFrames([...new Array(18).fill(0), 10, 10, 5]).frames[9].marks, ['X', 'X', '5']);
  assert.deepEqual(scoreFrames([...new Array(18).fill(0), 10, 5, 5]).frames[9].marks, ['X', '5', '/']);
  assert.deepEqual(scoreFrames([...new Array(18).fill(0), 3, 7, 10]).frames[9].marks, ['3', '/', 'X']);
});

test('진행: 프레임/구 번호와 게임 끝', () => {
  assert.deepEqual(progress([]), { frame: 0, ball: 0, complete: false });
  assert.deepEqual(progress([10]), { frame: 1, ball: 0, complete: false });
  assert.deepEqual(progress([3]), { frame: 0, ball: 1, complete: false });
  assert.deepEqual(progress(new Array(18).fill(0).concat([10, 10])), { frame: 9, ball: 2, complete: false });
  assert.ok(progress(new Array(20).fill(0)).complete);
});

const stand = (n) => { const a = new Array(10).fill(false); for (let i = 0; i < n; i++) a[9 - i] = true; return a; };

test('게임: 차례대로, 두 번째 투구는 남은 핀만, 스트라이크면 바로 다음 사람', () => {
  const g = new Game();
  g.join('a', 'A'); g.join('b', 'B');
  assert.equal(g.current().name, 'A');
  assert.match(g.canThrow('b'), /A님 차례/);
  assert.equal(g.canThrow('a'), null);

  let t = g.startThrow('a', 1);
  assert.deepEqual(t, { frame: 1, ball: 1, rack: new Array(10).fill(true) });
  assert.match(g.canThrow('a'), /굴러가/);
  g.applyResult(1, stand(3)); // 7개 쓰러뜨림
  assert.equal(g.last.knocked, 7);
  assert.equal(g.current().name, 'A');
  assert.deepEqual(g.rack, stand(3));

  t = g.startThrow('a', 2);
  assert.equal(t.ball, 2);
  // 원래 쓰러진 핀을 "서 있다"고 보내도 무시
  g.applyResult(2, new Array(10).fill(true).map((v, i) => i < 7 || i === 9));
  assert.equal(g.last.knocked, 2);
  assert.equal(g.current().name, 'B');
  assert.deepEqual(g.rack, new Array(10).fill(true));

  g.startThrow('b', 3);
  g.applyResult(3, stand(0));
  assert.equal(g.last.mark, 'X');
  assert.equal(g.current().name, 'A');
  const snap = g.snapshot();
  assert.equal(snap.players[0].frames[0].score, 9);
  assert.deepEqual(snap.players[1].frames[0].marks, ['X']);
  assert.equal(snap.current.frame, 2);
  // 엉뚱한 throwId 결과는 무시
  assert.equal(g.applyResult(99, stand(0)), null);
});

test('게임: 혼자 끝까지 치면 over, 새 게임으로 초기화', () => {
  const g = new Game();
  g.join('a', 'A');
  for (let i = 1; i <= 12; i++) { g.startThrow('a', i); g.applyResult(i, stand(0)); }
  assert.equal(g.phase, 'over');
  assert.equal(g.snapshot().players[0].total, 300);
  assert.match(g.canThrow('a'), /끝났/);
  g.newGame();
  assert.equal(g.phase, 'ready');
  assert.equal(g.snapshot().players[0].total, 0);
});

test('게임: 나가면 다음 사람 차례, 같은 이름으로 돌아오면 점수판 이어받기', () => {
  const g = new Game();
  g.join('a', 'A'); g.join('b', 'B'); g.join('c', 'C');
  g.startThrow('a', 1); g.applyResult(1, stand(4));
  g.leave('a'); // 프레임 중간에 나감
  assert.equal(g.current().name, 'B');
  g.leave('c'); // 한 번도 안 던진 사람은 점수판에서 빠짐
  assert.equal(g.snapshot().players.length, 2);
  g.startThrow('b', 2); g.applyResult(2, stand(0));
  // A가 없으니 다시 B
  assert.equal(g.current().name, 'B');
  g.join('a2', 'A');
  assert.equal(g.snapshot().players[0].connected, true);
  // 결과 무효(게임 화면 꺼짐) → 같은 사람이 다시 던짐
  g.startThrow('b', 3);
  assert.ok(g.voidPending());
  assert.equal(g.current().name, 'B');
  g.startThrow('b', 4); g.applyResult(4, stand(0));
  // A는 남은 핀 4개로 2구째
  assert.equal(g.current().name, 'A');
  assert.deepEqual(g.rack, stand(4));
  assert.equal(g.snapshot().current.ball, 2);
});
