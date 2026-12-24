/*
 * 휴대폰 전용 화면: 손패(포커·원카드·마작), 비밀 정체와 투표(너구리 도둑 찾기), 파티 모드 투표·순위.
 * 서버가 본인에게만 보내는 private 메시지를 그린다. 누른 것은 act/vote 메시지로 보낸다.
 */
(function () {
  const SUIT = { S: '♠', H: '♥', D: '♦', C: '♣' };
  const NAME = { S: '스페이드', H: '하트', D: '다이아', C: '클로버' };
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const red = (s) => s === 'H' || s === 'D';

  function cardHtml(c) {
    return `<span class="pc ${red(c.s) ? 'red' : ''}"><b>${esc(c.r)}</b><i>${SUIT[c.s]}</i><u>${SUIT[c.s]}</u></span>`;
  }

  // ---------- 마작패 ----------
  const HAN = ['', '一', '二', '三', '四', '五', '六', '七', '八', '九'];
  const HONOR = { '1z': ['東', '#1f2937', '동'], '2z': ['南', '#1f2937', '남'], '3z': ['西', '#1f2937', '서'], '4z': ['北', '#1f2937', '북'], '5z': ['', '#1d4ed8', '백'], '6z': ['發', '#15803d', '발'], '7z': ['中', '#c02626', '중'] };
  // 통수·삭수 배치(가로 3칸 × 세로 위치 0~1)
  const SPOTS = {
    1: [[1, .5]], 2: [[1, .24], [1, .76]], 3: [[0, .2], [1, .5], [2, .8]], 4: [[0, .24], [2, .24], [0, .76], [2, .76]],
    5: [[0, .2], [2, .2], [1, .5], [0, .8], [2, .8]], 6: [[0, .2], [2, .2], [0, .5], [2, .5], [0, .8], [2, .8]],
    7: [[0, .14], [1, .22], [2, .3], [0, .58], [2, .58], [0, .84], [2, .84]],
    8: [[0, .14], [2, .14], [0, .38], [2, .38], [0, .62], [2, .62], [0, .86], [2, .86]],
    9: [[0, .18], [1, .18], [2, .18], [0, .5], [1, .5], [2, .5], [0, .82], [1, .82], [2, .82]],
  };
  const COLS = ['#1d4ed8', '#c02626', '#15803d'];
  function tileHtml(t) {
    const n = Number(t[0]), s = t[1];
    let body, name;
    if (s === 'z') {
      const [ch, col, ko] = HONOR[t];
      name = ko;
      body = ch ? `<text x="30" y="59" font-size="42" fill="${col}">${ch}</text>` : `<rect x="13" y="16" width="34" height="52" rx="3" fill="none" stroke="${col}" stroke-width="3"/>`;
    } else if (s === 'm') {
      name = `${n}만`;
      body = `<text x="30" y="37" font-size="30" fill="#1f2937">${HAN[n]}</text><text x="30" y="72" font-size="30" fill="#c02626">萬</text>`;
    } else {
      name = `${n}${s === 'p' ? '통' : '삭'}`;
      const big = n === 1;
      body = SPOTS[n].map(([cx, cy], i) => {
        const x = 14 + cx * 16, y = 8 + cy * 68;
        const col = s === 'p' ? COLS[n === 1 ? 1 : (cx + i) % 3] : (n === 1 || (cx === 1 && n > 4) ? '#c02626' : '#15803d');
        if (s === 'p') { const r = big ? 17 : 7.2; return `<circle cx="${x}" cy="${y}" r="${r}" fill="${col}"/><circle cx="${x}" cy="${y}" r="${r * .5}" fill="#f6f0e0"/><circle cx="${x}" cy="${y}" r="${r * .22}" fill="${col}"/>`; }
        const h = big ? 44 : n >= 7 ? 15 : 19, w = big ? 11 : 6;
        return `<rect x="${x - w / 2}" y="${y - h / 2}" width="${w}" height="${h}" rx="${w / 2}" fill="${col}"/><rect x="${x - w / 2}" y="${y - 1}" width="${w}" height="2" fill="#f6f0e0"/>`;
      }).join('');
    }
    return `<span class="tile"><svg viewBox="0 0 60 84" text-anchor="middle" font-family="serif" font-weight="700" role="img" aria-label="${name}">${body}</svg><small>${name}</small></span>`;
  }

  window.createHandUI = function ({ root, partyRoot, controls, send, buzz }) {
    let priv = null, playing = false, covered = false, sel = -1, selKey = '', suitFor = -1, drawn = '', partyDrawn = '', myVote = null, party = null;

    /** 겹쳐 놓기: 화면 폭에 맞춰 한 줄 또는 두 줄 */
    function layout(items, w, h, gapLast) {
      const n = items.length;
      const W = Math.max(200, root.clientWidth - 12);
      const minStep = 38;
      let rows = 1;
      if (n > 1 && (W - w) / (n - 1) < minStep) rows = 2;
      const per = Math.ceil(n / rows);
      let html = '';
      for (let r = 0; r < rows; r++) {
        const part = items.slice(r * per, (r + 1) * per);
        const extra = gapLast && r === rows - 1 ? 10 : 0;
        const step = part.length > 1 ? Math.min(w + 5, (W - w - extra) / (part.length - 1)) : 0;
        const x0 = (W - (w + step * (part.length - 1) + extra)) / 2;
        html += `<div class="row" style="height:${h + 16}px;width:${W}px">${part.map((it, k) => {
          const last = extra && k === part.length - 1 ? extra : 0;
          return `<button type="button" class="slot ${it.cls}" data-i="${it.i}" style="left:${Math.round(x0 + k * step + last)}px;width:${w}px;height:${h}px">${it.html}</button>`;
        }).join('')}</div>`;
      }
      return { html, rows };
    }

    function size(ratio, max, rowsGuess) {
      const land = innerWidth > innerHeight;
      const room = innerHeight - (land ? 206 : 330);
      const h = Math.max(74, Math.min(max, room / rowsGuess));
      return [Math.round(h * ratio), Math.round(h)];
    }

    function build() {
      const p = priv;
      const cover = `<button type="button" class="cover-btn" data-act="cover">${covered ? '보기' : '가리기'}</button>`;
      if (p.ui === 'onecard' || p.ui === 'mahjong') {
        const mj = p.ui === 'mahjong';
        const n = p.hand.length;
        const guess = mj ? (innerWidth > innerHeight ? 1 : 2) : n > 8 && innerWidth < 700 ? 2 : 1;
        const [w0, h0] = size(mj ? 60 / 84 : .7, mj ? 104 : 150, guess);
        const w = mj ? Math.min(w0, Math.floor((root.clientWidth - 24) / Math.ceil(n / guess)) - 3) : w0;
        const h = mj ? Math.round(w * 84 / 60) : h0;
        const items = p.hand.map((c, i) => ({
          i, html: covered ? `<span class="back${mj ? ' tb' : ''}"></span>` : mj ? tileHtml(c) : cardHtml(c),
          cls: `${i === sel ? 'sel' : ''} ${!mj && p.myTurn && !p.ok[i] ? 'no' : ''} ${mj && p.riichiIdx.includes(i) ? 'rch' : ''}`,
        }));
        const L = layout(items, w, h, mj && p.drawn);
        let top, acts;
        if (mj) {
          top = p.win === 'ron' ? `<span>버려진 패</span><span class="mini-t">${tileHtml(p.ronTile)}</span><span>로 화료할 수 있어요</span>`
            : p.riichi ? '<span>리치 중 · 오름패를 기다려요</span>' : p.riichiIdx.length ? '<span>노란 줄 패를 버리면 리치할 수 있어요</span>' : `<span>${p.myTurn ? '버릴 패를 고르세요' : '내 패'}</span>`;
          acts = `${p.win ? `<button type="button" class="hot" data-act="win">${p.win === 'ron' ? '론 화료' : '쯔모 화료'}</button>` : ''}
            ${p.riichiIdx.includes(sel) ? '<button type="button" class="sub" data-act="riichi">리치</button>' : ''}
            <button type="button" class="main" data-act="discard" ${p.myTurn && sel >= 0 ? '' : 'disabled'}>버리기</button>`;
        } else {
          top = `<span>바닥</span><span class="mini-c">${cardHtml(p.top)}</span><span>낼 수 있는 문양 <b class="${red(p.suit) ? 'r' : ''}">${SUIT[p.suit]}</b></span>${p.attack ? `<span class="atk">공격 ${p.attack}장</span>` : ''}`;
          acts = suitFor >= 0
            ? `<span class="ask">바꿀 문양</span>${Object.keys(SUIT).map((s) => `<button type="button" class="suit ${red(s) ? 'r' : ''}" data-suit="${s}" aria-label="${NAME[s]}">${SUIT[s]}</button>`).join('')}`
            : `<button type="button" class="sub" data-act="draw" ${p.myTurn ? '' : 'disabled'}>${p.drawN > 1 ? `공격 받기 (${p.drawN}장)` : '한 장 뽑기'}</button>
               <button type="button" class="main" data-act="play" ${p.myTurn && sel >= 0 && p.ok[sel] ? '' : 'disabled'}>카드 내기</button>`;
        }
        return `<div class="h-top">${top}${cover}</div><div class="h-cards${mj ? ' mj' : ''}">${L.html}</div><div class="h-acts">${acts}</div>`;
      }
      if (p.ui === 'poker') {
        const [w, h] = size(.7, 176, 1);
        const st = `style="width:${w}px;height:${h}px"`;
        const callTxt = p.need > 0 ? `콜 ${p.need}` : '체크';
        return `<div class="h-top"><span>팟 <b>${p.pot}</b></span><span class="comm">${p.community.map((c) => `<span class="mini-c">${cardHtml(c)}</span>`).join('')}</span>${cover}</div>
          <div class="h-cards pk${p.folded ? ' folded' : ''}">${p.hand.map((c) => `<span class="slot" ${st}>${covered ? '<span class="back"></span>' : cardHtml(c)}</span>`).join('')}<span class="rank">${p.folded ? '폴드했어요' : covered ? '' : esc(p.rank)}</span></div>
          <div class="h-acts"><button type="button" class="sub" data-act="fold" ${p.myTurn ? '' : 'disabled'}>폴드</button>
          <button type="button" class="main" data-act="call" ${p.myTurn ? '' : 'disabled'}>${callTxt}</button>
          <button type="button" class="hot" data-act="raise" ${p.myTurn && p.canRaise ? '' : 'disabled'}>레이즈 ${p.canRaise ? p.raise : ''}</button></div>`;
      }
      if (p.ui === 'thief') {
        const role = `<button type="button" class="role${covered ? ' off' : p.thief ? ' bad' : ''}" data-act="cover">${covered ? '<b>정체 가림</b><small>누르면 다시 보여요</small>' : `<b>${esc(p.role)}</b><small>${esc(p.note || p.goal)}</small>`}</button>`;
        if (p.stage !== 'vote') return role;
        return `${role}<div class="sus">${p.choices.map((c, i) => `<button type="button" class="${c.i === p.chosen ? 'on' : ''} ${i === p.cursor ? 'cur' : ''}" data-vote="${c.i}"><b>${esc(c.name)}</b><small>${c.stored}개 넣음</small></button>`).join('')}</div>`;
      }
      return '';
    }

    function render() {
      const on = !!(priv && priv.ui && playing);
      // 손패·투표 중에는 방향키 자리를 통째로 쓰고, 도둑 게임 중에는 방향키 위에 정체만 띄운다
      const full = on && (priv.ui !== 'thief' || priv.stage === 'vote');
      root.classList.toggle('hidden', !on);
      root.classList.toggle('full', full);
      controls.classList.toggle('hidden', full);
      const html = on ? build() : '';
      if (html === drawn) return;
      drawn = html;
      root.innerHTML = html;
    }

    function act(a, more) { send({ type: 'act', a, ...more }); }
    function playSel(suit) {
      const c = priv.hand[sel];
      if (!c || !priv.myTurn || !priv.ok[sel]) return;
      if (c.r === '7' && !suit && priv.hand.length > 1) { suitFor = sel; render(); return; }
      suitFor = -1;
      act('play', { i: sel, k: c.s + c.r, ...(suit ? { suit } : {}) });
    }
    const tileAct = (a) => { if (priv.hand[sel]) act(a, { i: sel, k: priv.hand[sel] }); };

    // 카드 고르기는 누르는 즉시, 이미 고른 카드를 한 번 더 누르면 낸다
    root.addEventListener('pointerdown', (e) => {
      const slot = e.target.closest('button.slot');
      if (!slot || covered || !priv) return;
      e.preventDefault();
      const i = Number(slot.dataset.i);
      buzz(8);
      suitFor = -1;
      if (i === sel) { if (priv.ui === 'mahjong') { if (priv.myTurn) tileAct('discard'); } else playSel(); return; }
      sel = i;
      act('select', { i });
      render();
    });
    root.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b || !priv) return;
      if (b.dataset.vote) { buzz(20); act('vote', { i: Number(b.dataset.vote) }); return; }
      if (b.dataset.suit) { buzz(12); playSel(b.dataset.suit); return; }
      const a = b.dataset.act;
      if (!a) return;
      buzz(12);
      if (a === 'cover') { covered = !covered; render(); }
      else if (a === 'play') playSel();
      else if (a === 'discard' || a === 'riichi') tileAct(a);
      else act(a);
    });
    addEventListener('resize', () => { drawn = ''; render(); });

    // ---------- 파티 모드 ----------
    function renderParty(myName) {
      const p = party;
      let html = '';
      if (p && p.stage === 'vote') {
        html = `<h2>다음에 뭐 할까요?</h2><div class="pv">${p.options.map((o) => `<button type="button" data-kind="${o.kind}" class="${myVote === o.kind ? 'on' : ''}">
          <img src="thumbs/${o.kind}.jpg" alt="" /><b>${esc(o.title)}</b><small>${esc(o.how)}</small></button>`).join('')}</div>`;
      } else if (p && p.stage === 'picked' && p.pick) {
        html = `<h2>${esc(p.pick.title)}</h2><p>${esc(p.pick.how)}</p>`;
      } else if (p && (p.stage === 'standings' || p.stage === 'final')) {
        const me = p.totals.find((t) => t.name === myName);
        html = `<h2>${me ? `${p.stage === 'final' && me.rank === 1 ? '우승! ' : ''}${me.rank}등 · ${me.pts}점` : '합산 순위'}</h2>
          <ol>${p.totals.slice(0, 6).map((t) => `<li class="${t === me ? 'me' : ''}"><span>${t.rank}</span><b>${esc(t.name)}</b><em>${t.gain && p.stage !== 'final' ? `+${t.gain}` : ''}</em><strong>${t.pts}</strong></li>`).join('')}</ol>
          <button type="button" class="next" data-next>${p.stage === 'final' ? '새 파티 시작' : '다음으로'}</button>`;
      }
      partyRoot.classList.toggle('hidden', !html);
      if (html === partyDrawn) return;
      partyDrawn = html;
      partyRoot.innerHTML = html;
    }
    let name = '';
    partyRoot.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      buzz(15);
      if (b.dataset.kind) { myVote = b.dataset.kind; send({ type: 'vote', kind: myVote }); renderParty(name); }
      else if ('next' in b.dataset) send({ type: 'start' });
    });

    return {
      setPrivate(d) {
        const was = priv;
        priv = d;
        if (d && d.hand && d.ui !== 'poker') {
          // 패가 바뀌면 서버가 정한 자리(cursor)를 따르고, 그대로면 내가 고른 것을 유지한다
          const key = JSON.stringify(d.hand);
          if (key !== selKey || !was) { selKey = key; sel = d.cursor; suitFor = -1; }
          else if (was.cursor !== d.cursor) sel = d.cursor;
          if (!d.myTurn) suitFor = -1;
        }
        if (d && d.myTurn && !(was && was.myTurn) && d.ui !== 'thief') buzz([40, 30, 40]);
        if (d && d.note && (!was || was.note !== d.note)) buzz(30);
        render();
      },
      setGame(g, playerName) { playing = g.phase === 'play'; name = playerName; render(); },
      setParty(p, playerName) {
        if (!party || !p || party.stage !== p.stage) myVote = null;
        if (p && p.stage === 'vote' && (!party || party.stage !== 'vote')) buzz([30, 40, 30]);
        party = p; name = playerName; renderParty(name);
      },
      reset() { priv = null; party = null; covered = false; sel = -1; playing = false; render(); renderParty(''); },
      get private() { return priv; },
      get party() { return party; },
    };
  };
})();
