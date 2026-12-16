/* 홈 화면 프로필 바 · 캐릭터 꾸미기 상점 · 명예의 전당 랭킹 & 일일 미션 UI */
(function () {
  function getProfileId() {
    let id = localStorage.getItem('bowl.profileId');
    if (!id) {
      id = 'u_' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
      localStorage.setItem('bowl.profileId', id);
    }
    return id;
  }
  function esc(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  let profile = null;
  let catalog = null;
  let activeSlot = 'hat';
  const pid = getProfileId();
  const savedName = localStorage.getItem('bowl.name') || '';

  const barEl = document.getElementById('profileBar');
  const modalEl = document.getElementById('profileModal');
  if (!barEl || !modalEl) return;

  async function fetchProfile() {
    const q = new URLSearchParams({ id: pid, ...(savedName ? { name: savedName } : {}) });
    const res = await fetch(`/api/profile?${q}`).then((r) => r.json());
    profile = res.profile;
    catalog = res.catalog;
    renderBar();
  }

  function renderBar() {
    if (!profile) return;
    const pct = Math.min(100, Math.round((profile.xp / Math.max(1, profile.nextXp)) * 100));
    const t = profile.tier;
    const hatItem = catalog && catalog.hat.find((x) => x.id === profile.equipped.hat);
    const auraItem = catalog && catalog.aura.find((x) => x.id === profile.equipped.aura);
    const doneMissions = (profile.missions?.items || []).filter((m) => m.done).length;
    barEl.innerHTML = `
      <div class="pf-left">
        <div class="pf-avatar" style="border-color:${t.color};background:${profile.resolvedCosmetics?.color || '#334155'}">
          <span>${hatItem && hatItem.id !== 'none' ? hatItem.icon : t.icon}</span>
        </div>
        <div class="pf-info">
          <div class="pf-name-row">
            <strong id="pfNameBtn" title="클릭해서 닉네임 변경">${esc(profile.name)} ✏️</strong>
            <span class="pf-lv">Lv.${profile.level}</span>
            <span class="pf-tier" style="color:${t.color}">${t.icon} ${t.name} (${profile.rating})</span>
            ${profile.streak >= 2 ? `<span class="pf-streak">🔥 ${profile.streak}연승</span>` : ''}
          </div>
          <div class="pf-xp-row">
            <div class="pf-xp-track"><div class="pf-xp-fill" style="width:${pct}%"></div></div>
            <small>XP ${profile.xp}/${profile.nextXp} · 🪙 ${profile.coins} 코인 · 🏆 ${profile.wins}승/${profile.games}전${auraItem && auraItem.id !== 'none' ? ` · ${auraItem.icon}` : ''}</small>
          </div>
        </div>
      </div>
      <div class="pf-actions">
        <button type="button" class="pf-btn shop" id="openShopBtn">🎨 꾸미기 상점</button>
        <button type="button" class="pf-btn rank" id="openRankBtn">🏆 랭킹 · 미션 (${doneMissions}/3)</button>
      </div>
    `;
    document.getElementById('openShopBtn').onclick = () => openShop();
    document.getElementById('openRankBtn').onclick = () => openRank();
    document.getElementById('pfNameBtn').onclick = () => openRename();
  }

  function closeModal() { modalEl.classList.add('hidden'); }
  modalEl.addEventListener('click', (e) => { if (e.target === modalEl) closeModal(); });

  function openRename() {
    modalEl.classList.remove('hidden');
    modalEl.innerHTML = `
      <div class="pm-box pm-small">
        <div class="pm-head"><h3>✏️ 닉네임 변경</h3><button type="button" class="pm-close">✕</button></div>
        <div class="pm-body">
          <input id="renameInput" class="pm-input" maxlength="12" value="${esc(profile.name)}" placeholder="새 닉네임 (최대 12자)" />
          <button type="button" id="renameSave" class="pf-btn shop" style="width:100%;margin-top:10px">저장하기</button>
        </div>
      </div>
    `;
    modalEl.querySelector('.pm-close').onclick = closeModal;
    document.getElementById('renameSave').onclick = async () => {
      const name = document.getElementById('renameInput').value.trim();
      if (!name) return;
      localStorage.setItem('bowl.name', name);
      const r = await fetch('/api/profile/rename', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: pid, name }),
      }).then((x) => x.json());
      if (r.ok) { profile = r.profile; renderBar(); closeModal(); }
    };
  }

  function openShop(msg = '') {
    if (!profile || !catalog) return;
    modalEl.classList.remove('hidden');
    const slots = [
      { id: 'hat', label: '👑 모자 (3D)' },
      { id: 'aura', label: '✨ 오라 (3D)' },
      { id: 'color', label: '🎨 색상 (3D)' },
      { id: 'title', label: '🏷️ 칭호' },
    ];
    const items = catalog[activeSlot] || [];
    const owned = profile.unlocked[activeSlot] || [];
    const eq = profile.equipped[activeSlot];
    modalEl.innerHTML = `
      <div class="pm-box">
        <div class="pm-head">
          <h3>🎨 캐릭터 꾸미기 상점 <span class="pm-coins">🪙 ${profile.coins} 코인 · Lv.${profile.level}</span></h3>
          <button type="button" class="pm-close">✕</button>
        </div>
        <div class="pm-tabs">
          ${slots.map((s) => `<button type="button" class="pm-tab${s.id === activeSlot ? ' active' : ''}" data-slot="${s.id}">${s.label}</button>`).join('')}
        </div>
        ${msg ? `<div class="pm-msg">${esc(msg)}</div>` : ''}
        <div class="shop-grid">
          ${items.map((it) => {
            const isOwned = owned.includes(it.id);
            const isEq = eq === it.id;
            const lockedLv = !isOwned && profile.level < it.minLv;
            const swatch = it.hex ? `<span class="swatch" style="background:${it.hex}"></span>` : '';
            const btnLabel = isEq ? '✅ 장착 중' : isOwned ? '장착하기' : lockedLv ? `🔒 Lv.${it.minLv}` : `🪙 ${it.price} 구매`;
            return `
              <div class="shop-item${isEq ? ' equipped' : ''}">
                <div class="si-icon">${it.icon}${swatch}</div>
                <div class="si-name">${esc(it.name)}</div>
                <button type="button" class="si-btn${isEq ? ' eq' : isOwned ? ' own' : ''}" data-item="${it.id}" ${isEq || lockedLv ? 'disabled' : ''}>${btnLabel}</button>
              </div>
            `;
          }).join('')}
        </div>
      </div>
    `;
    modalEl.querySelector('.pm-close').onclick = closeModal;
    modalEl.querySelectorAll('.pm-tab').forEach((b) => {
      b.onclick = () => { activeSlot = b.dataset.slot; openShop(); };
    });
    modalEl.querySelectorAll('.si-btn[data-item]').forEach((b) => {
      b.onclick = async () => {
        const itemId = b.dataset.item;
        const isOwned = owned.includes(itemId);
        const url = isOwned ? '/api/profile/equip' : '/api/profile/buy';
        const r = await fetch(url, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: pid, slot: activeSlot, itemId }),
        }).then((x) => x.json());
        if (r.ok) {
          profile = r.profile;
          renderBar();
          openShop(isOwned ? '✨ 장착 완료! 다음 3D 게임에 바로 적용돼요.' : '🎉 구매 및 장착 완료!');
        } else {
          openShop(`❌ ${r.error || '실패했어요.'}`);
        }
      };
    });
  }

  async function openRank() {
    modalEl.classList.remove('hidden');
    modalEl.innerHTML = `<div class="pm-box"><div class="pm-head"><h3>🏆 명예의 전당 & 일일 미션</h3><button type="button" class="pm-close">✕</button></div><div class="pm-body">불러오는 중…</div></div>`;
    modalEl.querySelector('.pm-close').onclick = closeModal;
    const data = await fetch('/api/leaderboard').then((r) => r.json()).catch(() => ({ leaderboard: [] }));
    const lb = data.leaderboard || [];
    const missions = profile?.missions?.items || [];
    modalEl.innerHTML = `
      <div class="pm-box">
        <div class="pm-head"><h3>🏆 명예의 전당 & 일일 미션</h3><button type="button" class="pm-close">✕</button></div>
        <div class="pm-section-title">📋 오늘의 일일 미션</div>
        <div class="mission-list">
          ${missions.map((m) => `
            <div class="mission-row${m.done ? ' done' : ''}">
              <span>${m.done ? '✅' : '🎯'} ${esc(m.title)} (${Math.min(m.progress, m.goal)}/${m.goal})</span>
              <b>+${m.rewardCoins}🪙 +${m.rewardXp}XP</b>
            </div>
          `).join('')}
        </div>
        <div class="pm-section-title">👑 글로벌 경쟁 레이팅 TOP 20</div>
        <div class="lb-list">
          ${lb.length ? lb.map((r) => `
            <div class="lb-row${r.id === pid ? ' me' : ''}">
              <span class="lb-rank">#${r.rank}</span>
              <span class="lb-name">${esc(r.name)} <small>Lv.${r.level} · ${esc(r.title)}</small></span>
              <span class="lb-stat" style="color:${r.tier.color}">${r.tier.icon} ${r.rating}</span>
              <span class="lb-wins">${r.wins}승${r.streak >= 2 ? ` 🔥${r.streak}` : ''}</span>
            </div>
          `).join('') : '<div class="empty">아직 랭킹 기록이 없어요. 첫 게임을 플레이해 1위에 올라 보세요!</div>'}
        </div>
      </div>
    `;
    modalEl.querySelector('.pm-close').onclick = closeModal;
  }

  fetchProfile().catch(() => {});
  window.addEventListener('pageshow', () => fetchProfile().catch(() => {}));
})();
