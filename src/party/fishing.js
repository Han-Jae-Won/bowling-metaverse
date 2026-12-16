'use strict';
/*
 * 🎣 낚시: 모두 동시에 75초. 각자 따로 진행한다.
 *   1. 휘둘러서 찌를 던진다(아무 세기나 OK)
 *   2. 기다린다(2~7초). 이때 휘두르면 너무 일찍 당겨 놓친다.
 *   3. "입질!"(폰 진동) 1.2초 안에 휘둘러 낚아챈다(타이밍)
 *   4. 마구 흔들어 줄을 감는다. 물고기마다 필요한 횟수를 제한 시간 안에 채우면 잡음
 * 잡은 무게 합계로 순위.
 */
const { PartyGame } = require('./base');

const LIMIT_MS = 75000;
const HOOK_MS = 1200;
const MIN_GAP_MS = 95;
const FISH = [
  { name: '피라미', w: [0.1, 0.3], p: 22 },
  { name: '붕어', w: [0.3, 1.2], p: 30 },
  { name: '쏘가리', w: [0.6, 2.0], p: 16 },
  { name: '잉어', w: [1.5, 5.0], p: 16 },
  { name: '메기', w: [2.0, 7.0], p: 11 },
  { name: '황금 잉어', w: [6.0, 10.0], p: 5 },
];

class FishingGame extends PartyGame {
  static get kind() { return 'fishing'; }
  static get title() { return '낚시'; }

  resetCard(c) { c.st = 'idle'; c.at = 0; c.fish = null; c.reel = 0; c.catches = []; c.note = ''; c.lastShake = 0; }
  onStart(now) { this.endsAt = now + LIMIT_MS; }

  pickFish() {
    const total = FISH.reduce((s, f) => s + f.p, 0);
    let r = this.random() * total;
    let f = FISH[0];
    for (const x of FISH) { if ((r -= x.p) < 0) { f = x; break; } }
    const w = Math.round((f.w[0] + this.random() * (f.w[1] - f.w[0])) * 10) / 10;
    return { name: f.name, w, need: Math.min(40, Math.round(10 + w * 3)), limit: 9000 + Math.round(w * 600) };
  }

  set(c, st, at, note) { c.st = st; c.at = at; if (note != null) c.note = note; this.dirty = true; }

  onSwing(c, sw, now) {
    switch (c.st) {
      case 'idle':
        c.cast = Math.max(0.3, Math.min(1, (Number(sw.power) || 1) / 3));
        c.castAt = now;
        this.set(c, 'waiting', now + 2000 + this.random() * 5000, '');
        this.emit({ type: 'fx', fx: 'cast', player: c.clientId });
        break;
      case 'waiting':
        // 던진 직후 팔이 되돌아오는 움직임은 봐 준다
        if (now - c.castAt < 900) return;
        this.set(c, 'idle', 0, '너무 일찍 당겼어요. 다시 던져요');
        this.emit({ type: 'fx', fx: 'early', player: c.clientId });
        break;
      case 'bite':
        c.fish = this.pickFish();
        c.reel = 0;
        c.lastShake = now;
        this.set(c, 'reeling', now + c.fish.limit, '');
        this.emit({ type: 'fx', fx: 'hooked', player: c.clientId });
        break;
      case 'reeling':
        if (now - c.lastShake < MIN_GAP_MS) return;
        c.lastShake = now;
        c.reel++;
        if (c.reel >= c.fish.need) {
          c.catches.push({ name: c.fish.name, w: c.fish.w });
          c.score = Math.round((c.score + c.fish.w) * 10) / 10;
          this.emit({ type: 'fx', fx: 'catch', player: c.clientId, name: c.name, fish: c.fish.name, w: c.fish.w });
          this.set(c, 'idle', 0, `${c.fish.name} ${c.fish.w}kg 잡았다! 🎉`);
          c.fish = null;
        }
        this.dirty = true;
        break;
    }
  }

  onTick(now) {
    for (const c of this.cards) {
      if (c.st === 'waiting' && now >= c.at) {
        this.set(c, 'bite', now + HOOK_MS);
        this.emit({ type: 'fx', fx: 'bite', player: c.clientId });
      } else if (c.st === 'bite' && now >= c.at) {
        this.set(c, 'idle', 0, '입질을 놓쳤어요. 다시 던져요');
      } else if (c.st === 'reeling' && now >= c.at) {
        this.emit({ type: 'fx', fx: 'escaped', player: c.clientId, fish: c.fish.name });
        this.set(c, 'idle', 0, `${c.fish.name}이(가) 도망갔어요 😢`);
        c.fish = null;
      }
    }
  }

  onTimeUp() {
    const best = this.ranked()[0];
    this.finish(best ? `🏆 ${best.name} ${this.scoreText(best)}` : '');
  }

  prompt(c) {
    const note = c.note ? `${c.note} · ` : '';
    switch (c.st) {
      case 'idle': return { prompt: `${note}🎣 휘둘러서 찌를 던져요`, hot: false };
      case 'waiting': return { prompt: '기다려요… 움직이지 말고', hot: false, wait: true };
      case 'bite': return { prompt: '❗ 입질! 지금 확 당겨요!', hot: true };
      case 'reeling': return { prompt: `📳 마구 흔들어 감아요! ${c.reel}/${c.fish.need}`, hot: true };
      default: return { prompt: '', hot: false };
    }
  }

  rankValue(c) { return c.score * 100 + c.catches.length; }
  scoreText(c) { return `${c.score.toFixed(1)}kg${c.catches.length ? ` (${c.catches.length}마리)` : ''}`; }
  playerExtra(c) {
    return {
      st: c.st, at: c.at, reel: c.reel, need: c.fish ? c.fish.need : 0,
      fish: c.st === 'reeling' && c.fish ? c.fish.name : null,
      catches: c.catches.slice(-6), cast: c.cast || 0.6,
    };
  }
}

module.exports = { FishingGame, FISH };
