'use strict';
/*
 * 🪢 줄다리기: 들어온 순서대로 청팀/홍팀을 번갈아 나눈다. 폰을 흔든 횟수만큼 줄을 당긴다.
 * 한 번 흔들 때 당기는 힘 = 0.035 / 팀 인원(인원이 달라도 공평). 줄 가운데가 ±1에 닿으면 승리.
 * 혼자거나 한 팀이 비면 컴퓨터(초당 약 4.2번)가 그 팀을 맡는다. 40초가 지나면 줄이 더 끌려간 팀이 승리.
 */
const { PartyGame } = require('./base');

const PULL = 0.035;
const LIMIT_MS = 40000;
const CPU_RATE = 4.2;
const MIN_GAP_MS = 95;
const TEAM_NAME = { blue: '청팀', red: '홍팀' };

class TugGame extends PartyGame {
  static get kind() { return 'tug'; }
  static get title() { return '줄다리기'; }

  resetCard(c) { c.team = null; c.pulls = 0; c.lastPull = 0; }
  resetGame() { this.rope = 0; this.cpu = null; this.winner = null; this.cpuNext = 0; }

  teamSize(t) { return this.cards.filter((c) => c.team === t && c.connected).length + (this.cpu === t ? 1 : 0); }

  onStart(now) {
    this.cards.forEach((c, i) => { c.team = i % 2 ? 'red' : 'blue'; });
    this.cpu = this.cards.some((c) => c.team === 'red') ? null : 'red';
    this.cpuNext = now + 600;
    this.endsAt = now + LIMIT_MS;
  }

  onLateJoin(c) {
    if (this.cpu) { c.team = this.cpu; this.cpu = null; return; }
    c.team = this.teamSize('blue') <= this.teamSize('red') ? 'blue' : 'red';
  }

  pull(team) {
    const n = Math.max(1, this.teamSize(team));
    this.rope += (team === 'blue' ? -1 : 1) * PULL / n;
    this.dirty = true;
    if (Math.abs(this.rope) >= 1) this.win(this.rope < 0 ? 'blue' : 'red');
  }

  onSwing(c, sw, now) {
    if (!c.team || now - c.lastPull < MIN_GAP_MS) return;
    c.lastPull = now;
    c.pulls++;
    this.pull(c.team);
  }

  onTick(now) {
    if (this.cpu) {
      while (now >= this.cpuNext && this.phase === 'play') {
        this.pull(this.cpu);
        this.cpuNext += 1000 / (CPU_RATE * (0.75 + this.random() * 0.5));
      }
    }
  }

  onTimeUp() { this.win(this.rope === 0 ? null : this.rope < 0 ? 'blue' : 'red'); }

  win(team) {
    this.winner = team;
    this.rope = Math.max(-1, Math.min(1, this.rope));
    for (const c of this.cards) c.score = c.team === team ? 1 : 0;
    this.finish(team ? `🏆 ${TEAM_NAME[team]} 승리!` : '무승부!');
  }

  prompt(c) {
    const mine = c.team && TEAM_NAME[c.team];
    return { prompt: `${c.team === 'blue' ? '🔵' : '🔴'} ${mine}! 마구 흔들어 당겨요 (${c.pulls}번)`, hot: true };
  }

  promptFor(c, place) {
    if (this.phase === 'result') {
      const r = this.winner == null ? '무승부' : c.team === this.winner ? '이겼어요! 🎉' : '졌어요 😢';
      return { prompt: `${r} · ${c.pulls}번 당김`, hot: false };
    }
    return super.promptFor(c, place);
  }

  rankValue(c) { return c.score * 10000 + c.pulls; }
  scoreText(c) { return `${c.team ? TEAM_NAME[c.team] + ' · ' : ''}${c.pulls}번`; }
  playerExtra(c) { return { team: c.team, pulls: c.pulls }; }
  snapshotExtra() { return { rope: Math.round(this.rope * 1000) / 1000, cpu: this.cpu, winner: this.winner }; }
}

module.exports = { TugGame };
