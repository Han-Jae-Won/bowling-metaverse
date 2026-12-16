'use strict';
/*
 * ⚾ 야구 타격: 차례대로 타석에 서서 공 5개씩, 2바퀴(한 사람당 10구).
 * 판정은 "휘두른 순간"과 "공이 홈플레이트에 오는 순간"의 차이(ms)만 본다. 방향·세기는 안 봄.
 *  - 휴대폰은 휘두름이 가장 셌던 순간을 서버 시각으로 바꿔 보낸다(net.js의 시계 맞추기).
 *  - 일찍 치면 왼쪽(당겨 친 타구), 늦게 치면 오른쪽으로 날아간다.
 */
const { PartyGame } = require('./base');

const PER_TURN = 5;
const TURNS = 2;
const WINDUP_MS = 1300;      // 투수가 와인드업 하는 시간(공이 손을 떠나기 전)
const NEXT_PITCH_MS = 3200;  // 결과 보여 주고 다음 공까지
const NEXT_BATTER_MS = 1800; // 타자 바뀔 때 더
const LATE_LIMIT_MS = 450;   // 이만큼 늦게까지 안 휘두르면 스트라이크

// 판정표: |차이|가 이 안이면. pts = 점수(루타 수, 홈런 4)
const JUDGE = [
  { max: 45, code: 'HR', label: '홈런! 🎉', pts: 4 },
  { max: 70, code: '3B', label: '3루타!', pts: 3 },
  { max: 100, code: '2B', label: '2루타!', pts: 2 },
  { max: 145, code: '1B', label: '안타!', pts: 1 },
  { max: 215, code: 'F', label: '파울', pts: 0 },
];
const PITCHES = [
  { type: 'fast', label: '직구', travel: 1.0, curve: 0 },
  { type: 'change', label: '체인지업', travel: 1.25, curve: 0 },
  { type: 'curve', label: '커브', travel: 1.12, curve: 1 },
];
const PITCH_DIST = 17.0; // m, 손을 떠나 홈까지

function judge(dt) {
  const a = Math.abs(dt);
  for (const j of JUDGE) if (a <= j.max) return j;
  return { code: 'K', label: '헛스윙', pts: 0 };
}

class BattingGame extends PartyGame {
  static get kind() { return 'batting'; }
  static get title() { return '야구 타격'; }

  resetCard(c) { c.marks = []; c.homers = 0; }
  resetGame() { this.queue = []; this.pitch = null; this.nextPitchAt = 0; this.inTurn = 0; this.last = null; this.seq = this.seq || 0; }

  onStart(now) {
    this.queue = [];
    for (let t = 0; t < TURNS; t++) for (const c of this.cards) this.queue.push(c);
    this.inTurn = 0;
    this.nextPitchAt = now + 600;
  }

  onLateJoin(c) { if (this.queue) for (let t = 0; t < TURNS; t++) this.queue.push(c); }

  onLeave(c) {
    if (this.pitch && this.pitch.batter === c) this.pitch = null;
    if (this.queue && this.queue[0] === c) { this.queue.shift(); this.inTurn = 0; this.nextPitchAt = this.now() + NEXT_BATTER_MS; }
  }

  get batter() { return this.queue && this.queue[0]; }

  onTick(now) {
    if (this.pitch) {
      if (now >= this.pitch.arriveAt + LATE_LIMIT_MS) this.resolve(null, now);
      return;
    }
    if (now < this.nextPitchAt) return;
    while (this.queue.length && !this.queue[0].connected) { this.queue.shift(); this.inTurn = 0; }
    if (!this.queue.length) {
      const best = this.ranked()[0];
      return this.finish(best ? `🏆 ${best.name} ${best.score}점` : '');
    }
    const round = this.cards.length ? Math.floor((TURNS * this.cards.length - this.queue.length) / Math.max(1, this.cards.length)) : 0;
    const p = PITCHES[Math.floor(this.random() * PITCHES.length)];
    // 1바퀴째는 느리게(1.5~1.9초), 2바퀴째는 빠르게(1.1~1.5초)
    const base = round >= 1 ? 1100 : 1500;
    const travel = Math.round((base + this.random() * 400) * p.travel);
    const startAt = now + WINDUP_MS;
    this.pitch = {
      id: ++this.seq, batter: this.queue[0], startAt, arriveAt: startAt + travel, travel,
      type: p.type, label: p.label, curve: p.curve ? (this.random() < 0.5 ? -1 : 1) : 0,
      kmh: Math.round((PITCH_DIST / (travel / 1000)) * 3.6), swing: null,
    };
    this.dirty = true;
  }

  onSwing(card, sw, now) {
    const p = this.pitch;
    if (!p || p.batter !== card || p.swing) return;
    const at = Number(sw.at);
    // 투수가 공을 놓기 전 휘두름은 무시(연습 스윙)
    if (!Number.isFinite(at) || at < p.startAt + 150) return;
    p.swing = { at, power: Number(sw.power) || 1 };
    this.emit({ type: 'fx', fx: 'swing', player: card.clientId, pitch: p.id, at });
    this.resolve(p.swing, now);
  }

  resolve(swing, now) {
    const p = this.pitch;
    const c = p.batter;
    let j, dt = null;
    if (!swing) j = { code: 'S', label: '스트라이크', pts: 0 };
    else { dt = Math.round(swing.at - p.arriveAt); j = judge(dt); }
    // 타구 모양(화면 연출용): 일찍 치면 왼쪽(-), 늦게 치면 오른쪽(+)
    let spray = 0, distance = 0, height = 0;
    if (dt != null && j.code !== 'K') {
      const side = Math.max(-1, Math.min(1, dt / 215)); // 늦으면 +
      if (j.code === 'F') { spray = (dt < 0 ? -1 : 1) * (52 + this.random() * 20); distance = 25 + this.random() * 40; height = 8 + this.random() * 14; }
      else {
        spray = side * 42 + (this.random() - 0.5) * 8;
        const D = { HR: [112, 140], '3B': [88, 102], '2B': [62, 86], '1B': [28, 55] }[j.code];
        distance = D[0] + this.random() * (D[1] - D[0]);
        height = j.code === 'HR' ? 28 + this.random() * 10 : j.code === '1B' ? 2 + this.random() * 6 : 10 + this.random() * 12;
      }
    }
    c.score += j.pts;
    if (j.code === 'HR') c.homers++;
    c.marks.push(j.code);
    this.last = {
      pitch: p.id, player: c.clientId, name: c.name, code: j.code, label: j.label, pts: j.pts, dt,
      spray: Math.round(spray), distance: Math.round(distance), height: Math.round(height),
      arriveAt: p.arriveAt,
    };
    this.emit({ type: 'fx', fx: 'bat', ...this.last });
    this.pitch = null;
    this.inTurn++;
    this.nextPitchAt = now + NEXT_PITCH_MS + (swing && swing.at < p.arriveAt ? p.arriveAt - now : 0);
    if (this.inTurn >= PER_TURN) { this.queue.shift(); this.inTurn = 0; this.nextPitchAt += NEXT_BATTER_MS; }
    this.dirty = true;
  }

  prompt(c) {
    if (this.batter === c) {
      if (this.pitch) return { prompt: `⚾ ${this.pitch.label}! 홈에 올 때 휘둘러요`, hot: true };
      return { prompt: `내 타석! ${this.inTurn + 1}/${PER_TURN}구 · 게임 화면을 보세요`, hot: true };
    }
    const b = this.batter;
    return { prompt: b ? `${b.name}님 타석이에요` : '잠깐만요…', hot: false, wait: true };
  }

  rankValue(c) { return c.score * 100 + c.homers; }
  scoreText(c) { return `${c.score}점${c.homers ? ` (홈런 ${c.homers})` : ''}`; }
  playerExtra(c) { return { marks: c.marks.slice() }; }

  snapshotExtra() {
    const p = this.pitch;
    return {
      perTurn: PER_TURN, turns: TURNS,
      batter: this.batter ? this.batter.clientId : null,
      inTurn: this.inTurn,
      pitch: p ? { id: p.id, batter: p.batter.clientId, startAt: p.startAt, arriveAt: p.arriveAt, type: p.type, label: p.label, curve: p.curve, kmh: p.kmh } : null,
      last: this.last,
    };
  }
}

module.exports = { BattingGame, judge, JUDGE };
