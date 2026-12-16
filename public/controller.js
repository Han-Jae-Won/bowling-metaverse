/* 휴대폰 컨트롤러: 센서 읽기 → 스윙 인식 → 서버로 전송 */
(function () {
  const $ = (id) => document.getElementById(id);
  const params = new URLSearchParams(location.search);
  $('room').value = (params.get('room') || localStorage.getItem('bowl.room') || '').toUpperCase();
  $('name').value = localStorage.getItem('bowl.name') || '';

  const SETTINGS_KEY = 'bowl.settings';
  const saved = JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}');
  const detector = new SwingDetector(saved);

  let net = null;
  let sensorOk = false;
  let sensorSeen = 0;
  let wakeLock = null;
  let myId = null;
  let game = null;
  let lastSeen = null;
  const myTurn = () => !game || (game.current && game.current.id === myId && !game.pending);

  const REASONS = {
    'too-short': '너무 빨리 뗐어요. 누른 채로 팔을 크게 흔들어 보세요.',
    'too-weak': '스윙이 약해요. 조금 더 세게 흔들어 보세요.',
    'no-sensor-data': '센서 값이 없어요. 아래 테스트 투구를 써 보세요.',
  };

  // ---------- 입장 ----------
  $('joinBtn').addEventListener('click', async () => {
    const room = $('room').value.trim().toUpperCase();
    const name = $('name').value.trim();
    if (!/^[A-Z0-9]{4}$/.test(room)) { $('joinMsg').textContent = '방 코드 4글자를 넣어 주세요.'; return; }
    localStorage.setItem('bowl.room', room);
    localStorage.setItem('bowl.name', name);

    // iOS는 버튼을 누른 순간에만 센서 권한을 물을 수 있다.
    await requestSensorPermission();
    startSensors();
    keepAwake();

    $('join').classList.add('hidden');
    $('play').classList.remove('hidden');
    $('roomLabel').textContent = room;
    $('nameLabel').textContent = name || '…';

    net = new Net({
      role: 'controller', room, name,
      onStatus: (s) => setConn(s),
      onMessage: onMessage,
    });
    net.connect();
  });

  async function requestSensorPermission() {
    if (!window.isSecureContext) {
      info('⚠️ HTTPS가 아니라서 센서를 못 읽을 수 있어요. https:// 주소로 열어 주세요.');
    }
    try {
      if (typeof DeviceMotionEvent !== 'undefined' && typeof DeviceMotionEvent.requestPermission === 'function') {
        const r = await DeviceMotionEvent.requestPermission();
        if (r !== 'granted') info('센서 권한이 거부됐어요. Safari 설정에서 동작 및 방향 접근을 허용해 주세요.');
      }
      if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
        await DeviceOrientationEvent.requestPermission();
      }
    } catch (e) {
      info('센서 권한 요청 실패: ' + e.message);
    }
  }

  // 감도 조정용 원본 센서 기록(최근 4초)
  const raw = { motion: [], orient: [] };
  const r2 = (v) => (v == null ? null : Math.round(v * 100) / 100);
  const v3 = (o) => (o && o.x != null ? [r2(o.x), r2(o.y), r2(o.z)] : null);
  function keepRaw(list, item) {
    list.push(item);
    while (list.length && list[0][0] < item[0] - 4000) list.shift();
  }
  function uploadSwing(result, gripAt, releaseAt) {
    if (!$('sLog').checked || !net || !net.room) return;
    const t0 = gripAt - 1000;
    const log = {
      name: $('nameLabel').textContent, ua: navigator.userAgent, opts: detector.opts, result,
      gripAt: Math.round(gripAt), releaseAt: Math.round(releaseAt),
      motion: raw.motion.filter((m) => m[0] >= t0), orient: raw.orient.filter((m) => m[0] >= t0),
    };
    fetch(`/api/swing-log?room=${encodeURIComponent(net.room)}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(log),
    }).catch(() => {});
  }

  function startSensors() {
    window.addEventListener('devicemotion', (e) => {
      const r = e.rotationRate;
      if (!r && !e.accelerationIncludingGravity) return;
      sensorSeen++;
      const now = performance.now();
      // [t, rotationRate(alpha,beta,gamma), accG(x,y,z), acc(x,y,z)]
      keepRaw(raw.motion, [Math.round(now), r ? [r2(r.alpha), r2(r.beta), r2(r.gamma)] : null, v3(e.accelerationIncludingGravity), v3(e.acceleration)]);
      detector.addSample({
        t: now,
        acc: e.acceleration && e.acceleration.x != null ? e.acceleration : null,
        accG: e.accelerationIncludingGravity && e.accelerationIncludingGravity.x != null ? e.accelerationIncludingGravity : null,
        rot: r && r.alpha != null ? { alpha: r.alpha, beta: r.beta, gamma: r.gamma } : null,
      });
    });

    let lastAimSent = 0;
    window.addEventListener('deviceorientation', (e) => {
      if (e.gamma == null) return;
      keepRaw(raw.orient, [Math.round(performance.now()), r2(e.alpha), r2(e.beta), r2(e.gamma)]);
      detector.addOrientation(e);
      const aim = detector.aim;
      $('aimDot').style.left = `${50 + aim * 45}%`;
      const now = performance.now();
      if (!detector.gripping && now - lastAimSent > 80 && net) {
        lastAimSent = now;
        net.send({ type: 'aim', aim });
      }
    });

    setTimeout(() => {
      sensorOk = sensorSeen > 5;
      if (!sensorOk) {
        info('모션 센서를 찾지 못했어요. "테스트 투구"로 서버 연결을 확인할 수 있어요.');
        $('testBox').open = true;
      } else {
        info(`센서 정상 (${Math.round(sensorSeen)}회/초 정도)`);
      }
    }, 1000);

    requestAnimationFrame(drawMeter);
  }

  async function keepAwake() {
    try { if ('wakeLock' in navigator) wakeLock = await navigator.wakeLock.request('screen'); } catch {}
    document.addEventListener('visibilitychange', async () => {
      if (document.visibilityState === 'visible' && 'wakeLock' in navigator) {
        try { wakeLock = await navigator.wakeLock.request('screen'); } catch {}
      }
    });
  }

  // ---------- 잡기 / 놓기 ----------
  const grip = $('grip');
  grip.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    if (!myTurn()) {
      showResult(game && game.pending ? '⏳ 공이 굴러가는 중이에요' : `⏳ ${game && game.current ? esc(game.current.name) + '님 차례예요' : '차례를 기다려 주세요'}`, true);
      return;
    }
    try { grip.setPointerCapture(e.pointerId); } catch {}
    detector.grip(performance.now());
    grip.classList.add('held');
    $('gripText').innerHTML = '스윙!<br /><b>떼면 던지기</b>';
    net && net.send({ type: 'state', state: 'gripping' });
  });
  const onRelease = (e) => {
    if (!detector.gripping) return;
    e && e.preventDefault();
    const gripAt = detector.gripAt;
    const releaseAt = performance.now();
    const res = detector.release(releaseAt);
    uploadSwing(res, gripAt, releaseAt);
    grip.classList.remove('held');
    $('gripText').innerHTML = '누른 채로<br />팔을 뒤로 → 앞으로 스윙<br /><b>떼면 던지기</b>';
    net && net.send({ type: 'state', state: 'idle' });
    if (res.cancelled) {
      showResult(`❌ ${REASONS[res.reason] || res.reason}`, true);
      return;
    }
    sendThrow(Object.assign(res, { source: 'sensor' }));
  };
  grip.addEventListener('pointerup', onRelease);
  grip.addEventListener('pointercancel', onRelease);
  grip.addEventListener('contextmenu', (e) => e.preventDefault());

  function sendThrow(data) {
    if (!net || !net.send({ type: 'throw', data })) {
      showResult('❌ 서버에 연결돼 있지 않아요', true);
      return;
    }
    if (navigator.vibrate) navigator.vibrate(60);
    showResult(`⏳ 보내는 중… ${data.speed.toFixed(1)} m/s`);
  }

  // ---------- 서버 메시지 ----------
  function onMessage(msg) {
    if (msg.type === 'welcome') {
      // 볼링이 아닌 방(파티 게임)이면 공용 컨트롤러로
      if (msg.kind && msg.kind !== 'bowling') { net.close(); location.replace(`play.html?room=${msg.room}`); return; }
      myId = msg.id;
      $('nameLabel').textContent = msg.name;
      if (msg.game) onGame(msg.game);
    } else if (msg.type === 'game') {
      onGame(msg.game);
    } else if (msg.type === 'throw' && net && msg.player === myId) {
      const d = msg.data;
      showResult(
        `✅ ${msg.n}번째 투구<br>속도 <b>${d.speed.toFixed(1)}</b> m/s · 방향 <b>${fmtSigned(d.angle)}°</b> · 회전 <b>${fmtSigned(d.spin, 0)}</b>°/s` +
        `<br><small>조준 ${fmtSigned(d.aim, 2)} · 스윙 ${d.duration}ms · 왕복 지연 ${net.rtt ?? '-'}ms</small>`
      );
    } else if (msg.type === 'error') {
      showResult(`❌ ${msg.message}`, true);
      if (msg.code === 'no-room') { net.close(); setConn('closed'); }
    }
  }

  function onGame(g) {
    const wasMine = myTurn();
    game = g;
    const me = g.players.find((p) => p.id === myId);
    const score = me ? ` · 내 점수 <b>${me.total}</b>` : '';
    const el = $('turnInfo');
    const mine = g.current && g.current.id === myId;
    el.classList.toggle('mine', !!mine && !g.pending);
    if (g.phase === 'over') {
      const best = g.players.slice().sort((a, b) => b.total - a.total)[0];
      el.innerHTML = `🏁 게임 끝! 1등 ${esc(best.name)} ${best.total}점<small>게임 화면에서 새 게임을 누르면 다시 시작해요${score}</small>`;
    } else if (g.pending) {
      el.innerHTML = `🎳 공이 굴러가는 중…<small>${score.replace(' · ', '')}</small>`;
    } else if (mine) {
      el.innerHTML = `🎳 내 차례! ${g.current.frame}프레임 ${g.current.ball}구<small>남은 핀 ${g.rack.filter(Boolean).length}개${score}</small>`;
    } else if (g.current) {
      el.innerHTML = `${esc(g.current.name)}님 차례예요<small>${g.current.frame}프레임 ${g.current.ball}구${score}</small>`;
    } else {
      el.innerHTML = '차례를 기다리는 중';
    }
    grip.classList.toggle('wait', !myTurn());
    if (!wasMine && myTurn() && navigator.vibrate) navigator.vibrate([80, 60, 80]);
    // 내 투구 결과
    const last = g.last;
    if (last && last.throwId !== lastSeen) {
      lastSeen = last.throwId;
      if (me && last.name === me.name) {
        const txt = last.mark === 'X' ? '스트라이크! 🎉' : last.mark === '/' ? '스페어! ✨' : `${last.knocked}핀`;
        showResult(`🎳 ${last.frame}프레임 ${last.ball}구: <b>${txt}</b>`);
      }
    }
  }
  function esc(s) { return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

  // ---------- 화면 ----------
  function drawMeter() {
    const v = detector.liveSpeed(performance.now());
    $('speedBar').style.width = `${Math.min(100, (v / 10) * 100)}%`;
    requestAnimationFrame(drawMeter);
  }
  function showResult(html, bad) {
    $('result').innerHTML = html;
    $('result').classList.toggle('bad', !!bad);
  }
  function setConn(s) {
    const el = $('conn');
    el.textContent = s === 'open' ? '연결됨' : s === 'connecting' ? '연결 중' : '끊김';
    el.className = `dot ${s}`;
  }
  function info(t) { $('sensorInfo').textContent = t; }
  function fmtSigned(v, d = 1) { return (v > 0 ? '+' : '') + Number(v).toFixed(d); }

  // ---------- 테스트 투구 ----------
  for (const id of ['tSpeed', 'tAngle', 'tSpin']) bindOutput($(id));
  $('testThrow').addEventListener('click', () => {
    if (!myTurn()) { showResult('⏳ 내 차례가 아니에요', true); return; }
    sendThrow({
      speed: +$('tSpeed').value, angle: +$('tAngle').value, spin: +$('tSpin').value,
      aim: detector.aim, peakAcc: 0, duration: 0, source: 'test',
    });
  });

  // ---------- 감도 설정 ----------
  const o = detector.opts;
  $('sArm').value = o.armLength;
  $('sAngle').value = o.angleGain;
  $('sInvAngle').checked = o.invertAngle;
  $('sInvSpin').checked = o.invertSpin;
  $('sLog').checked = saved.log !== false; // 4단계(실기기 테스트) 동안 기본으로 켬
  for (const id of ['sArm', 'sAngle']) bindOutput($(id));
  const saveSettings = () => {
    const s = {
      armLength: +$('sArm').value, angleGain: +$('sAngle').value,
      invertAngle: $('sInvAngle').checked, invertSpin: $('sInvSpin').checked,
    };
    localStorage.setItem(SETTINGS_KEY, JSON.stringify({ ...s, log: $('sLog').checked }));
    detector.setOptions(s);
  };
  for (const id of ['sArm', 'sAngle', 'sInvAngle', 'sInvSpin', 'sLog']) $(id).addEventListener('change', saveSettings);

  function bindOutput(input) {
    const out = input.parentElement.querySelector('output');
    const upd = () => { out.textContent = input.value; };
    input.addEventListener('input', upd); upd();
  }
})();
