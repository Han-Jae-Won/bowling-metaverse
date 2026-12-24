/* 휴대폰 게임패드: 8방향 방향키 / 360도 아날로그 조이스틱 선택 + A/B 버튼 */
(function () {
  const $ = (id) => document.getElementById(id);
  const params = new URLSearchParams(location.search);
  $('room').value = (params.get('room') || localStorage.getItem('bowl.room') || '').toUpperCase();
  $('name').value = localStorage.getItem('bowl.name') || '';

  let net = null, myId = null, game = null, wasHot = false, wakeLock = null;
  const buzz = (ms) => { if (navigator.vibrate) navigator.vibrate(ms); };
  const handUi = createHandUI({ root: $('hand'), partyRoot: $('party'), controls: document.querySelector('.controls'), send: (m) => net && net.send(m), buzz });
  let myName = '';
  let padCtx = null;
  function tapSfx(freq = 560, dur = 0.045) {
    if (localStorage.getItem('sound.on') === '0') return;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!padCtx) padCtx = new AC();
      if (padCtx.state === 'suspended') padCtx.resume();
      const t = padCtx.currentTime;
      const osc = padCtx.createOscillator();
      const g = padCtx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      osc.frequency.exponentialRampToValueAtTime(freq * 1.45, t + dur);
      g.gain.setValueAtTime(0.08, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      osc.connect(g); g.connect(padCtx.destination);
      osc.start(t); osc.stop(t + dur + 0.01);
    } catch {}
  }

  // ---------- 조작 방식 (8방향 D-pad / 360° 아날로그 / 키보드) ----------
  const MODES = ['dpad', 'analog', 'keyboard'];
  const MODE_LABEL = { dpad: '✚ 8방향', analog: '◎ 360°', keyboard: '⌨️ 키보드' };
  const paramMode = params.get('stick');
  const savedMode = localStorage.getItem('bowl.stickMode');
  let stickMode = MODES.includes(paramMode) ? paramMode : MODES.includes(savedMode) ? savedMode : 'dpad';

  const dpad = $('dpad');
  const analog = $('analog');
  const kbPad = $('kbPad');
  const knob = $('knob');
  const modeBtn = $('modeBtn');
  const segBtns = [...document.querySelectorAll('.seg-btn[data-mode]')];
  const arrows = { up: dpad.querySelector('.up'), down: dpad.querySelector('.down'), left: dpad.querySelector('.left'), right: dpad.querySelector('.right') };
  const kbCaps = {
    up: kbPad.querySelector('[data-dir="up"]'), down: kbPad.querySelector('[data-dir="down"]'),
    left: kbPad.querySelector('[data-dir="left"]'), right: kbPad.querySelector('[data-dir="right"]'),
  };
  const touches = new Map(); // pointerId -> {x,y}
  let stick = { x: 0, y: 0 }, keyStick = { x: 0, y: 0 };
  let lastSent = 0, sendTimer = null;

  function applyStickMode(mode) {
    stickMode = MODES.includes(mode) ? mode : 'dpad';
    localStorage.setItem('bowl.stickMode', stickMode);
    touches.clear();
    dpad.classList.toggle('hidden', stickMode !== 'dpad');
    analog.classList.toggle('hidden', stickMode !== 'analog');
    kbPad.classList.toggle('hidden', stickMode !== 'keyboard');
    modeBtn.textContent = MODE_LABEL[stickMode];
    for (const b of segBtns) {
      const active = b.dataset.mode === stickMode;
      b.classList.toggle('active', active);
      b.setAttribute('aria-checked', String(active));
    }
    updateStick(true);
  }
  for (const b of segBtns) b.addEventListener('click', () => applyStickMode(b.dataset.mode));
  modeBtn.addEventListener('click', () => {
    buzz(10);
    applyStickMode(MODES[(MODES.indexOf(stickMode) + 1) % MODES.length]);
  });

  // ---------- 열린 게임방 목록 ----------
  function escHtml(s) { return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
  function loadRooms() {
    if (!$('join') || $('join').classList.contains('hidden')) return;
    fetch('/api/rooms')
      .then((r) => r.json())
      .then(({ rooms }) => {
        const box = $('roomList');
        if (!rooms || !rooms.length) {
          box.innerHTML = '<span class="rl-empty">열린 방이 아직 없어요. PC에서 게임 화면을 먼저 열어 주세요.</span>';
          return;
        }
        box.innerHTML = rooms.map((r) => {
          const st = r.phase === 'lobby' ? '대기중' : r.phase === 'play' ? '진행중' : '결과';
          return `<button type="button" class="rl-row" data-room="${escHtml(r.code)}"><b>${escHtml(r.code)}</b><span>${escHtml(r.title || r.kind)}</span><span class="rl-meta">${st} · ${r.players}/${r.maxPlayers}명</span></button>`;
        }).join('');
        box.querySelectorAll('.rl-row').forEach((btn) => {
          btn.onclick = () => { $('room').value = btn.dataset.room; join(); };
        });
      })
      .catch(() => { $('roomList').innerHTML = '<span class="rl-empty">방 목록을 불러오지 못했어요.</span>'; });
  }
  $('refreshRooms').addEventListener('click', loadRooms);
  loadRooms();
  setInterval(loadRooms, 4000);

  function join() {
    const room = $('room').value.trim().toUpperCase();
    const name = $('name').value.trim();
    if (!/^[A-Z0-9]{4}$/.test(room)) { $('joinMsg').textContent = '방 코드 4글자를 넣어 주세요.'; return; }
    $('joinMsg').textContent = '';
    localStorage.setItem('bowl.room', room);
    localStorage.setItem('bowl.name', name);
    $('join').classList.add('hidden');
    $('pad').classList.remove('hidden');
    $('roomLabel').textContent = room;
    $('nameLabel').textContent = name || '…';
    $('score').textContent = '0점';
    $('prompt').textContent = '연결 중…';
    $('prompt').classList.remove('hot');
    $('startBtn').classList.add('hidden');
    $('coolA').style.height = '0%';
    $('coolB').style.height = '0%';
    if (net) net.close();
    net = new Net({ role: 'controller', room, name, onStatus: setConn, onMessage });
    net.connect();
    keepAwake();
  }
  $('joinBtn').addEventListener('click', join);

  // 페이지 내 나가기 확인 모달 (모바일 WebView/QR 브라우저에서 window.confirm이 막히는 문제 방지)
  const leaveModal = document.createElement('div');
  leaveModal.className = 'leave-modal hidden';
  leaveModal.innerHTML = `<div class="box"><h3>게임에서 나갈까요?</h3><p>진행 중인 게임에서 퇴장하고 방 목록으로 돌아가요.</p><div class="acts"><button type="button" class="cancel">계속 하기</button><button type="button" class="ok">나가기</button></div></div>`;
  document.body.appendChild(leaveModal);
  leaveModal.querySelector('.cancel').addEventListener('click', () => leaveModal.classList.add('hidden'));
  leaveModal.querySelector('.ok').addEventListener('click', () => {
    leaveModal.classList.add('hidden');
    performLeave('게임에서 나왔어요.');
  });

  async function performLeave(reason = '게임에서 나왔어요.') {
    clearTimeout(sendTimer);
    sendTimer = null;
    touches.clear();
    keys.clear();
    keyStick = { x: 0, y: 0 };
    stick = { x: 0, y: 0 };
    paintStick();
    const curNet = net;
    net = null;
    myId = null;
    game = null;
    wasHot = false;
    handUi.reset();
    releaseAwake();
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    if (location.search.includes('room=')) {
      const u = new URL(location.href);
      u.searchParams.delete('room');
      history.replaceState(null, '', u);
    }
    if (curNet) await curNet.leaveAndClose(250);
    $('pad').classList.add('hidden');
    $('join').classList.remove('hidden');
    $('joinMsg').textContent = reason;
    loadRooms();
  }

  function leaveGame(reason = '게임에서 나왔어요.', force = false) {
    const inPlay = game && (game.phase === 'play' || game.phase === 'countdown');
    const isConnected = net && net.ws && net.ws.readyState === 1;
    if (!force && inPlay && isConnected) {
      leaveModal.classList.remove('hidden');
      return;
    }
    performLeave(reason);
  }
  $('leaveBtn').addEventListener('click', () => leaveGame());
  addEventListener('pagehide', () => {
    if (net) { net.send({ type: 'leave' }); net.close(); net = null; }
  });

  // ---------- 방향키 / 조이스틱 계산 ----------
  function dpadDir(e, r) {
    const dx = (e.clientX - (r.left + r.width / 2)) / (r.width / 2);
    const dy = (e.clientY - (r.top + r.height / 2)) / (r.height / 2);
    if (Math.hypot(dx, dy) < 0.12) return { x: 0, y: 0 };
    // 8방향으로 맞춘다(대각선 포함)
    const a = Math.round(Math.atan2(-dy, dx) / (Math.PI / 4)) * (Math.PI / 4);
    return { x: Math.round(Math.cos(a) * 1000) / 1000, y: Math.round(Math.sin(a) * 1000) / 1000 };
  }

  function analogDir(e, r) {
    const radius = Math.max(1, r.width * 0.42);
    const dx = (e.clientX - (r.left + r.width / 2)) / radius;
    const dy = -(e.clientY - (r.top + r.height / 2)) / radius; // y+가 위
    const raw = Math.hypot(dx, dy);
    const dead = 0.08;
    if (raw < dead) return { x: 0, y: 0 };
    const mag = Math.min(1, (raw - dead) / (1 - dead));
    const x = (dx / raw) * mag;
    const y = (dy / raw) * mag;
    return { x: Math.round(x * 1000) / 1000, y: Math.round(y * 1000) / 1000 };
  }

  function paintStick() {
    if (stickMode === 'dpad') {
      arrows.up.classList.toggle('on', stick.y > 0.3);
      arrows.down.classList.toggle('on', stick.y < -0.3);
      arrows.right.classList.toggle('on', stick.x > 0.3);
      arrows.left.classList.toggle('on', stick.x < -0.3);
    } else if (stickMode === 'keyboard') {
      kbCaps.up.classList.toggle('on', stick.y > 0.3);
      kbCaps.down.classList.toggle('on', stick.y < -0.3);
      kbCaps.right.classList.toggle('on', stick.x > 0.3);
      kbCaps.left.classList.toggle('on', stick.x < -0.3);
    } else {
      const maxTravel = (analog.clientWidth || 180) * 0.29;
      knob.style.transform = `translate3d(${stick.x * maxTravel}px, ${-stick.y * maxTravel}px, 0)`;
      analog.classList.toggle('active', touches.size > 0 || Math.hypot(stick.x, stick.y) > 0.01);
    }
  }

  function sendPad() {
    clearTimeout(sendTimer);
    sendTimer = null;
    if (net && net.send({ type: 'pad', x: stick.x, y: stick.y })) lastSent = performance.now();
  }

  function schedulePad(immediate) {
    const now = performance.now();
    if (immediate || stickMode === 'dpad' || now - lastSent >= 16) {
      sendPad();
    } else if (!sendTimer) {
      sendTimer = setTimeout(sendPad, 16 - (now - lastSent));
    }
  }

  function updateStick(forceImmediate = false) {
    let x = keyStick.x, y = keyStick.y;
    for (const d of touches.values()) { x = d.x; y = d.y; }
    const m = Math.hypot(x, y);
    if (m > 1) { x /= m; y /= m; }
    x = Math.round(x * 1000) / 1000;
    y = Math.round(y * 1000) / 1000;
    const prevM = Math.hypot(stick.x, stick.y);
    const changed = x !== stick.x || y !== stick.y;
    stick = { x, y };
    paintStick();
    if (changed || forceImmediate) {
      const edge = (prevM === 0 && m > 0) || (prevM > 0 && m === 0);
      schedulePad(forceImmediate || edge);
      if (stickMode === 'dpad' && changed && m > 0) buzz(8);
      else if (stickMode === 'analog' && prevM === 0 && m > 0) buzz(10);
    }
  }

  function bindStick(el, readDir) {
    let cachedRect = null;
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      try { el.setPointerCapture(e.pointerId); } catch {}
      cachedRect = el.getBoundingClientRect();
      touches.set(e.pointerId, readDir(e, cachedRect));
      updateStick(true);
    });
    el.addEventListener('pointermove', (e) => {
      if (!touches.has(e.pointerId)) return;
      touches.set(e.pointerId, readDir(e, cachedRect || el.getBoundingClientRect()));
      updateStick();
    });
    const lift = (e) => {
      if (!touches.delete(e.pointerId)) return;
      if (!touches.size) cachedRect = null;
      updateStick(true);
    };
    el.addEventListener('pointerup', lift);
    el.addEventListener('pointercancel', lift);
    el.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  bindStick(dpad, dpadDir);
  bindStick(analog, analogDir);
  // 누르고 있는 동안은 0.1초마다 다시 보내 커서 게임의 '꾹 누르면 연속 이동'이 끊기지 않게 한다(뗀 상태는 0.3초마다 확인용)
  setInterval(() => {
    const held = stick.x !== 0 || stick.y !== 0;
    if (performance.now() - lastSent > (held ? 100 : 300)) sendPad();
  }, 50);

  applyStickMode(stickMode);
  // QR로 왔고 이름을 전에 넣었으면 바로 들어간다(센서 권한이 필요 없어서 탭 없이 가능)
  if (params.get('room') && $('name').value) join();

  // ---------- 버튼 ----------
  function bindBtn(el, b) {
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      el.classList.add('down');
      el.classList.remove('pulse');
      void el.offsetWidth;
      el.classList.add('pulse');
      net && net.send({ type: 'button', b });
      buzz(12);
      tapSfx(b === 'A' ? 620 : 480);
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
    updateStick(true);
  }
  addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT' || e.repeat) return;
    if (KEYDIR[e.code]) { keys.add(e.code); keyUpdate(); e.preventDefault(); }
    if (e.code === 'KeyJ' || e.code === 'Space' || e.code === 'Enter') {
      $('btnA').classList.add('down');
      net && net.send({ type: 'button', b: 'A' });
    }
    if (e.code === 'KeyK' || e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
      $('btnB').classList.add('down');
      net && net.send({ type: 'button', b: 'B' });
    }
  });
  addEventListener('keyup', (e) => {
    if (keys.delete(e.code)) keyUpdate();
    if (e.code === 'KeyJ' || e.code === 'Space' || e.code === 'Enter') $('btnA').classList.remove('down');
    if (e.code === 'KeyK' || e.code === 'ShiftLeft' || e.code === 'ShiftRight') $('btnB').classList.remove('down');
  });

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
      myName = msg.name;
      $('nameLabel').textContent = msg.name;
      if (msg.game) onGame(msg.game);
    } else if (msg.type === 'game') onGame(msg.game);
    else if (msg.type === 'private') { handUi.setPrivate(msg.data); if (game) onGame(game); }
    else if (msg.type === 'party') { handUi.setParty(msg.party, myName); if (game) onGame(game); }
    else if (msg.type === 'rewards') {
      const rw = msg.rewards && msg.rewards[myId];
      if (rw) {
        $('prompt').textContent = `${rw.leveledUp ? `🎉 LEVEL UP Lv.${rw.level}! ` : ''}+${rw.gainXp}XP +${rw.gainCoins}🪙 (${rw.tier.icon}${rw.rating} ${rw.ratingDelta >= 0 ? '+' : ''}${rw.ratingDelta})`;
        buzz(rw.leveledUp ? [50, 30, 50, 30, 120] : [35, 25, 65]);
        tapSfx(rw.leveledUp ? 880 : 660, 0.12);
      }
    }
    else if (msg.type === 'room') {
      if (msg.viewers === 0) $('prompt').textContent = '📺 게임 화면이 닫혔어요 (나가기 버튼으로 퇴장)';
    } else if (msg.type === 'fx') onFx(msg);
    else if (msg.type === 'error') {
      if (msg.code === 'room-closed') {
        performLeave(msg.message || '방장이 게임방을 닫았어요.');
        return;
      }
      $('prompt').textContent = '❌ ' + msg.message;
      if (msg.code === 'no-room' && net) { net.close(); setConn('closed'); }
    }
  }
  const COLORS = ['#f97316', '#22d3ee', '#a3e635', '#f472b6', '#facc15', '#818cf8', '#34d399', '#fb7185', '#e879f9', '#38bdf8', '#fbbf24', '#4ade80'];
  function onGame(g) {
    game = g;
    if (g.buttons) {
      const aText = g.buttons.A || 'A', bText = g.buttons.B || 'B';
      if ($('labelA').textContent !== aText) { $('labelA').textContent = aText; $('btnA').setAttribute('aria-label', `A ${aText}`); }
      if ($('labelB').textContent !== bText) { $('labelB').textContent = bText; $('btnB').setAttribute('aria-label', `B ${bText}`); }
    }
    const idx = g.players.findIndex((p) => p.id === myId);
    const me = g.players[idx];
    if (!me) return;
    handUi.setGame(g, myName);
    const priv = handUi.private, party = handUi.party;
    $('myColor').style.background = (me.cosmetics && me.cosmetics.color) || COLORS[idx % COLORS.length];
    const scoreText = me.scoreText || `${me.score}점`;
    const lvTag = me.level ? `${me.tier ? me.tier.icon : ''}Lv.${me.level} · ` : '';
    $('score').textContent = `${lvTag}${scoreText}${me.place ? ` · ${me.place}등` : ''}`;
    const p = g.phase === 'countdown' ? `시작까지 ${Math.max(1, Math.ceil((g.countdownTo - g.now) / 1000))}초…` : (priv && priv.prompt) || (priv && priv.hand && g.phase === 'play' && priv.myTurn ? '내 차례예요' : null) || (party && party.stage === 'game' && g.phase === 'lobby' ? '곧 시작해요. 큰 화면에서 규칙을 봐요' : me.prompt);
    if ($('prompt').textContent !== p) $('prompt').textContent = p;
    const hot = !!me.hot && g.phase === 'play';
    $('prompt').classList.toggle('hot', hot);
    if (hot && !wasHot) buzz([40, 30, 40]);
    wasHot = hot;
    $('startBtn').classList.toggle('hidden', !(g.phase === 'lobby' || g.phase === 'result'));
    const humans = g.players.filter((p) => p.connected && !p.bot).length;
    $('startBtn').textContent = party && party.stage === 'game' ? '▶ 바로 시작' : party && g.phase === 'result' ? '▶ 합산 순위' : g.phase === 'result' ? '▶ 한 판 더' : humans === 1 ? '▶ NPC와 시작' : '▶ 시작';
    const coolA = me.coolA != null ? me.coolA : ((me.dashIn || 0) / 1800);
    const coolB = priv && priv.coolB != null ? priv.coolB : me.coolB != null ? me.coolB : 0;
    $('coolA').style.height = `${Math.max(0, Math.min(100, coolA * 100))}%`;
    $('coolB').style.height = `${Math.max(0, Math.min(100, coolB * 100))}%`;
  }
  function onFx(m) {
    if (m.fx === 'story') { buzz([30, 35, 50]); return; }
    if (m.fx === 'chapterClear') { buzz([40, 30, 40, 30, 90]); return; }
    const isMe = m.player === myId;
    const isByMe = m.by === myId && !isMe;
    if (!isMe && !isByMe) return;
    if (isMe) {
      if (m.fx === 'eat' || m.fx === 'collect' || m.fx === 'harvest' || m.fx === 'serve' || m.fx === 'deliver' || m.fx === 'catch') buzz((m.pts >= 3 || m.grow >= 3) ? [30, 20, 60] : 25);
      else if (m.fx === 'perfect' || m.fx === 'lap' || m.fx === 'bite' || m.fx === 'strike' || m.fx === 'bullseye' || m.fx === 'potWin' || m.fx === 'mahjongWin') buzz([40, 25, 40, 25, 80]);
      else if (m.fx === 'spare' || m.fx === 'triple' || m.fx === 'riichi') buzz([35, 25, 60]);
      else if (m.fx === 'good' || m.fx === 'kick' || m.fx === 'putt' || m.fx === 'flip' || m.fx === 'clash' || m.fx === 'spray' || m.fx === 'build' || m.fx === 'playCard' || m.fx === 'chip' || m.fx === 'dartHit' || m.fx === 'discard') buzz(22);
      else if (m.fx === 'boost' || m.fx === 'multiball') buzz([25, 20, 45]);
      else if (m.fx === 'bombPass') buzz([80, 40, 80]);
      else if (m.fx === 'caught') buzz([250, 80, 250]);
      else if (m.fx === 'bark') buzz([60, 40, 60, 40, 60]);
      else if (m.fx === 'spill') buzz(80);
      else if (m.fx === 'fire' || m.fx === 'shoot') buzz(20);
      else if (m.fx === 'slash' || m.fx === 'smoke') buzz(24);
      else if (m.fx === 'dash') buzz([20, 25, 25]);
      else if (m.fx === 'blast') buzz([45, 30, 70]);
      else if (m.fx === 'mine') buzz([20, 30, 20]);
      else if (m.fx === 'hit' || m.fx === 'hurt') buzz([90, 40, 90]);
      else if (m.fx === 'kill' || m.fx === 'die' || m.fx === 'playerDown') buzz([220, 60, 220]);
      else if (m.fx === 'repair') buzz([30, 30, 50]);
      else if (m.fx === 'spawn') buzz([25, 35, 25]);
      else if (m.fx === 'spit') buzz(25);
      else if (m.fx === 'sprint') buzz(15);
      else if (m.fx === 'stun') buzz([140, 50, 140]);
      else if (m.fx === 'flick' || m.fx === 'jump' || m.fx === 'stomp') buzz(25);
      else if (m.fx === 'toss') buzz([25, 40, 25, 40, 35]);
      else if (m.fx === 'capture' || m.fx === 'goal') buzz([40, 30, 80]);
      else if (m.fx === 'stack') buzz([25, 25, 40]);
      else if (m.fx === 'fall' || m.fx === 'splash') buzz([160, 60, 160]);
    } else if (isByMe) {
      if (m.fx === 'hit' || m.fx === 'stun') buzz(35);
      else if (m.fx === 'kill' || m.fx === 'die' || m.fx === 'fall' || m.fx === 'splash' || m.fx === 'enemyDie') buzz([40, 30, 90]);
    }
  }

  function setConn(s) {
    const el = $('conn');
    el.textContent = s === 'open' ? '연결됨' : s === 'connecting' ? '연결 중' : '끊김';
    el.className = `dot ${s}`;
  }
  let wakeListening = false;
  async function requestWakeLock() {
    try { if ('wakeLock' in navigator && !wakeLock && net) wakeLock = await navigator.wakeLock.request('screen'); } catch {}
  }
  function keepAwake() {
    requestWakeLock();
    if (!wakeListening) {
      wakeListening = true;
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') requestWakeLock(); });
    }
  }
  function releaseAwake() {
    if (wakeLock) { wakeLock.release().catch(() => {}); wakeLock = null; }
  }
  window.__pad = { get game() { return game; }, get mode() { return stickMode; }, setMode: applyStickMode, leave: leaveGame };
})();
