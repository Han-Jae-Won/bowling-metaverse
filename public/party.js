/*
 * 파티 게임 화면(야구 타격, 펀치 파워, 흔들어 달리기, 줄다리기, 낚시). 2D 캔버스.
 * 게임 진행은 모두 서버(src/party/*.js)가 하고, 이 화면은 서버 상태(game)와 순간 효과(fx)를 그린다.
 * 야구는 서버 시각에 맞춰 공을 그려야 해서 net.serverNow()를 쓴다.
 */
(function () {
  const $ = (id) => document.getElementById(id);
  const params = new URLSearchParams(location.search);
  const KINDS = {
    batting: { title: '⚾ 야구 타격', howto: '차례대로 타석에 서요. 투수가 던진 공이 홈플레이트에 올 때 폰을 휘두르면 돼요. 방향·세기는 상관없고 타이밍만 봐요. 한 사람당 5구씩 2바퀴.' },
    punch: { title: '🥊 펀치 파워', howto: '"지금!"이 뜨면 모두 동시에 폰을 쥐고 힘껏 펀치. 3라운드 합계로 순위를 정해요.' },
    race: { title: '🏃 흔들어 달리기', howto: '폰을 흔든 횟수만큼 달려요. 100m 먼저 들어오면 1등.' },
    tug: { title: '🪢 줄다리기', howto: '들어온 순서대로 청팀·홍팀. 흔들수록 세게 당겨요. 혼자면 컴퓨터랑 겨뤄요.' },
    fishing: { title: '🎣 낚시', howto: '휘둘러 찌를 던지고, 입질이 오면 바로 당기고, 흔들어서 감아요. 75초 동안 잡은 무게 합계로 순위.' },
  };
  const kind = KINDS[params.get('game')] ? params.get('game') : 'batting';
  const COLORS = ['#f97316', '#22d3ee', '#a3e635', '#f472b6', '#facc15', '#818cf8', '#34d399', '#fb7185', '#e879f9', '#38bdf8', '#fbbf24', '#4ade80'];
  const colorMap = new Map();
  let colorIdx = 0;
  const colorOf = (id) => {
    if (!id) return '#6b7280';
    if (!colorMap.has(id)) colorMap.set(id, COLORS[colorIdx++ % COLORS.length]);
    return colorMap.get(id);
  };

  $('gameName').textContent = KINDS[kind].title;
  $('howto').textContent = KINDS[kind].howto;
  document.title = `${KINDS[kind].title} 게임 화면`;

  let game = null;
  const fx = [];       // 떠다니는 글자 등 { text, x, y, t0, dur, color, size }
  const effects = { swings: new Map(), hit: null, punches: new Map(), splash: new Map(), catches: [] };

  // ---------------- 네트워크 ----------------
  const net = new Net({
    role: 'viewer', game: kind,
    room: (params.get('room') || '').toUpperCase(),
    onStatus: (s) => {
      $('conn').textContent = s === 'open' ? '서버 연결됨' : s === 'connecting' ? '연결 중' : '끊김, 다시 연결 중';
      $('conn').className = `dot ${s}`;
    },
    onMessage: (msg) => {
      switch (msg.type) {
        case 'welcome': return onWelcome(msg);
        case 'game': return onGame(msg.game);
        case 'fx': return onFx(msg);
        case 'error':
          if (msg.code === 'wrong-game' && msg.kind) { location.replace(`${msg.kind === 'bowling' ? 'viewer' : 'party'}.html?room=${net.room}&game=${msg.kind}`); return; }
          return showBanner(esc(msg.message));
      }
    },
  });
  net.connect();

  async function onWelcome(msg) {
    $('roomCode').textContent = msg.room;
    const u = new URL(location.href);
    u.searchParams.set('room', msg.room);
    u.searchParams.set('game', kind);
    history.replaceState(null, '', u);
    $('qr').src = `/qr.svg?room=${msg.room}`;
    if (msg.game) onGame(msg.game);
    try {
      const r = await fetch(`/api/controller-url?room=${msg.room}`);
      const { url } = await r.json();
      $('ctrlLink').href = url;
      $('ctrlLink').textContent = url;
    } catch {}
  }

  let lastPhase = null;
  function onGame(g) {
    const prev = game;
    game = g;
    for (const p of g.players) colorOf(p.id);
    if (g.phase === 'result' && lastPhase !== 'result' && g.message) showBanner(esc(g.message), 7000);
    if (g.phase === 'countdown' && lastPhase !== 'countdown') { effects.hit = null; effects.catches = []; }
    lastPhase = g.phase;
    renderSide();
    renderScore();
    void prev;
  }

  function onFx(m) {
    const now = performance.now();
    switch (m.fx) {
      case 'swing': effects.swings.set(m.player, now); break;
      case 'bat': {
        effects.swings.set(m.player, effects.swings.get(m.player) || now);
        const hitAt = net.toLocal(m.arriveAt);
        effects.hit = { ...m, t0: Math.max(now, hitAt), color: colorOf(m.player) };
        const timing = m.dt == null ? '' : Math.abs(m.dt) <= 45 ? '딱 맞았어요!' : m.dt < 0 ? `${(-m.dt / 1000).toFixed(2)}초 빨랐어요` : `${(m.dt / 1000).toFixed(2)}초 늦었어요`;
        setTimeout(() => showBanner(`${esc(m.name)} · ${m.label}${m.pts ? ` +${m.pts}` : ''}<small style="display:block;font-size:.5em">${timing}</small>`, 2600), Math.max(0, hitAt - now));
        break;
      }
      case 'punch': effects.punches.set(m.player, { t0: now, power: m.power }); break;
      case 'roundBest': showBanner(`${m.round}라운드 최고 💥 ${esc(m.name)} ${m.power}`, 2400); break;
      case 'finish': showBanner(`🏁 ${m.place}등 ${esc(m.name)} ${(m.time / 1000).toFixed(2)}초`, 2000); break;
      case 'bite': case 'hooked': case 'early': case 'escaped': case 'cast':
        effects.splash.set(m.player, { t0: now, fx: m.fx }); break;
      case 'catch':
        effects.catches.push({ player: m.player, t0: now, text: `${m.fish} ${m.w}kg` });
        showBanner(`🐟 ${esc(m.name)} · ${esc(m.fish)} ${m.w}kg!`, 2200);
        break;
    }
  }

  // ---------------- 옆 패널, 순위표 ----------------
  function renderSide() {
    const g = game;
    $('pCount').textContent = g.players.length ? `(${g.players.length})` : '';
    $('players').innerHTML = g.players.length
      ? g.players.map((p) => `<li style="${p.connected ? '' : 'opacity:.4'}"><i style="background:${colorOf(p.id)}"></i>${esc(p.name)}${p.team ? ` <small>${p.team === 'blue' ? '🔵청' : '🔴홍'}</small>` : ''}</li>`).join('')
      : '<li class="muted">휴대폰으로 QR을 찍어 들어오세요</li>';
    const canStart = g.phase === 'lobby' || g.phase === 'result';
    $('startBtn').classList.toggle('hidden', !canStart);
    $('startBtn').textContent = g.phase === 'result' ? '▶ 한 판 더' : '▶ 시작';
    $('startBtn').disabled = !g.players.some((p) => p.connected);
  }

  function detail(p) {
    if (kind === 'batting') return (p.marks || []).map((m) => `<span class="${m}">${{ HR: '홈런', '3B': '3루', '2B': '2루', '1B': '안타', F: '파울', K: '헛', S: '스' }[m] || m}</span>`).join('');
    if (kind === 'punch') return (p.rounds || []).map((r) => `<span>${r}</span>`).join('');
    if (kind === 'race') return `${p.steps || 0}걸음`;
    if (kind === 'tug') return p.team ? (p.team === 'blue' ? '🔵 청팀' : '🔴 홍팀') : '';
    if (kind === 'fishing') return (p.catches || []).map((c) => `<span>${esc(c.name)} ${c.w}</span>`).join('');
    return '';
  }

  function renderScore() {
    const t = $('score');
    if (!game.players.length) { t.innerHTML = '<tr><td class="muted">휴대폰으로 QR을 찍어 들어오면 여기에 순위가 나와요.</td></tr>'; return; }
    const rows = game.players.slice().sort((a, b) => a.place - b.place);
    t.innerHTML = '<tr><th>순위</th><th>이름</th><th>점수</th><th>기록</th></tr>' + rows.map((p) =>
      `<tr class="${p.connected ? '' : 'off'} ${game.batter === p.id ? 'cur' : ''}"><td>${p.place}</td><td class="name"><i style="background:${colorOf(p.id)}"></i>${esc(p.name)}</td>` +
      `<td class="total">${esc(p.scoreText)}</td><td class="det">${detail(p)}</td></tr>`).join('');
  }

  $('startBtn').addEventListener('click', () => net.send({ type: 'start' }));
  $('newGame').addEventListener('click', () => {
    if (game && game.phase === 'play' && !confirm('진행 중인 게임을 끝내고 대기실로 갈까요?')) return;
    net.send({ type: 'newGame' });
  });

  // ---------------- 그리기 공통 ----------------
  const cv = $('cv');
  const ctx = cv.getContext('2d');
  let W = 0, H = 0;
  function resize() {
    const r = cv.getBoundingClientRect();
    const dpr = Math.min(devicePixelRatio || 1, 2);
    cv.width = Math.max(1, Math.round(r.width * dpr));
    cv.height = Math.max(1, Math.round(r.height * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    W = r.width; H = r.height;
  }
  window.addEventListener('resize', resize);
  resize();

  const lerp = (a, b, t) => a + (b - a) * t;
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  function text(s, x, y, size, color = '#fff', align = 'center', weight = 700) {
    ctx.font = `${weight} ${size}px system-ui, -apple-system, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif`;
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    ctx.lineWidth = Math.max(2, size / 8);
    ctx.strokeStyle = 'rgba(0,0,0,.55)';
    ctx.strokeText(s, x, y);
    ctx.fillStyle = color;
    ctx.fillText(s, x, y);
  }
  function circle(x, y, r, fill, stroke) {
    ctx.beginPath(); ctx.arc(x, y, Math.max(0.5, r), 0, Math.PI * 2);
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 2; ctx.stroke(); }
  }
  const secsLeft = () => (game && game.endsAt ? Math.max(0, Math.ceil((game.endsAt - net.serverNow()) / 1000)) : null);
  const players = () => (game ? game.players.filter((p) => p.connected || game.phase !== 'lobby') : []);

  // ---------------- ⚾ 야구 ----------------
  const CAM = { y: 2.1, z: -5.2, pan: 0, panTo: 0 };
  function proj(x, y, z) {
    const zc = z - CAM.z;
    if (zc < 0.2) return null;
    const f = Math.min(W, H * 1.4) * 0.95;
    const horizon = H * 0.3 + CAM.pan;
    return { x: W / 2 + (x * f) / zc, y: horizon + ((CAM.y - y) * f) / zc, s: f / zc };
  }
  function poly(pts, fill, stroke, lw = 2) {
    const ps = pts.map((p) => proj(...p)).filter(Boolean);
    if (ps.length < 2) return;
    ctx.beginPath();
    ps.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    if (fill) { ctx.closePath(); ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw; ctx.stroke(); }
  }
  function fenceDist(a) { return 98 + 24 * Math.cos(a * 2); } // a: 라디안, 가운데가 가장 멂
  function drawBatting(now) {
    const sNow = net.serverNow();
    // 하늘, 관중석
    // 높이 뜬 타구를 따라 화면을 위로 올린다
    CAM.pan = lerp(CAM.pan, CAM.panTo, 0.08);
    CAM.panTo = 0;
    const hz = H * 0.3 + CAM.pan;
    const sky = ctx.createLinearGradient(0, 0, 0, hz);
    sky.addColorStop(0, '#050b18'); sky.addColorStop(1, '#1e3a5f');
    ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#2f6b2f'; ctx.fillRect(0, hz, W, H);
    // 잔디 줄무늬
    for (let i = 0; i < 14; i++) {
      const z0 = i * 10, z1 = z0 + 5;
      poly([[-120, 0, z0], [120, 0, z0], [120, 0, z1], [-120, 0, z1]], 'rgba(255,255,255,.035)');
    }
    // 외야 펜스와 관중석
    const fence = [], top = [], stands = [];
    for (let i = 0; i <= 40; i++) {
      const a = (-45 + (90 * i) / 40) * Math.PI / 180, d = fenceDist(a);
      fence.push([Math.sin(a) * d, 0, Math.cos(a) * d]);
      top.push([Math.sin(a) * d, 3.2, Math.cos(a) * d]);
      stands.push([Math.sin(a) * (d + 30), 22, Math.cos(a) * (d + 30)]);
    }
    poly([...top, ...stands.slice().reverse()], '#1f2937');
    for (let i = 0; i < 160; i++) { // 관중
      const a = ((i * 37) % 90 - 45) * Math.PI / 180, k = ((i * 53) % 100) / 100;
      const d = fenceDist(a) + 4 + k * 24;
      const p = proj(Math.sin(a) * d, 4 + k * 16, Math.cos(a) * d);
      if (p) circle(p.x, p.y, Math.max(1, p.s * 0.5), ['#f87171', '#fbbf24', '#60a5fa', '#e5e7eb', '#34d399'][i % 5]);
    }
    poly([...fence, ...top.slice().reverse()], '#14532d');
    poly(top, null, '#facc15', 2);
    // 내야 흙, 베이스, 파울 라인
    const B = 27.43 / Math.SQRT2;
    poly([[0, 0, -3], [B + 4, 0, B], [0, 0, 2 * B + 6], [-B - 4, 0, B]], '#a16207');
    poly([[0, 0, 0], [B, 0, B], [0, 0, 2 * B], [-B, 0, B]], '#3f7d32');
    for (const [x, z] of [[B, B], [0, 2 * B], [-B, B]]) poly([[x - 0.3, 0, z - 0.3], [x + 0.3, 0, z - 0.3], [x + 0.3, 0, z + 0.3], [x - 0.3, 0, z + 0.3]], '#f8fafc');
    poly([[0, 0, 0], [fenceDist(Math.PI / 4) * Math.SQRT1_2, 0, fenceDist(Math.PI / 4) * Math.SQRT1_2]], null, '#f8fafc', 2);
    poly([[0, 0, 0], [-fenceDist(Math.PI / 4) * Math.SQRT1_2, 0, fenceDist(Math.PI / 4) * Math.SQRT1_2]], null, '#f8fafc', 2);
    // 마운드, 홈 주변 흙
    const ell = (cz, r, color) => { const pts = []; for (let i = 0; i < 24; i++) { const a = (i / 24) * Math.PI * 2; pts.push([Math.cos(a) * r, 0, cz + Math.sin(a) * r]); } poly(pts, color); };
    ell(18.44, 2.7, '#a16207');
    ell(0, 4, '#a16207');
    poly([[-0.22, 0, 0.0], [0.22, 0, 0.0], [0.22, 0, 0.22], [0, 0, 0.43], [-0.22, 0, 0.22]], '#f8fafc');
    // 타석 선
    poly([[-0.4, 0, -0.9], [-1.6, 0, -0.9], [-1.6, 0, 1.0], [-0.4, 0, 1.0]], null, 'rgba(255,255,255,.7)', 1.5);

    const pitch = game && game.pitch;
    const batter = game && (pitch ? pitch.batter : game.batter);
    const bColor = colorOf(batter);

    // 투수
    let windup = 0;
    if (pitch) windup = clamp(1 - (pitch.startAt - sNow) / 1300, 0, 1);
    const pz = 18.44, pBase = proj(0, 0.25, pz), pHead = proj(0, 2.0, pz);
    if (pBase && pHead) {
      const s = pBase.s;
      ctx.fillStyle = '#e5e7eb';
      ctx.fillRect(pBase.x - s * 0.22, pHead.y + s * 0.2, s * 0.44, pBase.y - pHead.y - s * 0.2);
      circle(pHead.x, pHead.y, s * 0.13, '#fcd34d');
      ctx.fillStyle = '#1d4ed8'; ctx.fillRect(pHead.x - s * 0.14, pHead.y - s * 0.17, s * 0.28, s * 0.08);
      // 팔: 와인드업 때 뒤로 올라갔다가 내려온다
      const ang = pitch && sNow >= pitch.startAt ? lerp(-2.2, 0.8, clamp((sNow - pitch.startAt) / 200, 0, 1)) : lerp(0.6, -2.4, windup);
      ctx.strokeStyle = '#e5e7eb'; ctx.lineWidth = s * 0.1; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(pHead.x + s * 0.2, pHead.y + s * 0.35);
      ctx.lineTo(pHead.x + s * 0.2 + Math.sin(ang) * s * 0.6, pHead.y + s * 0.35 - Math.cos(ang) * s * 0.6); ctx.stroke();
    }

    // 스트라이크 존
    poly([[-0.22, 0.5, 0.2], [0.22, 0.5, 0.2], [0.22, 1.1, 0.2], [-0.22, 1.1, 0.2]], null, pitch ? 'rgba(255,255,255,.55)' : 'rgba(255,255,255,.2)', 1.5);

    // 공
    const ballAt = (u, curve) => {
      const z = lerp(17, 0, u), y = lerp(1.9, 0.85, u) + Math.sin(Math.PI * u) * 0.35, x = curve * 0.45 * u * u + lerp(-0.25, 0, u);
      return [x, y, z];
    };
    const drawBall = (pos, color = '#fff') => {
      const g = proj(pos[0], 0.01, pos[2]); const p = proj(...pos);
      if (g) { ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.beginPath(); ctx.ellipse(g.x, g.y, Math.max(1, g.s * 0.08), Math.max(0.5, g.s * 0.03), 0, 0, 7); ctx.fill(); }
      if (p) circle(p.x, p.y, Math.max(2.5, p.s * 0.06), color, 'rgba(220,38,38,.8)');
    };
    const hit = effects.hit;
    if (pitch && sNow >= pitch.startAt) {
      const u = (sNow - pitch.startAt) / (pitch.arriveAt - pitch.startAt);
      if (u <= 1.35) drawBall(ballAt(Math.min(u, 1.35), pitch.curve));
    } else if (hit && now < hit.t0) {
      // 일찍 휘둘러 판정이 먼저 왔을 때: 공이 홈에 올 때까지 계속 날아온다
      const p0 = hit.t0 - now;
      const u = 1 - p0 / 1500;
      if (u > 0) drawBall(ballAt(u, 0));
    }

    // 타구
    if (hit && now >= hit.t0 && !['K', 'S'].includes(hit.code)) {
      const dur = 900 + hit.distance * 22;
      const p = clamp((now - hit.t0) / dur, 0, 1);
      const a = hit.spray * Math.PI / 180;
      const trail = [];
      for (let k = 0; k <= 16; k++) {
        const q = (p * k) / 16, d = hit.distance * q;
        trail.push([Math.sin(a) * d, 1 + 4 * hit.height * 0.6 * q * (1 - q), Math.cos(a) * d]);
      }
      // 꼬리는 최근 일부만
      if (p < 1) poly(trail.slice(-6), null, hit.color, 3);
      const bp = trail[trail.length - 1];
      drawBall(bp);
      const sp = proj(...bp);
      if (sp && sp.y < H * 0.12) CAM.panTo = Math.min(H * 0.4, CAM.pan + (H * 0.12 - sp.y));
      else if (sp && p < 1) CAM.panTo = CAM.pan;
      if (p >= 1) {
        const l = proj(Math.sin(a) * hit.distance, 0, Math.cos(a) * hit.distance);
        if (l) text(hit.code === 'HR' ? `${hit.distance}m 홈런!` : `${hit.distance}m`, l.x, l.y - 14, 15, hit.color);
      }
    } else if (hit && now >= hit.t0 && now - hit.t0 < 500) {
      // 헛스윙·스트라이크: 공이 포수 쪽으로 지나간다
      const u = 1 + (now - hit.t0) / 1500;
      drawBall(ballAt(u, 0));
    }

    // 타자(오른손, 포수 쪽에서 보면 왼쪽)
    const bx = -0.95;
    const foot = proj(bx, 0, 0.1), head = proj(bx, 1.75, 0.1);
    if (foot && head && batter) {
      const s = foot.s;
      const hip = head.y + (foot.y - head.y) * 0.52;
      ctx.strokeStyle = '#e5e7eb'; ctx.lineWidth = s * 0.11; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(foot.x - s * 0.08, hip); ctx.lineTo(foot.x - s * 0.22, foot.y);
      ctx.moveTo(foot.x + s * 0.08, hip); ctx.lineTo(foot.x + s * 0.24, foot.y); ctx.stroke();
      ctx.fillStyle = bColor;
      ctx.beginPath();
      ctx.moveTo(foot.x - s * 0.2, head.y + s * 0.2); ctx.lineTo(foot.x + s * 0.2, head.y + s * 0.2);
      ctx.lineTo(foot.x + s * 0.15, hip + s * 0.05); ctx.lineTo(foot.x - s * 0.15, hip + s * 0.05); ctx.fill();
      circle(head.x, head.y, s * 0.13, '#fcd34d');
      ctx.fillStyle = bColor; ctx.beginPath(); ctx.arc(head.x, head.y - s * 0.03, s * 0.15, Math.PI, 0); ctx.fill();
      // 배트: 휘두르면 0.25초 동안 홈플레이트 위를 지나간다
      const st = effects.swings.get(batter);
      const sp = st ? clamp((now - st) / 250, 0, 1) : 0;
      const swinging = st && now - st < 900;
      const ang = swinging ? lerp(-2.6, 2.2, sp) : -2.6; // 위에서 본 각도
      const hx = bx + 0.25, hy = 1.15, hz = 0.1;
      const L = 0.85;
      const tip = swinging && sp > 0 ? [hx + Math.cos(ang) * L, hy - 0.1 * Math.sin(sp * Math.PI), hz + Math.sin(ang) * L] : [hx - 0.25, hy + 0.75, hz - 0.2];
      const h1 = proj(hx, hy, hz), t1 = proj(...tip);
      if (h1 && t1) { ctx.strokeStyle = '#d6a15a'; ctx.lineWidth = Math.max(3, s * 0.07); ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(h1.x, h1.y); ctx.lineTo(t1.x, t1.y); ctx.stroke(); }
    }

    // 정보
    if (game && game.phase === 'play') {
      const b = game.players.find((p) => p.id === batter);
      const pitchNo = Math.min(game.perTurn, (game.inTurn || 0) + 1);
      hud(b ? `<b>${esc(b.name)}</b> 타석 <small>${pitchNo}/${game.perTurn}구${pitch ? ` · ${pitch.label}` : ''}</small>` : '', bColor);
    } else hud('');
  }

  // ---------------- 🥊 펀치 ----------------
  const shown = new Map(); // 막대가 부드럽게 올라가게
  function drawPunch(now) {
    bg('#1e1b4b', '#0f172a');
    const ps = players();
    const st = game.stage;
    const top = H * 0.2, bottom = H * 0.86;
    const title = game.phase !== 'play' ? '' : st === 'ready' ? `${game.round}라운드 · 준비…` : st === 'go' ? '👊 지금! 펀치!' : `${game.round}라운드 결과`;
    if (title) text(title, W / 2, H * 0.09, Math.min(48, W / 14), st === 'go' ? '#fde047' : '#fff', 'center', 900);
    if (st === 'go') {
      const left = Math.max(0, (game.stageEnds - net.serverNow()) / 2500);
      ctx.fillStyle = '#fde047'; ctx.fillRect(W * 0.3, H * 0.15, W * 0.4 * left, 6);
    }
    const n = Math.max(1, ps.length), cw = Math.min(140, (W - 40) / n);
    ps.forEach((p, i) => {
      const x = W / 2 + (i - (n - 1) / 2) * cw;
      const want = game.phase === 'play' ? p.cur || 0 : (p.rounds || []).slice(-1)[0] || 0;
      const cur = lerp(shown.get(p.id) || 0, want, 0.12);
      shown.set(p.id, cur);
      const bw = cw * 0.42;
      ctx.fillStyle = '#1f2937'; ctx.fillRect(x - bw / 2, top, bw, bottom - top);
      for (const m of [250, 500, 750]) { const y = bottom - (bottom - top) * m / 999; ctx.fillStyle = '#374151'; ctx.fillRect(x - bw / 2, y, bw, 2); text(String(m), x - bw / 2 - 4, y, 10, '#6b7280', 'right', 500); }
      const h = (bottom - top) * clamp(cur / 999, 0, 1);
      const g = ctx.createLinearGradient(0, bottom, 0, top);
      g.addColorStop(0, '#22c55e'); g.addColorStop(0.5, '#facc15'); g.addColorStop(1, '#ef4444');
      ctx.fillStyle = g; ctx.fillRect(x - bw / 2, bottom - h, bw, h);
      const pf = effects.punches.get(p.id);
      const bump = pf ? Math.max(0, 1 - (now - pf.t0) / 400) : 0;
      text('🥊', x, bottom - h - 22 - bump * 20, 26 + bump * 14);
      text(String(Math.round(cur)), x, bottom - h - 50 - bump * 20, 18, '#fff');
      circle(x, bottom + 16, 7, colorOf(p.id));
      text(p.name, x, bottom + 34, 13, '#e5e7eb', 'center', 600);
    });
    hud(game.phase === 'play' ? `<b>${game.round}/${game.rounds}라운드</b>` : '');
  }

  // ---------------- 🏃 달리기 ----------------
  function drawRace(now) {
    bg('#0f172a', '#14532d');
    const ps = players();
    const n = Math.max(1, ps.length);
    const x0 = W * 0.08, x1 = W * 0.9;
    const laneH = Math.min(90, (H * 0.7) / n), y0 = Math.max(H * 0.14, (H - laneH * n) / 2);
    ctx.fillStyle = '#9a3412'; ctx.fillRect(x0 - 30, y0, x1 - x0 + 60, laneH * n);
    for (let i = 0; i <= n; i++) { ctx.fillStyle = 'rgba(255,255,255,.7)'; ctx.fillRect(x0 - 30, y0 + i * laneH - 1, x1 - x0 + 60, 2); }
    for (let m = 20; m < 100; m += 20) { const x = lerp(x0, x1, m / 100); ctx.fillStyle = 'rgba(255,255,255,.25)'; ctx.fillRect(x, y0, 2, laneH * n); text(`${m}m`, x, y0 - 10, 11, '#cbd5e1', 'center', 500); }
    for (let k = 0; k < n * 4; k++) { ctx.fillStyle = k % 2 ? '#fff' : '#111'; ctx.fillRect(x1 + ((Math.floor(k / (n * 2))) * 8), y0 + (k % (n * 2)) * laneH / 2, 8, laneH / 2); }
    ps.forEach((p, i) => {
      const want = p.dist || 0;
      const cur = lerp(shown.get(p.id) || 0, want, 0.25);
      shown.set(p.id, cur);
      const x = lerp(x0, x1, cur / (game.goal || 100)), y = y0 + (i + 0.5) * laneH;
      const bob = Math.abs(Math.sin((p.steps || 0) * 1.4)) * laneH * 0.12;
      const r = laneH * 0.26;
      circle(x, y - bob, r, colorOf(p.id), '#fff');
      // 다리
      ctx.strokeStyle = colorOf(p.id); ctx.lineWidth = 3;
      const ph = (p.steps || 0) % 2 ? 1 : -1;
      ctx.beginPath(); ctx.moveTo(x, y - bob + r); ctx.lineTo(x + ph * r * 0.7, y + r * 1.5); ctx.moveTo(x, y - bob + r); ctx.lineTo(x - ph * r * 0.7, y + r * 1.5); ctx.stroke();
      text(p.name, x, y - bob, Math.max(10, r * 0.7), '#fff', 'center', 700);
      text(p.time != null ? `🏁 ${(p.time / 1000).toFixed(2)}초` : `${Math.round(want)}m`, x0 - 36, y, 12, '#fde68a', 'right', 600);
    });
    const s = secsLeft();
    hud(game.phase === 'play' && s != null ? `<b>남은 시간 ${s}초</b> <small>흔들어요!</small>` : '');
  }

  // ---------------- 🪢 줄다리기 ----------------
  let ropeShown = 0;
  function drawTug(now) {
    bg('#0c4a6e', '#3f6212');
    const ground = H * 0.62;
    ctx.fillStyle = '#4d7c0f'; ctx.fillRect(0, ground, W, H - ground);
    ropeShown = lerp(ropeShown, game.rope || 0, 0.2);
    const cx = W / 2, span = W * 0.32;
    // 바닥 선: 가운데와 승리선
    ctx.fillStyle = '#fff'; ctx.fillRect(cx - 2, ground - 4, 4, H - ground);
    ctx.fillStyle = '#60a5fa'; ctx.fillRect(cx - span - 2, ground - 4, 4, H - ground);
    ctx.fillStyle = '#f87171'; ctx.fillRect(cx + span - 2, ground - 4, 4, H - ground);
    const off = ropeShown * span;
    const ry = ground - 34;
    ctx.strokeStyle = '#d6b36a'; ctx.lineWidth = 7; ctx.beginPath(); ctx.moveTo(0, ry); ctx.lineTo(W, ry); ctx.stroke();
    // 리본
    ctx.fillStyle = '#ef4444'; ctx.beginPath(); ctx.moveTo(cx + off, ry); ctx.lineTo(cx + off - 10, ry + 34); ctx.lineTo(cx + off + 10, ry + 34); ctx.fill();
    const team = (t) => players().filter((p) => p.team === t);
    const drawTeam = (list, side, cpu) => {
      const members = cpu ? [...list, { id: 'cpu', name: '컴퓨터', cpu: true }] : list;
      members.forEach((p, i) => {
        const x = cx + off + side * (60 + i * 52);
        const lean = Math.sin(now / 120 + i) * 3;
        circle(x, ry - 22 + lean, 16, p.cpu ? '#9ca3af' : colorOf(p.id), side < 0 ? '#60a5fa' : '#f87171');
        text(p.cpu ? '🤖' : (p.name || '').slice(0, 3), x, ry - 22 + lean, p.cpu ? 16 : 11);
        ctx.strokeStyle = '#111'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(x, ry - 6); ctx.lineTo(x - side * 10, ry + 30); ctx.moveTo(x, ry - 6); ctx.lineTo(x + side * 6, ry + 30); ctx.stroke();
      });
    };
    drawTeam(team('blue'), -1, game.cpu === 'blue');
    drawTeam(team('red'), 1, game.cpu === 'red');
    text('🔵 청팀', W * 0.12, H * 0.1, 26, '#93c5fd');
    text('홍팀 🔴', W * 0.88, H * 0.1, 26, '#fca5a5');
    const s = secsLeft();
    if (game.phase === 'play' && s != null) text(`${s}초`, W / 2, H * 0.1, 30, '#fff');
    if (game.phase === 'lobby') text('들어온 순서대로 청팀·홍팀이 돼요', W / 2, H * 0.22, 16, '#e5e7eb', 'center', 500);
    hud('');
  }

  // ---------------- 🎣 낚시 ----------------
  function drawFishing(now) {
    const sky = ctx.createLinearGradient(0, 0, 0, H * 0.25);
    sky.addColorStop(0, '#fde68a'); sky.addColorStop(1, '#fb923c');
    ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H * 0.25);
    ctx.fillStyle = '#166534'; ctx.beginPath(); ctx.moveTo(0, H * 0.25);
    for (let x = 0; x <= W; x += 20) ctx.lineTo(x, H * 0.2 + Math.sin(x / 60) * 10);
    ctx.lineTo(W, H * 0.25); ctx.fill();
    const water = ctx.createLinearGradient(0, H * 0.25, 0, H * 0.82);
    water.addColorStop(0, '#1e3a8a'); water.addColorStop(1, '#0e7490');
    ctx.fillStyle = water; ctx.fillRect(0, H * 0.25, W, H * 0.57);
    for (let i = 0; i < 30; i++) {
      const x = ((i * 97 + now * 0.01 * (1 + (i % 3))) % (W + 60)) - 30, y = H * 0.28 + ((i * 53) % 100) / 100 * H * 0.5;
      ctx.strokeStyle = 'rgba(255,255,255,.12)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 18, y); ctx.stroke();
    }
    ctx.fillStyle = '#78350f'; ctx.fillRect(0, H * 0.82, W, H * 0.18); // 둑
    const ps = players();
    const n = Math.max(1, ps.length);
    ps.forEach((p, i) => {
      const dx = W * (i + 0.5) / n, dy = H * 0.86;
      const col = colorOf(p.id);
      circle(dx, dy + 10, 13, col, '#fff');
      text(p.name, dx, dy + 34, 12, '#fde68a', 'center', 600);
      const tipX = dx + 22, tipY = dy - 55;
      ctx.strokeStyle = '#a16207'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(dx + 6, dy + 4); ctx.lineTo(tipX, tipY); ctx.stroke();
      if (p.st === 'idle') return;
      const castY = H * 0.32 + (1 - (p.cast || 0.6)) * H * 0.3;
      let bx = dx + Math.sin(i * 2.1) * W * 0.06 / n * 3, by = castY;
      const spl = effects.splash.get(p.id);
      if (p.st === 'reeling') {
        const prog = p.need ? p.reel / p.need : 0;
        by = lerp(castY, H * 0.78, prog);
        bx += Math.sin(now / 60) * 6;
      }
      const bob = p.st === 'waiting' ? Math.sin(now / 400 + i) * 2 : p.st === 'bite' ? 6 + Math.sin(now / 40) * 5 : 0;
      ctx.strokeStyle = 'rgba(255,255,255,.7)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(tipX, tipY); ctx.quadraticCurveTo((tipX + bx) / 2, Math.min(tipY, by) - 30, bx, by + bob); ctx.stroke();
      if (p.st === 'bite' || p.st === 'reeling') for (let k = 0; k < 3; k++) {
        const r = ((now / 8 + k * 12) % 36);
        ctx.strokeStyle = `rgba(255,255,255,${0.5 - r / 80})`; ctx.beginPath(); ctx.ellipse(bx, by + 6, r, r * 0.35, 0, 0, 7); ctx.stroke();
      }
      circle(bx, by + bob, 6, '#ef4444', '#fff');
      if (p.st === 'bite') text('❗', bx, by - 24, 26);
      if (p.st === 'reeling') {
        text('🐟', bx, by + 18 + Math.sin(now / 50) * 4, 22);
        const w = 60; ctx.fillStyle = 'rgba(0,0,0,.5)'; ctx.fillRect(bx - w / 2, by - 30, w, 8);
        ctx.fillStyle = '#4ade80'; ctx.fillRect(bx - w / 2, by - 30, w * (p.need ? p.reel / p.need : 0), 8);
      }
      if (spl && spl.fx === 'early' && now - spl.t0 < 1200) text('너무 일찍!', bx, by - 26, 14, '#fca5a5');
    });
    for (const c of effects.catches) {
      const age = now - c.t0;
      if (age > 2500) continue;
      const i = ps.findIndex((p) => p.id === c.player);
      const x = W * (i + 0.5) / n, y = H * 0.7 - age * 0.12;
      text(`🐟 ${c.text}`, x, y, 18, '#fde047');
    }
    const s = secsLeft();
    hud(game.phase === 'play' && s != null ? `<b>남은 시간 ${s}초</b>` : '');
  }

  // ---------------- 공통 ----------------
  function bg(a, b) {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, a); g.addColorStop(1, b);
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  }
  let hudHtml = null;
  function hud(html, color) {
    if (html === hudHtml) return;
    hudHtml = html;
    $('hud').innerHTML = html;
    $('hud').classList.toggle('hidden', !html);
    if (color) $('hud').style.setProperty('--pc', color);
  }
  function overlay() {
    if (!game) return;
    if (game.phase === 'countdown') {
      const s = Math.max(1, Math.ceil((game.countdownTo - net.serverNow()) / 1000));
      ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.fillRect(0, 0, W, H);
      text(String(s), W / 2, H / 2, Math.min(W, H) * 0.3, '#fde047', 'center', 900);
    } else if (game.phase === 'lobby') {
      ctx.fillStyle = 'rgba(0,0,0,.45)'; ctx.fillRect(0, H * 0.36, W, H * 0.24);
      const n = game.players.filter((p) => p.connected).length;
      text(n ? `${n}명 들어왔어요 · ▶ 시작을 누르세요` : '휴대폰으로 QR을 찍어 들어오세요', W / 2, H * 0.44, Math.min(30, W / 22));
      text('게임 화면이나 아무 휴대폰에서 시작할 수 있어요', W / 2, H * 0.52, Math.min(16, W / 40), '#d1d5db', 'center', 500);
    }
  }

  const DRAW = { batting: drawBatting, punch: drawPunch, race: drawRace, tug: drawTug, fishing: drawFishing };
  function loop() {
    const now = performance.now();
    ctx.clearRect(0, 0, W, H);
    if (game) DRAW[kind](now);
    else bg('#0b1220', '#111827');
    overlay();
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);

  let bannerTimer = null;
  function showBanner(html, ms = 2500) {
    $('banner').innerHTML = html;
    $('banner').classList.remove('hidden');
    clearTimeout(bannerTimer);
    bannerTimer = setTimeout(() => $('banner').classList.add('hidden'), ms);
  }
  function esc(s) { return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

  window.__party = { get game() { return game; }, net, effects };
  void fx;
})();
