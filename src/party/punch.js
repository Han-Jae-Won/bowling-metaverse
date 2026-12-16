'use strict';
/*
 * 🥊 펀치 파워: 모두 동시에, 3라운드. "지금!" 신호가 뜬 2.5초 안에 폰을 쥐고 힘껏 한 방.
 * 그 사이 가장 센 한 방이 그 라운드 점수(0~999). 세 라운드 합계로 순위.
 * 세기 = 휴대폰 가속도(m/s²)와 회전 속도로 계산. 탭으로 치면 50점(센서 없는 폰용).
 */
const { PartyGame } = require('./base');

const ROUNDS = 3;
const READY_MS = 2200;
const GO_MS = 2500;
const SHOW_MS = 2800;

function punchPower(sw) {
  if (sw.tap) return 50;
  const acc = Math.max(0, Number(sw.acc) || 0);
  const rot = Math.max(0, Number(sw.rot) || 0);
  return Math.max(1, Math.min(999, Math.round(acc * 9 + rot * 0.12)));
}

class PunchGame extends PartyGame {
  static get kind() { return 'punch'; }
  static get title() { return '펀치 파워'; }

  resetCard(c) { c.rounds = []; c.cur = 0; }
  resetGame() { this.round = 0; this.stage = null; this.stageEnds = 0; }

  onStart(now) { this.nextRound(now); }

  nextRound(now) {
    this.round++;
    for (const c of this.cards) c.cur = 0;
    this.stage = 'ready';
    this.stageEnds = now + READY_MS;
  }

  onTick(now) {
    if (now < this.stageEnds) return;
    if (this.stage === 'ready') { this.stage = 'go'; this.stageEnds = now + GO_MS; }
    else if (this.stage === 'go') {
      for (const c of this.cards) { c.rounds.push(c.cur); c.score += c.cur; }
      this.stage = 'show'; this.stageEnds = now + SHOW_MS;
      const best = this.cards.slice().sort((a, b) => b.cur - a.cur)[0];
      if (best && best.cur) this.emit({ type: 'fx', fx: 'roundBest', name: best.name, power: best.cur, round: this.round });
    } else if (this.stage === 'show') {
      if (this.round >= ROUNDS) {
        const best = this.ranked()[0];
        return this.finish(best ? `🏆 ${best.name} ${best.score}점` : '');
      }
      this.nextRound(now);
    }
    this.dirty = true;
  }

  onSwing(c, sw) {
    if (this.stage !== 'go') return;
    const p = punchPower(sw);
    this.emit({ type: 'fx', fx: 'punch', player: c.clientId, power: p });
    if (p > c.cur) { c.cur = p; this.dirty = true; }
  }

  prompt(c) {
    if (this.stage === 'ready') return { prompt: `${this.round}라운드 준비… 폰을 꽉 쥐어요`, hot: false, wait: true };
    if (this.stage === 'go') return { prompt: c.cur ? `💥 ${c.cur}! 더 세게?` : '👊 지금! 힘껏 펀치!', hot: true };
    return { prompt: `이번 라운드 ${c.cur}점`, hot: false, wait: true };
  }

  playerExtra(c) { return { rounds: c.rounds.slice(), cur: c.cur }; }
  snapshotExtra() { return { round: this.round, rounds: ROUNDS, stage: this.stage, stageEnds: this.stageEnds }; }
}

module.exports = { PunchGame, punchPower };
