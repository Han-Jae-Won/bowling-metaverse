'use strict';
/*
 * 🕵️ 너구리 도둑 찾기: 다 같이 마당의 먹이를 모아 창고를 채우는데, 한 마리는 몰래 빼돌리는 도둑이다.
 *  - 정체는 각자 휴대폰에만 뜬다(secret). 모두가 받는 snapshot에는 도둑을 알 수 있는 정보를 넣지 않는다.
 *  - 먹이는 최대 3개까지 들고, 창고 앞에서 A로 넣는다(멀리서는 A가 대시).
 *  - 창고 앞에서 B: 도둑은 2개를 빼돌리고, 나머지는 지금 몇 개 남았는지 몰래 세어 본다. 큰 화면에는 아무 표시도 없다.
 *  - 30초마다 창고 점검: 넣은 개수와 남은 개수를 비교해 몇 개가 사라졌는지 모두에게 알려 준다.
 *  - 90초 뒤 투표. 가장 많은 표를 혼자 받은 너구리가 도둑이면 마당 식구 승리.
 *    도둑은 6개 이상 빼돌리고 안 들켜야 이긴다.
 */
const { RaccoonGame } = require('./raccoon');
const W = require('../../public/raccoon-world.js');

const { STORE, THIEF } = W;
const BOT_NAMES = ['🤖 밤톨', '🤖 도토리', '🤖 까망', '🤖 콩이'];

class ThiefGame extends RaccoonGame {
  static get kind() { return 'thief'; }
  static get title() { return '너구리 도둑 찾기'; }
  static get buttons() { return { A: '대시 · 넣기', B: '몰래 하기' }; }

  resetCard(c) {
    super.resetCard(c);
    c.carry = 0;
    c.stored = 0;       // 창고에 넣은 개수(모두에게 보임)
    c.stolen = 0;       // 도둑만: 빼돌린 개수
    c.sneakReady = 0;
    c.note = '';        // 본인에게만 보이는 알림
    c.noteUntil = 0;
    c.vote = null;      // 투표한 카드
    c.pickIdx = 0;
    c.padHeld = false;
    c.visits = 0;       // NPC가 의심할 때 쓰는 값(이번 점검 사이에 창고에 온 횟수)
    c.sus = 0;
    c.wasNear = false;
  }

  resetGame() {
    super.resetGame();
    this.stage = 'gather'; // gather | vote | reveal
    this.thief = null;
    this.stash = 0;
    this.totalIn = 0;
    this.missingSeen = 0;
    this.nextCheck = 0;
    this.lastCheck = null; // { n, stored, left, missing, fresh }
    this.checkNo = 0;
    this.stageUntil = null;
    this.outcome = null;
    this.vidSeq = 0;
  }

  onStart(now) {
    for (let i = 0; this.cards.length < 4; i++) this.addBot(BOT_NAMES[i]);
    super.onStart(now);
    for (const c of this.cards) c.vid = ++this.vidSeq; // 투표용 번호(재접속해도 그대로)
    this.thief = this.cards[Math.min(this.cards.length - 1, Math.floor(this.random() * this.cards.length))];
    this.nextCheck = now + THIEF.CHECK_MS;
    this.endsAt = now + THIEF.GATHER_MS;
    this.stageUntil = this.endsAt;
  }

  onLateJoin(c) { super.onLateJoin(c); c.vid = ++this.vidSeq; }

  onLeave(c, gone) {
    if (gone && c === this.thief && this.phase === 'play' && this.stage !== 'reveal') this.reveal(this.now(), true);
  }

  near(c) { return Math.hypot(c.x - STORE.x, c.z - STORE.z) < STORE.r + THIEF.STORE_DIST; }
  suspects(c) { return this.cards.filter((o) => o !== c); }
  say(c, text, now) { c.note = text; c.noteUntil = now + 4000; this.dirty = true; }

  // ---------- 너구리 게임에서 바꾸는 규칙 ----------
  canPick(c) { return this.stage === 'gather' && c.carry < THIEF.CARRY; }
  onPick(c) { c.carry++; }
  dropLoot(c) { const n = c.carry; c.carry = 0; return n; }

  input(clientId, msg) {
    const c = this.card(clientId);
    if (!c) return;
    const now = this.now();
    if (this.phase === 'play' && this.stage !== 'gather') {
      if (this.stage === 'vote') this.voteInput(c, msg, now);
      return;
    }
    if (msg.type === 'button' && this.phase === 'play' && now >= c.stunUntil && this.near(c)) {
      if (msg.b === 'A' && c.carry) {
        this.stash += c.carry; this.totalIn += c.carry; c.stored += c.carry; c.score = c.stored;
        this.emit({ type: 'fx', fx: 'store', player: c.clientId, n: c.carry });
        c.carry = 0;
        this.dirty = true;
        return;
      }
      if (msg.b === 'B') return this.sneak(c, now);
    }
    super.input(clientId, msg);
  }

  /** 창고 앞 B. 화면에 티가 나면 안 되므로 fx를 보내지 않는다 */
  sneak(c, now) {
    if (now < c.sneakReady) return;
    c.sneakReady = now + THIEF.SNEAK_MS;
    if (c === this.thief) {
      const n = Math.min(THIEF.STEAL, this.stash);
      this.stash -= n;
      c.stolen += n;
      this.say(c, n ? `🤫 ${n}개 빼돌렸어요 (모두 ${c.stolen}개)` : '창고가 비어 있어요', now);
    } else {
      const miss = this.totalIn - this.stash;
      this.say(c, `🔎 지금 ${this.stash}개 있어요. ${miss ? `${miss}개가 사라졌어요!` : '사라진 건 없어요'}`, now);
    }
  }

  voteInput(c, msg, now) {
    const list = this.suspects(c);
    if (msg.type === 'act' && msg.a === 'vote') {
      const t = list.find((o) => o.vid === msg.i);
      if (t) { c.vote = t; c.pickIdx = list.indexOf(t); }
    } else if (msg.type === 'pad') {
      const x = Number(msg.x) || 0;
      if (Math.abs(x) < 0.3) c.padHeld = false;
      else if (!c.padHeld && Math.abs(x) > 0.5) {
        c.padHeld = true;
        c.pickIdx = (c.pickIdx + (x > 0 ? 1 : -1) + list.length) % list.length;
      }
    } else if (msg.type === 'button' && msg.b === 'A') c.vote = list[c.pickIdx % list.length] || null;
    const waiting = this.cards.some((o) => o.connected && !o.vote);
    if (!waiting) this.stageUntil = this.endsAt = Math.min(this.stageUntil, now + 1500);
    this.dirty = true;
  }

  // ---------- 진행 ----------
  stepBots(now) {
    super.stepBots(now);
    for (const c of this.cards) {
      if (!c.bot || now < c.stunUntil) continue;
      const chased = this.dog.mode === 'chase' && this.dog.target === c.clientId;
      if (chased) continue;
      const thief = c === this.thief;
      const wantSteal = thief && now >= c.sneakReady && this.stash >= 2 && c.stolen < THIEF.GOAL + 2;
      if (c.carry >= (thief ? 2 : THIEF.CARRY) || wantSteal) {
        if (this.near(c)) {
          if (wantSteal) this.sneak(c, now);
          if (c.carry) this.input(c.clientId, { type: 'button', b: 'A' });
        } else {
          const dx = STORE.x - c.x, dz = STORE.z - c.z, m = Math.hypot(dx, dz) || 1;
          c.in = { x: dx / m, y: -(dz / m) };
        }
      }
    }
  }

  onTick(now) {
    if (this.stage === 'gather') {
      super.onTick(now);
      for (const c of this.cards) {
        // 창고 상자에 몸이 겹치지 않게
        const dx = c.x - STORE.x, dz = c.z - STORE.z, d = Math.hypot(dx, dz), m = STORE.r + W.RULES.RADIUS;
        if (d < m) {
          const k = d > 0.01 ? m / d : 1;
          c.x = STORE.x + (d > 0.01 ? dx * k : m);
          c.z = STORE.z + dz * k;
        }
        const near = this.near(c);
        if (near && !c.wasNear) c.visits++;
        c.wasNear = near;
      }
      if (now >= this.nextCheck && this.nextCheck < this.endsAt - 1000) { this.check(); this.nextCheck += THIEF.CHECK_MS; }
      return;
    }
    if (this.stage === 'vote') {
      for (const c of this.cards) if (c.bot && !c.vote && now >= c.voteAt) { c.vote = this.botVote(c); this.dirty = true; }
    }
  }

  check() {
    const missing = this.totalIn - this.stash;
    const fresh = missing - this.missingSeen;
    this.missingSeen = missing;
    this.lastCheck = { n: ++this.checkNo, stored: this.totalIn, left: this.stash, missing, fresh };
    // 물건이 사라진 사이에 창고에 왔던 너구리를 NPC가 의심한다
    for (const c of this.cards) { if (fresh > 0 && c.visits) c.sus += 1 + c.visits * 0.3; c.visits = 0; }
    this.emit({ type: 'fx', fx: 'check', ...this.lastCheck });
    this.dirty = true;
  }

  botVote(c) {
    const list = this.suspects(c);
    const w = list.map((o) => 0.4 + o.sus);
    let r = this.random() * w.reduce((a, b) => a + b, 0);
    return list.find((_, i) => (r -= w[i]) < 0) || list[0];
  }

  onTimeUp(now) {
    if (this.stage === 'gather') {
      this.check();
      this.stage = 'vote';
      this.stageUntil = this.endsAt = now + THIEF.VOTE_MS;
      for (const c of this.cards) {
        c.vx = c.vz = 0; c.in = { x: 0, y: 0 };
        c.voteAt = now + 3000 + this.random() * 7000;
        c.padHeld = true; // 달리던 방향키가 그대로 투표 고르기가 되지 않게
      }
      this.dog.mode = 'rest'; this.dog.until = Infinity; this.dog.speed = 0;
      this.emit({ type: 'fx', fx: 'voteStart' });
    } else if (this.stage === 'vote') this.reveal(now, false);
    else {
      const o = this.outcome;
      this.finish(o.ran ? `🏃 도둑 ${o.thief} 도망! 마당 식구 승리`
        : o.caught ? `🎉 도둑은 ${o.thief}! 마당 식구 승리`
          : o.stolen >= THIEF.GOAL ? `🕵️ 도둑 ${o.thief} 승리! ${o.stolen}개를 빼돌렸어요`
            : `도둑 ${o.thief}, ${o.stolen ? `${o.stolen}개밖에` : '하나도'} 못 훔쳐서 실패!`);
    }
    this.dirty = true;
  }

  reveal(now, ran) {
    const tally = new Map();
    for (const c of this.cards) if (c.vote) tally.set(c.vote, (tally.get(c.vote) || 0) + 1);
    const top = Math.max(0, ...tally.values());
    const accused = [...tally.keys()].filter((c) => tally.get(c) === top);
    const caught = ran || (accused.length === 1 && accused[0] === this.thief);
    const thiefWin = !caught && this.thief.stolen >= THIEF.GOAL;
    for (const c of this.cards) {
      if (c === this.thief) c.score = (thiefWin ? 100 : caught ? 0 : 5) + c.stolen;
      else c.score = (caught ? 40 : thiefWin ? 0 : 20) + (c.vote === this.thief ? 30 : 0) + c.stored;
    }
    this.outcome = {
      thief: this.thief.name, thiefId: this.thief.clientId, thiefVid: this.thief.vid, stolen: this.thief.stolen, caught, ran,
      votes: this.cards.map((c) => ({ from: c.name, to: c.vote ? c.vote.name : null })),
      tally: [...tally].map(([c, n]) => ({ name: c.name, n })).sort((a, b) => b.n - a.n),
    };
    this.stage = 'reveal';
    this.stageUntil = this.endsAt = now + THIEF.REVEAL_MS;
    this.emit({ type: 'fx', fx: 'reveal', caught, player: this.thief.clientId });
    this.dirty = true;
  }

  // ---------- 화면에 보낼 내용 ----------
  prompt(c) {
    if (this.stage === 'vote') return { prompt: c.vote ? '투표했어요. 바꿀 수도 있어요' : '🗳️ 누가 도둑일까요?', hot: !c.vote };
    if (this.stage === 'reveal') return { prompt: '도둑의 정체는…', hot: false };
    const now = this.now();
    if (now >= c.stunUntil && this.near(c)) return { prompt: c.carry ? '📦 창고 앞! A로 넣기 · B 몰래' : '📦 창고 앞 · B 몰래', hot: !!c.carry };
    if (c.carry >= THIEF.CARRY) return { prompt: '🧺 가득 찼어요! 창고로 가서 A', hot: false };
    return super.prompt(c);
  }

  scoreText(c) { return this.phase === 'result' || this.stage === 'reveal' ? `${c.score}점` : `${c.stored}개 넣음`; }
  rankValue(c) { return c.score; }

  playerExtra(c) {
    return { ...super.playerExtra(c), vid: c.vid, carry: c.carry, voted: !!c.vote };
  }

  snapshotExtra() {
    return {
      ...super.snapshotExtra(),
      stage: this.stage,
      check: this.lastCheck,
      totalIn: this.totalIn,
      outcome: this.stage === 'reveal' || this.phase === 'result' ? this.outcome : null,
    };
  }

  secret(c) {
    if (this.phase !== 'play' || !this.thief) return null;
    const now = this.now();
    const thief = c === this.thief;
    const out = {
      ui: 'thief',
      stage: this.stage,
      thief,
      role: thief ? '🕵️ 당신은 도둑이에요' : '🦝 당신은 마당 식구예요',
      goal: this.stage !== 'gather' ? (thief ? '들키지 않게 시치미를 떼세요' : '창고에 누가 왔는지 떠올려 보세요')
        : thief ? `창고 앞에서 B로 몰래 빼돌려요 (${c.stolen}/${THIEF.GOAL})` : '창고 앞에서 B를 누르면 몰래 세어 볼 수 있어요',
      note: now < c.noteUntil ? c.note : '',
      coolB: Math.round(Math.max(0, c.sneakReady - now) / THIEF.SNEAK_MS * 20) / 20,
    };
    if (this.stage === 'vote') {
      const list = this.suspects(c);
      out.choices = list.map((o) => ({ i: o.vid, name: o.name, stored: o.stored }));
      out.cursor = c.pickIdx % list.length;
      out.chosen = c.vote ? c.vote.vid : null;
      out.kbPrompt = `🗳️ ◀▶ ${list[out.cursor].name} · A 투표${c.vote ? ` (지금: ${c.vote.name})` : ''}`;
    }
    return out;
  }
}

module.exports = { ThiefGame };
