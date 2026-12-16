/* 게임 화면: three.js 3D 레인 + cannon-es 물리(public/physics.mjs). */
import * as THREE from 'three';
import { LaneSim, DIM, pinSpots } from './physics.mjs';

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const COLORS = ['#f97316', '#22d3ee', '#a3e635', '#f472b6', '#facc15', '#818cf8', '#34d399', '#fb7185'];
const isMobile = matchMedia('(pointer: coarse)').matches || Math.min(screen.width, screen.height) < 600;

const players = new Map(); // id -> { name, color, aim, state, throws }
let colorIdx = 0;
const queue = [];     // 아직 굴리지 않은 투구
let current = null;   // 지금 굴러가는 투구 { t, color }
let resetAt = 0;      // 결과를 보여준 뒤 핀을 다시 세울 시각
let myId = null;      // 이 화면의 접속 id
let hostId = null;    // 물리 결과를 서버에 보내는 화면(가장 먼저 연 화면)
let game = null;      // 서버의 게임 상태(차례, 점수, 다음 랙)
let lastShown = null; // 마지막으로 배너를 띄운 투구 id
let rackKey = '';     // 지금 세워 둔 핀 상태

// ---------------- 네트워크 (프로토콜은 1단계 그대로) ----------------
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
      case 'throw': addLog(msg, '…'); queue.push(msg); return;
      case 'game': return onGame(msg);
      case 'swingLogs': {
        const a = $('swingLogs');
        a.href = `/api/swing-logs?room=${net.room}`;
        a.textContent = `📥 스윙 기록 받기 (${msg.count}개, 감도 조정용)`;
        a.classList.remove('hidden');
        return;
      }
      case 'error': return showBanner(esc(msg.message));
    }
  },
});
net.connect();

async function onWelcome(msg) {
  myId = msg.id;
  if (msg.game) onGame(msg);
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
  for (const t of msg.history || []) addLog(t, '');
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
  renderScore();
}

function onGame(msg) {
  const prevPhase = game && game.phase, prevNumber = game && game.number;
  game = msg.game;
  hostId = msg.host;
  const last = game.last;
  if (last && last.throwId !== lastShown) {
    lastShown = last.throwId;
    const cell = document.querySelector(`#throw-${last.throwId} .res`);
    if (cell) cell.textContent = last.mark;
    const text = last.mark === 'X' ? '스트라이크! 🎉' : last.mark === '/' ? '스페어! ✨' : last.knocked === 0 ? (last.ball === 1 ? '거터 😢' : '0핀') : `${last.knocked}핀`;
    showBanner(`${esc(last.name)} · ${text}`);
  }
  if (game.phase === 'over' && (prevPhase !== 'over' || prevNumber !== game.number)) {
    const ranked = game.players.filter((p) => p.done).sort((a, b) => b.total - a.total);
    if (ranked.length) showBanner(`게임 끝! 🏆 ${esc(ranked[0].name)} ${ranked[0].total}점`, 8000);
  }
  renderScore();
  renderTurn();
}

const colorOf = (id) => (players.get(id) || {}).color || '#6b7280';

function renderTurn() {
  const el = $('turn');
  const cur = game && game.current;
  if (!cur || game.phase === 'over') { el.classList.add('hidden'); return; }
  el.classList.remove('hidden');
  el.style.setProperty('--pc', colorOf(cur.id));
  const p = players.get(cur.id);
  el.innerHTML = `<b>${esc(cur.name)}</b>님 차례 ${p && p.state === 'gripping' ? '🎳' : ''}<small>${cur.frame}프레임 ${cur.ball}구</small>`;
}

function renderScore() {
  const t = $('score');
  if (!game || !game.players.length) {
    t.innerHTML = '<tr><td class="muted">휴대폰으로 QR을 찍어 들어오면 점수판이 생겨요. 들어온 순서대로 한 프레임씩 던져요.</td></tr>';
    return;
  }
  const cur = game.current;
  let h = '<tr><th>이름</th>' + [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => `<th>${n}</th>`).join('') + '<th>합계</th></tr>';
  for (const p of game.players) {
    const isCur = cur && p.id === cur.id && game.phase !== 'over';
    h += `<tr class="${isCur ? 'cur' : ''} ${p.connected ? '' : 'off'}"><td class="name" style="border-left-color:${colorOf(p.id)}"><i style="background:${colorOf(p.id)}"></i>${esc(p.name)}</td>`;
    p.frames.forEach((f, i) => {
      const now = isCur && cur.frame === i + 1;
      h += `<td class="f ${now ? 'now' : ''}"><div class="marks">${f.marks.map((m) => `<span>${m}</span>`).join('')}</div><div class="cum">${f.score ?? ''}</div></td>`;
    });
    h += `<td class="total">${p.total}</td></tr>`;
  }
  t.innerHTML = h;
}

function renderPlayers() {
  $('pCount').textContent = players.size ? `(${players.size})` : '';
  if (!players.size) { $('players').innerHTML = '<li class="muted">휴대폰으로 QR을 찍어 들어오세요</li>'; return; }
  renderTurn();
  $('players').innerHTML = [...players.values()].map((p) =>
    `<li><i style="background:${p.color}"></i>${esc(p.name)} <small>${p.throws}구</small>${p.state === 'gripping' ? ' <b class="grip-tag">스윙 중</b>' : ''}</li>`
  ).join('');
}

function addLog(t, result) {
  const d = t.data;
  const tr = document.createElement('tr');
  tr.id = `throw-${t.id}`;
  tr.innerHTML = `<td>${t.id}</td><td>${esc(t.name)}${d.source === 'test' ? ' <small>(테스트)</small>' : ''}</td>` +
    `<td>${d.speed.toFixed(1)}<small>m/s</small> <small>${(d.speed * 3.6).toFixed(0)}km/h</small></td>` +
    `<td>${signed(d.angle, 1)}°</td><td>${signed(d.spin, 0)}</td><td>${signed(d.aim, 2)}</td><td class="res">${result}</td>`;
  $('log').prepend(tr);
  while ($('log').children.length > 30) $('log').lastChild.remove();
}

// ---------------- 물리 ----------------
const sim = new LaneSim();
sim.resetPins();

function launch(t) {
  const p = players.get(t.player);
  current = { t, color: p ? p.color : '#e5e7eb' };
  sim.resetPins(t.rack || null); // 서버가 정한 이번 투구의 핀(두 번째 투구면 남은 핀만)
  rackKey = rackString(t.rack);
  ballMat.color.set(current.color);
  ballMesh.visible = true;
  trail.length = 0;
  sim.throwBall(t.data);
  updatePinMap();
}

sim.onDone = (r) => {
  const t = current.t;
  if (t.local) {
    // 콘솔 테스트 투구: 점수에 안 들어가고 이 화면에만 표시
    showBanner(`${esc(t.name)} · ${r.knocked}핀 (연습)`);
    const cell = document.querySelector(`#throw-${t.id} .res`);
    if (cell) cell.textContent = r.knocked;
  } else {
    // 서버는 먼저 도착한 결과 하나만 쓴다(게임 화면이 여러 개여도 점수는 하나). 배너는 서버의 game 메시지로 뜬다.
    net.send({ type: 'result', throwId: t.id, standing: r.standing });
  }
  updatePinMap();
  // 3단계 점수 계산이 받아 쓸 수 있게 이벤트로 알린다.
  window.dispatchEvent(new CustomEvent('bowling:result', { detail: { throw: t, ...r } }));
  resetAt = performance.now() + 2600;
};

// ---------------- 3D 장면 ----------------
const canvas = $('lane');
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: !isMobile || devicePixelRatio < 2, powerPreference: 'high-performance' });
} catch (e) {
  console.error(e);
  $('glError').classList.remove('hidden');
}
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0b1220);
scene.fog = new THREE.Fog(0x0b1220, 22, 40);
const camera = new THREE.PerspectiveCamera(50, 1, 0.05, 80);

if (renderer) {
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, isMobile ? 1.5 : 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
}

scene.add(new THREE.HemisphereLight(0xdbeafe, 0x3b2a1a, 1.1));
const sun = new THREE.DirectionalLight(0xffffff, 1.6);
sun.position.set(1.5, 6, -14);
sun.target.position.set(0, 0, -DIM.LANE_LEN - 0.4);
sun.castShadow = true;
sun.shadow.mapSize.set(isMobile ? 1024 : 2048, isMobile ? 1024 : 2048);
Object.assign(sun.shadow.camera, { left: -1.4, right: 1.4, top: 2.5, bottom: -2.5, near: 1, far: 20 });
sun.shadow.bias = -0.0005;
scene.add(sun, sun.target);
// 핀 쪽을 밝히는 조명(실제 볼링장처럼)
const pinLight = new THREE.SpotLight(0xfff7ed, 25, 8, 0.6, 0.5);
pinLight.position.set(0, 2.6, -DIM.LANE_LEN + 1.2);
pinLight.target.position.set(0, 0, -DIM.LANE_LEN - 0.5);
scene.add(pinLight, pinLight.target);

buildLane();
const { ballMesh, ballMat } = buildBall();
const pinMeshes = buildPins();
const aimMarkers = new Map(); // player id -> mesh
const trail = [];
const trailGeo = new THREE.BufferGeometry();
const trailPos = new Float32Array(600 * 3);
trailGeo.setAttribute('position', new THREE.BufferAttribute(trailPos, 3));
const trailLine = new THREE.Line(trailGeo, new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.35 }));
trailLine.frustumCulled = false;
scene.add(trailLine);

function laneTexture() {
  // 판자 39장, 화살표(4.6m), 점(2m) 을 그린 텍스처. u=가로, v=레인 길이.
  const c = document.createElement('canvas');
  c.width = 512; c.height = 4096;
  const g = c.getContext('2d');
  const boards = 39, bw = c.width / boards;
  for (let i = 0; i < boards; i++) {
    const shade = 200 + ((i * 37) % 23) - 11;
    g.fillStyle = `rgb(${shade + 20},${shade - 40},${shade - 105})`;
    g.fillRect(i * bw, 0, bw + 1, c.height);
    g.fillStyle = 'rgba(60,30,10,.25)';
    g.fillRect(i * bw, 0, 1, c.height);
  }
  // 나뭇결
  for (let k = 0; k < 900; k++) {
    g.fillStyle = `rgba(90,50,20,${Math.random() * 0.08})`;
    g.fillRect(Math.random() * c.width, Math.random() * c.height, 1, 30 + Math.random() * 120);
  }
  const len = DIM.DECK_END + 3;
  const V = (dist) => (1 - (dist + 3) / len) * c.height; // 캔버스 위쪽 = 레인 먼 쪽(핀)
  const U = (x) => (x / DIM.LANE_W + 0.5) * c.width;
  // 파울라인
  g.fillStyle = '#7f1d1d';
  g.fillRect(0, V(0) - 4, c.width, 8);
  // 화살표 7개 (가운데가 가장 앞)
  g.fillStyle = '#5b2a0e';
  for (let i = -3; i <= 3; i++) {
    const x = U(i * 5 * DIM.LANE_W / 39), d = 4.57 + Math.abs(i) * 0.3;
    g.beginPath(); g.moveTo(x, V(d + 0.3)); g.lineTo(x - 7, V(d)); g.lineTo(x + 7, V(d)); g.fill();
  }
  // 점
  for (const i of [-3, -2, -1, 1, 2, 3]) { g.beginPath(); g.arc(U(i * 5 * DIM.LANE_W / 39), V(2.1), 4, 0, 7); g.fill(); }
  // 핀 자리
  g.fillStyle = 'rgba(90,40,10,.45)';
  for (const s of pinSpots()) { g.beginPath(); g.arc(U(s.x), V(-s.z), 5, 0, 7); g.fill(); }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = renderer ? renderer.capabilities.getMaxAnisotropy() : 1;
  return tex;
}

function buildLane() {
  const { LANE_W, GUTTER_W, GUTTER_DEPTH, DECK_END, PIT_LEN, LANE_LEN } = DIM;
  const len = DECK_END + 3;
  const zc = 3 - len / 2;
  const box = (w, h, d, x, y, z, mat, shadow = true) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    m.receiveShadow = shadow;
    scene.add(m);
    return m;
  };
  // 레인
  const lane = new THREE.Mesh(
    new THREE.PlaneGeometry(LANE_W, len),
    new THREE.MeshStandardMaterial({ map: laneTexture(), roughness: 0.25, metalness: 0.05 })
  );
  lane.rotation.x = -Math.PI / 2;
  lane.position.set(0, 0, zc);
  lane.receiveShadow = true;
  scene.add(lane);
  // 거터(반원 홈)
  const gutterMat = new THREE.MeshStandardMaterial({ color: 0x2b3441, roughness: 0.5, metalness: 0.3, side: THREE.DoubleSide });
  for (const s of [-1, 1]) {
    const gm = new THREE.Mesh(new THREE.CylinderGeometry(GUTTER_W / 2, GUTTER_W / 2, len, 16, 1, true, -Math.PI / 2, Math.PI), gutterMat);
    gm.rotation.x = Math.PI / 2; // 축을 레인 방향으로 눕히고 아래쪽 반원만 남김
    gm.position.set(s * (LANE_W / 2 + GUTTER_W / 2), 0, zc);
    gm.scale.set(1, 1, (GUTTER_DEPTH + 0.02) / (GUTTER_W / 2));
    gm.receiveShadow = true;
    scene.add(gm);
  }
  // 바깥 바닥, 옆 칸막이(킥백)
  const floorMat = new THREE.MeshStandardMaterial({ color: 0x151c28, roughness: 0.9 });
  box(8, 0.1, len + 8, 0, -0.17, zc - 2, floorMat);
  const wallMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.6 });
  const outer = LANE_W / 2 + GUTTER_W;
  for (const s of [-1, 1]) {
    box(0.05, 0.06, len, s * (outer + 0.025), 0.0, zc, wallMat);
    box(0.05, 0.9, 3.2, s * (outer + 0.025), 0.3, -(LANE_LEN + 0.3), wallMat);
  }
  // 피트와 뒤 커튼
  box(LANE_W + 2 * GUTTER_W, 0.1, PIT_LEN, 0, -0.5, -(DECK_END + PIT_LEN / 2), new THREE.MeshStandardMaterial({ color: 0x050608 }));
  box(LANE_W + 2 * GUTTER_W + 0.1, 1.6, 0.1, 0, 0.3, -(DECK_END + PIT_LEN + 0.05), new THREE.MeshStandardMaterial({ color: 0x0a0a0f, roughness: 1 }));
  // 핀 위 가림판(마스킹 유닛)
  const mask = box(LANE_W + 2 * GUTTER_W + 0.1, 0.45, 0.08, 0, 1.5, -(LANE_LEN - 0.5),
    new THREE.MeshStandardMaterial({ color: 0x1d4ed8, emissive: 0x1e3a8a, emissiveIntensity: 0.6 }), false);
  mask.castShadow = false;
  // 어프로치(파울라인 뒤)
  const appr = new THREE.Mesh(new THREE.PlaneGeometry(LANE_W + 2 * GUTTER_W + 0.6, 4.5),
    new THREE.MeshStandardMaterial({ color: 0xc9a27a, roughness: 0.6 }));
  appr.rotation.x = -Math.PI / 2;
  appr.position.set(0, -0.001, 2.25 + 0.05);
  appr.receiveShadow = true;
  scene.add(appr);
}

function buildBall() {
  const ballMat = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.18, metalness: 0.15 });
  const ballMesh = new THREE.Mesh(new THREE.SphereGeometry(DIM.BALL_R, 32, 20), ballMat);
  ballMesh.castShadow = true;
  // 손가락 구멍 3개(회전이 보이게)
  const holeMat = new THREE.MeshBasicMaterial({ color: 0x111111 });
  const holeGeo = new THREE.CircleGeometry(0.012, 12);
  const dirs = [[0, 0.35, 0.94], [-0.22, 0.6, 0.77], [0.22, 0.6, 0.77]];
  for (const [x, y, z] of dirs) {
    const n = new THREE.Vector3(x, y, z).normalize();
    const h = new THREE.Mesh(holeGeo, holeMat);
    h.position.copy(n).multiplyScalar(DIM.BALL_R + 0.0005);
    h.lookAt(n.clone().multiplyScalar(1));
    h.lookAt(h.position.clone().add(n));
    ballMesh.add(h);
  }
  ballMesh.visible = false;
  scene.add(ballMesh);
  return { ballMesh, ballMat };
}

function buildPins() {
  // 실제 핀 단면(바닥에서 높이 h, 반지름 r), 단위 m
  const prof = [
    [0, 0], [0.0254, 0], [0.04, 0.03], [0.055, 0.075], [0.0605, 0.114], [0.057, 0.16], [0.045, 0.2],
    [0.03, 0.235], [0.0229, 0.258], [0.0235, 0.28], [0.03, 0.31], [0.0323, 0.335], [0.03, 0.355], [0.022, 0.372], [0.01, 0.379], [0, 0.381],
  ];
  const pts = prof.map(([r, h]) => new THREE.Vector2(r, h));
  const geo = new THREE.LatheGeometry(pts, 20);
  // 목의 빨간 줄: v 좌표가 높이에 따라 달라지도록 높이로 직접 UV를 준다
  const uv = geo.attributes.uv, pos = geo.attributes.position;
  for (let i = 0; i < uv.count; i++) uv.setY(i, pos.getY(i) / DIM.PIN_H);
  const c = document.createElement('canvas');
  c.width = 4; c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#f8fafc'; g.fillRect(0, 0, 4, 256);
  g.fillStyle = '#dc2626';
  const band = (h0, h1) => g.fillRect(0, 256 * (1 - h1 / DIM.PIN_H), 4, 256 * (h1 - h0) / DIM.PIN_H);
  band(0.245, 0.256); band(0.262, 0.273);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.3 });
  return sim.pins.map(() => {
    const group = new THREE.Group();
    const m = new THREE.Mesh(geo, mat);
    m.position.y = -DIM.PIN_COM; // 물리 원점(무게중심)에 맞춤
    m.castShadow = true;
    m.receiveShadow = true;
    group.add(m);
    scene.add(group);
    return group;
  });
}

function syncAimMarkers() {
  for (const [id, p] of players) {
    let m = aimMarkers.get(id);
    if (!m) {
      m = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.09, 12), new THREE.MeshStandardMaterial({ color: p.color, transparent: true }));
      m.rotation.x = -Math.PI / 2;
      scene.add(m);
      aimMarkers.set(id, m);
    }
    m.position.set(p.aim * (DIM.LANE_W / 2 - DIM.BALL_R), 0.05, 0.35);
    m.material.opacity = p.state === 'gripping' ? 1 : 0.55;
    m.scale.setScalar(p.state === 'gripping' ? 1.4 : 1);
  }
  for (const [id, m] of aimMarkers) if (!players.has(id)) { scene.remove(m); aimMarkers.delete(id); }
}

// ---------------- 카메라 ----------------
const camPos = new THREE.Vector3(0, 1.5, 3.2);
const camLook = new THREE.Vector3(0, 0, -DIM.LANE_LEN);
const tmpPos = new THREE.Vector3(), tmpLook = new THREE.Vector3();

function updateCamera(dt) {
  const b = sim.ball.position;
  const PIN_VIEW_Z = -DIM.LANE_LEN + 3.2;
  if (sim.phase === 'rolling' || sim.phase === 'settling' || (sim.phase === 'done' && performance.now() < resetAt)) {
    // 공 뒤를 따라가다 핀 앞에서 멈춘다
    const z = Math.max(b.z + 2.6, PIN_VIEW_Z);
    const near = Math.min(1, Math.max(0, (-z) / (-PIN_VIEW_Z)));
    tmpPos.set(b.x * 0.4 * (1 - near), 1.1 - 0.45 * near, z);
    tmpLook.set(b.x * 0.3 * (1 - near), 0.1, -DIM.LANE_LEN - 0.4);
  } else {
    tmpPos.set(0, 1.5, 3.2);
    tmpLook.set(0, 0, -DIM.LANE_LEN);
  }
  const k = 1 - Math.exp(-dt * 4);
  camPos.lerp(tmpPos, k);
  camLook.lerp(tmpLook, k);
  camera.position.copy(camPos);
  camera.lookAt(camLook);
}

// ---------------- 핀 상태 미니맵 ----------------
const PIN_MAP_POS = pinSpots().map((s) => [50 + (s.x / DIM.PIN_GAP) * 22, 72 - ((-s.z - DIM.LANE_LEN) / (DIM.PIN_GAP * 0.866)) * 20]);
$('pinmap').innerHTML = PIN_MAP_POS.map(([x, y]) => `<i style="left:${x}%;top:${(y / 84) * 100}%"></i>`).join('');
function updatePinMap() {
  const dots = $('pinmap').children;
  sim.pins.forEach((p, i) => dots[i].classList.toggle('down', !sim.isStanding(p)));
}

// ---------------- 루프 ----------------
function resize() {
  if (!renderer) return;
  const r = canvas.getBoundingClientRect();
  renderer.setSize(r.width, r.height, false);
  camera.aspect = r.width / Math.max(1, r.height);
  // 세로로 긴 화면(휴대폰)에서는 시야를 넓혀 레인이 잘리지 않게
  camera.fov = camera.aspect < 1 ? 62 : 50;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();

let last = performance.now();
let mapTimer = 0;
function loop(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;

  if (sim.phase === 'done' && now > resetAt) {
    sim.phase = 'idle';
    ballMesh.visible = false;
    current = null;
    rackKey = '';
  }
  if (sim.phase === 'idle' && queue.length) launch(queue.shift());
  // 기다리는 동안에는 서버가 알려 준 다음 랙(남은 핀)을 세워 둔다
  if (sim.phase === 'idle') {
    const want = game ? game.rack : null;
    if (rackString(want) !== rackKey) {
      sim.resetPins(want);
      rackKey = rackString(want);
      updatePinMap();
    }
  }

  sim.step(dt);

  // 물리 → 화면
  if (sim.ballInWorld) {
    ballMesh.position.copy(sim.ball.position);
    ballMesh.quaternion.copy(sim.ball.quaternion);
    if (sim.phase === 'rolling' && trail.length < 600) trail.push(sim.ball.position.x, 0.004, sim.ball.position.z);
  }
  sim.pins.forEach((p, i) => {
    pinMeshes[i].visible = p.inPlay;
    pinMeshes[i].position.copy(p.position);
    pinMeshes[i].quaternion.copy(p.quaternion);
  });
  trailPos.set(trail.slice(0, trailPos.length));
  trailGeo.setDrawRange(0, trail.length / 3);
  trailGeo.attributes.position.needsUpdate = true;
  trailLine.material.color.set(current ? current.color : '#ffffff');
  trailLine.visible = !!current;

  if ((mapTimer += dt) > 0.25) { mapTimer = 0; if (sim.phase === 'settling') updatePinMap(); }
  syncAimMarkers();
  updateCamera(dt);
  if (renderer) renderer.render(scene, camera);
  requestAnimationFrame(loop);
}
updatePinMap();
requestAnimationFrame(loop);

// 탭이 가려지면 requestAnimationFrame이 멈춘다. 굴러가는 공이 있으면 타이머로 물리만 계속 돌려 결과를 보낸다.
let hiddenLast = 0;
setInterval(() => {
  if (!document.hidden || sim.phase === 'idle' || sim.phase === 'done') { hiddenLast = performance.now(); return; }
  const now = performance.now();
  const steps = Math.min(600, Math.round((now - hiddenLast) * 0.12));
  hiddenLast = now;
  for (let i = 0; i < steps && sim.phase !== 'done'; i++) sim.world.step(1 / 120);
}, 250);

// ---------------- 기타 ----------------
let bannerTimer = null;
function showBanner(html, ms = 2500) {
  $('banner').innerHTML = html;
  $('banner').classList.remove('hidden');
  clearTimeout(bannerTimer);
  bannerTimer = setTimeout(() => $('banner').classList.add('hidden'), ms);
}

$('newGame').addEventListener('click', () => {
  if (game && game.players.some((p) => p.frames.some((f) => f.marks.length)) && game.phase !== 'over' &&
      !confirm('진행 중인 점수를 지우고 새 게임을 시작할까요?')) return;
  net.send({ type: 'newGame' });
});
function rackString(r) { return r ? r.map((x) => (x ? 1 : 0)).join('') : '1111111111'; }
function signed(v, d) { return (v > 0 ? '+' : '') + Number(v).toFixed(d); }
function esc(s) { return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

// 디버그/스크린샷용: 휴대폰 없이 __viewer.throw({speed:8, angle:0, spin:300, aim:-0.3})
let fakeId = 0;
window.__viewer = {
  sim, queue, players, renderer, scene, camera,
  get current() { return current; },
  get game() { return game; },
  get isHost() { return myId === hostId; },
  throw(data, name = '테스트') {
    const t = { id: `L${++fakeId}`, local: true, player: null, name, rack: game ? game.rack : null, data: { speed: 8, angle: 0, spin: 0, aim: 0, source: 'test', ...data } };
    addLog(t, '…');
    queue.push(t);
  },
};
