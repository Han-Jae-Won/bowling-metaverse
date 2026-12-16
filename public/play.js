/* 파티 게임 공용 휴대폰 컨트롤러: 휘두름/흔들기 감지 → 서버로. 무엇을 할지는 서버가 정해 준다(prompt). */
(function () {
  const $ = (id) => document.getElementById(id);
  const params = new URLSearchParams(location.search);
  $('room').value = (params.get('room') || localStorage.getItem('bowl.room') || '').toUpperCase();
  $('name').value = localStorage.getItem('bowl.name') || '';

  const HOWTO = {
    batting: '게임 화면에서 투수가 던진 공이 홈플레이트에 올 때 폰을 야구 배트처럼 휘둘러요. 방향은 상관없고 타이밍만 봐요. 일찍 치면 왼쪽, 늦게 치면 오른쪽으로 날아가요.',
    punch: '"지금!"이 뜨면 폰을 꽉 쥐고 앞으로 힘껏 펀치! 2.5초 안에 가장 센 한 방이 점수예요. (폰을 놓치지 않게 조심!)',
    race: '시작하면 폰을 위아래로 마구 흔들어요. 한 번 흔들 때마다 한 걸음, 100m 먼저 들어오면 1등.',
    tug: '청팀·홍팀으로 나뉘어요. 폰을 마구 흔들수록 줄을 세게 당겨요. 팀 인원이 달라도 공평하게 계산해요.',
    fishing: '휘둘러서 찌를 던지고 가만히 기다려요. 폰이 떨리며 "입질!"이 뜨면 바로 확 당기고, 그다음 마구 흔들어 줄을 감아요.',
  };
  const TITLE = { batting: '⚾ 야구 타격', punch: '🥊 펀치 파워', race: '🏃 흔들어 달리기', tug: '🪢 줄다리기', fishing: '🎣 낚시' };

  const saved = JSON.parse(localStorage.getItem('party.settings') || '{}');
  const motion = new MotionDetector({ sensitivity: Number(saved.sens) || 1 });
  let timingOffset = Number(saved.timing) || 0;
  let net = null, myId = null, kind = null, game = null, wasHot = false, sensorSeen = 0;

  // ---------- 입장 ----------
  $('joinBtn').addEventListener('click', async () => {
    const room = $('room').value.trim().toUpperCase();
    const name = $('name').value.trim();
    if (!/^[A-Z0-9]{4}$/.test(room)) { $('joinMsg').textContent = '방 코드 4글자를 넣어 주세요.'; return; }
    localStorage.setItem('bowl.room', room);
    localStorage.setItem('bowl.name', name);
    await requestSensorPermission();
    startSensors();
    keepAwake();
    $('join').classList.add('hidden');
    $('play').classList.remove('hidden');
    $('roomLabel').textContent = room;
    $('nameLabel').textContent = name || '…';
    net = new Net({ role: 'controller', room, name, onStatus: setConn, onMessage });
    net.connect();
  });

  async function requestSensorPermission() {
    if (!window.isSecureContext) info('⚠️ HTTPS가 아니라서 센서를 못 읽을 수 있어요. 그래도 버튼을 탭해서 할 수 있어요.');
    try {
      if (typeof DeviceMotionEvent !== 'undefined' && typeof DeviceMotionEvent.requestPermission === 'function') {
        const r = await DeviceMotionEvent.requestPermission();
        if (r !== 'granted') info('센서 권한이 거부됐어요. 버튼을 탭해서 할 수 있어요.');
      }
    } catch (e) { info('센서 권한 요청 실패: ' + e.message); }
  }

  function startSensors() {
    window.addEventListener('devicemotion', (e) => {
      const r = e.rotationRate;
      if (!r && !e.accelerationIncludingGravity) return;
      sensorSeen++;
      motion.add({
        t: performance.now(),
        acc: e.acceleration && e.acceleration.x != null ? e.acceleration : null,
        accG: e.accelerationIncludingGravity && e.accelerationIncludingGravity.x != null ? e.accelerationIncludingGravity : null,
        rot: r && r.alpha != null ? r : null,
      });
    });
    setTimeout(() => info(sensorSeen > 5 ? '센서 정상. 휘두르거나 흔들면 아래 막대가 차요.' : '모션 센서를 못 찾았어요. 큰 버튼을 탭해서 할 수 있어요.'), 1200);
    requestAnimationFrame(drawLevel);
  }

  motion.onSwing = (sw) => send(sw, false);

  function send(sw, tap) {
    if (!net) return;
    const at = Math.round(net.toServer(sw.t) + (kind === 'batting' ? timingOffset : 0));
    net.send({ type: 'swing', at, power: sw.power, acc: sw.acc, rot: sw.rot, tap });
    flash();
  }

  // 탭으로도 할 수 있게(센서 없는 폰, 손목이 불편한 사람)
  $('pad').addEventListener('pointerdown', (e) => {
    e.preventDefault();
    send({ t: performance.now(), power: 1.2, acc: 0, rot: 0 }, true);
  });
  $('pad').addEventListener('contextmenu', (e) => e.preventDefault());

  $('startBtn').addEventListener('click', () => net && net.send({ type: 'start' }));

  async function keepAwake() {
    const lock = async () => { try { if ('wakeLock' in navigator) await navigator.wakeLock.request('screen'); } catch {} };
    lock();
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') lock(); });
  }

  // ---------- 서버 메시지 ----------
  function onMessage(msg) {
    if (msg.type === 'welcome') {
      myId = msg.id;
      $('nameLabel').textContent = msg.name;
      if (msg.kind === 'bowling') { location.replace(`controller.html?room=${msg.room}`); return; }
      setKind(msg.kind);
      if (msg.game) onGame(msg.game);
    } else if (msg.type === 'game') {
      onGame(msg.game);
    } else if (msg.type === 'fx') {
      onFx(msg);
    } else if (msg.type === 'error') {
      if (msg.code === 'no-room') { net.close(); setConn('closed'); }
      $('prompt').textContent = '❌ ' + msg.message;
    }
  }

  function setKind(k) {
    kind = k;
    document.body.dataset.kind = k;
    $('gameTitle').textContent = TITLE[k] || k;
    document.title = `${TITLE[k] || ''} 컨트롤러`;
    $('howto').textContent = HOWTO[k] || '';
  }

  function onGame(g) {
    game = g;
    const me = g.players.find((p) => p.id === myId);
    if (!me) return;
    const hot = !!me.hot && g.phase === 'play';
    $('prompt').textContent = g.phase === 'countdown' ? `시작까지 ${Math.max(1, Math.ceil((g.countdownTo - g.now) / 1000))}초…` : me.prompt;
    $('prompt').classList.toggle('hot', hot);
    $('pad').classList.toggle('wait', !!me.wait || g.phase === 'countdown');
    if (hot && !wasHot && navigator.vibrate) navigator.vibrate([90, 50, 90]);
    wasHot = hot;
    $('myScore').innerHTML = `${me.place ? `${me.place}등 · ` : ''}<b>${esc(me.scoreText)}</b>`;
    $('startBtn').classList.toggle('hidden', !(g.phase === 'lobby' || g.phase === 'result'));
    $('startBtn').textContent = g.phase === 'result' ? '▶ 한 판 더' : '▶ 시작';
  }

  function onFx(m) {
    if (m.player !== myId) return;
    if (m.fx === 'bite' && navigator.vibrate) navigator.vibrate([200, 60, 200]);
    if (m.fx === 'catch' && navigator.vibrate) navigator.vibrate([60, 40, 60, 40, 160]);
    if (m.fx === 'bat') {
      const t = m.dt == null ? '' : Math.abs(m.dt) <= 45 ? ' (딱 맞았어요!)' : m.dt < 0 ? ` (${(-m.dt / 1000).toFixed(2)}초 빨랐어요)` : ` (${(m.dt / 1000).toFixed(2)}초 늦었어요)`;
      $('prompt').textContent = `${m.label}${t}`;
      if (m.code === 'HR' && navigator.vibrate) navigator.vibrate([80, 40, 80, 40, 300]);
    }
  }

  // ---------- 화면 ----------
  function drawLevel() {
    $('level').style.width = `${Math.min(100, motion.level * 60)}%`;
    requestAnimationFrame(drawLevel);
  }
  function flash() {
    const p = $('pad');
    p.classList.add('held');
    clearTimeout(flash.t);
    flash.t = setTimeout(() => p.classList.remove('held'), 120);
  }
  function setConn(s) {
    const el = $('conn');
    el.textContent = s === 'open' ? '연결됨' : s === 'connecting' ? '연결 중' : '끊김';
    el.className = `dot ${s}`;
  }
  function info(t) { $('sensorInfo').textContent = t; }
  function esc(s) { return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

  // ---------- 설정 ----------
  $('sSens').value = String(Number(saved.sens) || 1);
  $('sTiming').value = timingOffset;
  const out = $('sTiming').parentElement.querySelector('output');
  const save = () => {
    motion.opts.sensitivity = Number($('sSens').value);
    timingOffset = Number($('sTiming').value);
    out.textContent = (timingOffset > 0 ? '+' : '') + timingOffset;
    localStorage.setItem('party.settings', JSON.stringify({ sens: motion.opts.sensitivity, timing: timingOffset }));
  };
  $('sSens').addEventListener('change', save);
  $('sTiming').addEventListener('input', save);
  out.textContent = timingOffset;

  // 디버그/테스트용
  window.__play = { motion, get net() { return net; }, get game() { return game; }, send };
})();
