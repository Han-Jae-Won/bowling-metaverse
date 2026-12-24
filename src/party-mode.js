'use strict';
/*
 * 파티 모드: 방 하나에서 게임 5개를 이어서 하고 합산 점수로 우승자를 뽑는다.
 * 휴대폰은 처음 한 번만 들어오면 되고, 게임이 바뀌면 큰 화면만 다음 게임 페이지로 옮겨 간다.
 *
 * 단계: lobby → vote(다음 게임 투표) → picked(뽑힌 게임 소개) → game → result(그 게임 결과)
 *       → standings(합산 순위) → vote … → 5판 뒤 final → (다시 시작) vote
 */
const { PartyGame } = require('./party/base');

const ROUNDS = 5;
const POINTS = [10, 7, 5, 4, 3, 2]; // 1등부터. 그 아래는 1점
const TIMES = { vote: 20000, voted: 1200, picked: 3500, ready: 20000, rules: 10000, result: 6000, standings: 8000, cap: 270000 };

// 투표에 나오는 게임: 여럿이 해도 5분 안에 끝나고 개인 순위가 나오는 것만. max = 어울리는 최대 인원
const POOL = [
  { kind: 'raccoon', icon: '🦝', title: '너구리 야식 대작전', how: '먹이를 가장 많이 모으기' },
  { kind: 'thief', icon: '🕵️', title: '너구리 도둑 찾기', how: '창고를 터는 도둑을 찾아내기' },
  { kind: 'tank', icon: '🛡️', title: '강철 포격전', how: '탱크를 가장 많이 격파하기' },
  { kind: 'snake', icon: '🐍', title: '뱀 대결', how: '가장 긴 뱀이 되기' },
  { kind: 'ice', icon: '🐧', title: '빙산 얼음 깨기', how: '얼음 위에서 살아남기' },
  { kind: 'bomber', icon: '💣', title: '보드 폭탄 대전', how: '상자를 부수고 상대를 날리기' },
  { kind: 'treasure', icon: '💎', title: '보물섬 치킨게임', how: '더 갈까, 돌아갈까' },
  { kind: 'sumo', icon: '🥊', title: '스모 링 아레나', how: '링 밖으로 밀어내기' },
  { kind: 'paint', icon: '🎨', title: '스플래시 컬러 배틀', how: '바닥을 내 색으로 칠하기' },
  { kind: 'king', icon: '👑', title: '왕좌의 언덕 쟁탈전', how: '왕관 자리를 오래 지키기' },
  { kind: 'tag', icon: '🧨', title: '폭탄 돌리기 술래잡기', how: '터지기 전에 넘기기' },
  { kind: 'dodgeball', icon: '🏐', title: '피구 왕국', how: '맞히고, 피하고, 잡기' },
  { kind: 'memory', icon: '🧠', title: '바닥 기억 서바이벌', how: '안전한 바닥 외우기' },
  { kind: 'rhythm', icon: '🎵', title: '비트 리듬', how: '박자에 맞춰 누르기' },
  { kind: 'fishing', icon: '🎣', title: '산호섬 대어 낚시', how: '입질 순간에 낚아채기' },
  { kind: 'farm', icon: '🌾', title: '해피 팜 수확 대전', how: '심고, 물 주고, 거두기' },
  { kind: 'racing', icon: '🏎️', title: '카트 레이싱', how: '세 바퀴 먼저 돌기', max: 8 },
  { kind: 'cooking', icon: '🍳', title: '혼돈의 주방 러시', how: '요리해서 서빙하기', max: 8 },
  { kind: 'pinball', icon: '🎰', title: '코스믹 핀볼 배틀', how: '핀볼 점수 내기' },
  { kind: 'onecard', icon: '🃏', title: '원카드 배틀', how: '손패를 먼저 비우기', max: 5 },
  { kind: 'poker', icon: '♠️', title: '텍사스 홀덤 포커', how: '칩을 가장 많이 따기', max: 6 },
];

/** 파티 대기실. 게임이 정해지기 전에 휴대폰들이 들어와 있는 자리 */
class HubGame extends PartyGame {
  static get kind() { return 'party'; }
  static get title() { return '파티 모드'; }
  static get buttons() { return { A: 'A', B: 'B' }; }
  start() { return '파티 모드는 party-mode가 시작해요'; }
  promptFor() { return { prompt: '모두 들어오면 시작을 눌러요', hot: false }; }
}

class PartySession {
  constructor(room, { now = () => Date.now(), random = Math.random, times = {} } = {}) {
    this.room = room;
    this.now = now;
    this.random = random;
    this.times = { ...TIMES, ...times };
    this.stage = 'lobby';
    this.reset();
  }

  reset() {
    this.round = 0;
    this.totals = new Map(); // 이름 -> { name, pts, gain, place }
    this.played = new Set();
    this.options = [];
    this.votes = new Map();  // clientId -> kind
    this.until = null;
    this.pick = null;
  }

  get humans() { return this.room.players.size; }

  /** 시작 버튼. 단계마다 '다음으로'의 뜻이 된다. 못 하면 이유(문자열) */
  start() {
    const { game } = this.room;
    if (this.stage === 'lobby' || this.stage === 'final') {
      if (!this.humans) return '휴대폰으로 한 명 이상 들어와야 시작할 수 있어요';
      this.reset();
      this.openVote();
    } else if (this.stage === 'game' && game.phase === 'lobby') {
      if (!this.room.viewers.size) return '큰 화면이 다음 게임을 여는 중이에요';
      const why = game.start();
      if (why) return why;
      this.until = null;
      this.push();
    } else if (this.stage === 'result' || this.stage === 'standings') this.next();
    return null;
  }

  /** 큰 화면이 새 게임 페이지를 다 열었다. 규칙을 읽을 시간을 준 뒤 자동 시작 */
  viewerReady() {
    if (this.stage !== 'game' || this.ready || this.room.game.phase !== 'lobby') return;
    this.ready = true;
    this.until = this.now() + this.times.rules;
    this.push();
  }

  /** 지금 게임을 점수 없이 그만두고 다시 투표 */
  skip() {
    if (this.stage === 'game') this.openVote();
    else if (this.stage === 'final') this.toLobby();
  }

  toLobby() {
    this.reset();
    this.stage = 'lobby';
    this.moveTo('party');
  }

  /** 방의 게임을 바꾸고 큰 화면들을 그 게임 페이지로 보낸다 */
  moveTo(kind) {
    this.room.setGame(kind);
    this.push();
    for (const v of this.room.viewers) v.send({ type: 'goto', kind });
    this.room.broadcastGame();
  }

  openVote() {
    const n = this.humans;
    const fits = POOL.filter((g) => n <= (g.max || 12));
    let left = fits.filter((g) => !this.played.has(g.kind));
    if (left.length < 4) left = fits;
    left = left.slice();
    for (let i = left.length - 1; i > 0; i--) {
      const j = Math.floor(this.random() * (i + 1));
      [left[i], left[j]] = [left[j], left[i]];
    }
    this.options = left.slice(0, 4);
    this.votes = new Map();
    this.pick = null;
    this.setStage('vote', this.times.vote);
  }

  vote(clientId, kind) {
    if (this.stage !== 'vote' || !this.options.some((o) => o.kind === kind)) return;
    this.votes.set(clientId, kind);
    this.checkAllVoted();
    this.push();
  }

  checkAllVoted() {
    const all = this.humans > 0 && [...this.room.players.keys()].every((id) => this.votes.has(id));
    if (all) this.until = Math.min(this.until, this.now() + this.times.voted);
  }

  counts() {
    const out = {};
    for (const o of this.options) out[o.kind] = 0;
    for (const [id, k] of this.votes) if (this.room.players.has(id)) out[k]++;
    return out;
  }

  decide() {
    const counts = this.counts();
    const top = Math.max(...Object.values(counts));
    const best = this.options.filter((o) => counts[o.kind] === top); // 동점이면 그중 하나를 뽑는다
    this.pick = best[Math.floor(this.random() * best.length)];
    this.played.add(this.pick.kind);
    this.setStage('picked', this.times.picked);
  }

  launch() {
    this.stage = 'game';
    this.ready = false;
    this.until = this.now() + this.times.ready; // 자동 시작 시각
    this.moveTo(this.pick.kind);
  }

  /** 이 판 순위대로 점수를 더한다. NPC는 빼고 사람끼리만 등수를 매기고, 동점이면 같은 등수 */
  score() {
    const { game } = this.room;
    for (const t of this.totals.values()) { t.gain = 0; t.place = null; }
    let place = 0, prev = null;
    game.ranked().filter((c) => !c.bot).forEach((c, i) => {
      const v = game.rankValue(c);
      if (v !== prev) place = i + 1;
      prev = v;
      const t = this.totals.get(c.name) || { name: c.name, pts: 0 };
      t.gain = POINTS[place - 1] || 1;
      t.place = place;
      t.pts += t.gain;
      this.totals.set(c.name, t);
    });
    this.round++;
  }

  next() {
    if (this.stage === 'result') this.setStage('standings', this.times.standings);
    else if (this.round >= ROUNDS) this.setStage('final', null);
    else this.openVote();
  }

  tick() {
    const now = this.now();
    const { game } = this.room;
    if (this.stage === 'game') {
      if (game.phase === 'lobby') {
        // 큰 화면이 새 페이지를 다 열고 사람이 있을 때만 자동 시작
        if (this.until && now >= this.until) {
          if (this.room.viewers.size && this.humans && !game.start()) { this.until = null; this.push(); this.room.broadcastGame(); }
          else this.until = now + 3000;
        }
      } else if (game.phase === 'play' && game.startedAt && now - game.startedAt > this.times.cap) {
        game.finish('⏱️ 시간이 다 됐어요!');
      } else if (game.phase === 'result') {
        this.score();
        this.setStage('result', this.times.result);
      }
      return;
    }
    if (!this.until || now < this.until) return;
    if (!this.humans) this.toLobby(); // 모두 나갔으면 대기실로
    else if (this.stage === 'vote') this.decide();
    else if (this.stage === 'picked') this.launch();
    else this.next();
  }

  setStage(stage, ms) {
    this.stage = stage;
    this.until = ms ? this.now() + ms : null;
    this.push();
  }

  message() {
    const rows = [...this.totals.values()].sort((a, b) => b.pts - a.pts || a.name.localeCompare(b.name));
    let rank = 0;
    return {
      type: 'party',
      party: {
        stage: this.stage,
        round: this.round,
        rounds: ROUNDS,
        now: this.now(),
        until: this.until,
        options: this.stage === 'vote' ? this.options : [],
        counts: this.stage === 'vote' ? this.counts() : {},
        voted: this.votes.size,
        humans: this.humans,
        pick: this.pick,
        totals: rows.map((t, i) => {
          if (!i || rows[i - 1].pts !== t.pts) rank = i + 1;
          return { name: t.name, pts: t.pts, gain: t.gain || 0, place: t.place || null, rank };
        }),
      },
    };
  }

  push() { this.room.broadcast(this.message()); }
}

module.exports = { PartySession, HubGame, POOL, ROUNDS, POINTS };
