/*
 * 파티 모드 큰 화면: 다음 게임 투표, 합산 순위, 최종 우승자. 모든 게임 페이지 위에 겹쳐 그린다.
 * 상태는 서버(src/party-mode.js)의 party 메시지 그대로.
 */
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function createPartyOverlay({ send, vote, serverNow, onExit }) {
  let party = null, root = null, bar = null, shown = '', myVote = null;

  function mount() {
    const css = document.createElement('link');
    css.rel = 'stylesheet'; css.href = 'party.css';
    document.head.appendChild(css);
    root = document.createElement('div'); root.className = 'party-ov hidden';
    bar = document.createElement('div'); bar.className = 'party-bar hidden';
    document.body.append(root, bar);
    addEventListener('keydown', (e) => {
      const m = /^(?:Digit|Numpad)([1-4])$/.exec(e.code);
      if (m && party && party.stage === 'vote' && e.target.tagName !== 'INPUT') choose(party.options[m[1] - 1]);
    });
  }

  function choose(o) {
    if (!o || !vote(o.kind)) return;
    myVote = o.kind;
    render();
  }

  const left = () => (party && party.until ? Math.max(0, Math.ceil((party.until - serverNow()) / 1000)) : null);

  function table(final) {
    const max = Math.max(1, ...party.totals.map((t) => t.pts));
    return `<ol class="po-table">${party.totals.map((t) => `
      <li class="${final && t.rank === 1 ? 'win' : ''}"><b class="rk">${t.rank}</b><span class="nm">${esc(t.name)}</span>
        <i class="gauge"><i style="width:${Math.round((t.pts / max) * 100)}%"></i></i>
        ${final ? '' : `<em>${t.gain ? `+${t.gain}` : ''}</em>`}<strong>${t.pts}</strong></li>`).join('')}</ol>`;
  }

  function render() {
    const p = party;
    let html = '';
    if (p.stage === 'vote') {
      html = `<header><small>${p.round + 1} / ${p.rounds}번째 게임</small><h2>다음에 뭐 할까요?</h2></header>
        <div class="po-opts">${p.options.map((o, i) => `
          <button type="button" class="po-opt${myVote === o.kind ? ' mine' : ''}" data-i="${i}">
            <img src="thumbs/${o.kind}.jpg" alt="" /><span class="tx"><b>${esc(o.title)}</b><small>${esc(o.how)}</small></span>
            <span class="vt${p.counts[o.kind] ? ' on' : ''}">${p.counts[o.kind] || 0}표</span></button>`).join('')}</div>
        <footer>휴대폰에서 골라 주세요 · ${p.voted}/${p.humans}명 투표 · <b data-left></b>초</footer>`;
    } else if (p.stage === 'picked' && p.pick) {
      html = `<div class="po-pick"><img src="thumbs/${p.pick.kind}.jpg" alt="" /><div><small>${p.round + 1} / ${p.rounds}번째 게임</small><h2>${esc(p.pick.title)}</h2><p>${esc(p.pick.how)}</p></div></div>`;
    } else if (p.stage === 'standings') {
      html = `<header><small>${p.rounds}판 중 ${p.round}판 끝</small><h2>합산 순위</h2></header>${table(false)}
        <footer>${p.round >= p.rounds ? '최종 결과' : '다음 투표'}까지 <b data-left></b>초</footer>`;
    } else if (p.stage === 'final') {
      const win = p.totals.filter((t) => t.rank === 1).map((t) => t.name).join(', ');
      html = `<header><small>파티 우승</small><h2 class="champ">${esc(win || '-')}</h2></header>${table(true)}
        <div class="po-acts"><button type="button" class="go" data-act="again">새 파티 시작</button><button type="button" data-act="lobby">대기실로</button><button type="button" data-act="exit">나가기</button></div>`;
    }
    root.classList.toggle('hidden', !html);
    if (html === shown) return;
    shown = html;
    root.innerHTML = html;
    root.dataset.stage = p.stage;
    root.querySelectorAll('.po-opt').forEach((b) => { b.onclick = () => choose(p.options[b.dataset.i]); });
    root.querySelectorAll('[data-act]').forEach((b) => {
      b.onclick = () => (b.dataset.act === 'exit' ? onExit() : send({ type: b.dataset.act === 'again' ? 'start' : 'newGame' }));
    });
    tick();
  }

  function tick() {
    if (!party) return;
    const s = left();
    const el = root.querySelector('[data-left]');
    if (el && s != null && el.textContent !== String(s)) el.textContent = s;
    // 게임 중에는 위쪽에 몇 번째 판인지만 작게
    const inGame = party.stage === 'game';
    bar.classList.toggle('hidden', !inGame);
    if (inGame) {
      const txt = `파티 ${party.round + 1}/${party.rounds}${s != null ? ` · ${s}초 뒤 자동 시작` : ''}`;
      if (bar.textContent !== txt) bar.textContent = txt;
    }
  }

  return {
    tick,
    update(p) {
      if (!root) mount();
      if (!party || party.stage !== p.stage) myVote = null;
      party = p;
      render();
    },
  };
}
