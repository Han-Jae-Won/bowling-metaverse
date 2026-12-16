/* 게임 화면(임시 2D 레인). 2단계에서 3D 레인 + 물리 엔진으로 바뀐다. */
(function () {
  const $ = (id) => document.getElementById(id);
  const params = new URLSearchParams(location.search);

  // ---- 레인 규격(m) ----
  const LANE_LEN = 18.29;   // 파울라인 ~ 헤드핀
  const LANE_W = 1.0541;
  const BALL_R = 0.109;
  const PIN_R = 0.0605;
  const PIN_GAP = 0.3048;
  const LAT_SCALE = 3;      // 좁은 레인을 보기 좋게 옆으로 늘려 그림
  const COLORS = ['#f97316', '#22d3ee', '#a3e635', '#f472b6', '#facc15', '#818cf8', '#34d399', '#fb7185'];

  const pins = [];
  for (let row = 0; row < 4; row++) {
    for (let i = 0; i <= row; i++) {
      pins.push({ x: LANE_LEN + row * PIN_GAP * 0.866, y: (i - row / 2) * PIN_GAP, down: false });
    }
  }

  const players = new Map(); // id -> { name, color, aim, state }
  let colorIdx = 0;
  let ball = null; // 현재 굴러가는 공
  const queue = [];

  // ---- 네트워크 ----
  const net = new Net({
    role: 'viewer',
    room: (params.get('room') || '').toUpperCase(),
    onStatus: (s) => {
      $('conn').textContent = s === 'open' ? '서버 연결됨' : s === 'connecting' ? '연결 중' : '끊김, 다시 연결 중';
      $('conn').className = `dot ${s}`;
    },
    onMessage: (msg) => {
      switch (msg.type) {
        case 'welcome': return onWelcome(msg);
        case 'room': return onRoom(msg);
        case 'aim': { const p = players.get(msg.player); if (p) p.aim = msg.aim; return; }
        case 'state': { const p = players.get(msg.player); if (p) { p.state = msg.state; renderPlayers(); } return; }
        case 'throw': addLog(msg); queue.push(msg); return;
        case 'error': return showBanner(msg.message);
      }
    },
  });
  net.connect();

  async function onWelcome(msg) {
    $('roomCode').textContent = msg.room;
    const u = new URL(location.href);
    u.searchParams.set('room', msg.room);
    history.replaceState(null, '', u);
    $('qr').src = `/qr.svg?room=${msg.room}`;
    try {
      const r = await fetch(`/api/controller-url?room=${msg.room}`);
      const { url } = await r.json();
      $('ctrlLink').href = url;
      $('ctrlLink').textContent = url;
    } catch {}
    $('log').innerHTML = '';
    for (const t of msg.history || []) addLog(t);
  }

  function onRoom(msg) {
    const seen = new Set();
    for (const p of msg.players) {
      seen.add(p.id);
      if (!players.has(p.id)) players.set(p.id, { color: COLORS[colorIdx++ % COLORS.length], aim: 0, state: 'idle' });
      Object.assign(players.get(p.id), { name: p.name, throws: p.throws });
    }
    for (const id of [...players.keys()]) if (!seen.has(id)) players.delete(id);
    renderPlayers();
  }

  function renderPlayers() {
    $('pCount').textContent = players.size ? `(${players.size})` : '';
    if (!players.size) { $('players').innerHTML = '<li class="muted">휴대폰으로 QR을 찍어 들어오세요</li>'; return; }
    $('players').innerHTML = [...players.values()].map((p) =>
      `<li><i style="background:${p.color}"></i>${esc(p.name)} <small>${p.throws}구</small>${p.state === 'gripping' ? ' <b class="grip-tag">스윙 중</b>' : ''}</li>`
    ).join('');
  }

  function addLog(t) {
    const d = t.data;
    const tr = document.createElement('tr');
    tr.innerHTML = `<td>${t.id}</td><td>${esc(t.name)}${d.source === 'test' ? ' <small>(테스트)</small>' : ''}</td>` +
      `<td>${d.speed.toFixed(1)}<small>m/s</small> <small>${(d.speed * 3.6).toFixed(0)}km/h</small></td>` +
      `<td>${signed(d.angle, 1)}°</td><td>${signed(d.spin, 0)}</td><td>${signed(d.aim, 2)}</td>`;
    $('log').prepend(tr);
    while ($('log').children.length > 30) $('log').lastChild.remove();
  }

  // ---- 공 굴리기(임시 운동 모델) ----
  function launch(t) {
    const d = t.data;
    const p = players.get(t.player);
    pins.forEach((pin) => (pin.down = false));
    const startY = d.aim * (LANE_W / 2 - BALL_R);
    const a = (d.angle * Math.PI) / 180;
    ball = {
      x: 0, y: startY,
      vx: d.speed * Math.cos(a), vy: d.speed * Math.sin(a),
      // 회전이 클수록, 레인 뒤쪽(기름이 적은 곳)에서 더 휜다
      hook: Math.max(-1.2, Math.min(1.2, d.spin * 0.0012)),
      color: p ? p.color : '#fff',
      name: t.name, trail: [], done: false, gutter: false, hit: 0, endAt: 0,
    };
  }

  function step(dt) {
    if (!ball && queue.length) launch(queue.shift());
    if (!ball) return;
    if (ball.done) {
      if (performance.now() > ball.endAt) ball = null;
      return;
    }
    const progress = Math.min(1, ball.x / LANE_LEN);
    if (!ball.gutter) ball.vy += ball.hook * progress * progress * dt;
    ball.x += ball.vx * dt;
    ball.y += ball.vy * dt;
    ball.trail.push([ball.x, ball.y]);

    if (!ball.gutter && Math.abs(ball.y) > LANE_W / 2) {
      ball.gutter = true;
      ball.vy = 0;
      ball.y = Math.sign(ball.y) * (LANE_W / 2 + BALL_R);
    }
    if (!ball.gutter) {
      for (const pin of pins) {
        if (!pin.down && Math.hypot(pin.x - ball.x, pin.y - ball.y) < BALL_R + PIN_R + 0.02) {
          pin.down = true;
          // 아주 단순한 연쇄: 맞은 핀 뒤쪽 이웃 핀도 같이 넘어갈 수 있음
          for (const o of pins) if (!o.down && o.x > pin.x && Math.hypot(o.x - pin.x, o.y - pin.y) < PIN_GAP * 1.05 && Math.random() < 0.6 + Math.min(0.35, Math.abs(ball.hook) * 0.05)) o.down = true;
        }
      }
    }
    if (ball.x > LANE_LEN + 1.2) {
      ball.done = true;
      ball.hit = pins.filter((p) => p.down).length;
      ball.endAt = performance.now() + 2200;
      showBanner(ball.gutter ? `${esc(ball.name)} · 거터 😢` :
        ball.hit === 10 ? `${esc(ball.name)} · 스트라이크! 🎉` : `${esc(ball.name)} · ${ball.hit}핀 (임시 판정)`);
    }
  }

  // ---- 그리기 ----
  const canvas = $('lane');
  const ctx = canvas.getContext('2d');
  let W = 0, H = 0, scale = 1, ox = 0, oy = 0;
  function resize() {
    const r = canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    canvas.width = r.width * dpr; canvas.height = r.height * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    W = r.width; H = r.height;
    const totalLen = LANE_LEN + 2.5;
    scale = Math.min((W - 40) / totalLen, (H - 40) / ((LANE_W + 0.5) * LAT_SCALE));
    ox = (W - totalLen * scale) / 2 + 0.6 * scale;
    oy = H / 2;
  }
  window.addEventListener('resize', resize);
  resize();

  const X = (x) => ox + x * scale;
  const Y = (y) => oy + y * scale * LAT_SCALE;

  function draw() {
    ctx.clearRect(0, 0, W, H);
    // 거터
    ctx.fillStyle = '#1f2937';
    ctx.fillRect(X(0), Y(-LANE_W / 2 - 0.12), (LANE_LEN + 1.5) * scale, (LANE_W + 0.24) * scale * LAT_SCALE);
    // 레인
    const g = ctx.createLinearGradient(X(0), 0, X(LANE_LEN), 0);
    g.addColorStop(0, '#d6a36b'); g.addColorStop(1, '#c08a52');
    ctx.fillStyle = g;
    ctx.fillRect(X(0), Y(-LANE_W / 2), (LANE_LEN + 1.5) * scale, LANE_W * scale * LAT_SCALE);
    // 파울라인, 화살표
    ctx.fillStyle = '#7f1d1d';
    ctx.fillRect(X(0) - 2, Y(-LANE_W / 2), 3, LANE_W * scale * LAT_SCALE);
    ctx.fillStyle = 'rgba(80,40,10,.55)';
    for (let i = -3; i <= 3; i++) {
      const ax = 4.6 + Math.abs(i) * 0.3, ay = i * 0.127;
      ctx.beginPath(); ctx.moveTo(X(ax + 0.25), Y(ay)); ctx.lineTo(X(ax), Y(ay) - 5); ctx.lineTo(X(ax), Y(ay) + 5); ctx.fill();
    }
    // 핀
    for (const pin of pins) {
      ctx.beginPath();
      ctx.arc(X(pin.x), Y(pin.y), Math.max(4, PIN_R * scale * 1.8), 0, Math.PI * 2);
      ctx.fillStyle = pin.down ? 'rgba(255,255,255,.18)' : '#fff';
      ctx.fill();
      if (!pin.down) { ctx.strokeStyle = '#dc2626'; ctx.lineWidth = 2; ctx.stroke(); }
    }
    // 조준 표시(플레이어별)
    for (const p of players.values()) {
      const y = p.aim * (LANE_W / 2 - BALL_R);
      ctx.fillStyle = p.color;
      ctx.globalAlpha = p.state === 'gripping' ? 1 : 0.6;
      ctx.beginPath(); ctx.moveTo(X(-0.15), Y(y)); ctx.lineTo(X(-0.55), Y(y) - 7); ctx.lineTo(X(-0.55), Y(y) + 7); ctx.fill();
      ctx.globalAlpha = 1;
    }
    // 공
    if (ball) {
      ctx.strokeStyle = ball.color; ctx.globalAlpha = 0.5; ctx.lineWidth = 2;
      ctx.beginPath();
      ball.trail.forEach(([x, y], i) => (i ? ctx.lineTo(X(x), Y(y)) : ctx.moveTo(X(x), Y(y))));
      ctx.stroke(); ctx.globalAlpha = 1;
      if (!ball.done) {
        ctx.beginPath();
        ctx.arc(X(ball.x), Y(ball.y), Math.max(6, BALL_R * scale * 1.8), 0, Math.PI * 2);
        ctx.fillStyle = ball.color; ctx.fill();
      }
    }
  }

  let last = performance.now();
  function loop(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    step(dt);
    draw();
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);

  // ---- 기타 ----
  let bannerTimer = null;
  function showBanner(html) {
    $('banner').innerHTML = html;
    $('banner').classList.remove('hidden');
    clearTimeout(bannerTimer);
    bannerTimer = setTimeout(() => $('banner').classList.add('hidden'), 2500);
  }
  function signed(v, d) { return (v > 0 ? '+' : '') + Number(v).toFixed(d); }
  function esc(s) { return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

  // 디버그/스크린샷용
  window.__viewer = { queue, players, pins, get ball() { return ball; } };
})();
