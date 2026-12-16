'use strict';
/*
 * 10핀 볼링 점수 계산.
 * rolls: 쓰러뜨린 핀 수 배열(투구 순서대로). 예: [10, 7, 3, 9, 0, ...]
 */

function mark(n) { return n === 10 ? 'X' : n === 0 ? '-' : String(n); }

/**
 * 프레임별 표시(marks)와 누적 점수(score).
 * 보너스를 아직 기다리는 프레임과 그 뒤 프레임은 score=null.
 */
function scoreFrames(rolls) {
  const frames = [];
  let i = 0;
  // 1) 투구를 프레임으로 나누기
  for (let f = 0; f < 10; f++) {
    const start = i;
    let fr;
    if (f < 9) {
      if (rolls[i] === 10) {
        fr = { rolls: [10], marks: ['X'], done: true, kind: 'strike' };
        i += 1;
      } else {
        const r = rolls.slice(i, i + 2);
        fr = { rolls: r, marks: r.map(mark), done: r.length === 2, kind: 'open' };
        if (r.length === 2 && r[0] + r[1] === 10) { fr.marks[1] = '/'; fr.kind = 'spare'; }
        i += r.length;
      }
    } else {
      const r = rolls.slice(i, i + 3);
      const [a, b, c] = r;
      const marks = [];
      if (a != null) marks.push(mark(a));
      if (b != null) marks.push(a !== 10 && a + b === 10 ? '/' : mark(b));
      if (c != null) {
        // 앞 두 공으로 핀이 새로 세워졌는지(스트라이크 뒤 스트라이크, 또는 스페어)에 따라 표시가 다르다
        const fresh = (a === 10 && b === 10) || (a !== 10 && a + b === 10);
        marks.push(!fresh && b + c === 10 ? '/' : mark(c));
      }
      const bonus = a === 10 || (b != null && a + b === 10);
      fr = { rolls: r, marks, done: r.length === 3 || (r.length === 2 && !bonus), kind: 'tenth' };
      i += r.length;
    }
    fr.start = start;
    fr.score = null;
    frames.push(fr);
    if (!fr.done) {
      for (let g = f + 1; g < 10; g++) frames.push({ rolls: [], marks: [], done: false, score: null, start: i });
      break;
    }
  }

  // 2) 누적 점수
  let total = 0;
  for (let f = 0; f < 10; f++) {
    const fr = frames[f];
    if (!fr.done) break;
    const s = fr.start;
    let pts = null;
    if (f === 9) pts = fr.rolls.reduce((x, y) => x + y, 0);
    else if (fr.kind === 'strike') pts = rolls[s + 1] != null && rolls[s + 2] != null ? 10 + rolls[s + 1] + rolls[s + 2] : null;
    else if (fr.kind === 'spare') pts = rolls[s + 2] != null ? 10 + rolls[s + 2] : null;
    else pts = fr.rolls[0] + fr.rolls[1];
    if (pts == null) break;
    total += pts;
    fr.score = total;
  }
  for (const fr of frames) { delete fr.start; delete fr.kind; }
  const complete = frames[9].done;
  return { frames, total, complete };
}

/** 지금 몇 프레임 몇 구째인지(0부터). complete면 게임 끝. */
function progress(rolls) {
  const { frames } = scoreFrames(rolls);
  for (let f = 0; f < 10; f++) {
    if (!frames[f].done) return { frame: f, ball: frames[f].rolls.length, complete: false };
  }
  return { frame: 10, ball: 0, complete: true };
}

module.exports = { scoreFrames, progress };
