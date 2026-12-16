'use strict';
/*
 * 🏃 흔들어 달리기: 모두 동시에, 폰을 흔들 때마다 한 걸음(1.6m). 100m 먼저 들어오면 1등.
 * 흔드는 횟수만 세므로 감도와 상관없다. 45초 안에 못 들어오면 그때 간 거리로 순위.
 * 너무 빠른 흔들기(초당 10번 넘게)는 서버가 한 번으로 친다.
 */
const { PartyGame } = require('./base');

const GOAL = 100;
const STEP = 1.6;
const LIMIT_MS = 45000;
const MIN_GAP_MS = 95;

class RaceGame extends PartyGame {
  static get kind() { return 'race'; }
  static get title() { return '흔들어 달리기'; }

  resetCard(c) { c.dist = 0; c.time = null; c.lastStep = 0; c.steps = 0; }
  onStart(now) { this.endsAt = now + LIMIT_MS; }

  onSwing(c, sw, now) {
    if (c.time != null || now - c.lastStep < MIN_GAP_MS) return;
    c.lastStep = now;
    c.steps++;
    c.dist = Math.min(GOAL, c.dist + STEP);
    if (c.dist >= GOAL) {
      c.time = now - this.startedAt;
      const place = this.cards.filter((x) => x.time != null).length;
      this.emit({ type: 'fx', fx: 'finish', player: c.clientId, name: c.name, time: c.time, place });
      if (this.cards.every((x) => !x.connected || x.time != null)) this.done();
    }
    this.dirty = true;
  }

  onTimeUp() { this.done(); }
  done() {
    const best = this.ranked()[0];
    this.finish(best ? `🏆 ${best.name} ${this.scoreText(best)}` : '');
  }

  prompt(c) {
    if (c.time != null) return { prompt: `🏁 골인! ${(c.time / 1000).toFixed(2)}초`, hot: false, wait: true };
    return { prompt: `📳 마구 흔들어요! ${Math.round(c.dist)}m / ${GOAL}m`, hot: true };
  }

  rankValue(c) { return c.time != null ? 1e9 - c.time : c.dist; }
  scoreText(c) { return c.time != null ? `${(c.time / 1000).toFixed(2)}초` : `${Math.round(c.dist)}m`; }
  playerExtra(c) { return { dist: Math.round(c.dist * 10) / 10, time: c.time, steps: c.steps }; }
  snapshotExtra() { return { goal: GOAL }; }
}

module.exports = { RaceGame, GOAL, STEP };
