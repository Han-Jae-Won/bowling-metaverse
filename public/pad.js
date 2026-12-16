/* 휴대폰 게임패드: 방향키(8방향) + A/B 버튼. 센서는 쓰지 않는다. */
(function () {
  const $ = (id) => document.getElementById(id);
  const params = new URLSearchParams(location.search);
  $('room').value = (params.get('room') || localStorage.getItem('bowl.room') || '').toUpperCase();
  $('name').value = localStorage.getItem('bowl.name') || '';

  let net = null, myId = null, game = null, wasHot = false;
  const buzz = (ms) => { if (navigator.vibrate) navigator.vibrate(ms); };

  function join() {
    const room = $('room').value.trim().toUpperCase();
    const name = $('name').value.trim();
    if (!/^[A-Z0-9]{4}$/.test(room)) { $('joinMsg').textContent = '방 코드 4글자를 넣어 주세요.'; return; }
    localStorage.setItem('bowl.room', room);
    localStorage.setItem('bowl.name', name);
    $('join').classList.add('hidden');
    $('pad').classList.remove('hidden');
    $('roomLabel').textContent = room;
    $('nameLabel').textContent = name || '…';
    net = new Net({ role: 'controller', room, name, onStatus: setConn, onMessage });
    net.connect();
    keepAwake();
  }
  $('joinBtn').addEventListener('click', join);
  // QR로 왔고 이름을 전에 넣었으면 바로 들어간다(센서 권한이 필요 없어서 탭 없이 가능)
  if (params.get('room') && $('name').value) join();

  // ---------- 방향키 ----------
  const dpad = $('dpad');
  const arrows = { up: dpad.querySelector('.up'), down: dpad.querySelector('.down'), left: dpad.querySelector('.left'), right: dpad.querySelector('.right') };
  const touches = new Map(); // pointerId -> {x,y}
  let stick = { x: 0, y: 0 }, keyStick = { x: 0, y: 0 };

  function dirFrom(e) {
    const r = dpad.getBoundingClientRect();
    const dx = (e.clientX - (r.left + r.width / 2)) / (r.width / 2);
    const dy = (e.clientY - (r.top + r.height / 2)) / (r.height / 2);
    if (Math.hypot(dx, dy) < 0.18) return { x: 0, y: 0 };
    // 8방향으로 맞춘다(대각선 포함)
    const a = Math.round(Math.atan2(-dy, dx) / (Math.PI / 4)) * (Math.PI / 4);
    return { x: Math.round(Math.cos(a) * 1000) / 1000, y: Math.round(Math.sin(a) * 1000) / 1000 };
  }
  function updateStick() {
    let x = keyStick.x, y = keyStick.y;
    for (const d of touches.values()) { x = d.x; y = d.y; }
    const m = Math.hypot(x, y);
    if (m > 1) { x /= m; y /= m; }
    const changed = x !== stick.x || y !== stick.y;
    stick = { x, y };
    arrows.up.classList.toggle('on', y > 0.3); arrows.down.classList.toggle('on', y < -0.3);
    arrows.right.classList.toggle('on', x > 0.3); arrows.left.classList.toggle('on', x < -0.3);
    if (changed) { sendPad(); if (m > 0) buzz(8); }
  }
  dpad.addEventListener('pointerdown', (e) => { e.preventDefault(); try { dpad.setPointerCapture(e.pointerId); } catch {} touches.set(e.pointerId, dirFrom(e)); updateStick(); });
  dpad.addEventListener('pointermove', (e) => { if (!touches.has(e.pointerId)) return; touches.set(e.pointerId, dirFrom(e)); updateStick(); });
  const lift = (e) => { touches.delete(e.pointerId); updateStick(); };
  dpad.addEventListener('pointerup', lift);
  dpad.addEventListener('pointercancel', lift);

  let lastSent = 0;
  function sendPad() { if (net && net.send({ type: 'pad', x: stick.x, y: stick.y })) lastSent = performance.now(); }
  setInterval(() => { if (performance.now() - lastSent > 300) sendPad(); }, 150);

  // ---------- 버튼 ----------
  function bindBtn(el, b) {
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      el.classList.add('down');
      buzz(15);
      net && net.send({ type: 'button', b });
    });
    const up = () => el.classList.remove('down');
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('pointerleave', up);
    el.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  bindBtn($('btnA'), 'A');
  bindBtn($('btnB'), 'B');

  // PC로 테스트할 때: 방향키/WASD + J(A), K(B)
  const keys = new Set();
  const KEYDIR = { ArrowUp: [0, 1], KeyW: [0, 1], ArrowDown: [0, -1], KeyS: [0, -1], ArrowLeft: [-1, 0], KeyA: [-1, 0], ArrowRight: [1, 0], KeyD: [1, 0] };
  function keyUpdate() {
    let x = 0, y = 0;
    for (const k of keys) { const d = KEYDIR[k]; if (d) { x += d[0]; y += d[1]; } }
    keyStick = { x: Math.sign(x), y: Math.sign(y) };
    updateStick();
  }
  addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT' || e.repeat) return;
    if (KEYDIR[e.code]) { keys.add(e.code); keyUpdate(); e.preventDefault(); }
    if (e.code === 'KeyJ' || e.code === 'Space') net && net.send({ type: 'button', b: 'A' });
    if (e.code === 'KeyK') net && net.send({ type: 'button', b: 'B' });
  });
  addEventListener('keyup', (e) => { if (keys.delete(e.code)) keyUpdate(); });

  $('startBtn').addEventListener('click', () => net && net.send({ type: 'start' }));
  $('fullBtn').addEventListener('click', async () => {
    try {
      if (!document.fullscreenElement) { await document.documentElement.requestFullscreen(); await screen.orientation.lock('landscape').catch(() => {}); }
      else await document.exitFullscreen();
    } catch {}
  });

  // ---------- 서버 ----------
  function onMessage(msg) {
    if (msg.type === 'welcome') {
      myId = msg.id;
      $('nameLabel').textContent = msg.name;
      if (msg.game) onGame(msg.game);
    } else if (msg.type === 'game') onGame(msg.game);
    else if (msg.type === 'fx') onFx(msg);
    else if (msg.type === 'error') {
      $('prompt').textContent = '❌ ' + msg.message;
      if (msg.code === 'no-room') { net.close(); setConn('closed'); }
    }
  }
  const COLORS = ['#f97316', '#22d3ee', '#a3e635', '#f472b6', '#facc15', '#818cf8', '#34d399', '#fb7185', '#e879f9', '#38bdf8', '#fbbf24', '#4ade80'];
  function onGame(g) {
    game = g;
    const idx = g.players.findIndex((p) => p.id === myId);
    const me = g.players[idx];
    if (!me) return;
    $('myColor').style.background = COLORS[idx % COLORS.length];
    $('score').textContent = `${me.score}점${me.place ? ` · ${me.place}등` : ''}`;
    const p = g.phase === 'countdown' ? `시작까지 ${Math.max(1, Math.ceil((g.countdownTo - g.now) / 1000))}초…` : me.prompt;
    if ($('prompt').textContent !== p) $('prompt').textContent = p;
    const hot = !!me.hot && g.phase === 'play';
    $('prompt').classList.toggle('hot', hot);
    if (hot && !wasHot) buzz([40, 30, 40]);
    wasHot = hot;
    $('startBtn').classList.toggle('hidden', !(g.phase === 'lobby' || g.phase === 'result'));
    $('startBtn').textContent = g.phase === 'result' ? '▶ 한 판 더' : '▶ 시작';
    $('cool').style.height = `${Math.min(100, ((me.dashIn || 0) / 1800) * 100)}%`;
  }
  function onFx(m) {
    if (m.player !== myId) return;
    if (m.fx === 'eat') buzz(m.pts >= 3 ? [30, 20, 60] : 25);
    if (m.fx === 'caught') buzz([250, 80, 250]);
    if (m.fx === 'bark') buzz([60, 40, 60, 40, 60]);
    if (m.fx === 'spill') buzz(80);
  }

  function setConn(s) {
    const el = $('conn');
    el.textContent = s === 'open' ? '연결됨' : s === 'connecting' ? '연결 중' : '끊김';
    el.className = `dot ${s}`;
  }
  async function keepAwake() {
    const lock = async () => { try { if ('wakeLock' in navigator) await navigator.wakeLock.request('screen'); } catch {} };
    lock();
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') lock(); });
  }
  window.__pad = { get game() { return game; } };
})();
