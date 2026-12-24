/*
 * 3D 게임 화면(raccoon/tank/snake) 공통 유틸:
 *  - WebGL 렌더러·후처리(Bloom + ACES) 초기화 및 리사이즈
 *  - 프로시저럴 텍스처/지오메트리 도우미(canvasTex, speckle, blotches, lumpy)
 *  - 네트워크(Net), 로비/HUD/결과 UI, 카운트다운·타이머·페이즈 오디오, 팝업·킬 피드
 */
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { createPartyOverlay } from './party-overlay.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

export const COLORS = [
  '#f97316', '#22d3ee', '#a3e635', '#f472b6', '#facc15', '#818cf8',
  '#34d399', '#fb7185', '#e879f9', '#38bdf8', '#fbbf24', '#4ade80',
];

export const $ = (id) => document.getElementById(id);

export function isLowQuality(params = new URLSearchParams(location.search)) {
  const isMobile = matchMedia('(pointer: coarse)').matches || Math.min(screen.width, screen.height) < 600;
  return isMobile || params.get('q') === 'low';
}

export function makeRnd(initialSeed) {
  let seed = initialSeed;
  return () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
}

export function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export function angLerp(a, b, k) {
  const d = ((b - a + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
  return a + d * k;
}

export function shadowed(m, cast = true, recv = true) {
  m.castShadow = cast;
  m.receiveShadow = recv;
  return m;
}

export function createRenderer({ canvas, glError = $('glError'), low = false, exposure = 1.0 }) {
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: !low, powerPreference: 'high-performance' });
  } catch (e) {
    if (glError) glError.classList.remove('hidden');
    throw e;
  }
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, low ? 1 : 1.5));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = exposure;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  return renderer;
}

export function createComposer({ renderer, scene, camera, bloom = [0.5, 0.5, 0.88], fov = [60, 38], onResize }) {
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloomPass = new UnrealBloomPass(new THREE.Vector2(256, 256), bloom[0], bloom[1], bloom[2]);
  composer.addPass(bloomPass);
  composer.addPass(new OutputPass());

  function resize() {
    const w = innerWidth, h = innerHeight;
    renderer.setSize(w, h, false);
    composer.setSize(w, h);
    camera.aspect = w / h;
    camera.fov = camera.aspect < 1 ? fov[0] : fov[1];
    camera.updateProjectionMatrix();
    if (onResize) onResize(w, h);
  }
  addEventListener('resize', resize);
  resize();
  return { composer, bloom: bloomPass, resize };
}

export function makeCanvasTex(renderer, defaultWrap = false) {
  return function canvasTex(w, h, draw, { repeat, srgb = true, wrap = defaultWrap } = {}) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    draw(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c);
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    if (wrap || repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
    if (repeat) t.repeat.set(repeat[0], repeat[1]);
    t.anisotropy = renderer.capabilities.getMaxAnisotropy();
    return t;
  };
}

export function speckle(g, w, h, n, colors, size = [1, 3], alpha = 1) {
  g.globalAlpha = alpha;
  for (let i = 0; i < n; i++) {
    g.fillStyle = colors[(Math.random() * colors.length) | 0];
    const s = size[0] + Math.random() * (size[1] - size[0]);
    g.fillRect(Math.random() * w, Math.random() * h, s, s);
  }
  g.globalAlpha = 1;
}

export function blotches(g, w, h, n, color, r = [10, 40], alpha = 0.25) {
  for (let i = 0; i < n; i++) {
    const x = Math.random() * w, y = Math.random() * h, rr = r[0] + Math.random() * (r[1] - r[0]);
    const gr = g.createRadialGradient(x, y, 0, x, y, rr);
    gr.addColorStop(0, color.replace('A', alpha));
    gr.addColorStop(1, color.replace('A', 0));
    g.fillStyle = gr;
    g.fillRect(x - rr, y - rr, rr * 2, rr * 2);
  }
}

/** 정점 노이즈로 울퉁불퉁하게 */
export function lumpy(geo, amt, freq = 2.3, s = 0) {
  geo.deleteAttribute('normal');
  geo.deleteAttribute('uv');
  geo = mergeVertices(geo);
  const p = geo.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const n = Math.sin(v.x * freq + s) * Math.cos(v.y * freq * 1.3 + s * 2) * Math.sin(v.z * freq * 0.9 + s * 3)
      + 0.5 * Math.sin(v.x * freq * 2.7 + v.z * 3.1 + s);
    v.multiplyScalar(1 + n * amt);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  return geo;
}

export function createViewerSession({
  gameKind,
  params,
  colorOf,
  sound,
  sfx,
  onSync,
  onFx,
  formatResult,
  musicLevels = [0.22, 0.32],
  hasFeed = false,
  onPrivate = () => {}, // 이 화면에서 키보드로 참가한 사람의 손패·정체
}) {
  let bannerT = null;
  let lastPhase = null, lastCount = 0;
  let currentGame = null;
  const pops = [];
  const tmpV = new THREE.Vector3();

  let feed = null;
  if (hasFeed) {
    feed = document.createElement('div');
    feed.className = 'feed';
    document.body.appendChild(feed);
  }

  function banner(html, ms = 2200) {
    $('banner').innerHTML = html;
    $('banner').classList.remove('hidden');
    clearTimeout(bannerT);
    bannerT = setTimeout(() => $('banner').classList.add('hidden'), ms);
  }

  function popAt(x, y, z, html, cls = '', { follow = null, followY = 1.5, duration = 1100, className = null } = {}) {
    const el = document.createElement('div');
    el.className = className || `pop ${cls}`;
    el.innerHTML = html;
    $('labels').appendChild(el);
    const entry = { el, v: new THREE.Vector3(x, y, z), follow, followY };
    pops.push(entry);
    setTimeout(() => {
      el.remove();
      const idx = pops.indexOf(entry);
      if (idx >= 0) pops.splice(idx, 1);
    }, duration);
  }

  function feedLine(html) {
    if (!feed) return;
    const d = document.createElement('div');
    d.innerHTML = html;
    feed.appendChild(d);
    setTimeout(() => d.remove(), 4000);
    while (feed.children.length > 5) feed.firstChild.remove();
  }

  let myRoom = '';
  let party = null;   // 파티 모드 상태(아니면 null)
  let moving = false; // 파티 모드에서 다음 게임 페이지로 옮겨 가는 중

  const net = new window.Net({
    role: 'viewer',
    game: gameKind,
    room: (params.get('room') || '').toUpperCase(),
    onStatus: () => {},
    onMessage: (m) => {
      if (m.type === 'welcome') {
        myRoom = m.room;
        $('roomCode').textContent = m.room;
        $('roomTag').textContent = m.room;
        const u = new URL(location.href);
        u.searchParams.set('room', m.room);
        history.replaceState(null, '', u);
        $('qr').src = `/qr.svg?room=${m.room}`;
        fetch(`/api/controller-url?room=${m.room}`)
          .then((r) => r.json())
          .then(({ url }) => { $('ctrlLink').href = url; $('ctrlLink').textContent = url; })
          .catch(() => {});
        if (m.game) { currentGame = m.game; onSync(m.game); }
        refreshOpenRooms();
        // 파티 모드에서 다음 게임 페이지로 넘어왔으면 키보드 참가를 이어 간다
        const kbKeep = sessionStorage.getItem('party.kb');
        if (kbKeep !== null) {
          sessionStorage.removeItem('party.kb');
          const [code, nm] = JSON.parse(kbKeep);
          if (code === m.room && !kbNet) joinKeyboard(nm);
        }
      } else if (m.type === 'party') {
        party = m.party;
        partyUi.update(party);
        if (currentGame) renderUI(currentGame);
      } else if (m.type === 'goto') {
        if (kbNet) sessionStorage.setItem('party.kb', JSON.stringify([myRoom, kbName]));
        moving = true;
        location.replace(`${m.kind}.html?room=${encodeURIComponent(myRoom)}`);
      } else if (m.type === 'game') {
        currentGame = m.game;
        try {
          onSync(m.game);
        } catch (e) {
          console.error('onSync error:', e);
          try { renderUI(m.game); } catch {}
        }
      } else if (m.type === 'fx') {
        onFx(m);
      } else if (m.type === 'error') {
        if (m.code === 'wrong-game' && m.kind) location.replace(`${m.kind}.html?room=${net.room}`);
        else banner(esc(m.message));
      }
    },
  });
  net.connect();

  // ---------- 조작 방식 선택 (휴대폰 조이스틱 / 키보드 직접 참가) ----------
  let kbSecret = null, kbPeek = false;
  let kbNet = null, kbId = null, kbName = localStorage.getItem('bowl.name') || '';
  const kbKeys = new Set();
  const KB_DIR = {
    ArrowUp: [0, 1], KeyW: [0, 1], ArrowDown: [0, -1], KeyS: [0, -1],
    ArrowLeft: [-1, 0], KeyA: [-1, 0], ArrowRight: [1, 0], KeyD: [1, 0],
  };

  // 코너에 키보드 빠른 토글 버튼 추가
  const corner = document.querySelector('.corner');
  const kbCornerBtn = document.createElement('button');
  kbCornerBtn.id = 'kbToggleBtn';
  kbCornerBtn.title = '키보드로 직접 참가 / 해제';
  kbCornerBtn.textContent = '⌨️';
  if (corner) corner.insertBefore(kbCornerBtn, corner.firstChild);

  // 하단 키보드 플레이 상태바
  const kbHud = document.createElement('div');
  kbHud.className = 'kb-hud hidden';
  kbHud.innerHTML = `<span class="kb-who"></span><span class="kb-prompt"></span><span class="kb-keys"><kbd>WASD/방향키</kbd> <kbd>J/Space</kbd> <b class="ka">A</b> · <kbd>K/Shift</kbd> <b class="kb">B</b></span><button type="button" class="kb-leave">키보드 해제</button>`;
  document.body.appendChild(kbHud);
  const kbRole = document.createElement('div');
  kbRole.className = 'kb-role hidden';
  document.body.appendChild(kbRole);

  // 로비 패널 안에 조작 선택 + 열린 방 목록 주입
  const joinInfo = document.querySelector('#lobby .join > div');
  let kbNameInput = null, kbJoinBtn = null, phoneChoiceBtn = null, kbChoiceBtn = null, kbRow = null, openRoomsBox = null;
  if (joinInfo) {
    const choice = document.createElement('div');
    choice.className = 'input-choice';
    choice.innerHTML = `
      <div class="seg">
        <button type="button" data-in="phone" class="active">📱 휴대폰 조이스틱</button>
        <button type="button" data-in="keyboard">⌨️ 키보드 플레이</button>
      </div>
      <div class="kb-join-row hidden">
        <input type="text" maxlength="16" placeholder="키보드 닉네임" />
        <button type="button">참가</button>
      </div>
    `;
    joinInfo.appendChild(choice);
    phoneChoiceBtn = choice.querySelector('[data-in="phone"]');
    kbChoiceBtn = choice.querySelector('[data-in="keyboard"]');
    kbRow = choice.querySelector('.kb-join-row');
    kbNameInput = kbRow.querySelector('input');
    kbJoinBtn = kbRow.querySelector('button');
    kbNameInput.value = kbName;

    const orDiv = document.createElement('div');
    orDiv.className = 'open-rooms hidden';
    orDiv.innerHTML = `<div class="or-head"><span>열린 다른 방</span></div><div class="or-list"></div>`;
    joinInfo.appendChild(orDiv);
    openRoomsBox = orDiv;

    phoneChoiceBtn.onclick = () => setInputChoice('phone');
    kbChoiceBtn.onclick = () => setInputChoice('keyboard');
    kbJoinBtn.onclick = () => {
      if (kbNet) leaveKeyboard();
      else joinKeyboard(kbNameInput.value.trim());
    };
    kbNameInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); kbJoinBtn.click(); }
    });
  }

  function setInputChoice(mode) {
    localStorage.setItem('bowl.inputChoice', mode);
    const isKb = mode === 'keyboard';
    if (phoneChoiceBtn) phoneChoiceBtn.classList.toggle('active', !isKb);
    if (kbChoiceBtn) kbChoiceBtn.classList.toggle('active', isKb);
    if (kbRow) kbRow.classList.toggle('hidden', !isKb);
    if (!isKb && kbNet) leaveKeyboard();
  }

  // 로비에 '🤖 NPC와 혼자 하기' 버튼 추가 (참가자 0~1명일 때 바로 NPC 대전 시작)
  let npcStartBtn = null;
  if ($('startBtn') && $('startBtn').parentNode) {
    npcStartBtn = document.createElement('button');
    npcStartBtn.id = 'npcStartBtn';
    npcStartBtn.type = 'button';
    npcStartBtn.className = 'start npc-start';
    npcStartBtn.textContent = '🤖 NPC와 혼자 하기';
    $('startBtn').insertAdjacentElement('afterend', npcStartBtn);
    npcStartBtn.onclick = () => {
      if (!myRoom) return;
      const humans = currentGame ? currentGame.players.filter((p) => p.connected && !p.bot) : [];
      if (humans.length >= 1) {
        net.send({ type: 'start' });
      } else {
        setInputChoice('keyboard');
        joinKeyboard(kbNameInput ? kbNameInput.value : kbName, true);
      }
    };
  }

  function joinKeyboard(name, autoStart = false) {
    if (!myRoom || kbNet) return;
    const clean = (name || '').trim();
    if (clean) localStorage.setItem('bowl.name', clean);
    kbName = clean;
    kbNet = new window.Net({
      role: 'controller',
      room: myRoom,
      name: clean,
      onMessage: (m) => {
        if (m.type === 'welcome') {
          kbId = m.id; kbName = m.name; paintKbHud(m.game);
          if (autoStart) { autoStart = false; kbNet.send({ type: 'start' }); }
        } else if (m.type === 'game') paintKbHud(m.game);
        else if (m.type === 'private') { kbSecret = m.data; onPrivate(kbSecret); if (currentGame) paintKbHud(currentGame); }
        else if (m.type === 'error') banner(esc(m.message));
      },
    });
    kbNet.connect();
    syncKbButtons();
  }

  function leaveKeyboard() {
    kbKeys.clear();
    const curKb = kbNet;
    kbNet = null;
    kbId = null;
    kbSecret = null;
    onPrivate(null);
    kbHud.classList.add('hidden');
    syncKbButtons();
    return curKb ? curKb.leaveAndClose(250) : Promise.resolve();
  }

  function syncKbButtons() {
    const active = !!kbNet;
    kbCornerBtn.classList.toggle('active', active);
    if (kbJoinBtn) {
      kbJoinBtn.textContent = active ? '해제' : '참가';
      kbJoinBtn.classList.toggle('leave', active);
    }
  }

  function paintKbHud(g) {
    if (!kbNet || !g) return;
    const me = g.players.find((p) => p.id === kbId);
    kbHud.classList.toggle('hidden', g.phase !== 'play' && g.phase !== 'countdown');
    if (g.buttons) {
      kbHud.querySelector('.ka').textContent = g.buttons.A || 'A';
      kbHud.querySelector('.kb').textContent = g.buttons.B || 'B';
    }
    if (me) {
      kbHud.querySelector('.kb-who').textContent = `⌨️ ${me.name} (${me.scoreText || `${me.score}점`})`;
      kbHud.querySelector('.kb-prompt').textContent = (kbSecret && (kbSecret.kbPrompt || kbSecret.prompt)) || me.prompt || '';
    }
    // 정체 같은 비밀: 혼자면 그냥, 여럿이 같은 화면을 보면 Tab을 누르는 동안만
    const role = kbSecret && kbSecret.role;
    kbRole.classList.toggle('hidden', !role || g.phase !== 'play');
    if (role) {
      const open = kbPeek || g.players.filter((p) => p.connected && !p.bot).length === 1;
      kbRole.textContent = open ? [kbSecret.role, kbSecret.goal, kbSecret.note].filter(Boolean).join(' · ') : 'Tab을 누르고 있으면 내 정체가 보여요';
    }
  }

  kbHud.querySelector('.kb-leave').onclick = () => { leaveKeyboard(); setInputChoice('phone'); };
  kbCornerBtn.onclick = () => {
    if (kbNet) { leaveKeyboard(); setInputChoice('phone'); }
    else { setInputChoice('keyboard'); joinKeyboard(kbNameInput ? kbNameInput.value : kbName); }
  };

  function sendKbPad() {
    if (!kbNet) return;
    let x = 0, y = 0;
    for (const k of kbKeys) { const d = KB_DIR[k]; if (d) { x += d[0]; y += d[1]; } }
    kbNet.send({ type: 'pad', x: Math.sign(x), y: Math.sign(y) });
  }
  addEventListener('keydown', (e) => {
    if (e.code === 'Escape' && currentGame && (currentGame.phase === 'play' || currentGame.phase === 'countdown')) {
      exitModal.classList.toggle('hidden');
      e.preventDefault();
      return;
    }
    if (!exitModal.classList.contains('hidden')) return;
    if (e.code === 'Tab' && kbSecret && kbSecret.role) { kbPeek = true; paintKbHud(currentGame); e.preventDefault(); return; }
    if (!kbNet || e.target.tagName === 'INPUT' || e.repeat) return;
    if (KB_DIR[e.code]) { kbKeys.add(e.code); sendKbPad(); e.preventDefault(); }
    else if (e.code === 'KeyJ' || e.code === 'Space' || e.code === 'Enter') { kbNet.send({ type: 'button', b: 'A' }); e.preventDefault(); }
    else if (e.code === 'KeyK' || e.code === 'ShiftLeft' || e.code === 'ShiftRight') { kbNet.send({ type: 'button', b: 'B' }); e.preventDefault(); }
  });
  addEventListener('keyup', (e) => { if (e.code === 'Tab' && kbPeek) { kbPeek = false; paintKbHud(currentGame); } });
  addEventListener('keyup', (e) => { if (kbNet && kbKeys.delete(e.code)) sendKbPad(); });

  if (localStorage.getItem('bowl.inputChoice') === 'keyboard') setInputChoice('keyboard');

  // ---------- 같은 게임 열린 방 목록 ----------
  function refreshOpenRooms() {
    if (!openRoomsBox || (currentGame && currentGame.phase !== 'lobby')) return;
    fetch(`/api/rooms?game=${encodeURIComponent(gameKind)}`)
      .then((r) => r.json())
      .then(({ rooms }) => {
        const others = (rooms || []).filter((r) => r.code !== myRoom);
        openRoomsBox.classList.toggle('hidden', others.length === 0);
        const list = openRoomsBox.querySelector('.or-list');
        list.innerHTML = others.map((r) => {
          const st = r.phase === 'lobby' ? '대기' : r.phase === 'play' ? '진행중' : '결과';
          return `<button type="button" class="or-item" data-room="${esc(r.code)}">방 ${esc(r.code)} · ${st} · ${r.players}명</button>`;
        }).join('');
        list.querySelectorAll('.or-item').forEach((btn) => {
          btn.onclick = async () => {
            await Promise.all([leaveKeyboard(), net.leaveAndClose(250)]);
            location.href = `${gameKind}.html?room=${encodeURIComponent(btn.dataset.room)}`;
          };
        });
      })
      .catch(() => {});
  }
  setInterval(refreshOpenRooms, 4000);

  // 페이지 내 나가기/대기실 확인 모달 (window.confirm 차단 문제 해결)
  const exitModal = document.createElement('div');
  exitModal.className = 'exit-modal hidden';
  exitModal.innerHTML = `<div class="box"><h3>게임을 나갈까요?</h3><p>대기실로 돌아가거나 게임 목록으로 나갈 수 있어요.</p><div class="acts"><button type="button" class="cancel">계속 하기</button><button type="button" class="lobby-btn">↺ 대기실로</button><button type="button" class="leave-btn">⌂ 게임 나가기</button></div></div>`;
  document.body.appendChild(exitModal);
  exitModal.querySelector('.cancel').onclick = () => exitModal.classList.add('hidden');
  exitModal.querySelector('.lobby-btn').onclick = () => {
    exitModal.classList.add('hidden');
    net.send({ type: 'newGame' });
  };
  exitModal.querySelector('.leave-btn').onclick = () => {
    exitModal.classList.add('hidden');
    performExitToHome();
  };

  let exiting = false;
  async function performExitToHome() {
    if (exiting) return;
    exiting = true;
    await Promise.all([leaveKeyboard(), net.leaveAndClose(250)]);
    location.replace('/');
  }

  // 휴대폰 뒤로가기/탭 닫기 시 소켓을 즉시 정리해 빈 방이 남지 않도록 처리
  addEventListener('pagehide', () => {
    if (kbNet) { if (!moving) kbNet.send({ type: 'leave' }); kbNet.close(); kbNet = null; }
    if (net && !exiting) { net.close(); }
  });

  function exitToHome(e, force = false) {
    if (e) e.preventDefault();
    const inPlay = currentGame && (currentGame.phase === 'play' || currentGame.phase === 'countdown');
    if (!force && inPlay) {
      exitModal.classList.remove('hidden');
      return;
    }
    performExitToHome();
  }

  // 파티 모드: 투표·합산 순위 화면. 키보드 참가자는 이 화면에서 바로 투표한다
  const partyUi = createPartyOverlay({
    send: (m) => net.send(m),
    vote: (kind) => { if (kbNet) kbNet.send({ type: 'vote', kind }); return !!kbNet; },
    serverNow: () => net.serverNow(),
    onExit: () => exitToHome(null, true),
  });

  $('startBtn').addEventListener('click', () => net.send({ type: 'start' }));
  $('newGame').addEventListener('click', () => {
    const inPlay = currentGame && (currentGame.phase === 'play' || currentGame.phase === 'countdown');
    if (inPlay) exitModal.classList.remove('hidden');
    else if (!party || party.stage !== 'lobby') net.send({ type: 'newGame' });
  });
  if ($('exitGame')) {
    $('exitGame').textContent = '⌂ 나가기';
    $('exitGame').addEventListener('click', (e) => exitToHome(e));
  }

  let lastResultHtml = '';
  const getCol = (id) => {
    if (!colorOf) return '#888';
    if (typeof colorOf === 'function') return colorOf(id) || '#888';
    if (typeof colorOf.get === 'function') return colorOf.get(id) || '#888';
    return '#888';
  };

  function renderUI(g) {
    const lobby = g.phase === 'lobby';
    $('lobby').classList.toggle('hidden', !lobby);
    $('hud').classList.toggle('hidden', lobby);
    if (feed) feed.classList.toggle('hidden', lobby);
    const humans = g.players.filter((p) => p.connected && !p.bot);
    $('lobbyPlayers').innerHTML = humans.length
      ? humans.map((p) => {
          const lv = p.level ? ` <small style="color:#fbbf24">${p.tier ? p.tier.icon : ''}Lv.${p.level}</small>` : '';
          return `<span><i style="background:${(p.cosmetics && p.cosmetics.color) || getCol(p.id)}"></i>${esc(p.name)}${lv}</span>`;
        }).join('')
      : '<span>참가자 대기 중 (혼자서도 NPC와 바로 시작 가능!)</span>';
    $('startBtn').disabled = !humans.length;
    $('startBtn').textContent = party && party.stage === 'game' ? '▶ 바로 시작' : humans.length === 1 ? '▶ NPC와 시작' : '▶ 시작';
    if (npcStartBtn) npcStartBtn.classList.toggle('hidden', humans.length >= 2 || (!!party && party.stage !== 'lobby'));
    exitModal.querySelector('.lobby-btn').textContent = party ? '⏭ 이 게임 건너뛰기' : '↺ 대기실로';

    // 플레이어 + 별도 AI(bots/roster) 통합 점수판
    const existingIds = new Set(g.players.map((p) => p.id));
    const extraBots = [];
    for (const b of g.bots || []) {
      if (!existingIds.has(b.id)) extraBots.push({ ...b, connected: true, bot: true, score: b.score || 0 });
    }
    for (const r of g.roster || []) {
      if (r.ai && !existingIds.has(r.id)) extraBots.push({ ...r, connected: true, bot: true, score: r.score || 0 });
    }
    const ranked = extraBots.length
      ? [...g.players, ...extraBots].sort((a, b) => (b.score || 0) - (a.score || 0))
      : g.players.slice().sort((a, b) => a.place - b.place);

    $('board').innerHTML = ranked
      .map((p) => `<li style="${p.connected ? '' : 'opacity:.4'}"><i style="background:${(p.cosmetics && p.cosmetics.color) || getCol(p.id || p.name)}"></i><span>${esc(p.name)}</span><b>${p.score}</b></li>`)
      .join('');
    if (g.phase === 'result') {
      $('result').classList.remove('hidden');
      const headline = g.message || `🏆 ${ranked[0] ? ranked[0].name : ''}`;
      const rws = g.matchRewards || {};
      const rows = ranked.map((p) => {
        const rw = rws[p.id];
        const bonus = rw
          ? `<div style="font-size:.76em;color:#cbd5e1;margin-top:2px">+${rw.gainXp} XP · +${rw.gainCoins}🪙 · ${rw.tier.icon}${rw.rating}(${rw.ratingDelta >= 0 ? '+' : ''}${rw.ratingDelta})${rw.leveledUp ? ` <span style="color:#facc15;font-weight:900">🎉 LEVEL UP! Lv.${rw.level}</span>` : ''}${rw.streak >= 2 ? ` <span style="color:#fb923c">🔥${rw.streak}연승</span>` : ''}${rw.missionDone && rw.missionDone.length ? ` <span style="color:#4ade80">✅미션완료!</span>` : ''}</div>`
          : '';
        return `<li><div>${esc(p.name)} <b>${formatResult(p)}</b>${bonus}</div></li>`;
      }).join('');
      const html = `<h2>${esc(headline)}</h2><ol>${rows}</ol><div class="result-actions"><button class="start" id="again">${party ? '▶ 합산 순위 보기' : '▶ 한 판 더'}</button><button class="sub${party ? ' hidden' : ''}" id="toLobby">↺ 대기실로</button><button class="sub exit" id="exitResult">나가기</button></div>`;
      if (html !== lastResultHtml) {
        lastResultHtml = html;
        $('result').innerHTML = html;
        $('again').onclick = () => net.send({ type: 'start' });
        $('toLobby').onclick = () => net.send({ type: 'newGame' });
        $('exitResult').onclick = () => exitToHome(null, true);
      }
    } else {
      lastResultHtml = '';
      $('result').classList.add('hidden');
    }
  }

  function projectPops(camera, w, h) {
    for (const p of pops) {
      if (p.follow) p.v.set(p.follow.x, p.followY, p.follow.z);
      tmpV.copy(p.v).project(camera);
      p.el.style.left = `${(tmpV.x * 0.5 + 0.5) * w}px`;
      p.el.style.top = `${(-tmpV.y * 0.5 + 0.5) * h}px`;
    }
  }

  function tickHUD(g) {
    partyUi.tick();
    if (!g) return;
    const sNow = net.serverNow();
    if (g.endsAt && g.phase === 'play') {
      const s = Math.max(0, Math.ceil((g.endsAt - sNow) / 1000));
      const txt = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
      if ($('timer').textContent !== txt) {
        $('timer').textContent = txt;
        $('timer').classList.toggle('low', s <= 10);
      }
    }
    const cd = g.phase === 'countdown' ? Math.max(1, Math.ceil((g.countdownTo - sNow) / 1000)) : 0;
    $('count').classList.toggle('hidden', !cd);
    if (cd && $('count').textContent !== String(cd)) $('count').textContent = cd;
    if (cd && cd !== lastCount) sfx('tick');
    lastCount = cd;
    if (g.phase !== lastPhase) {
      if (g.phase === 'play' && lastPhase === 'countdown') sfx('go');
      if (g.phase === 'result' && lastPhase === 'play') sfx('end');
      sound.music(g.phase === 'play' ? musicLevels[0] : musicLevels[1]);
      lastPhase = g.phase;
    }
  }

  return { net, banner, popAt, feedLine, renderUI, projectPops, tickHUD };
}
