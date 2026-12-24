'use strict';
/*
 * 플레이어 레벨업 · 경쟁 랭킹(Elo 티어/연승/명예의 전당) · 꾸미기(모자/오라/색상/칭호) 저장소
 */
const fs = require('fs');
const path = require('path');

const TIERS = [
  { id: 'bronze', name: '브론즈', icon: '🥉', min: 0, color: '#cd7f32' },
  { id: 'silver', name: '실버', icon: '🥈', min: 1050, color: '#cbd5e1' },
  { id: 'gold', name: '골드', icon: '🥇', min: 1200, color: '#facc15' },
  { id: 'platinum', name: '플래티넘', icon: '💎', min: 1400, color: '#38bdf8' },
  { id: 'diamond', name: '다이아몬드', icon: '🔮', min: 1600, color: '#c084fc' },
  { id: 'champion', name: '챔피언', icon: '👑', min: 1800, color: '#f97316' },
];

const COSMETICS = {
  hat: [
    { id: 'none', name: '없음', icon: '—', price: 0, minLv: 1 },
    { id: 'tophat', name: '신사 실크햇', icon: '🎩', price: 80, minLv: 1 },
    { id: 'flower', name: '봄꽃 화관', icon: '🌸', price: 90, minLv: 1 },
    { id: 'headset', name: '네온 헤드셋', icon: '🎧', price: 100, minLv: 1 },
    { id: 'wizard', name: '마법사 모자', icon: '🧙', price: 110, minLv: 2 },
    { id: 'crown', name: '황금 왕관', icon: '👑', price: 140, minLv: 2 },
    { id: 'horns', name: '악마 뿔', icon: '😈', price: 150, minLv: 3 },
    { id: 'halo', name: '천사 링', icon: '😇', price: 180, minLv: 4 },
  ],
  aura: [
    { id: 'none', name: '없음', icon: '—', price: 0, minLv: 1 },
    { id: 'gold', name: '골든 스파클', icon: '✨', price: 100, minLv: 1, hex: '#facc15' },
    { id: 'ice', name: '아이스 크리스탈', icon: '❄️', price: 120, minLv: 1, hex: '#38bdf8' },
    { id: 'fire', name: '불꽃 링', icon: '🔥', price: 150, minLv: 2, hex: '#f97316' },
    { id: 'volt', name: '번개 서클', icon: '⚡', price: 180, minLv: 3, hex: '#a855f7' },
    { id: 'rainbow', name: '무지개 오라', icon: '🌈', price: 240, minLv: 4, hex: '#f472b6' },
  ],
  color: [
    { id: 'auto', name: '자동 색상', icon: '🎨', price: 0, minLv: 1, hex: null },
    { id: 'sunset', name: '선셋 오렌지', icon: '🌅', price: 50, minLv: 1, hex: '#fb923c' },
    { id: 'cyber', name: '사이버 시안', icon: '💎', price: 60, minLv: 1, hex: '#22d3ee' },
    { id: 'sakura', name: '벚꽃 핑크', icon: '🌸', price: 60, minLv: 1, hex: '#f472b6' },
    { id: 'emerald', name: '에메랄드 그린', icon: '🍀', price: 70, minLv: 1, hex: '#34d399' },
    { id: 'obsidian', name: '옵시디언 블랙', icon: '🖤', price: 100, minLv: 2, hex: '#1e293b' },
    { id: 'galaxy', name: '갤럭시 퍼플', icon: '🌌', price: 110, minLv: 2, hex: '#a855f7' },
    { id: 'royal', name: '로열 골드', icon: '👑', price: 140, minLv: 3, hex: '#facc15' },
  ],
  title: [
    { id: 'auto', name: '티어 기본 칭호', icon: '🏷️', price: 0, minLv: 1, label: '' },
    { id: 'rookie', name: '열정의 도전자', icon: '🌟', price: 60, minLv: 1, label: '🌟 열정의 도전자' },
    { id: 'unbeaten', name: '불패의 승부사', icon: '🔥', price: 110, minLv: 2, label: '🔥 불패의 승부사' },
    { id: 'tycoon', name: '카지노 큰손', icon: '🃏', price: 130, minLv: 2, label: '🃏 카지노 큰손' },
    { id: 'mahjong', name: '작신(雀神)', icon: '🀄', price: 150, minLv: 3, label: '🀄 작신' },
    { id: 'emperor', name: '메타버스 제왕', icon: '👑', price: 250, minLv: 5, label: '👑 메타버스 제왕' },
  ],
};

function xpForLevel(lv) {
  return Math.round(100 * Math.pow(Math.max(1, lv), 1.35));
}

function tierOf(rating) {
  let t = TIERS[0];
  for (const cand of TIERS) if (rating >= cand.min) t = cand;
  return t;
}

function levelTitle(lv) {
  if (lv >= 20) return '그랜드마스터';
  if (lv >= 12) return '레전드';
  if (lv >= 8) return '마스터';
  if (lv >= 5) return '베테랑';
  if (lv >= 3) return '도전자';
  return '새내기';
}

function todayKey() {
  const d = new Date();
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

function makeDailyMissions() {
  return {
    day: todayKey(),
    items: [
      { id: 'play3', title: '게임 3판 플레이', goal: 3, progress: 0, rewardCoins: 80, rewardXp: 60, done: false },
      { id: 'win1', title: '1등 우승 1회 달성', goal: 1, progress: 0, rewardCoins: 100, rewardXp: 80, done: false },
      { id: 'kinds2', title: '서로 다른 게임 2종 플레이', goal: 2, progress: 0, kinds: [], rewardCoins: 90, rewardXp: 70, done: false },
    ],
  };
}

class ProfileStore {
  /** db가 있으면 거기에, 없으면 filePath 파일에 저장한다(둘 다 없으면 메모리만) */
  constructor(filePath = null, { db = null, retryMs = 5000 } = {}) {
    this.db = db;
    this.dbReady = false;
    this.retryMs = retryMs;
    this.dirty = new Set(); // DB에 아직 못 쓴 프로필 id
    this.saving = null;
    this.filePath = db ? null : filePath;
    this.map = new Map();
    this.saveTimer = null;
    if (this.filePath) this.load();
  }

  /** DB에서 기록을 읽는다. 실패하면 될 때까지 다시 시도하고, 읽기 전에는 절대 저장하지 않는다(옛 기록을 덮어쓰지 않게) */
  async connectDb() {
    if (!this.db || this.dbReady || this.closed) return;
    try {
      for (const [id, saved] of await this.db.load()) {
        const cur = this.map.get(id);
        // 읽기 전에 이미 쓰이던 프로필 객체는 게임이 붙잡고 있을 수 있으니 내용만 바꾼다
        if (cur) Object.assign(cur, saved);
        else this.map.set(id, saved);
        this.dirty.delete(id);
      }
      this.dbReady = true;
      if (this.dirty.size) this.scheduleSave();
    } catch (e) {
      console.error('[profile-db] 기록을 읽지 못했어요. 다시 시도할게요:', e.message);
      this.retryTimer = setTimeout(() => this.connectDb(), this.retryMs);
      if (this.retryTimer.unref) this.retryTimer.unref();
    }
  }

  /** 밀린 저장을 바로 끝낸다(서버가 꺼지기 전) */
  async flush() {
    clearTimeout(this.saveTimer);
    this.saveTimer = null;
    if (!this.db) { this.writeFile(); return; }
    if (this.saving) await this.saving;
    if (!this.dbReady || !this.dirty.size) return;
    const ids = [...this.dirty];
    this.dirty.clear();
    this.saving = this.db.save(ids.map((id) => this.map.get(id)).filter(Boolean))
      .catch((e) => {
        console.error('[profile-db] 저장 실패. 다시 시도할게요:', e.message);
        for (const id of ids) this.dirty.add(id);
        if (!this.closed) this.scheduleSave(this.retryMs);
      })
      .finally(() => { this.saving = null; });
    await this.saving;
  }

  async close() {
    this.closed = true;
    clearTimeout(this.retryTimer);
    await this.flush();
    if (this.db) await this.db.close();
  }

  load() {
    try {
      if (!fs.existsSync(this.filePath)) return;
      const raw = JSON.parse(fs.readFileSync(this.filePath, 'utf8'));
      for (const [id, p] of Object.entries(raw || {})) this.map.set(id, p);
    } catch {}
  }

  touch(p) { this.dirty.add(p.id); this.scheduleSave(); }

  writeFile() {
    if (!this.filePath) return;
    try {
      fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
      const obj = Object.fromEntries(this.map.entries());
      fs.writeFileSync(this.filePath, JSON.stringify(obj, null, 2), 'utf8');
    } catch {}
  }

  scheduleSave(ms = 500) {
    if ((!this.filePath && !this.db) || this.saveTimer) return;
    this.saveTimer = setTimeout(() => { this.saveTimer = null; this.flush(); }, ms);
    if (this.saveTimer.unref) this.saveTimer.unref();
  }

  sanitizeId(id) {
    const clean = String(id || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32);
    return clean || null;
  }

  getOrCreate(id, name = '') {
    const pid = this.sanitizeId(id);
    if (!pid) return null;
    let p = this.map.get(pid);
    if (!p) {
      p = {
        id: pid,
        name: String(name || '플레이어').trim().slice(0, 12) || '플레이어',
        xp: 0,
        level: 1,
        coins: 120, // 첫 꾸미기 체험용 스타터 코인!
        rating: 1000,
        wins: 0,
        games: 0,
        streak: 0,
        bestStreak: 0,
        unlocked: { hat: ['none'], aura: ['none'], color: ['auto'], title: ['auto'] },
        equipped: { hat: 'none', aura: 'none', color: 'auto', title: 'auto' },
        missions: makeDailyMissions(),
        updatedAt: Date.now(),
      };
      this.map.set(pid, p);
      this.touch(p);
    } else {
      if (name && String(name).trim()) {
        p.name = String(name).trim().slice(0, 12);
      }
      if (!p.missions || p.missions.day !== todayKey()) {
        p.missions = makeDailyMissions();
      }
    }
    return p;
  }

  publicView(p) {
    if (!p) return null;
    const tier = tierOf(p.rating);
    const colorItem = COSMETICS.color.find((x) => x.id === p.equipped.color);
    const titleItem = COSMETICS.title.find((x) => x.id === p.equipped.title);
    const auraItem = COSMETICS.aura.find((x) => x.id === p.equipped.aura);
    return {
      ...p,
      nextXp: xpForLevel(p.level),
      levelTitle: levelTitle(p.level),
      tier,
      resolvedCosmetics: {
        hat: p.equipped.hat,
        aura: p.equipped.aura,
        auraHex: auraItem ? auraItem.hex || null : null,
        color: colorItem ? colorItem.hex : null,
        title: (titleItem && titleItem.label) ? titleItem.label : `${tier.icon} ${tier.name}`,
      },
    };
  }

  buy(id, slot, itemId) {
    const p = this.getOrCreate(id);
    if (!p) return { ok: false, error: '프로필을 찾을 수 없어요.' };
    const list = COSMETICS[slot];
    if (!list) return { ok: false, error: '잘못된 꾸미기 항목이에요.' };
    const item = list.find((x) => x.id === itemId);
    if (!item) return { ok: false, error: '없는 아이템이에요.' };
    if (!p.unlocked[slot]) p.unlocked[slot] = [];
    if (p.unlocked[slot].includes(itemId)) {
      p.equipped[slot] = itemId;
      this.touch(p);
      return { ok: true, profile: this.publicView(p) };
    }
    if (p.level < item.minLv) return { ok: false, error: `Lv.${item.minLv} 이상부터 해금할 수 있어요.` };
    if (p.coins < item.price) return { ok: false, error: `코인이 부족해요 (필요: ${item.price}🪙)` };
    p.coins -= item.price;
    p.unlocked[slot].push(itemId);
    p.equipped[slot] = itemId;
    p.updatedAt = Date.now();
    this.touch(p);
    return { ok: true, profile: this.publicView(p) };
  }

  equip(id, slot, itemId) {
    const p = this.getOrCreate(id);
    if (!p) return { ok: false, error: '프로필을 찾을 수 없어요.' };
    if (!COSMETICS[slot]) return { ok: false, error: '잘못된 항목이에요.' };
    if (!p.unlocked[slot] || !p.unlocked[slot].includes(itemId)) {
      return { ok: false, error: '아직 보유하지 않은 아이템이에요.' };
    }
    p.equipped[slot] = itemId;
    p.updatedAt = Date.now();
    this.touch(p);
    return { ok: true, profile: this.publicView(p) };
  }

  /** 경기 종료 시 참가자 전원 XP · 코인 · 랭킹 레이팅 · 일일 미션 정산 */
  settleMatch(kind, rankedCards) {
    const rewards = {};
    const total = rankedCards.length;
    rankedCards.forEach((c, idx) => {
      if (c.bot || !c.profileId) return;
      const p = this.getOrCreate(c.profileId, c.name);
      if (!p) return;
      const place = idx + 1;
      const isWin = place === 1;

      p.games++;
      if (isWin) {
        p.wins++;
        p.streak++;
        if (p.streak > p.bestStreak) p.bestStreak = p.streak;
      } else {
        p.streak = 0;
      }

      // XP & 코인 계산
      let gainXp = place === 1 ? 90 : place === 2 ? 55 : place === 3 ? 35 : 25;
      let gainCoins = place === 1 ? 60 : place === 2 ? 35 : place === 3 ? 20 : 15;
      if (isWin && p.streak >= 2) {
        gainXp += Math.min(60, (p.streak - 1) * 15);
        gainCoins += Math.min(40, (p.streak - 1) * 10);
      }

      // 경쟁 레이팅(Elo-lite) 변동
      let ratingDelta = 0;
      if (place === 1) ratingDelta = 26 + Math.min(12, Math.max(0, p.streak - 1) * 4);
      else if (place === 2 && total >= 3) ratingDelta = 10;
      else if (total >= 2) ratingDelta = -10;
      p.rating = Math.max(800, p.rating + ratingDelta);

      // 일일 미션 진행 & 완료 보상
      const missionDone = [];
      for (const m of p.missions.items) {
        if (m.done) continue;
        if (m.id === 'play3') m.progress++;
        else if (m.id === 'win1' && isWin) m.progress++;
        else if (m.id === 'kinds2') {
          if (!m.kinds) m.kinds = [];
          if (!m.kinds.includes(kind)) { m.kinds.push(kind); m.progress = m.kinds.length; }
        }
        if (m.progress >= m.goal) {
          m.done = true;
          gainXp += m.rewardXp;
          gainCoins += m.rewardCoins;
          missionDone.push(m.title);
        }
      }

      // 레벨업 처리
      const prevLv = p.level;
      p.xp += gainXp;
      p.coins += gainCoins;
      while (p.xp >= xpForLevel(p.level)) {
        p.xp -= xpForLevel(p.level);
        p.level++;
        p.coins += 50; // 레벨업 축하 보너스
      }
      const leveledUp = p.level > prevLv;
      p.updatedAt = Date.now();
      this.dirty.add(p.id);

      rewards[c.clientId] = {
        profileId: p.id,
        place,
        gainXp,
        gainCoins,
        ratingDelta,
        rating: p.rating,
        tier: tierOf(p.rating),
        level: p.level,
        xp: p.xp,
        nextXp: xpForLevel(p.level),
        coins: p.coins,
        streak: p.streak,
        leveledUp,
        missionDone,
      };
    });
    this.scheduleSave();
    return rewards;
  }

  leaderboard(limit = 20) {
    return [...this.map.values()]
      .sort((a, b) => b.rating - a.rating || b.wins - a.wins || b.level - a.level)
      .slice(0, limit)
      .map((p, i) => {
        const v = this.publicView(p);
        return {
          rank: i + 1,
          id: p.id,
          name: p.name,
          level: p.level,
          rating: p.rating,
          tier: v.tier,
          wins: p.wins,
          games: p.games,
          streak: p.streak,
          bestStreak: p.bestStreak,
          title: v.resolvedCosmetics.title,
          hat: p.equipped.hat,
        };
      });
  }
}

module.exports = { ProfileStore, COSMETICS, TIERS, xpForLevel, tierOf };
